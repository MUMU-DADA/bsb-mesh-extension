import type { CategoryBehavior, SegmentCategory, SkipSegment } from './types';

export interface PlaybackDecision {
  kind: 'skip' | 'mute' | 'none';
  segment?: SkipSegment;
  targetTime?: number;
}

export type PreviewMode = 'skip' | 'mute';

export interface PreviewCompletedInfo {
  mode: PreviewMode;
  start: number;
  end: number;
  /** Canonical 1ms key (`mode:startMs:endMs`) identifying the verified range. */
  key: string;
}

export function makePreviewKey(mode: PreviewMode, start: number, end: number): string {
  return `${mode}:${Math.round(start * 1000)}:${Math.round(end * 1000)}`;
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
  /** True when a draft preview-skip transition just jumped from start -> end. */
  previewJumped?: boolean;
  /** Populated once a skip/mute preview actually executes its transition at `start`. */
  previewCompleted?: PreviewCompletedInfo;
  /** True if an armed preview was aborted before reaching its transition point. */
  previewCancelled?: boolean;
}

export interface NetDurationSummary {
  totalDuration: number;
  netDuration: number;
  autoSkippedSeconds: number;
}

export interface PlaybackEngineOptions {
  /** Minimum segment duration in seconds eligible for auto-skip (0 = no minimum). */
  minSkipDurationSec?: number;
  /** When true, auto-skip, auto-mute, and auto-POI-jump are suppressed for this creator. */
  channelWhitelisted?: boolean;
}

