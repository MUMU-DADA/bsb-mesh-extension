import type { CategoryBehavior, SegmentCategory, SkipSegment } from './types';

export interface PlaybackDecision {
  kind: 'skip' | 'mute' | 'none';
  segment?: SkipSegment;
  targetTime?: number;
}

export interface PlaybackTickResult {
  /** If defined, controller should seek video.currentTime to this timestamp. */
  seekTo?: number;
  /** Newly auto-skipped segment (show Undo toast + record stats). */
  autoSkipped?: SkipSegment;
  /** Segment currently prompting the user for manual skip. */
  manualPrompt: SkipSegment | null;
  /** Active mute segment currently muting the player. */
  activeMute: SkipSegment | null;
  /** If defined, controller should set video.muted to this value. */
  desiredMuted?: boolean;
  /** Active chapter at current playback timestamp. */
  activeChapter: SkipSegment | null;
}

/**
 * Pure helper kept for lightweight one-shot evaluation.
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

/**
 * Stateful, DOM-free playback state machine shared across every SiteAdapter.
 *
 * Handles:
 * - Auto-skip with duplicate-skip guard and end-of-segment hysteresis
 * - Manual skip prompts & dismissal
 * - Undo / unskip (jumps back to segment start and suppresses auto-skip until rewound)
 * - Auto-mute with restoration of the user's pre-segment mute state
 * - Highlight (POI), chapter lookup, and full-video / AIGC label extraction
 */
export class PlaybackEngine {
  private segments: SkipSegment[] = [];
  private behaviors: Readonly<Partial<Record<SegmentCategory, CategoryBehavior>>> = {};
  private readonly skippedUuids = new Set<string>();
  private readonly unskippedUuids = new Set<string>();
  private readonly dismissedPromptUuids = new Set<string>();
  private readonly manuallyUnmutedUuids = new Set<string>();

  private activeMutedUuid: string | null = null;
  private preMuteUserState: boolean | null = null;
  private lastAutoSkipped: SkipSegment | null = null;
  private lastTickTime = 0;

  setSegments(
    segments: readonly SkipSegment[],
    behaviors: Readonly<Partial<Record<SegmentCategory, CategoryBehavior>>>,
  ): void {
    this.segments = [...segments].sort((a, b) => a.segment[0] - b.segment[0]);
    this.behaviors = behaviors;
    this.resetPlaybackState();
  }

  updateBehaviors(behaviors: Readonly<Partial<Record<SegmentCategory, CategoryBehavior>>>): void {
    this.behaviors = behaviors;
  }

  resetPlaybackState(): void {
    this.skippedUuids.clear();
    this.unskippedUuids.clear();
    this.dismissedPromptUuids.clear();
    this.manuallyUnmutedUuids.clear();
    this.activeMutedUuid = null;
    this.preMuteUserState = null;
    this.lastAutoSkipped = null;
    this.lastTickTime = 0;
  }

  getAllSegments(): readonly SkipSegment[] {
    return this.segments;
  }

  getVisibleSegments(): SkipSegment[] {
    return this.segments.filter((seg) => (this.behaviors[seg.category] ?? 'show_only') !== 'ignore');
  }

  getFullVideoLabels(): SkipSegment[] {
    return this.segments.filter(
      (seg) =>
        seg.actionType === 'full' && (this.behaviors[seg.category] ?? 'show_only') !== 'ignore',
    );
  }

  getPrimaryPoi(): SkipSegment | null {
    const pois = this.segments.filter(
      (seg) =>
        seg.actionType === 'poi' && (this.behaviors[seg.category] ?? 'show_only') !== 'ignore',
    );
    if (pois.length === 0) return null;
    return pois.sort((a, b) => b.votes - a.votes)[0] ?? null;
  }

  getChapters(): SkipSegment[] {
    return this.segments
      .filter(
        (seg) =>
          seg.actionType === 'chapter' &&
          (this.behaviors[seg.category] ?? 'show_only') !== 'ignore',
      )
      .sort((a, b) => a.segment[0] - b.segment[0]);
  }

  getLastAutoSkipped(): SkipSegment | null {
    return this.lastAutoSkipped;
  }

  /**
   * Re-arms segments when the user rewinds clearly before a segment's start.
   */
  onSeek(newTime: number): void {
    for (const seg of this.segments) {
      if (newTime < seg.segment[0] - 1.5) {
        this.skippedUuids.delete(seg.UUID);
        this.unskippedUuids.delete(seg.UUID);
        this.dismissedPromptUuids.delete(seg.UUID);
        this.manuallyUnmutedUuids.delete(seg.UUID);
      }
    }
    this.lastTickTime = newTime;
  }

  /**
   * Undoes the skip of a segment: suppresses future auto-skip for this pass
   * and returns the segment start time to seek back to.
   */
  undoSkip(uuid: string): number | null {
    const seg = this.segments.find((s) => s.UUID === uuid);
    if (!seg) return null;
    this.unskippedUuids.add(uuid);
    this.skippedUuids.delete(uuid);
    if (this.lastAutoSkipped?.UUID === uuid) {
      this.lastAutoSkipped = null;
    }
    return seg.segment[0];
  }

