import { avToBv, episodeIdIn, parseSeasonEpisodes, type BangumiEpisode } from './ids';
import type { MediaContext, SegmentCategory } from '../../core/types';
import type {
  ChannelInfo,
  ControlBarMetrics,
  ListRow,
  NotePlace,
  PlayableVideoElement,
  SiteAdapter,
} from '../adapter';

/** Mirrors BILIBILI_CATEGORIES in bsb-mesh/src/sites.rs. */
export const BILIBILI_CATEGORIES: readonly SegmentCategory[] = [
  'sponsor',
  'selfpromo',
  'exclusive_access',
  'interaction',
  'poi_highlight',
  'intro',
  'outro',
  'preview',
  'filler',
  'padding',
  'jumpscare',
  'music_offtopic',
  'chapter',
  'aigc_voiceover',
  'aigc_script',
  'aigc_video',
  'aigc_overall',
] as const;

/**
 * Visitors from abroad get the same pages under a language prefix: the page at `/video/BV…`
 * sends them on to `/en/video/BV…`. Both addresses are one site and one video, so the prefix is
 * optional here. It only counts in front of a path that is known, never on its own.
 */
const LOCALE_PREFIX = '(?:\\/[a-z]{2}(?:-[a-z]{2,4})?)?';

const BILIBILI_VIDEO_PATH_RE = new RegExp(
  `^${LOCALE_PREFIX}\\/(?:video|bangumi\\/play|festival\\/[^/]+)\\/(BV[0-9A-Za-z]+|av\\d+|ep\\d+|ss\\d+)`,
  'i',
);

const BILIBILI_LIST_PATH_RE = new RegExp(`^${LOCALE_PREFIX}\\/(?:list|medialist)\\/`, 'i');

interface BiliPageEntry {
  page: number;
  cid: number;
}

const pagelistCache = new Map<string, BiliPageEntry[]>();

/**
 * Safely parses `cid` from SSR inline script text without `eval` or injecting into page MAIN world.
 */
