import type { CategoryBehavior, SegmentCategory, SkipSegment } from './types';

export interface PlaybackDecision {
  kind: 'skip' | 'mute' | 'none';
  segment?: SkipSegment;
  targetTime?: number;
}

/**
 * Pure, site-agnostic decision helper evaluated against current video time.
 * Full playback state machine (hysteresis, undo tracking, POI jumps, chapters)
 * will build on top of this module in Milestone 1.
 */
export function evaluatePlaybackAtTime(
  currentTime: number,
  segments: readonly SkipSegment[],
  behaviors: Readonly<Partial<Record<SegmentCategory, CategoryBehavior>>>,
  skippedUuids: ReadonlySet<string>,
): PlaybackDecision {
  for (const segment of segments) {
    if (segment.actionType !== 'skip' && segment.actionType !== 'mute') {
      continue;
    }
    const [start, end] = segment.segment;
    if (currentTime < start || currentTime >= end - 0.15) {
      continue;
    }
    const behavior = behaviors[segment.category] ?? 'show_only';
    if (behavior === 'ignore' || behavior === 'show_only') {
      continue;
    }
    if (segment.actionType === 'mute' || behavior === 'mute') {
      return { kind: 'mute', segment };
    }
    if (behavior === 'auto_skip' && !skippedUuids.has(segment.UUID)) {
      return { kind: 'skip', segment, targetTime: end };
    }
  }
  return { kind: 'none' };
}
