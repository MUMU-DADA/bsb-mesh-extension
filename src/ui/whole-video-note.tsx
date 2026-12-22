/**
 * "The whole video is …", outside the picture.
 *
 * A label for the whole video used to sit in the top left corner of the picture until the user
 * closed it. Where the site shows a line about the video next to the player (its title, its
 * counts), the label goes there instead, in the colours of the page; inside the picture it is
 * shown only where that line cannot be seen (full screen), and then steps aside by itself
 * (`PlayerOverlay`).
 *
 * It lives in a shadow root of its own, so the page's styles do not reach in and ours do not
 * leak out; the text colour and the font are the page's (they are inherited through the host).
 */
import { render } from 'preact';
import { getCategoryColor } from '../core/categories';
import { CAN_CONTRIBUTE } from '../core/edition';
import type { SegmentCategory, SkipSegment } from '../core/types';
import { getCategoryLabel, getMessages } from '../i18n';
import type { NotePlace } from '../sites/adapter';
import type { LocaleSetting } from '../storage/schema';
import { isMine, mineOrGone, own } from './own';
import { VoteButtons } from './player/parts';

export const WHOLE_NOTE_HOST_ID = 'bsb-mesh-whole-note';

/** Colours that work on a light page and on a dark one: everything follows the text colour. */
const WHOLE_NOTE_CSS = `
:host {
  --good: #1f9d4a;
  --bad: #d9463f;
}
.row {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font: inherit;
  color: inherit;
  line-height: 1;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 22px;
  padding: 0 2px 0 8px;
  border: 1px solid rgba(128, 128, 128, 0.38);
  border-radius: 999px;
  font-size: 12px;
  white-space: nowrap;
}
.chip.bare {
  padding-right: 8px;
}
.dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.sep {
  flex: none;
  width: 1px;
  height: 12px;
  background: rgba(128, 128, 128, 0.38);
}
.ib {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-width: 22px;
  height: 20px;
  padding: 0 4px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: inherit;
  opacity: 0.75;
  font: inherit;
  font-size: 11px;
  cursor: pointer;
}
.ib:hover {
  opacity: 1;
  background: rgba(128, 128, 128, 0.18);
}
.ib:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 1px;
}
.ib.up {
  opacity: 1;
  color: var(--good);
}
.ib.down {
  opacity: 1;
  color: var(--bad);
}
.ico {
  width: 13px;
  height: 13px;
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.num {
  font-variant-numeric: tabular-nums;
}
`;

export interface WholeVideoNoteProps {
  locale: LocaleSetting;
  labels: readonly SkipSegment[];
  userVotes: Readonly<Record<string, 'up' | 'down'>>;
  categoryColors: Readonly<Partial<Record<SegmentCategory, string>>>;
  onVote: (uuid: string, vote: 'up' | 'down') => void;
}

function WholeVideoNote(props: WholeVideoNoteProps) {
  const t = getMessages(props.locale);
  return (
    <span class="row">
      {props.labels.map((whole) => (
        <span
          class={`chip${CAN_CONTRIBUTE ? '' : ' bare'}`}
          key={whole.UUID}
          data-category={whole.category}
        >
          <span class="dot" style={{ background: getCategoryColor(whole.category, props.categoryColors) }} />
          <span>{t.player.wholeVideo(getCategoryLabel(props.locale, whole.category))}</span>
          {CAN_CONTRIBUTE && (
            <>
              <span class="sep" />
              <VoteButtons
                t={t}
                own={props.userVotes[whole.UUID]}
                votes={whole.votes}
                onVote={(kind) => props.onVote(whole.UUID, kind)}
              />
            </>
          )}
        </span>
      ))}
    </span>
  );
}

/**
 * Puts the note where the adapter found room for it, or brings the one that is there up to date.
 * Returns `false` when it could not be placed (the caller then shows the label in the picture).
 */
export function showWholeVideoNote(place: NotePlace, props: WholeVideoNoteProps): boolean {
  let host = mineOrGone(place.parent.querySelector<HTMLElement>(`#${WHOLE_NOTE_HOST_ID}`));
  if (!host) {
    // (One note per page: a player that was rebuilt elsewhere takes its note along. And none
    // that an earlier copy of the script left behind.)
    place.parent.ownerDocument.getElementById(WHOLE_NOTE_HOST_ID)?.remove();
    host = own(place.parent.ownerDocument.createElement('span'));
    host.id = WHOLE_NOTE_HOST_ID;
    host.style.cssText =
      place.as === 'item'
        ? // Last in the row for the page's own scripts, first for the eye.
          'display:inline-flex;align-items:center;flex:none;order:-1;margin-right:12px;'
        : 'display:flex;align-items:center;margin:0 0 6px;';
    const shadow = host.attachShadow({ mode: 'open' });
    const style = host.ownerDocument.createElement('style');
    style.textContent = WHOLE_NOTE_CSS;
    shadow.appendChild(style);
    const mount = host.ownerDocument.createElement('span');
    mount.setAttribute('data-bsb-mesh-root', 'true');
    shadow.appendChild(mount);
    if (place.as === 'item') {
      place.parent.appendChild(host);
    } else {
      place.parent.insertBefore(host, place.parent.firstChild);
    }
  }
  const mount = host.shadowRoot?.querySelector<HTMLElement>('[data-bsb-mesh-root]');
  if (!mount) return false;
  render(<WholeVideoNote {...props} />, mount);
  return true;
}

/** Is the note of this copy of the script in the page? */
export function hasWholeVideoNote(doc: Document): boolean {
  return isMine(doc.getElementById(WHOLE_NOTE_HOST_ID));
}

export function clearWholeVideoNote(doc: Document): void {
  const host = doc.getElementById(WHOLE_NOTE_HOST_ID);
  if (!host || !isMine(host)) return;
  const mount = host.shadowRoot?.querySelector<HTMLElement>('[data-bsb-mesh-root]');
  if (mount) render(null, mount);
  host.remove();
}

/**
 * Does the player fill the window (full screen, or the site's own "full page" mode)? Then the
 * line next to the player cannot be seen, and the label belongs into the picture.
 */
export function playerFillsWindow(
  player: { width: number; height: number },
  windowWidth: number,
  windowHeight: number,
): boolean {
  return player.width >= windowWidth - 2 && player.height >= windowHeight - 2;
}