export function extractCidFromInitialStateText(
  scriptText: string,
  videoId: string,
  partIndex: number,
): string | undefined {
  if (!scriptText.includes('__INITIAL_STATE__')) {
    return undefined;
  }
  // Ensure SSR script matches current videoId (SPA navigation may leave stale SSR script).
  if (videoId.startsWith('BV') && !scriptText.includes(`"${videoId}"`)) {
    return undefined;
  }

  // Match explicit pages array entries: {"cid":12345,"page":2,...} or {"page":2,"cid":12345,...}
  const pageMatches = [
    ...scriptText.matchAll(/"cid"\s*:\s*(\d+)\s*,\s*"page"\s*:\s*(\d+)/g),
    ...scriptText.matchAll(/"page"\s*:\s*(\d+)\s*,\s*"cid"\s*:\s*(\d+)/g),
  ];
  for (const m of pageMatches) {
    const isCidFirst = m[0].startsWith('"cid"');
    const cid = isCidFirst ? m[1] : m[2];
    const page = Number(isCidFirst ? m[2] : m[1]);
    if (page === partIndex && cid) {
      return cid;
    }
  }

  // Bangumi episode info fallback: "epInfo":{..."id":12345..."cid":67890...}
  if (videoId.startsWith('ep')) {
    const epId = videoId.slice(2);
    const epMatch = scriptText.match(
      new RegExp(`"id"\\s*:\\s*${epId}\\b[^{}]{0,400}"cid"\\s*:\\s*(\\d+)`),
    );
    if (epMatch?.[1]) {
      return epMatch[1];
    }
  }

  // Fallback for single-part video top-level videoData.cid
  if (partIndex === 1) {
    const topCid = scriptText.match(/"videoData"\s*:\s*\{[^{}]{0,600}"cid"\s*:\s*(\d+)/);
    if (topCid?.[1]) {
      return topCid[1];
    }
  }
  return undefined;
}

function findCidInDocumentScripts(
  doc: Document,
  videoId: string,
  partIndex: number,
): string | undefined {
  for (const script of doc.querySelectorAll('script')) {
    const text = script.textContent;
    if (!text || !text.includes('__INITIAL_STATE__')) continue;
    const cid = extractCidFromInitialStateText(text, videoId, partIndex);
    if (cid) return cid;
  }
  return undefined;
}

async function fetchBilibiliCidViaApi(
  videoId: string,
  partIndex: number,
): Promise<string | undefined> {
  if (videoId.startsWith('BV') || videoId.startsWith('av')) {
    const cached = pagelistCache.get(videoId);
    if (cached) {
      const hit = cached.find((p) => p.page === partIndex) ?? cached[0];
      return hit ? String(hit.cid) : undefined;
    }
    const query = videoId.startsWith('BV')
      ? `bvid=${encodeURIComponent(videoId)}`
      : `aid=${encodeURIComponent(videoId.slice(2))}`;
    try {
      const res = await fetch(`https://api.bilibili.com/x/player/pagelist?${query}`, {
        credentials: 'omit',
      });
      if (!res.ok) return undefined;
      const json = (await res.json()) as {
        code?: number;
        data?: Array<{ page?: number; cid?: number }>;
      };
      if (json.code !== 0 || !Array.isArray(json.data)) return undefined;
      const pages: BiliPageEntry[] = json.data
        .filter((item): item is { page: number; cid: number } => Boolean(item.cid && item.page))
        .map((item) => ({ page: item.page, cid: item.cid }));
      pagelistCache.set(videoId, pages);
      const hit = pages.find((p) => p.page === partIndex) ?? pages[0];
      return hit ? String(hit.cid) : undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

const seasonCache = new Map<string, BangumiEpisode[]>();

/** The episodes of the season a bangumi page belongs to, asked for by episode or by season. */
async function fetchSeasonEpisodes(id: string): Promise<BangumiEpisode[]> {
  const cached = seasonCache.get(id);
  if (cached) return cached;
  const query = id.startsWith('ep') ? `ep_id=${id.slice(2)}` : `season_id=${id.slice(2)}`;
  try {
    const res = await fetch(`https://api.bilibili.com/pgc/view/web/season?${query}`, {
      credentials: 'omit',
    });
    if (!res.ok) return [];
    const episodes = parseSeasonEpisodes(await res.json());
    if (episodes.length > 0) seasonCache.set(id, episodes);
    return episodes;
  } catch {
    return [];
  }
}

/**
 * Which episode a bangumi page plays, as BV number and `cid`. The address names the episode
 * (`ep…`); on a season's address (`ss…`) the page's own link to itself does.
 */
async function resolveBangumiEpisode(id: string, doc: Document): Promise<BangumiEpisode | null> {
  const episodes = await fetchSeasonEpisodes(id);
  if (episodes.length === 0) return null;
  const epId = id.startsWith('ep')
    ? Number(id.slice(2))
    : (episodeIdIn(doc.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href) ??
      episodeIdIn(doc.querySelector<HTMLMetaElement>('meta[property="og:url"]')?.content));
  if (epId === null) {
    // A season's address without a hint: it starts with its first episode.
    return id.startsWith('ss') ? (episodes[0] ?? null) : null;
  }
  return episodes.find((episode) => episode.epId === epId) ?? null;
}

/**
 * How long after the page finished loading a part of it may still wait to be taken over by the
 * site's scripts, before it is treated as plain HTML (`pageCanBeTouched`).
 */
const TAKE_OVER_PATIENCE_MS = 20_000;

export class BilibiliAdapter implements SiteAdapter {
  readonly service = 'Bilibili' as const;
  readonly usesCid = true;
  readonly defaultCategories = BILIBILI_CATEGORIES;
  readonly controlButtonSize = 30;

  matchUrl(url: URL): boolean {
    const host = url.hostname.toLowerCase();
    return host === 'bilibili.com' || host.endsWith('.bilibili.com');
  }

  extractMediaContext(url: URL, doc?: Document): MediaContext | null {
    if (!this.matchUrl(url)) {
      return null;
    }
    const match = url.pathname.match(BILIBILI_VIDEO_PATH_RE);
    const aidParam = url.searchParams.get('aid');
    let rawId =
      match?.[1] ??
      url.searchParams.get('bvid') ??
      (aidParam && /^\d+$/.test(aidParam) ? `av${aidParam}` : null);

    // Fallback for Bilibili watchlater / medialist pages before bvid appears in query string.
    if (!rawId && doc && BILIBILI_LIST_PATH_RE.test(url.pathname)) {
      const link = doc.querySelector<HTMLAnchorElement>(
        '.video-info-title a[href*="/video/BV"], a.video-title[href*="/video/BV"], link[rel="canonical"][href*="/video/BV"]',
      );
      const href = link?.getAttribute('href') ?? '';
      const domMatch = href.match(/\/video\/(BV[0-9A-Za-z]+|av\d+)/i);
      if (domMatch?.[1]) {
        rawId = domMatch[1];
      }
    }

    if (!rawId) {
      return null;
    }
    const lower = rawId.toLowerCase();
    // Segments are stored under the BV number: the old `av` number is turned into it here, a
    // bangumi's `ep…` / `ss…` in `resolveMediaContext` (Bilibili has to be asked for that).
    const videoId = lower.startsWith('bv')
      ? `BV${rawId.slice(2)}`
      : lower.startsWith('av')
        ? (avToBv(lower.slice(2)) ?? lower)
        : lower;
    const rawPart = Number(url.searchParams.get('p') ?? '1');
    const partIndex = Number.isInteger(rawPart) && rawPart >= 1 ? rawPart : 1;
    const queryCid = url.searchParams.get('cid');
    const cid =
      (queryCid && /^\d+$/.test(queryCid) ? queryCid : undefined) ??
      (doc ? findCidInDocumentScripts(doc, videoId, partIndex) : undefined);

    return {
      service: this.service,
      videoId,
      cid,
      partIndex,
      url: url.href,
      ...(/^(?:ep|ss)\d+$/.test(videoId) ? { provisional: true } : {}),
    };
  }

  async resolveMediaContext(base: MediaContext, doc: Document): Promise<MediaContext | null> {
    if (/^(?:ep|ss)\d+$/.test(base.videoId)) {
      // Without the BV number there is nothing to ask the network about: asking for "ep…" would
      // find nothing, and a segment submitted under it would be lost to everybody else.
      const episode = await resolveBangumiEpisode(base.videoId, doc);
      return episode
        ? { ...base, videoId: episode.bvid, cid: String(episode.cid), provisional: false }
        : null;
    }
    if (base.cid) {
      return base;
    }
    const partIndex = base.partIndex ?? 1;
    const fromDom = findCidInDocumentScripts(doc, base.videoId, partIndex);
    if (fromDom) {
      return { ...base, cid: fromDom };
    }
    const fromApi = await fetchBilibiliCidViaApi(base.videoId, partIndex);
    return fromApi ? { ...base, cid: fromApi } : base;
  }

  isAdPlaying(doc: Document): boolean {
    return Boolean(doc.querySelector('.bpx-player-adv-wrap, .bpx-player-ad-skip'));
  }

  extractChannelInfo(doc: Document): ChannelInfo | null {
    const selectors = [
      '.up-info-container a.up-name[href*="space.bilibili.com"]',
      '.up-detail-top a.up-name[href*="space.bilibili.com"]',
      '.up-panel-container a[href*="space.bilibili.com"]',
      '#v_upinfo a[href*="space.bilibili.com"]',
      '.members-info a[href*="space.bilibili.com"]',
      '.playlist-up-info a[href*="space.bilibili.com"]',
    ];
    for (const sel of selectors) {
      const link = doc.querySelector<HTMLAnchorElement>(sel);
      if (!link) continue;
      const href = link.getAttribute('href') ?? link.href ?? '';
      const midMatch = href.match(/space\.bilibili\.com\/(\d+)/);
      if (!midMatch?.[1]) continue;
      const name = (link.textContent ?? '').trim() || `UID:${midMatch[1]}`;
      return { id: midMatch[1], name };
    }
    return null;
  }

  findVideoElement(doc: Document): PlayableVideoElement | null {
    const candidates = [
      '.bpx-player-video-wrap video',
      '.bpx-player-video-wrap bwp-video',
      '.bilibili-player-video video',
      'video',
    ];
    for (const sel of candidates) {
      const el = doc.querySelector<PlayableVideoElement>(sel);
      if (el && typeof el.currentTime === 'number') {
        return el;
      }
    }
    return null;
  }

  findProgressBarHost(doc: Document): HTMLElement | null {
    return (
      doc.querySelector<HTMLElement>('.bpx-player-progress') ??
      doc.querySelector<HTMLElement>('.bpx-player-progress-wrap') ??
      doc.querySelector<HTMLElement>('.bilibili-player-video-progress-bar')
    );
  }

  /** The 2-pixel bar at the bottom edge while the control bar is hidden. */
  findMiniProgressBarHost(doc: Document): HTMLElement | null {
    return (
      doc.querySelector<HTMLElement>('.bpx-player-shadow-progress-schedule-wrap') ??
      doc.querySelector<HTMLElement>('.bpx-player-shadow-progress-area')
    );
  }

  findProgressHoverTarget(doc: Document): HTMLElement | null {
    return (
      doc.querySelector<HTMLElement>('.bpx-player-progress-wrap') ??
      this.findProgressBarHost(doc)
    );
  }

  findDurationDisplay(doc: Document): HTMLElement | null {
    return (
      doc.querySelector<HTMLElement>('.bpx-player-ctrl-time-duration') ??
      doc.querySelector<HTMLElement>('.bilibili-player-video-time-total')
    );
  }

  findPlayerContainer(doc: Document): HTMLElement | null {
    return (
      doc.querySelector<HTMLElement>('.bpx-player-video-area') ??
      doc.querySelector<HTMLElement>('.bpx-player-container') ??
      doc.querySelector<HTMLElement>('#bilibili-player')
    );
  }

  readonly coverLinkSelector = 'a[href*="/video/BV"], a[href*="/video/av"]';

  videoIdOfLink(url: URL): string | null {
    const id = this.extractMediaContext(url)?.videoId;
    return id && /^BV[0-9A-Za-z]{10}$/.test(id) ? id : null;
  }

  /**
   * The list of a collection next to the player: lines of text, no covers, no links; each line
   * names its video in `data-key`. (The parts of ONE video are listed the same way, with the
   * part's number there: those are not other videos and get no mark.) The mark goes in front of
   * the length, so titles stay aligned on the left and lengths on the right.
   */
  findListRows(doc: Document): ListRow[] {
    const rows: ListRow[] = [];
    for (const el of doc.querySelectorAll<HTMLElement>('.video-pod__list .video-pod__item[data-key]')) {
      const videoId = el.getAttribute('data-key') ?? '';
      if (!/^BV[0-9A-Za-z]{10}$/.test(videoId)) continue;
      const line = el.querySelector<HTMLElement>('.simple-base-item');
      if (!line) continue;
      const stats = line.querySelector(':scope > .stats');
      rows.push({ el, videoId, into: line, before: stats });
    }
    return rows;
  }

  /**
   * A video page arrives as HTML made by the server, and the site's scripts take it over a moment
   * later (Vue 2: the mark asked for here is on it until then). A node put in before that makes
   * the take-over fail: the site then throws the whole page away and builds it again, player
   * included. So: nothing is added before the mark is gone.
   *
   * (The home page and the search are taken over differently: there a node put in early is
   * simply removed, and whoever put it in has to put it in again.)
   *
   * Asked about one element, only the server-made part around that element counts. And a mark
   * that is still there long after the page finished loading is on HTML nobody will take over.
   */
  pageCanBeTouched(doc: Document, where?: Element | null): boolean {
    const pending = where
      ? where.closest('[data-server-rendered]')
      : doc.querySelector('[data-server-rendered]');
    if (!pending) return true;
    if (doc.readyState !== 'complete') return false;
    this.loadedAt ??= performance.now();
    return performance.now() - this.loadedAt > TAKE_OVER_PATIENCE_MS;
  }

  /** When the page was first seen fully loaded (`pageCanBeTouched`). */
  private loadedAt: number | null = null;

  findNotePlace(doc: Document): NotePlace | 'later' | null {
    // The line under the title: rank, plays, comments, date.
    const row = doc.querySelector<HTMLElement>(
      '#viewbox_report .video-info-detail-list, .video-info-container .video-info-detail-list',
    );
    if (!row || row.getClientRects().length === 0) {
      // (No such line, or not yet: while the site is still taking its page over, wait and see.)
      return this.pageCanBeTouched(doc) ? null : 'later';
    }
    return this.pageCanBeTouched(doc, row) ? { parent: row, as: 'item' } : 'later';
  }

  findControlsBar(doc: Document): HTMLElement | null {
    return (
      doc.querySelector<HTMLElement>('.bpx-player-control-bottom-right') ??
      doc.querySelector<HTMLElement>('.bpx-player-ctrl-bottom-right') ??
      doc.querySelector<HTMLElement>('.bilibili-player-video-control-bottom-right')
    );
  }

  getControlBarMetrics(controlsBar: HTMLElement): ControlBarMetrics {
    // Bilibili's control-bottom-right top-aligns every `.bpx-player-ctrl-btn` to a box whose
    // height matches computed `line-height` (22px in normal/wide mode, 32px in web/full screen).
    const nativeBtn = controlsBar.querySelector<HTMLElement>(
      '.bpx-player-ctrl-setting, .bpx-player-ctrl-full, .bpx-player-ctrl-btn',
    );
    let nativeIconHeight = 22;
    if (nativeBtn) {
      const cs = window.getComputedStyle(nativeBtn);
      const lh = Number.parseFloat(cs.lineHeight);
      const h = Number.parseFloat(cs.height);
      if (Number.isFinite(lh) && lh >= 18 && lh <= 48) {
        nativeIconHeight = Math.round(lh);
      } else if (Number.isFinite(h) && h >= 18 && h <= 48) {
        nativeIconHeight = Math.round(h);
      }
    }
    const isLarge = nativeIconHeight >= 28;
    return {
      buttonHeight: nativeIconHeight,
      buttonWidth: isLarge ? 36 : 28,
      alignSelf: 'flex-start',
      iconSize: isLarge ? 21 : 18,
      margin: isLarge ? '0 8px 0 0' : '0 6px 0 0',
    };
  }

  observeNavigation(onChange: () => void): () => void {
    let lastHref = window.location.href;
    const check = () => {
      if (window.location.href !== lastHref) {
        lastHref = window.location.href;
        onChange();
      }
    };
    window.addEventListener('popstate', check);
    window.addEventListener('hashchange', check);
    const timer = window.setInterval(check, 500);
    return () => {
      window.removeEventListener('popstate', check);
      window.removeEventListener('hashchange', check);
      window.clearInterval(timer);
    };
  }
}
