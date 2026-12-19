/**
 * Marks on the covers in lists of videos (home page, search, a creator's page, the recommendations
 * next to a video): "this whole video is an advertisement", before the video is opened. Lists
 * without covers (the lines of a collection next to the player) get a short mark in each line.
 *
 * How it stays light and out of the site's way:
 * - Only covers that are on the screen (or about to be) are asked about, a screenful in one
 *   question to the background worker, and each video once per page.
 * - The page is looked through on a slow clock, not on every change of it (a player with comments
 *   flying over it changes all the time).
 * - Nothing is added to the page before the site is ready for it (`pageCanBeTouched`), and a mark
 *   the site throws away is put back only a few times.
 * - The mark does not react to the pointer: the cover stays what is hovered and clicked.
 */
import { getCategoryColor } from '../core/categories';
import { MAX_LABEL_IDS_PER_ASK } from '../core/cover-labels';
import type { SegmentCategory } from '../core/types';
import { getCategoryLabel, getCategoryShort, getMessages } from '../i18n';
import { answerWith, ask } from '../messaging/channel';
import type { TabContentRequest, VideoLabelsResponse } from '../messaging/protocol';
import {
  createDefaultSettings,
  mergeSettingsWithDefaults,
  STORAGE_KEYS,
  type ExtensionSettings,
} from '../storage/schema';
import { COVER_BADGE_TAG, createCoverBadge, updateCoverBadge } from '../ui/cover-badge';
import { createListMark, LIST_MARK_TAG, updateListMark } from '../ui/list-mark';
import { isMine, mineOrGone } from '../ui/own';
import type { ListRow, SiteAdapter } from './adapter';

/** How often the page is looked through for covers that are new or stand for another video now. */
const SCAN_EVERY_MS = 700;
/** The covers that come into view within this time go into one question. */
const ASK_AFTER_MS = 150;
/** A video that could not be asked about (no node reachable) is tried again after this. */
const RETRY_AFTER_MS = 60_000;
/** What a node said about a video is believed this long; then it is asked again (a tab may stay open for hours). */
const KNOWN_FOR_MS = 30 * 60_000;
/** How often a mark that the site threw away is put back on the same cover. */
const MAX_PUT_BACK = 4;
/** Smaller than this, a picture inside a link is not a cover (an icon, a face). */
const MIN_COVER_WIDTH = 64;
const MIN_COVER_HEIGHT = 36;

interface Tracked {
  href: string;
  videoId: string | null;
  badge: HTMLElement | null;
  /** The element the mark sits in, and whether it was made `position: relative` for that. */
  box: HTMLElement | null;
  madeRelative: boolean;
  putBack: number;
}

/**
 * The element a mark for this link goes into: the innermost box around its picture that marks can
 * be placed against. `null`: the link is not a cover (no picture, or too small).
 */
export function coverBoxOf(
  link: HTMLElement,
): { box: HTMLElement; needsRelative: boolean } | null {
  const picture = link.querySelector<HTMLElement>('img, picture, video');
  if (!picture) return null;
  const view = link.ownerDocument.defaultView;
  if (!view) return null;
  const bigEnough = (el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    return rect.width >= MIN_COVER_WIDTH && rect.height >= MIN_COVER_HEIGHT;
  };
  const stop = link.parentElement?.parentElement ?? null;
  for (let el = picture.parentElement; el && el !== stop; el = el.parentElement) {
    // (A <picture> holds sources and an image, nothing else.)
    if (el.tagName === 'PICTURE' || !bigEnough(el)) continue;
    if (view.getComputedStyle(el).position !== 'static') return { box: el, needsRelative: false };
  }
  // Nothing around the picture is placed: the link itself when it is a box, else what holds it.
  const own = view.getComputedStyle(link).display !== 'inline' ? link : link.parentElement;
  return own && bigEnough(own) ? { box: own, needsRelative: true } : null;
}