export interface PreviewRange {
  mode: PreviewMode;
  start: number;
  end: number;
  triggered: boolean;
  preMuteUserState: boolean | null;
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
    if (currentTime < start || currentTime >= end - 0.04) {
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
 * - Auto-skip with adjacent chaining, duplicate-skip guard, and end-of-segment hysteresis
 * - Manual skip prompts & dismissal
 * - Undo / unskip + instant Reskip toggle
 * - Local segment hiding on downvote (immediately reverts if just skipped)
 * - Auto-mute with restoration of the user's pre-segment mute state
 * - Draft/segment transition preview (plays 2s lead-in and simulates exact cut)
 * - Merged net duration calculation (excluding overlapping auto-skip ranges)
 * - Timeline hover lookup, POI highlights, chapters, and full-video / AIGC labels
 */
export class PlaybackEngine {
  private segments: SkipSegment[] = [];
  private behaviors: Readonly<Partial<Record<SegmentCategory, CategoryBehavior>>> = {};
  private readonly skippedUuids = new Set<string>();
  private readonly unskippedUuids = new Set<string>();
  private readonly dismissedPromptUuids = new Set<string>();
  /** Mutes whose note the user closed: the sound stays off, the note stays away. */
  private readonly dismissedMuteNoteUuids = new Set<string>();
  private readonly manuallyUnmutedUuids = new Set<string>();
  private readonly locallyHiddenUuids = new Set<string>();

  private activeMutedUuid: string | null = null;
  private preMuteUserState: boolean | null = null;
  private lastAutoSkipped: SkipSegment | null = null;
  private previewRange: PreviewRange | null = null;
  private lastTickTime = 0;
  private minSkipDurationSec = 0;
  private channelWhitelisted = false;

  setSegments(
    segments: readonly SkipSegment[],
    behaviors: Readonly<Partial<Record<SegmentCategory, CategoryBehavior>>>,
  ): boolean | null {
    this.segments = [...segments].sort((a, b) => a.segment[0] - b.segment[0]);
    this.behaviors = behaviors;
    return this.resetPlaybackState();
  }

  updateBehaviors(behaviors: Readonly<Partial<Record<SegmentCategory, CategoryBehavior>>>): void {
    this.behaviors = behaviors;
  }

  updateOptions(opts: PlaybackEngineOptions): void {
    if (opts.minSkipDurationSec !== undefined) {
      this.minSkipDurationSec =
        Number.isFinite(opts.minSkipDurationSec) && opts.minSkipDurationSec > 0
          ? opts.minSkipDurationSec
          : 0;
    }
    if (opts.channelWhitelisted !== undefined) {
      this.channelWhitelisted = Boolean(opts.channelWhitelisted);
    }
  }

  /**
   * Returns the user's pre-mute audio state if a mute segment is currently holding the player muted.
   */
  getActiveMuteRestoreState(): boolean | null {
    return this.activeMutedUuid !== null ? (this.preMuteUserState ?? false) : null;
  }

  resetPlaybackState(): boolean | null {
    const restoreMuted = this.getActiveMuteRestoreState();
    this.skippedUuids.clear();
    this.unskippedUuids.clear();
    this.dismissedPromptUuids.clear();
    this.dismissedMuteNoteUuids.clear();
    this.manuallyUnmutedUuids.clear();
    this.locallyHiddenUuids.clear();
    this.activeMutedUuid = null;
    this.preMuteUserState = null;
    this.lastAutoSkipped = null;
    this.previewRange = null;
    this.lastTickTime = 0;
    return restoreMuted;
  }

  getAllSegments(): readonly SkipSegment[] {
    return this.segments;
  }

  getVisibleSegments(): SkipSegment[] {
    return this.segments.filter(
      (seg) =>
        !this.locallyHiddenUuids.has(seg.UUID) &&
        (this.behaviors[seg.category] ?? 'show_only') !== 'ignore',
    );
  }

  isLocallyHidden(uuid: string): boolean {
    return this.locallyHiddenUuids.has(uuid);
  }

  /**
   * Locally hides a bad segment after user downvotes it (matching upstream SponsorBlock UX).
   * Returns segment start time if the segment was just skipped so caller can revert cleanly.
   */
  hideSegmentLocally(uuid: string): number | null {
    this.locallyHiddenUuids.add(uuid);
    this.dismissedPromptUuids.add(uuid);
    if (this.lastAutoSkipped?.UUID === uuid) {
      const start = this.lastAutoSkipped.segment[0];
      this.lastAutoSkipped = null;
      this.skippedUuids.delete(uuid);
      return start;
    }
    return null;
  }

  unhideSegmentLocally(uuid: string): void {
    this.locallyHiddenUuids.delete(uuid);
  }

  getFullVideoLabels(): SkipSegment[] {
    return this.getVisibleSegments().filter((seg) => seg.actionType === 'full');
  }

  getPrimaryPoi(): SkipSegment | null {
    const pois = this.getVisibleSegments().filter((seg) => seg.actionType === 'poi');
    if (pois.length === 0) return null;
    return pois.sort((a, b) => b.votes - a.votes)[0] ?? null;
  }

  getChapters(): SkipSegment[] {
    return this.getVisibleSegments()
      .filter((seg) => seg.actionType === 'chapter')
      .sort((a, b) => a.segment[0] - b.segment[0]);
  }

  getLastAutoSkipped(): SkipSegment | null {
    return this.lastAutoSkipped;
  }

  /**
   * Finds all visible timeline segments at a hovered seekbar timestamp,
   * prioritizing POI highlights, then shorter skip/mute segments, then chapters.
   */
  getSegmentsAtTime(timeSec: number, duration: number): SkipSegment[] {
    const poiTolerance = Math.max(1.2, duration * 0.008);
    const matches: SkipSegment[] = [];
    for (const seg of this.getVisibleSegments()) {
      if (seg.actionType === 'full') continue;
      if (seg.actionType === 'poi') {
        if (Math.abs(timeSec - seg.segment[0]) <= poiTolerance) {
          matches.push(seg);
        }
        continue;
      }
      if (timeSec >= seg.segment[0] && timeSec <= seg.segment[1]) {
        matches.push(seg);
      }
    }
    return matches.sort((a, b) => {
      const rank = (s: SkipSegment) =>
        s.actionType === 'poi' ? 0 : s.actionType === 'chapter' ? 2 : 1;
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      return a.segment[1] - a.segment[0] - (b.segment[1] - b.segment[0]);
    });
  }

  /**
   * Computes video net duration after subtracting the merged union of all auto-skipped segments.
   */
  computeNetDuration(videoDuration: number): NetDurationSummary {
    if (!Number.isFinite(videoDuration) || videoDuration <= 0) {
      return { totalDuration: 0, netDuration: 0, autoSkippedSeconds: 0 };
    }
    if (this.channelWhitelisted) {
      return { totalDuration: videoDuration, netDuration: videoDuration, autoSkippedSeconds: 0 };
    }
    const intervals: Array<[number, number]> = [];
    for (const seg of this.getVisibleSegments()) {
      if (seg.actionType !== 'skip') continue;
      if ((this.behaviors[seg.category] ?? 'show_only') !== 'auto_skip') continue;
      if (seg.segment[1] - seg.segment[0] < this.minSkipDurationSec) continue;
      const start = Math.max(0, Math.min(videoDuration, seg.segment[0]));
      const end = Math.max(start, Math.min(videoDuration, seg.segment[1]));
      if (end > start) {
        intervals.push([start, end]);
      }
    }
    if (intervals.length === 0) {
      return { totalDuration: videoDuration, netDuration: videoDuration, autoSkippedSeconds: 0 };
    }

    intervals.sort((a, b) => a[0] - b[0]);
    const merged: Array<[number, number]> = [intervals[0]!];
    for (let i = 1; i < intervals.length; i += 1) {
      const [s, e] = intervals[i]!;
      const last = merged[merged.length - 1]!;
      if (s <= last[1]) {
        last[1] = Math.max(last[1], e);
      } else {
        merged.push([s, e]);
      }
    }
    let skipped = 0;
    for (const [s, e] of merged) {
      skipped += e - s;
    }
    return {
      totalDuration: videoDuration,
      netDuration: Math.max(0, videoDuration - skipped),
      autoSkippedSeconds: skipped,
    };
  }

  /**
   * Starts a segment transition preview: returns the lead-in timestamp (`start - 2s`),
   * and `tick()` will perform either a simulated skip (`start -> end`) or a real mute preview.
   */
  armPreviewTransition(start: number, end: number, mode: PreviewMode = 'skip'): number {
    if (end <= start) {
      this.previewRange = null;
      return Math.max(0, start);
    }
    this.previewRange = {
      mode,
      start,
      end,
      triggered: false,
      preMuteUserState: null,
    };
    return Math.max(0, start - 2.0);
  }

  /**
   * Clears any active preview. Returns the user's pre-preview muted state if a mute preview
   * had actively muted the video so the caller can restore audio cleanly.
   */
  clearPreviewTransition(): boolean | null {
    const restore =
      this.previewRange?.mode === 'mute' && this.previewRange.triggered
        ? (this.previewRange.preMuteUserState ?? false)
        : null;
    this.previewRange = null;
    return restore;
  }

  /**
   * Returns the earliest strictly-future timestamp (`> currentTime`) where `tick()`
   * will need to perform an action (auto-skip, preview cut, mute start/end, or manual prompt).
   * Used by the session scheduler to arm playback-rate-aware millisecond lookahead timers.
   */
  getNextActionBoundary(currentTime: number): number | null {
    if (!Number.isFinite(currentTime)) return null;
    let nearest: number | null = null;
    const consider = (ts: number) => {
      if (Number.isFinite(ts) && ts > currentTime && (nearest === null || ts < nearest)) {
        nearest = ts;
      }
    };

    if (this.previewRange) {
      if (!this.previewRange.triggered) {
        consider(this.previewRange.start);
        return nearest;
      }
      if (this.previewRange.mode === 'mute') {
        consider(this.previewRange.end);
        return nearest;
      }
    }

    if (this.channelWhitelisted) {
      return null;
    }

    for (const seg of this.getVisibleSegments()) {
      if (seg.actionType !== 'skip' && seg.actionType !== 'mute') continue;
      const behavior = this.behaviors[seg.category] ?? 'show_only';
      if (behavior === 'ignore' || behavior === 'show_only') continue;

      const [start, end] = seg.segment;
      const isMute = seg.actionType === 'mute' || behavior === 'mute';

      if (seg.actionType === 'skip' && behavior === 'auto_skip') {
        if (end - start < this.minSkipDurationSec) continue;
        if (!this.skippedUuids.has(seg.UUID) && !this.unskippedUuids.has(seg.UUID)) {
          consider(start);
        }
        continue;
      }

      if (isMute) {
        if (!this.manuallyUnmutedUuids.has(seg.UUID)) {
          if (start > currentTime) {
            consider(start);
          } else if (currentTime >= start && end > currentTime) {
            // Wake up cleanly right at mute end to restore user audio state.
            consider(end);
          }
        }
        continue;
      }

      if (seg.actionType === 'skip' && behavior === 'manual_skip') {
        if (!this.dismissedPromptUuids.has(seg.UUID) && !this.skippedUuids.has(seg.UUID)) {
          consider(start);
        }
      }
    }

    return nearest;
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
  undoSkip(uuid: string): { targetTime: number; segment: SkipSegment } | null {
    const seg = this.segments.find((s) => s.UUID === uuid);
    if (!seg) return null;
    this.unskippedUuids.add(uuid);
    this.skippedUuids.delete(uuid);
    // Undoing an auto-jump to a POI highlight returns cleanly to video start (0:00).
    return { targetTime: seg.actionType === 'poi' ? 0 : seg.segment[0], segment: seg };
  }

  /**
   * Re-skips a previously undone segment (for the "Reskip" button on an unskipped toast).
   */
  reskip(uuid: string): { targetTime: number; segment: SkipSegment } | null {
    const seg = this.segments.find((s) => s.UUID === uuid);
    if (!seg) return null;
    this.unskippedUuids.delete(uuid);
    this.skippedUuids.add(uuid);
    this.lastAutoSkipped = seg;
    return {
      targetTime: seg.actionType === 'poi' ? seg.segment[0] : seg.segment[1],
      segment: seg,
    };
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

  /**
   * The user closed the note about a mute. The mute goes on (the note has its own button for the
   * sound); only the note is not shown again for this mute while the video stays.
   */
  dismissMuteNote(uuid: string): void {
    this.dismissedMuteNoteUuids.add(uuid);
  }

  isMuteNoteDismissed(uuid: string): boolean {
    return this.dismissedMuteNoteUuids.has(uuid);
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

    // 0. Handle active draft transition preview before normal segment rules.
    if (this.previewRange) {
      const pr = this.previewRange;

      if (pr.mode === 'skip') {
        if (!pr.triggered && currentTime >= pr.start && currentTime < pr.end - 0.04) {
          pr.triggered = true;
          this.previewRange = null;
          return {
            seekTo:
              options.videoDuration > 0
                ? Math.min(pr.end, Math.max(0, options.videoDuration - 0.02))
                : pr.end,
            manualPrompt: null,
            activeMute: null,
            activeChapter,
            previewJumped: true,
            previewCompleted: {
              mode: 'skip',
              start: pr.start,
              end: pr.end,
              key: makePreviewKey('skip', pr.start, pr.end),
            },
          };
        }
        if (currentTime > pr.end + 1.0 || currentTime < pr.start - 5.0) {
          this.previewRange = null;
          return {
            manualPrompt: null,
            activeMute: null,
            activeChapter,
            previewCancelled: true,
          };
        }
        return {
          manualPrompt: null,
          activeMute: null,
          activeChapter,
        };
      }

      // Mute preview: play -2s lead-in, engage mute at `start` (marking preview verified),
      // and restore original user mute state once playback passes `end` or leaves range.
      if (currentTime >= pr.start && currentTime < pr.end - 0.02) {
        if (!pr.triggered) {
          pr.preMuteUserState = options.currentlyMuted;
          pr.triggered = true;
          return {
            desiredMuted: options.currentlyMuted ? undefined : true,
            manualPrompt: null,
            activeMute: null,
            activeChapter,
            previewCompleted: {
              mode: 'mute',
              start: pr.start,
              end: pr.end,
              key: makePreviewKey('mute', pr.start, pr.end),
            },
          };
        }
        return {
          desiredMuted: options.currentlyMuted ? undefined : true,
          manualPrompt: null,
          activeMute: null,
          activeChapter,
        };
      }

      if (pr.triggered && (currentTime >= pr.end - 0.02 || currentTime < pr.start - 0.5)) {
        const restoreTo = pr.preMuteUserState ?? false;
        this.previewRange = null;
        return {
          desiredMuted: options.currentlyMuted !== restoreTo ? restoreTo : undefined,
          manualPrompt: null,
          activeMute: null,
          activeChapter,
        };
      }

      if (!pr.triggered && (currentTime > pr.end + 1.0 || currentTime < pr.start - 5.0)) {
        this.previewRange = null;
        return {
          manualPrompt: null,
          activeMute: null,
          activeChapter,
          previewCancelled: true,
        };
      }

      return {
        manualPrompt: null,
        activeMute: null,
        activeChapter,
      };
    }

    const visible = this.getVisibleSegments();

    // If the creator/channel is whitelisted, suppress auto-skip/auto-mute/auto-POI
    // while cleanly restoring any prior mute state.
    if (this.channelWhitelisted) {
      let desiredMuted: boolean | undefined;
      if (this.activeMutedUuid !== null) {
        const restoreTo = this.preMuteUserState ?? false;
        this.activeMutedUuid = null;
        this.preMuteUserState = null;
        if (options.currentlyMuted !== restoreTo) {
          desiredMuted = restoreTo;
        }
      }
      return {
        manualPrompt: null,
        activeMute: null,
        desiredMuted,
        activeChapter,
      };
    }

    // 0.5 Auto-jump to primary POI highlight when user set `poi_highlight` to `auto_skip`.
    if ((this.behaviors.poi_highlight ?? 'show_only') === 'auto_skip') {
      const poi = this.getPrimaryPoi();
      if (
        poi &&
        poi.segment[0] > 0.5 &&
        currentTime < poi.segment[0] - 0.5 &&
        !this.skippedUuids.has(poi.UUID) &&
        !this.unskippedUuids.has(poi.UUID)
      ) {
        const safeTarget =
          options.videoDuration > 0
            ? Math.min(poi.segment[0], Math.max(0, options.videoDuration - 0.02))
            : poi.segment[0];
        this.skippedUuids.add(poi.UUID);
        this.lastAutoSkipped = poi;
        return {
          seekTo: safeTarget,
          autoSkipped: poi,
          manualPrompt: null,
          activeMute: null,
          activeChapter,
        };
      }
    }

    // 1. Evaluate auto-skip segments first (skip takes precedence over mute/prompts).
    for (const seg of visible) {
      if (seg.actionType !== 'skip') continue;
      const behavior = this.behaviors[seg.category] ?? 'show_only';
      if (behavior !== 'auto_skip') continue;
      if (this.skippedUuids.has(seg.UUID) || this.unskippedUuids.has(seg.UUID)) continue;

      const [start, end] = seg.segment;
      if (end - start < this.minSkipDurationSec) continue;
      if (currentTime >= start && currentTime < end - 0.04) {
        const chainedEnd = this.resolveChainedSkipEnd(end, visible);
        const safeTarget =
          options.videoDuration > 0
            ? Math.min(chainedEnd, Math.max(0, options.videoDuration - 0.02))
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
    for (const seg of visible) {
      if (seg.actionType !== 'mute' && seg.actionType !== 'skip') continue;
      const behavior = this.behaviors[seg.category] ?? 'show_only';
      if (behavior === 'ignore' || behavior === 'show_only') continue;
      const shouldMute = seg.actionType === 'mute' || behavior === 'mute';
      if (!shouldMute) continue;
      if (this.manuallyUnmutedUuids.has(seg.UUID)) continue;

      const [start, end] = seg.segment;
      if (currentTime >= start && currentTime < end - 0.02) {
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
      const restoreTo = this.preMuteUserState ?? false;
      this.activeMutedUuid = null;
      this.preMuteUserState = null;
      if (options.currentlyMuted !== restoreTo) {
        desiredMuted = restoreTo;
      }
    }

    // 3. Evaluate manual skip prompt segments.
    let manualPrompt: SkipSegment | null = null;
    for (const seg of visible) {
      if (seg.actionType !== 'skip') continue;
      const behavior = this.behaviors[seg.category] ?? 'show_only';
      if (behavior !== 'manual_skip') continue;
      if (this.dismissedPromptUuids.has(seg.UUID) || this.skippedUuids.has(seg.UUID)) continue;

      const [start, end] = seg.segment;
      if (currentTime >= start && currentTime < end - 0.06) {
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

  private resolveChainedSkipEnd(initialEnd: number, visible: readonly SkipSegment[]): number {
    let target = initialEnd;
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const seg of visible) {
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
