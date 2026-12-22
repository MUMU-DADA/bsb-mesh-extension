/**
 * A made-up video that shows what the settings do: twenty minutes about a bowl of noodles, with one
 * segment of every kind that has a place on the progress bar. The settings page plays it; no real
 * video and no node is involved.
 */
import { getAllowedBehaviorsForCategory, getCategoryMeta } from '../core/categories';
import type { BuiltinCategory, CategoryBehavior } from '../core/types';
import type { ExtensionSettings } from '../storage/schema';

export interface SampleSegment {
  category: BuiltinCategory;
  start: number;
  end: number;
}

export const SAMPLE_LENGTH = 1200;

export const SAMPLE_SEGMENTS: readonly SampleSegment[] = [
  { category: 'intro', start: 0, end: 18 },
  { category: 'hook', start: 48, end: 80 },
  { category: 'preview', start: 112, end: 148 },
  { category: 'sponsor', start: 206, end: 284 },
  { category: 'interaction', start: 336, end: 354 },
  { category: 'selfpromo', start: 404, end: 446 },
  { category: 'filler', start: 506, end: 566 },
  { category: 'jumpscare', start: 620, end: 628 },
  { category: 'poi_highlight', start: 700, end: 700 },
  { category: 'music_offtopic', start: 764, end: 816 },
  { category: 'padding', start: 884, end: 904 },
  { category: 'outro', start: 1118, end: 1200 },
];

/** Where its chapters begin. */
export const SAMPLE_CHAPTERS: readonly number[] = [0, 292, 640, 960];

type Choices = Pick<ExtensionSettings, 'categoryBehaviors' | 'minSkipDurationSec'>;

/** What the user chose for a kind of segment (or its default, or the nearest thing that is allowed). */
export function behaviorOf(settings: Choices, category: BuiltinCategory): CategoryBehavior {
  const allowed = getAllowedBehaviorsForCategory(category);
  const stored =
    settings.categoryBehaviors[category] ?? getCategoryMeta(category)?.defaultBehavior ?? allowed[0]!;
  return allowed.includes(stored) ? stored : allowed[0]!;
}

/** What then happens in the player: a segment shorter than the user's limit is not skipped by itself. */
export function effectOf(settings: Choices, segment: SampleSegment): CategoryBehavior {
  const behavior = behaviorOf(settings, segment.category);
  return behavior === 'auto_skip' &&
    segment.category !== 'poi_highlight' &&
    segment.end - segment.start < settings.minSkipDurationSec
    ? 'show_only'
    : behavior;
}

export interface SampleOutcome {
  /** Seconds that are skipped by themselves. */
  skipped: number;
  /** How many segments are handled in each way (the highlight is a point, not a segment). */
  counts: Record<CategoryBehavior, number>;
}

export function outcomeOf(settings: Choices): SampleOutcome {
  const counts = { auto_skip: 0, manual_skip: 0, mute: 0, show_only: 0, ignore: 0 };
  let skipped = 0;
  for (const segment of SAMPLE_SEGMENTS) {
    if (segment.category === 'poi_highlight') continue;
    const effect = effectOf(settings, segment);
    counts[effect] += 1;
    if (effect === 'auto_skip') skipped += segment.end - segment.start;
  }
  return { skipped, counts };
}
