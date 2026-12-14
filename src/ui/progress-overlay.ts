import { getCategoryColor } from '../core/categories';
import type { DraftSegment, SkipSegment } from '../core/types';

const OVERLAY_ID = 'bsb-mesh-progress-overlay';

/**
 * Renders non-interactive colored segment bands onto a player's progress track.
 * Uses `pointer-events: none` so native seek scrubbing and preview thumbnails remain untouched.
 */
export function renderProgressBarOverlay(
  host: HTMLElement | null,
  duration: number,
  segments: readonly SkipSegment[],
  drafts: readonly DraftSegment[],
  pendingMarkStart: number | null,
  currentTime: number,
  enabled: boolean,
): void {
  if (!host) return;
  let container = host.querySelector<HTMLDivElement>(`#${OVERLAY_ID}`);

  if (!enabled || !Number.isFinite(duration) || duration <= 0) {
    container?.remove();
    return;
  }

  if (!container) {
    // Ensure host establishes positioning context without overriding existing positioned layout.
    const computedPos = window.getComputedStyle(host).position;
    if (computedPos === 'static') {
      host.style.position = 'relative';
    }
    container = document.createElement('div');
    container.id = OVERLAY_ID;
    container.style.cssText =
      'position:absolute;inset:0;pointer-events:none;z-index:38;overflow:hidden;border-radius:inherit;';
    host.appendChild(container);
  }

  const frag = document.createDocumentFragment();

  for (const seg of segments) {
    if (seg.actionType === 'full') continue;
    const color = getCategoryColor(seg.category);
    const [rawStart, rawEnd] = seg.segment;
    const startPct = Math.max(0, Math.min(100, (rawStart / duration) * 100));

    if (seg.actionType === 'poi') {
      const marker = document.createElement('div');
      marker.dataset.bsbUuid = seg.UUID;
      marker.style.cssText = `position:absolute;top:-1px;bottom:-1px;left:${startPct.toFixed(3)}%;width:4px;margin-left:-2px;background:${color};border-radius:2px;box-shadow:0 0 4px rgba(0,0,0,0.6);z-index:4;`;
      frag.appendChild(marker);
      continue;
    }

    const endPct = Math.max(startPct, Math.min(100, (rawEnd / duration) * 100));
    const widthPct = Math.max(0.35, endPct - startPct);

    const bar = document.createElement('div');
    bar.dataset.bsbUuid = seg.UUID;

    if (seg.actionType === 'chapter') {
      bar.style.cssText = `position:absolute;top:0;bottom:0;left:${startPct.toFixed(3)}%;width:2px;background:${color};opacity:0.85;z-index:2;`;
    } else if (seg.actionType === 'mute') {
      bar.style.cssText = `position:absolute;top:0;bottom:0;left:${startPct.toFixed(3)}%;width:${widthPct.toFixed(3)}%;background:repeating-linear-gradient(45deg,${color},${color} 3px,rgba(0,0,0,0.35) 3px,rgba(0,0,0,0.35) 6px);opacity:0.82;z-index:3;`;
    } else {
      bar.style.cssText = `position:absolute;top:0;bottom:0;left:${startPct.toFixed(3)}%;width:${widthPct.toFixed(3)}%;background:${color};opacity:0.82;z-index:3;`;
    }
    frag.appendChild(bar);
  }

  // Render queued draft segments with bright white dashed outline for clear preview.
  for (const draft of drafts) {
    if (draft.actionType === 'full') continue;
    const color = getCategoryColor(draft.category);
    const startPct = Math.max(0, Math.min(100, (draft.start / duration) * 100));
    const endPct = Math.max(startPct, Math.min(100, (draft.end / duration) * 100));
    const widthPct = draft.actionType === 'poi' ? 0.6 : Math.max(0.5, endPct - startPct);

    const bar = document.createElement('div');
    bar.style.cssText = `position:absolute;top:-1px;bottom:-1px;left:${startPct.toFixed(3)}%;width:${widthPct.toFixed(3)}%;background:${color};border:1px dashed #ffffff;box-sizing:border-box;opacity:0.95;z-index:6;`;
    frag.appendChild(bar);
  }

  // Render active in-progress mark range from pendingMarkStart -> currentTime.
  if (pendingMarkStart !== null && Number.isFinite(currentTime)) {
    const lo = Math.min(pendingMarkStart, currentTime);
    const hi = Math.max(pendingMarkStart, currentTime);
    const startPct = Math.max(0, Math.min(100, (lo / duration) * 100));
    const widthPct = Math.max(0.45, ((hi - lo) / duration) * 100);
    const active = document.createElement('div');
    active.style.cssText = `position:absolute;top:-1px;bottom:-1px;left:${startPct.toFixed(3)}%;width:${widthPct.toFixed(3)}%;background:rgba(244,63,94,0.65);border:1px solid #fff;box-sizing:border-box;z-index:7;`;
    frag.appendChild(active);
  }

  container.replaceChildren(frag);
}

export function clearProgressBarOverlay(host: HTMLElement | null): void {
  host?.querySelector(`#${OVERLAY_ID}`)?.remove();
}
