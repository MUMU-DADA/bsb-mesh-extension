/**
 * One copy of the page script in one page (or frame): what it starts, and when it leaves.
 *
 * It leaves when the extension behind it is gone (updated, reloaded, switched off, removed: the
 * copy in an open page then runs on without its background worker, and every button it left
 * would do nothing), or when a newer copy has taken the page over. Leaving means: stop, and take
 * out of the page what this copy put there. The page is then as if the extension had never been
 * in it, until it is loaded again.
 */
import { CTRL_WRAPPER_ID } from '../ui/player-controls';
import { COVER_BADGE_TAG } from '../ui/cover-badge';
import { LIST_MARK_TAG } from '../ui/list-mark';
import { claimPage, pageIsClaimedBy, removeLeftovers } from '../ui/own';
import { MARKS_SELECTOR, NET_DURATION_ID } from '../ui/progress-overlay';
import { WHOLE_NOTE_HOST_ID } from '../ui/whole-video-note';
import type { SiteAdapter } from './adapter';
import { startCoverLabels } from './cover-labels';
import { OVERLAY_HOST_ID, startSiteSession } from './session-controller';

/** Every kind of node a copy of the page script puts into a page. */
export const OUR_NODES: readonly string[] = [
  `#${CTRL_WRAPPER_ID}`,
  `#${OVERLAY_HOST_ID}`,
  MARKS_SELECTOR,
  `#${NET_DURATION_ID}`,
  `#${WHOLE_NOTE_HOST_ID}`,
  COVER_BADGE_TAG,
  LIST_MARK_TAG,
];

/** How often a copy looks whether it is still wanted. */
const WATCH_EVERY_MS = 1_000;

/** Is the extension this copy belongs to still there? (Its ID is gone once it is not.) */
function extensionIsThere(): boolean {
  try {
    return Boolean(browser.runtime?.id);
  } catch {
    return false;
  }
}

/** What the content script's entry point hands over: a way to be told that the copy is not wanted any more. */
interface Invalidation {
  onInvalidated(cb: () => void): unknown;
}

/** Starts a copy of the page script for `adapter`'s site. Returns the function that makes it leave. */
export function runPageScript(ctx: Invalidation, adapter: SiteAdapter): () => void {
  const name = claimPage(document);
  // What an earlier copy left behind: none of it is ours, all of it is dead.
  removeLeftovers(document, OUR_NODES);

  const stopSession = startSiteSession(adapter);
  const stopCovers = startCoverLabels(adapter);
  let left = false;
  const leave = () => {
    if (left) return;
    left = true;
    window.clearInterval(watch);
    try {
      stopSession();
    } finally {
      stopCovers();
    }
  };
  const watch = window.setInterval(() => {
    if (!extensionIsThere() || !pageIsClaimedBy(document, name)) leave();
  }, WATCH_EVERY_MS);
  ctx.onInvalidated(leave);
  return leave;
}