  /**
   * Executes a manual skip for a segment and marks it skipped.
   */
  triggerManualSkip(uuid: string): { targetTime: number; segment: SkipSegment } | null {
    const seg = this.segments.find((s) => s.UUID === uuid);
    if (!seg) return null;
    this.skippedUuids.add(uuid);
    this.unskippedUuids.delete(uuid);
    this.dismissedPromptUuids.add(uuid);
    this.lastAutoSkipped = seg;
    return { targetTime: seg.segment[1], segment: seg };
  }

  dismissManualPrompt(uuid: string): void {
    this.dismissedPromptUuids.add(uuid);
  }

  overrideUnmute(): boolean {
    if (this.activeMutedUuid) {
      this.manuallyUnmutedUuids.add(this.activeMutedUuid);
      this.activeMutedUuid = null;
      this.preMuteUserState = null;
      return true;
    }
    return false;
  }

  tick(
    currentTime: number,
    options: { isAdPlaying: boolean; currentlyMuted: boolean; videoDuration: number },
  ): PlaybackTickResult {
    // Detect backward seek even if caller did not fire explicit onSeek.
    if (currentTime < this.lastTickTime - 2.0) {
      this.onSeek(currentTime);
    }
    this.lastTickTime = currentTime;

    if (options.isAdPlaying || !Number.isFinite(currentTime)) {
      return {
        manualPrompt: null,
        activeMute: null,
        activeChapter: null,
      };
    }

    const activeChapter = this.findActiveChapter(currentTime);

    // 1. Evaluate auto-skip segments first (skip takes precedence over mute/prompts).
    for (const seg of this.segments) {
      if (seg.actionType !== 'skip') continue;
      const behavior = this.behaviors[seg.category] ?? 'show_only';
      if (behavior !== 'auto_skip') continue;
      if (this.skippedUuids.has(seg.UUID) || this.unskippedUuids.has(seg.UUID)) continue;

      const [start, end] = seg.segment;
      if (currentTime >= start && currentTime < end - 0.15) {
        // Chain adjacent/overlapping auto-skip segments to avoid double jumps.
        const chainedEnd = this.resolveChainedSkipEnd(end);
        const safeTarget =
          options.videoDuration > 0
            ? Math.min(chainedEnd, Math.max(0, options.videoDuration - 0.05))
            : chainedEnd;
        this.skippedUuids.add(seg.UUID);
        this.lastAutoSkipped = seg;
        return {
          seekTo: safeTarget,
          autoSkipped: seg,
          manualPrompt: null,
          activeMute: null,
          activeChapter,
        };
      }
    }

    // 2. Evaluate mute segments (either server actionType === 'mute' or user behavior === 'mute').
    let matchedMute: SkipSegment | null = null;
    for (const seg of this.segments) {
      if (seg.actionType !== 'mute' && seg.actionType !== 'skip') continue;
      const behavior = this.behaviors[seg.category] ?? 'show_only';
      if (behavior === 'ignore' || behavior === 'show_only') continue;
      const shouldMute = seg.actionType === 'mute' || behavior === 'mute';
      if (!shouldMute) continue;
      if (this.manuallyUnmutedUuids.has(seg.UUID)) continue;

      const [start, end] = seg.segment;
      if (currentTime >= start && currentTime < end - 0.05) {
        matchedMute = seg;
        break;
      }
    }

    let desiredMuted: boolean | undefined;
    if (matchedMute) {
      if (this.activeMutedUuid !== matchedMute.UUID) {
        if (this.activeMutedUuid === null) {
          this.preMuteUserState = options.currentlyMuted;
        }
        this.activeMutedUuid = matchedMute.UUID;
      }
      if (!options.currentlyMuted) {
        desiredMuted = true;
      }
    } else if (this.activeMutedUuid !== null) {
      // Leaving muted segment: restore previous user mute state.
      const restoreTo = this.preMuteUserState ?? false;
      this.activeMutedUuid = null;
      this.preMuteUserState = null;
      if (options.currentlyMuted !== restoreTo) {
        desiredMuted = restoreTo;
      }
    }

    // 3. Evaluate manual skip prompt segments.
    let manualPrompt: SkipSegment | null = null;
    for (const seg of this.segments) {
      if (seg.actionType !== 'skip') continue;
      const behavior = this.behaviors[seg.category] ?? 'show_only';
      if (behavior !== 'manual_skip') continue;
      if (this.dismissedPromptUuids.has(seg.UUID) || this.skippedUuids.has(seg.UUID)) continue;

      const [start, end] = seg.segment;
      if (currentTime >= start && currentTime < end - 0.2) {
        manualPrompt = seg;
        break;
      }
    }

    return {
      manualPrompt,
      activeMute: matchedMute,
      desiredMuted,
      activeChapter,
    };
  }

  private resolveChainedSkipEnd(initialEnd: number): number {
    let target = initialEnd;
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const seg of this.segments) {
        if (seg.actionType !== 'skip') continue;
        if ((this.behaviors[seg.category] ?? 'show_only') !== 'auto_skip') continue;
        if (this.unskippedUuids.has(seg.UUID)) continue;
        const [s, e] = seg.segment;
        if (s <= target + 0.35 && e > target) {
          target = e;
          this.skippedUuids.add(seg.UUID);
          expanded = true;
        }
      }
    }
    return target;
  }

  private findActiveChapter(currentTime: number): SkipSegment | null {
    for (const ch of this.getChapters()) {
      if (currentTime >= ch.segment[0] && currentTime < ch.segment[1]) {
        return ch;
      }
    }
    return null;
  }
}
