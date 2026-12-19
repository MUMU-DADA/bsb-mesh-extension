/**
 * The small mark on a cover in a list of videos: "this whole video is …" (`sites/cover-labels.ts`).
 * Built with DOM calls only, in a shadow root of its own, so the page's styles do not reach it.
 */

import { own } from './own';

export const COVER_BADGE_TAG = 'bsb-mesh-cover-label';

const BADGE_CSS = `
.b {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  box-sizing: border-box;
  max-width: 100%;
  height: 20px;
  padding: 0 8px 0 6px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 999px;
  /* No blur of what is behind: a site may play a preview video under the mark, and a blur over
     a video takes it off the browser's own video path (its colours shift). */
  background: rgba(22, 23, 26, 0.84);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.32);
  color: #fff;
  font: 600 11.5px/1 system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  letter-spacing: 0.01em;
  white-space: nowrap;
}
.b.small {
  height: 18px;
  padding: 0 6px 0 5px;
  gap: 4px;
  font-size: 10.5px;
}
.b.dot-only {
  width: 16px;
  height: 16px;
  padding: 0;
  justify-content: center;
}
.dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
}
.t {
  overflow: hidden;
  text-overflow: ellipsis;
}
`;

export interface CoverBadgeLook {
  /** The category's name in the user's language. */
  text: string;
  /** A shorter word for the same, for a cover that is too narrow for the name. */
  short?: string | null;
  /** What a screen reader says, and what shows when the cover is too small for the name. */
  title: string;
  color: string;
  /** Width of the cover in pixels: a small cover gets a small mark, a narrow one the short
   *  word, a tiny one only the dot. */
  coverWidth: number;
  /** The corner of the cover that the site itself leaves free. */
  corner: CoverCorner;
}

export type CoverCorner = 'top-left' | 'bottom-left';

export type CoverBadgeSize = 'dot' | 'short' | 'small' | 'full';

/**
 * How much of the mark a cover of this width can carry. A site writes things of its own on a
 * cover (the length of the video, in the bottom right corner): on a narrow one, such as the 100
 * pixels of a line in YouTube's playlist panel, the full name would reach into that, so the
 * short word is used there; where there is none, the name stays.
 */
export function coverBadgeSize(coverWidth: number, hasShort: boolean): CoverBadgeSize {
  if (coverWidth < 96) return 'dot';
  if (coverWidth < 130 && hasShort) return 'short';
  return coverWidth < 170 ? 'small' : 'full';
}

/** What `updateCoverBadge` compares to see whether anything has to be redrawn. */
function lookKey(look: CoverBadgeLook): string {
  const size = coverBadgeSize(look.coverWidth, !!look.short);
  return `${look.text}|${look.short ?? ''}|${look.color}|${size}|${look.corner}`;
}

/** Makes the mark. It does not react to the pointer: the cover under it stays what is clicked. */
export function createCoverBadge(doc: Document, look: CoverBadgeLook): HTMLElement {
  const host = own(doc.createElement(COVER_BADGE_TAG));
  // (On the element itself and marked important: no rule of the page may move or hide it.)
  host.style.cssText =
    'all:initial!important;position:absolute!important;left:6px!important;' +
    `${look.corner === 'bottom-left' ? 'bottom' : 'top'}:6px!important;` +
    'z-index:3!important;display:block!important;max-width:calc(100% - 12px)!important;' +
    'line-height:0!important;pointer-events:none!important;';
  const shadow = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = BADGE_CSS;
  const pill = doc.createElement('span');
  pill.className = 'b';
  const dot = doc.createElement('span');
  dot.className = 'dot';
  const text = doc.createElement('span');
  text.className = 't';
  pill.append(dot, text);
  shadow.append(style, pill);
  updateCoverBadge(host, look);
  return host;
}

export function updateCoverBadge(host: HTMLElement, look: CoverBadgeLook): void {
  const key = lookKey(look);
  if (host.dataset.bsbLook === key) return;
  host.dataset.bsbLook = key;
  const pill = host.shadowRoot?.querySelector<HTMLElement>('.b');
  const dot = pill?.querySelector<HTMLElement>('.dot');
  const text = pill?.querySelector<HTMLElement>('.t');
  if (!pill || !dot || !text) return;
  const size = coverBadgeSize(look.coverWidth, !!look.short);
  const dotOnly = size === 'dot';
  pill.className = `b${dotOnly ? ' dot-only' : size === 'full' ? '' : ' small'}`;
  dot.style.background = look.color;
  text.textContent = dotOnly ? '' : size === 'short' ? (look.short ?? look.text) : look.text;
  text.style.display = dotOnly ? 'none' : '';
  host.setAttribute('role', 'img');
  host.setAttribute('aria-label', look.title);
}
