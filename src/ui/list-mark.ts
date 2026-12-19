/**
 * The short mark in a line of a text-only list of videos: a dot in the category's colour and a
 * word of a few letters ("广告"), with the full wording as a tooltip. As small as it can be: it
 * must not make the line wrap, and takes as little of the title's room as possible.
 * (`sites/cover-labels.ts` decides where one goes; on covers the mark is `cover-badge.ts`.)
 */
import { own } from './own';

export const LIST_MARK_TAG = 'bsb-mesh-list-label';

const LIST_MARK_CSS = `
.m {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font: inherit;
  font-size: 11px;
  line-height: 1;
  color: inherit;
  white-space: nowrap;
}
.dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
}
.t {
  opacity: 0.78;
}
`;

export interface ListMarkLook {
  /** A few letters, or `null` for the dot alone. */
  short: string | null;
  /** The full wording, shown when the pointer rests on the mark. */
  title: string;
  color: string;
}

export function createListMark(doc: Document, look: ListMarkLook): HTMLElement {
  const host = own(doc.createElement(LIST_MARK_TAG));
  // (Takes its text colour from the line it sits in; never grows, never shrinks.)
  host.style.cssText =
    'display:inline-flex!important;align-items:center!important;flex:none!important;' +
    'margin:0 6px 0 4px!important;';
  const shadow = host.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = LIST_MARK_CSS;
  const mark = doc.createElement('span');
  mark.className = 'm';
  const dot = doc.createElement('span');
  dot.className = 'dot';
  const text = doc.createElement('span');
  text.className = 't';
  mark.append(dot, text);
  shadow.append(style, mark);
  updateListMark(host, look);
  return host;
}

export function updateListMark(host: HTMLElement, look: ListMarkLook): void {
  const key = `${look.short ?? ''}|${look.title}|${look.color}`;
  if (host.dataset.bsbLook === key) return;
  host.dataset.bsbLook = key;
  const dot = host.shadowRoot?.querySelector<HTMLElement>('.dot');
  const text = host.shadowRoot?.querySelector<HTMLElement>('.t');
  if (!dot || !text) return;
  dot.style.background = look.color;
  text.textContent = look.short ?? '';
  text.style.display = look.short ? '' : 'none';
  host.title = look.title;
  host.setAttribute('role', 'img');
  host.setAttribute('aria-label', look.title);
}