export function startCoverLabels(adapter: SiteAdapter): () => void {
  const selector = adapter.coverLinkSelector;
  const idOfLink = adapter.videoIdOfLink?.bind(adapter);
  const findRows = adapter.findListRows?.bind(adapter);
  // Lists live in the page itself, not in the frames inside it (players, advertisements).
  if (((!selector || !idOfLink) && !findRows) || window.top !== window) {
    return () => undefined;
  }

  let settings: ExtensionSettings = createDefaultSettings();
  let ready = false;
  let disposed = false;
  const tracked = new Map<HTMLAnchorElement, Tracked>();
  /** The lines of text-only lists, each with the video it stands for and its mark. */
  const rows = new Map<HTMLElement, { videoId: string; mark: HTMLElement | null }>();
  /** What is known about a video: its label, or `null` for "has none". */
  const known = new Map<string, SegmentCategory | null>();
  const knownAt = new Map<string, number>();
  const failedAt = new Map<string, number>();
  const queue = new Set<string>();
  const asking = new Set<string>();
  let askTimer: number | null = null;

  const active = () =>
    ready &&
    settings.enabled &&
    settings.showCoverLabels &&
    settings.enabledSites[adapter.service] !== false;

  const takeAway = (entry: Tracked) => {
    entry.badge?.remove();
    entry.badge = null;
    if (entry.madeRelative && entry.box) entry.box.style.position = '';
    entry.madeRelative = false;
    entry.box = null;
  };

  const place = (link: HTMLAnchorElement, entry: Tracked) => {
    const category = entry.videoId ? known.get(entry.videoId) : null;
    if (!category || !active()) {
      if (entry.badge) takeAway(entry);
      return;
    }
    if (adapter.pageCanBeTouched && !adapter.pageCanBeTouched(document, link)) return;
    const name = getCategoryLabel(settings.locale, category);
    const look = (width: number) => ({
      text: name,
      short: getCategoryShort(settings.locale, category),
      title: getMessages(settings.locale).player.wholeVideo(name),
      color: getCategoryColor(category, settings.categoryColors),
      coverWidth: width,
      corner: adapter.coverCorner ?? 'top-left',
    });
    if (entry.badge?.isConnected && entry.box) {
      updateCoverBadge(entry.badge, look(entry.box.clientWidth));
      return;
    }
    if (entry.badge) {
      // The site rebuilt the cover and our mark went with it.
      entry.badge = null;
      entry.box = null;
      entry.madeRelative = false;
      entry.putBack += 1;
    }
    if (entry.putBack > MAX_PUT_BACK) return;
    const found = coverBoxOf(link);
    if (!found) return;
    // (A cover that is drawn twice, as two links to the same video in one box, gets one mark;
    // a mark that an earlier copy of the script left there is taken out: `ui/own.ts`.)
    if (mineOrGone(found.box.querySelector(`:scope > ${COVER_BADGE_TAG}`))) return;
    if (found.needsRelative) found.box.style.position = 'relative';
    const badge = createCoverBadge(document, look(found.box.clientWidth));
    found.box.appendChild(badge);
    entry.badge = badge;
    entry.box = found.box;
    entry.madeRelative = found.needsRelative;
  };

  /** The short mark in a line of a text-only list: put in, brought up to date, or taken out. */
  const placeInRow = (row: ListRow, entry: { videoId: string; mark: HTMLElement | null }) => {
    const category = known.get(entry.videoId);
    if (!category || !active()) {
      entry.mark?.remove();
      entry.mark = null;
      return;
    }
    if (adapter.pageCanBeTouched && !adapter.pageCanBeTouched(document, row.el)) return;
    const name = getCategoryLabel(settings.locale, category);
    const look = {
      short: getCategoryShort(settings.locale, category),
      title: getMessages(settings.locale).player.wholeVideo(name),
      color: getCategoryColor(category, settings.categoryColors),
    };
    if (entry.mark?.isConnected && entry.mark.parentElement === row.into) {
      updateListMark(entry.mark, look);
      return;
    }
    entry.mark?.remove();
    // (None that an earlier copy of the script left in the line: `ui/own.ts`.)
    for (const old of row.into.querySelectorAll(`:scope > ${LIST_MARK_TAG}`)) {
      if (!isMine(old)) old.remove();
    }
    const mark = createListMark(document, look);
    row.into.insertBefore(mark, row.before && row.before.parentElement === row.into ? row.before : null);
    entry.mark = mark;
  };

  const placeAll = () => {
    for (const [link, entry] of tracked) place(link, entry);
    if (findRows && rows.size > 0) {
      for (const row of findRows(document)) {
        const entry = rows.get(row.el);
        if (entry && entry.videoId === row.videoId) placeInRow(row, entry);
      }
    }
  };

  const flush = async () => {
    askTimer = null;
    const ids = [...queue].slice(0, MAX_LABEL_IDS_PER_ASK);
    for (const id of ids) {
      queue.delete(id);
      asking.add(id);
    }
    if (queue.size > 0) askTimer = window.setTimeout(() => void flush(), ASK_AFTER_MS);
    if (ids.length === 0) return;
    let answer: VideoLabelsResponse | null = null;
    try {
      answer = await ask<VideoLabelsResponse>({
        type: 'FETCH_VIDEO_LABELS',
        service: adapter.service,
        videoIds: ids,
      });
    } catch {
      // The background worker is gone (the extension was updated or switched off).
    }
    const now = Date.now();
    for (const id of ids) {
      asking.delete(id);
      const label = answer?.labels?.[id];
      if (label === undefined) {
        failedAt.set(id, now);
      } else {
        known.set(id, label);
        knownAt.set(id, now);
        failedAt.delete(id);
      }
    }
    if (!disposed) placeAll();
  };

  /** Asks about a video, unless that is under way, was answered not long ago, or just failed. */
  const want = (videoId: string) => {
    if (queue.has(videoId) || asking.has(videoId)) return;
    const now = Date.now();
    const answered = knownAt.get(videoId);
    if (answered !== undefined && now - answered < KNOWN_FOR_MS) return;
    const failed = failedAt.get(videoId);
    if (failed !== undefined && now - failed < RETRY_AFTER_MS) return;
    queue.add(videoId);
    askTimer ??= window.setTimeout(() => void flush(), ASK_AFTER_MS);
  };

  const inView = new Set<Element>();
  const watcher = new IntersectionObserver(
    (entries) => {
      for (const seen of entries) {
        const el = seen.target;
        if (seen.isIntersecting) inView.add(el);
        else inView.delete(el);
        const id = seen.isIntersecting
          ? (tracked.get(el as HTMLAnchorElement)?.videoId ?? rows.get(el as HTMLElement)?.videoId)
          : null;
        if (id && active()) want(id);
      }
    },
    // A little beyond the screen, so the mark is there when the cover scrolls in.
    { rootMargin: '160px 0px' },
  );

  const scanRows = () => {
    if (!findRows) return;
    const found = findRows(document);
    const here = new Set<HTMLElement>();
    for (const row of found) {
      here.add(row.el);
      let entry = rows.get(row.el);
      if (!entry || entry.videoId !== row.videoId) {
        // New, or a line the site uses again for another video.
        entry?.mark?.remove();
        if (!entry) watcher.observe(row.el);
        entry = { videoId: row.videoId, mark: null };
        rows.set(row.el, entry);
      }
      if (inView.has(row.el)) want(row.videoId);
      if (known.get(row.videoId) || entry.mark) placeInRow(row, entry);
    }
    for (const [el, entry] of rows) {
      if (here.has(el) && el.isConnected) continue;
      entry.mark?.remove();
      watcher.unobserve(el);
      inView.delete(el);
      rows.delete(el);
    }
  };

  const scan = () => {
    if (disposed || !active() || document.hidden) return;
    scanRows();
    if (!selector || !idOfLink) return;
    for (const link of document.querySelectorAll<HTMLAnchorElement>(selector)) {
      let entry = tracked.get(link);
      const href = link.href;
      if (!entry || entry.href !== href) {
        // New, or a card the site uses again for another video.
        if (entry) takeAway(entry);
        let videoId: string | null = null;
        try {
          videoId = idOfLink(new URL(href, window.location.href));
        } catch {
          videoId = null;
        }
        if (!entry) watcher.observe(link);
        entry = { href, videoId, badge: null, box: null, madeRelative: false, putBack: 0 };
        tracked.set(link, entry);
      }
      // (Also for a cover that stays on the screen: a question that failed is asked again later,
      // and an answer that has grown old is renewed.)
      if (entry.videoId && inView.has(link)) want(entry.videoId);
      if (entry.videoId && known.get(entry.videoId)) place(link, entry);
    }
    for (const [link, entry] of tracked) {
      if (link.isConnected) continue;
      takeAway(entry);
      watcher.unobserve(link);
      inView.delete(link);
      tracked.delete(link);
    }
  };

  const clearAll = () => {
    for (const entry of tracked.values()) takeAway(entry);
    for (const entry of rows.values()) {
      entry.mark?.remove();
      entry.mark = null;
    }
  };

  const applySettings = (raw: Partial<ExtensionSettings> | undefined) => {
    const before = settings;
    settings = mergeSettingsWithDefaults(raw);
    ready = true;
    if (!active()) {
      clearAll();
      return;
    }
    if (
      JSON.stringify(before.categoryBehaviors) !== JSON.stringify(settings.categoryBehaviors) ||
      before.activeNetwork.networkId !== settings.activeNetwork.networkId
    ) {
      // Which label is shown depends on these: ask again (the background worker keeps answers).
      known.clear();
      knownAt.clear();
      failedAt.clear();
    }
    for (const el of inView) {
      const id = tracked.get(el as HTMLAnchorElement)?.videoId ?? rows.get(el as HTMLElement)?.videoId;
      if (id) want(id);
    }
    scan();
    placeAll();
  };

  const onRuntimeMessage = answerWith((message: unknown): Promise<unknown> | undefined => {
    const req = message as TabContentRequest | undefined;
    if (req && typeof req === 'object' && 'type' in req && req.type === 'SETTINGS_CHANGED') {
      applySettings(req.settings);
    }
    // Never answered here: the video page's own listener does that.
    return undefined;
  });
  const onStorageChanged = (
    changes: Record<string, { newValue?: unknown }>,
    areaName: string,
  ) => {
    if (areaName === 'local' && changes[STORAGE_KEYS.SETTINGS]) {
      applySettings(
        changes[STORAGE_KEYS.SETTINGS]?.newValue as Partial<ExtensionSettings> | undefined,
      );
    }
  };

  void (async () => {
    let stored: ExtensionSettings | undefined;
    try {
      stored = await ask<ExtensionSettings>({ type: 'GET_SETTINGS' });
    } catch {
      stored = undefined;
    }
    if (!disposed) applySettings(stored);
  })();

  const scanTimer = window.setInterval(scan, SCAN_EVERY_MS);
  browser.runtime.onMessage.addListener(onRuntimeMessage);
  try {
    browser.storage.onChanged.addListener(onStorageChanged);
  } catch {
    // Storage is closed to page scripts here.
  }

  return () => {
    disposed = true;
    window.clearInterval(scanTimer);
    if (askTimer !== null) window.clearTimeout(askTimer);
    watcher.disconnect();
    try {
      browser.runtime.onMessage.removeListener(onRuntimeMessage);
    } catch {
      // The extension is gone: nothing to take back there (the marks still have to go).
    }
    try {
      browser.storage.onChanged.removeListener(onStorageChanged);
    } catch {
      // See above.
    }
    clearAll();
    tracked.clear();
    rows.clear();
  };
}
