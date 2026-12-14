import type { MediaContext, SegmentCategory } from '../../core/types';
import type { ControlBarMetrics, PlayableVideoElement, SiteAdapter } from '../adapter';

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

const BILIBILI_VIDEO_PATH_RE =
  /^\/(?:video|bangumi\/play|festival\/[^/]+)\/(BV[0-9A-Za-z]+|av\d+|ep\d+|ss\d+)/i;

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
    const rawId = match?.[1] ?? url.searchParams.get('bvid');
    if (!rawId) {
      return null;
    }
    const videoId = rawId.toLowerCase().startsWith('bv')
      ? `BV${rawId.slice(2)}`
      : rawId.toLowerCase();
    const rawPart = Number(url.searchParams.get('p') ?? '1');
    const partIndex = Number.isInteger(rawPart) && rawPart >= 1 ? rawPart : 1;
    const cid = doc ? findCidInDocumentScripts(doc, videoId, partIndex) : undefined;

    return {
      service: this.service,
      videoId,
      cid,
      partIndex,
      url: url.href,
    };
  }

  async resolveMediaContext(base: MediaContext, doc: Document): Promise<MediaContext> {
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
