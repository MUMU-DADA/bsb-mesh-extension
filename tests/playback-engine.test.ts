import { describe, expect, it } from 'vitest';
import { makePreviewKey, PlaybackEngine } from '../src/core/playback-engine';
import type { SkipSegment } from '../src/core/types';

function seg(overrides: Partial<SkipSegment>): SkipSegment {
  return {
    UUID: 'seg-1',
    segment: [10, 20],
    category: 'sponsor',
    actionType: 'skip',
    locked: 0,
    votes: 1,
    videoDuration: 120,
    ...overrides,
  };
}

describe('PlaybackEngine state machine', () => {
  it('auto-skips sponsor, chains adjacent segments, supports undo, reskip, and rewind re-arming', () => {
    const engine = new PlaybackEngine();
    engine.setSegments(
      [
        seg({ UUID: 's1', segment: [10, 20], category: 'sponsor' }),
        seg({ UUID: 's2', segment: [20.2, 30], category: 'sponsor' }),
      ],
      { sponsor: 'auto_skip' },
    );

    const before = engine.tick(5, { isAdPlaying: false, currentlyMuted: false, videoDuration: 120 });
    expect(before.seekTo).toBeUndefined();

    const hit = engine.tick(10.5, { isAdPlaying: false, currentlyMuted: false, videoDuration: 120 });
    expect(hit.seekTo).toBe(30);
    expect(hit.autoSkipped?.UUID).toBe('s1');

    // Undo jumps back to 10 and suppresses auto-skip during this pass
    const undo = engine.undoSkip('s1');
    expect(undo?.targetTime).toBe(10);
    const afterUndo = engine.tick(11, {
      isAdPlaying: false,
      currentlyMuted: false,
      videoDuration: 120,
    });
    expect(afterUndo.seekTo).toBeUndefined();

    // Reskip jumps back to end of s1
    const reskipped = engine.reskip('s1');
    expect(reskipped?.targetTime).toBe(20);

    // Rewinding well before start re-arms s1
    engine.onSeek(2);
    const retriggered = engine.tick(10.2, {
      isAdPlaying: false,
      currentlyMuted: false,
      videoDuration: 120,
    });
    expect(retriggered.seekTo).toBe(30);
  });

  it('pauses completely during platform ads', () => {
    const engine = new PlaybackEngine();
    engine.setSegments([seg({ UUID: 's1', segment: [0, 15], category: 'sponsor' })], {
      sponsor: 'auto_skip',
    });

    const adTick = engine.tick(5, { isAdPlaying: true, currentlyMuted: false, videoDuration: 15 });
    expect(adTick.seekTo).toBeUndefined();
    expect(adTick.manualPrompt).toBeNull();
  });

  it('auto-mutes jumpscare segments and restores original user mute state afterwards', () => {
    const engine = new PlaybackEngine();
    engine.setSegments(
      [seg({ UUID: 'm1', segment: [40, 45], category: 'jumpscare', actionType: 'mute' })],
      { jumpscare: 'mute' },
    );

    const enter = engine.tick(41, { isAdPlaying: false, currentlyMuted: false, videoDuration: 100 });
    expect(enter.activeMute?.UUID).toBe('m1');
    expect(enter.desiredMuted).toBe(true);

    const inside = engine.tick(43, { isAdPlaying: false, currentlyMuted: true, videoDuration: 100 });
    expect(inside.activeMute?.UUID).toBe('m1');
    expect(inside.desiredMuted).toBeUndefined();

    const leave = engine.tick(46, { isAdPlaying: false, currentlyMuted: true, videoDuration: 100 });
    expect(leave.activeMute).toBeNull();
    expect(leave.desiredMuted).toBe(false);
  });

  it('keeps a closed mute note closed while the mute goes on, until the next video', () => {
    const engine = new PlaybackEngine();
    engine.setSegments(
      // (A long sponsor read over the music, marked to be muted; the user skips sponsors.)
      [seg({ UUID: 'm1', segment: [40, 400], category: 'sponsor', actionType: 'mute' })],
      { sponsor: 'auto_skip' },
    );
    const opts = { isAdPlaying: false, videoDuration: 600 };
    expect(engine.tick(41, { ...opts, currentlyMuted: false }).desiredMuted).toBe(true);
    expect(engine.isMuteNoteDismissed('m1')).toBe(false);

    engine.dismissMuteNote('m1');
    // The sound stays off: closing the note is not "unmute".
    const later = engine.tick(200, { ...opts, currentlyMuted: true });
    expect(later.activeMute?.UUID).toBe('m1');
    expect(later.desiredMuted).toBeUndefined();
    expect(engine.isMuteNoteDismissed('m1')).toBe(true);

    // Another video (or the same one opened again): its notes are new.
    engine.resetPlaybackState();
    expect(engine.isMuteNoteDismissed('m1')).toBe(false);
  });

  it('respects user who was already muted before entering a mute segment', () => {
    const engine = new PlaybackEngine();
    engine.setSegments(
      [seg({ UUID: 'm1', segment: [40, 45], category: 'jumpscare', actionType: 'mute' })],
      { jumpscare: 'mute' },
    );

    engine.tick(41, { isAdPlaying: false, currentlyMuted: true, videoDuration: 100 });
    const leave = engine.tick(46, { isAdPlaying: false, currentlyMuted: true, videoDuration: 100 });
    expect(leave.desiredMuted).toBeUndefined();
  });

  it('prompts manual skip, extracts POI highlight, chapters, and full-video labels', () => {
    const engine = new PlaybackEngine();
    engine.setSegments(
      [
        seg({ UUID: 'intro', segment: [5, 15], category: 'intro', actionType: 'skip' }),
        seg({ UUID: 'poi', segment: [50, 50], category: 'poi_highlight', actionType: 'poi', votes: 8 }),
        seg({ UUID: 'ch1', segment: [0, 60], category: 'chapter', actionType: 'chapter', description: 'Opening' }),
        seg({ UUID: 'aigc', segment: [0, 0], category: 'aigc_voiceover', actionType: 'full' }),
      ],
      {
        intro: 'manual_skip',
        poi_highlight: 'show_only',
        chapter: 'show_only',
        aigc_voiceover: 'show_only',
      },
    );

    expect(engine.getPrimaryPoi()?.UUID).toBe('poi');
    expect(engine.getFullVideoLabels().map((l) => l.UUID)).toEqual(['aigc']);

    const t1 = engine.tick(8, { isAdPlaying: false, currentlyMuted: false, videoDuration: 120 });
    expect(t1.manualPrompt?.UUID).toBe('intro');
    expect(t1.activeChapter?.description).toBe('Opening');

    const jumped = engine.triggerManualSkip('intro');
    expect(jumped?.targetTime).toBe(15);
  });

  it('computes merged net duration, hover segment hits, local hide on downvote, and preview cut', () => {
    const engine = new PlaybackEngine();
    engine.setSegments(
      [
        seg({ UUID: 's1', segment: [10, 30], category: 'sponsor' }),
        seg({ UUID: 's2', segment: [20, 40], category: 'sponsor' }), // overlaps s1 -> union [10, 40] = 30s
        seg({ UUID: 'ch', segment: [0, 100], category: 'chapter', actionType: 'chapter', description: 'Main' }),
      ],
      { sponsor: 'auto_skip', chapter: 'show_only' },
    );

    const net = engine.computeNetDuration(100);
    expect(net.autoSkippedSeconds).toBe(30);
    expect(net.netDuration).toBe(70);

    // Hover at 25s prioritizes shorter skip segments before enclosing chapter
    const hits = engine.getSegmentsAtTime(25, 100);
    expect(hits.map((h) => h.UUID)).toEqual(['s1', 's2', 'ch']);

    // Downvote hides segment locally and reverts if it was just skipped
    engine.tick(11, { isAdPlaying: false, currentlyMuted: false, videoDuration: 100 });
    const revertTo = engine.hideSegmentLocally('s1');
    expect(revertTo).toBe(10);
    expect(engine.getVisibleSegments().map((s) => s.UUID)).toEqual(['ch', 's2']);

    // Preview transition arms lead-in at start - 2s and simulates jump at start -> end
    const leadIn = engine.armPreviewTransition(50, 65, 'skip');
    expect(leadIn).toBe(48);
    expect(engine.getNextActionBoundary(48)).toBe(50);
    const beforeCut = engine.tick(49, { isAdPlaying: false, currentlyMuted: false, videoDuration: 100 });
    expect(beforeCut.seekTo).toBeUndefined();
    expect(beforeCut.previewCompleted).toBeUndefined();
    const atCut = engine.tick(50.1, { isAdPlaying: false, currentlyMuted: false, videoDuration: 100 });
    expect(atCut.seekTo).toBe(65);
    expect(atCut.previewJumped).toBe(true);
    expect(atCut.previewCompleted?.key).toBe(makePreviewKey('skip', 50, 65));
  });

  it('supports mute transition preview, completion receipt, and clean mute restoration', () => {
    const engine = new PlaybackEngine();
    const leadIn = engine.armPreviewTransition(20.5, 25.25, 'mute');
    expect(leadIn).toBe(18.5);
    expect(engine.getNextActionBoundary(18.5)).toBe(20.5);

    // Before start: still unmuted, not completed yet
    const pre = engine.tick(19.5, { isAdPlaying: false, currentlyMuted: false, videoDuration: 100 });
    expect(pre.desiredMuted).toBeUndefined();
    expect(pre.previewCompleted).toBeUndefined();

    // Entering mute range engages mute and marks preview verified immediately
    const enter = engine.tick(20.55, {
      isAdPlaying: false,
      currentlyMuted: false,
      videoDuration: 100,
    });
    expect(enter.desiredMuted).toBe(true);
    expect(enter.previewCompleted?.key).toBe(makePreviewKey('mute', 20.5, 25.25));

    // Next boundary while inside mute preview is mute end
    expect(engine.getNextActionBoundary(21.0)).toBe(25.25);

    // Passing end restores user's original unmuted state
    const exit = engine.tick(25.25, {
      isAdPlaying: false,
      currentlyMuted: true,
      videoDuration: 100,
    });
    expect(exit.desiredMuted).toBe(false);

    // Starting a preview at 0s triggers immediately and cancelling restores mute if active
    expect(engine.armPreviewTransition(0, 12.5, 'skip')).toBe(0);
    const zeroHit = engine.tick(0, { isAdPlaying: false, currentlyMuted: false, videoDuration: 100 });
    expect(zeroHit.seekTo).toBe(12.5);
    expect(zeroHit.previewCompleted?.key).toBe(makePreviewKey('skip', 0, 12.5));

    engine.armPreviewTransition(30, 40, 'mute');
    engine.tick(31, { isAdPlaying: false, currentlyMuted: false, videoDuration: 100 });
    expect(engine.clearPreviewTransition()).toBe(false);
  });

  it('computes exact upcoming lookahead boundaries and tight 40ms skip accuracy', () => {
    const engine = new PlaybackEngine();
    engine.setSegments(
      [
        seg({ UUID: 's1', segment: [10.123, 10.423], category: 'sponsor' }),
        seg({ UUID: 'm1', segment: [20.5, 25.25], category: 'jumpscare', actionType: 'mute' }),
        seg({ UUID: 'p1', segment: [40.0, 45.0], category: 'intro', actionType: 'skip' }),
      ],
      { sponsor: 'auto_skip', jumpscare: 'mute', intro: 'manual_skip' },
    );

    expect(engine.getNextActionBoundary(5.0)).toBe(10.123);

    // Even near the tail (within 60ms of end) auto-skip still triggers cleanly (40ms guard)
    const lateHit = engine.tick(10.36, {
      isAdPlaying: false,
      currentlyMuted: false,
      videoDuration: 100,
    });
    expect(lateHit.seekTo).toBe(10.423);

    // Next boundary advances to mute start
    expect(engine.getNextActionBoundary(10.423)).toBe(20.5);

    // While inside mute segment, next boundary is mute end (for frame-accurate unmute)
    engine.tick(21.0, { isAdPlaying: false, currentlyMuted: false, videoDuration: 100 });
    expect(engine.getNextActionBoundary(21.0)).toBe(25.25);

    // After mute ends, next boundary is manual prompt start
    expect(engine.getNextActionBoundary(26.0)).toBe(40.0);
    expect(engine.getNextActionBoundary(50.0)).toBeNull();
  });

  it('supports POI auto-jump, channel whitelist, minSkipDurationSec, and mute reset restoration', () => {
    const engine = new PlaybackEngine();

    // 1. POI auto-jump when poi_highlight === auto_skip, and undo jumps back to 0:00
    engine.setSegments(
      [
        seg({ UUID: 'poi1', segment: [45.5, 45.5], category: 'poi_highlight', actionType: 'poi' }),
        seg({ UUID: 'short1', segment: [60, 61.2], category: 'sponsor', actionType: 'skip' }),
        seg({ UUID: 'mute1', segment: [70, 80], category: 'jumpscare', actionType: 'mute' }),
      ],
      { poi_highlight: 'auto_skip', sponsor: 'auto_skip', jumpscare: 'mute' },
    );
    engine.updateOptions({ minSkipDurationSec: 2.0, channelWhitelisted: false });

    const autoPoi = engine.tick(1.0, {
      isAdPlaying: false,
      currentlyMuted: false,
      videoDuration: 120,
    });
    expect(autoPoi.seekTo).toBe(45.5);
    expect(autoPoi.autoSkipped?.UUID).toBe('poi1');
    expect(engine.undoSkip('poi1')?.targetTime).toBe(0);

    // 2. minSkipDurationSec filters out 1.2s sponsor (< 2.0s)
    const shortTick = engine.tick(60.2, {
      isAdPlaying: false,
      currentlyMuted: false,
      videoDuration: 120,
    });
    expect(shortTick.seekTo).toBeUndefined();
    expect(engine.computeNetDuration(120).autoSkippedSeconds).toBe(0);

    // 3. Mute segment restores original mute state if reset mid-segment (e.g. SPA video switch)
    const enteredMute = engine.tick(72.0, {
      isAdPlaying: false,
      currentlyMuted: false,
      videoDuration: 120,
    });
    expect(enteredMute.desiredMuted).toBe(true);
    const restoreOnSwitch = engine.setSegments([], { sponsor: 'auto_skip' });
    expect(restoreOnSwitch).toBe(false);

    // 4. Whitelisted channel suppresses auto-skip while keeping segments visible
    engine.setSegments([seg({ UUID: 's1', segment: [10, 25], category: 'sponsor' })], {
      sponsor: 'auto_skip',
    });
    engine.updateOptions({ channelWhitelisted: true });
    expect(engine.getVisibleSegments()).toHaveLength(1);
    expect(
      engine.tick(12, { isAdPlaying: false, currentlyMuted: false, videoDuration: 120 }).seekTo,
    ).toBeUndefined();
    expect(engine.getNextActionBoundary(5)).toBeNull();
  });
});
