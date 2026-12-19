/**
 * Labels for the whole video, shown on the covers in lists of videos (home page, search,
 * recommendations): "this whole video is an advertisement", before it is opened.
 *
 * The node is asked with `GET /mesh/v1/segments/{service}/{prefix}?actionType=full`: by the first
 * characters of the hash of the video's ID, as for playing, so it does not learn which video of
 * the group is on the user's screen. For a group without any such label a node answers from a
 * small table in its memory, and the edge cache in front of it answers most of the rest.
 */
import type { CategoryBehavior, HashedVideoResult, SegmentCategory, SkipSegment } from './types';

/**
 * The labels a video carries for the whole of it, the one to show first: a locked one before the
 * others, then by votes. Each category once.
 */
export function rankWholeLabels(segments: readonly SkipSegment[]): SegmentCategory[] {
  const whole = segments
    .filter((seg) => seg.actionType === 'full')
    .sort((a, b) => (b.locked ?? 0) - (a.locked ?? 0) || (b.votes ?? 0) - (a.votes ?? 0));
  return [...new Set(whole.map((seg) => seg.category))];
}

/** What a node's answer for one group of videos says: the labels of each video that has any. */
export function wholeLabelsOf(payload: unknown): Record<string, SegmentCategory[]> {
  const out: Record<string, SegmentCategory[]> = {};
  if (!Array.isArray(payload)) return out;
  for (const entry of payload as HashedVideoResult[]) {
    if (!entry || typeof entry.videoID !== 'string' || !Array.isArray(entry.segments)) continue;
    const labels = rankWholeLabels(entry.segments);
    if (labels.length > 0) out[entry.videoID] = labels;
  }
  return out;
}

/**
 * The label to show for a video: the first one of a category the user has not switched off
 * (`ignore` in the settings), as in the player.
 */
export function labelToShow(
  ranked: readonly SegmentCategory[] | undefined,
  behaviors: Readonly<Partial<Record<SegmentCategory, CategoryBehavior>>>,
): SegmentCategory | null {
  return ranked?.find((category) => behaviors[category] !== 'ignore') ?? null;
}

/** How many videos one question from a page may name. */
export const MAX_LABEL_IDS_PER_ASK = 60;
