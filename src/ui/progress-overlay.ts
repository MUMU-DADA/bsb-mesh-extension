import { isMine, mineOrGone, own, removeIfMine } from './own';
import { formatTime, getCategoryColor } from '../core/categories';
import type { DraftSegment, SegmentCategory, SkipSegment } from '../core/types';

/** Marks our layer inside a progress bar. An attribute, not an ID: a player can have two bars. */
const MARKS_ATTR = 'data-bsb-mesh-marks';
export const MARKS_SELECTOR = `[${MARKS_ATTR}]`;
export const NET_DURATION_ID = 'bsb-mesh-net-duration';

/**
 * Draws the segments as coloured bands onto one of a player's progress bars (the full one, or the
 * thin one some players show while their controls are hidden).
 * - Longest first, so a short segment inside a long one stays visible on top.
 * - `pointer-events: none`: dragging and thumbnails of the site's bar are not touched.
 */
export function renderProgressBarOverlay(
  host: HTMLElement | null,
  duration: number,
  segments: readonly SkipSegment[],
  drafts: readonly DraftSegment[],
  pendingMarkStart: number | null,
  currentTime: number,
  enabled: boolean,
  customColors?: Readonly<Partial<Record<SegmentCategory, string>>>,
): void {
  if (!host) return;
  let container = mineOrGone(host.querySelector<HTMLDivElement>(MARKS_SELECTOR));

  if (!enabled || !Number.isFinite(duration) || duration <= 0) {
    container?.remove();
    return;
  }

  if (!container) {
    const computedPos = window.getComputedStyle(host).position;
    if (computedPos === 'static') {
      host.style.position = 'relative';
    }
    container = own(document.createElement('div'));
    container.setAttribute(MARKS_ATTR, '');
    container.style.cssText =
      'position:absolute;inset:0;pointer-events:none;z-index:38;overflow:visible;border-radius:inherit;';
    host.appendChild(container);
  }

  const frag = document.createDocumentFragment();

  // Sort longest spans first so short segments stay visible on top of longer enclosing segments.
  const ordered = [...segments]
    .filter((s) => s.actionType !== 'full')
    .sort((a, b) => {
      const rank = (s: SkipSegment) =>
        s.actionType === 'chapter' ? 0 : s.actionType === 'poi' ? 2 : 1;
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      return b.segment[1] - b.segment[0] - (a.segment[1] - a.segment[0]);
    });

  for (const seg of ordered) {
    const color = getCategoryColor(seg.category, customColors);
    const [rawStart, rawEnd] = seg.segment;
    const startPct = Math.max(0, Math.min(100, (rawStart / duration) * 100));

    if (seg.actionType === 'poi') {
      const marker = document.createElement('div');
      marker.dataset.bsbUuid = seg.UUID;
      marker.style.cssText = `position:absolute;top:-2px;bottom:-2px;left:${startPct.toFixed(3)}%;width:4px;margin-left:-2px;background:${color};border-radius:2px;box-shadow:0 0 6px ${color},0 0 3px rgba(0,0,0,0.85);z-index:5;`;
      frag.appendChild(marker);
      continue;
    }

    const endPct = Math.max(startPct, Math.min(100, (rawEnd / duration) * 100));
    const widthPct = Math.max(0.4, endPct - startPct);

    const bar = document.createElement('div');
    bar.dataset.bsbUuid = seg.UUID;

    if (seg.actionType === 'chapter') {
      bar.style.cssText = `position:absolute;top:0;bottom:0;left:${startPct.toFixed(3)}%;width:2px;background:${color};opacity:0.9;z-index:2;`;
    } else if (seg.actionType === 'mute') {
      bar.style.cssText = `position:absolute;top:0;bottom:0;left:${startPct.toFixed(3)}%;width:${widthPct.toFixed(3)}%;background:repeating-linear-gradient(45deg,${color},${color} 3px,rgba(13,14,16,0.55) 3px,rgba(13,14,16,0.55) 6px);opacity:0.9;z-index:4;border-radius:1px;`;
    } else {
      bar.style.cssText = `position:absolute;top:0;bottom:0;left:${startPct.toFixed(3)}%;width:${widthPct.toFixed(3)}%;background:${color};opacity:0.86;z-index:3;border-radius:1px;`;
    }
    frag.appendChild(bar);
  }

  // Render queued draft segments with bright white dashed outline for clear preview.
  for (const draft of drafts) {
    if (draft.actionType === 'full') continue;
    const color = getCategoryColor(draft.category, customColors);
    const startPct = Math.max(0, Math.min(100, (draft.start / duration) * 100));
    const endPct = Math.max(startPct, Math.min(100, (draft.end / duration) * 100));
    const widthPct = draft.actionType === 'poi' ? 0.65 : Math.max(0.55, endPct - startPct);

    const bar = document.createElement('div');
    bar.style.cssText = `position:absolute;top:-1px;bottom:-1px;left:${startPct.toFixed(3)}%;width:${widthPct.toFixed(3)}%;background:${color};border:1px dashed #ffffff;box-sizing:border-box;opacity:0.95;z-index:6;border-radius:2px;`;
    frag.appendChild(bar);
  }

  // Render active in-progress mark range from pendingMarkStart -> currentTime.
  if (pendingMarkStart !== null && Number.isFinite(currentTime)) {
    const lo = Math.min(pendingMarkStart, currentTime);
    const hi = Math.max(pendingMarkStart, currentTime);
    const startPct = Math.max(0, Math.min(100, (lo / duration) * 100));
    const widthPct = Math.max(0.45, ((hi - lo) / duration) * 100);
    const active = document.createElement('div');
    active.style.cssText = `position:absolute;top:-2px;bottom:-2px;left:${startPct.toFixed(3)}%;width:${widthPct.toFixed(3)}%;background:rgba(240,88,90,0.75);border:1px solid #fff;box-sizing:border-box;z-index:7;border-radius:2px;`;
    frag.appendChild(active);
  }

  container.replaceChildren(frag);
}

export function clearProgressBarOverlay(host: HTMLElement | null): void {
  removeIfMine(host?.querySelector(MARKS_SELECTOR));
}

/** Is our layer still in this bar? Players rebuild their bars now and then. */
export function hasProgressBarOverlay(host: HTMLElement | null): boolean {
  return isMine(host?.querySelector(MARKS_SELECTOR));
}

/**
 * Shows, next to the player's own duration, how long the video is without what gets skipped.
 * `tip` is the text shown when the mouse rests on it.
 */
export function syncNetDurationBadge(
  durationEl: HTMLElement | null,
  netDuration: number,
  autoSkippedSeconds: number,
  enabled: boolean,
  tip: string,
): void {
  if (!durationEl || !durationEl.parentElement) return;
  const parent = durationEl.parentElement;
  let badge = mineOrGone(parent.querySelector<HTMLSpanElement>(`#${NET_DURATION_ID}`));

  if (!enabled || autoSkippedSeconds < 1 || !Number.isFinite(netDuration)) {
    badge?.remove();
    return;
  }

  if (!badge) {
    badge = own(document.createElement('span'));
    badge.id = NET_DURATION_ID;
    badge.style.cssText =
      'margin-left:4px;font-size:0.9em;opacity:0.85;color:#8be39b;font-variant-numeric:tabular-nums;pointer-events:none;white-space:nowrap;';
    durationEl.insertAdjacentElement('afterend', badge);
  }

  badge.textContent = `(${formatTime(netDuration)})`;
  badge.title = tip;
}

/** Is the net duration (still) shown next to this duration? */
export function hasNetDurationBadge(durationEl: HTMLElement | null): boolean {
  return isMine(durationEl?.parentElement?.querySelector(`#${NET_DURATION_ID}`));
}

export function clearNetDurationBadge(durationEl: HTMLElement | null): void {
  removeIfMine(durationEl?.parentElement?.querySelector(`#${NET_DURATION_ID}`));
}
