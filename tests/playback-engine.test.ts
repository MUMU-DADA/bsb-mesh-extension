import { describe, expect, it } from 'vitest';
import { PlaybackEngine } from '../src/core/playback-engine';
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
  it('auto-skips sponsor, chains adjacent segments, supports undo and rewind re-arming', () => {
    const engine = new PlaybackEngine();
    engine.setSegments(
      [
        seg({ UUID: 's1', segment: [10, 20], category: 'sponsor' }),
        seg({ UUID: 's2', segment: [20.2, 30], category: 'sponsor' }),
      ],
      { sponsor: 'auto_skip' },
    );

    // Before segment
    const before = engine.tick(5, { isAdPlaying: false, currentlyMuted: false, videoDuration: 120 });
    expect(before.seekTo).toBeUndefined();

    // Entering s1 chains right through adjacent s2
    const hit = engine.tick(10.5, { isAdPlaying: false, currentlyMuted: false, videoDuration: 120 });
    expect(hit.seekTo).toBe(30);
    expect(hit.autoSkipped?.UUID).toBe('s1');

    // Undo jumps back to 10 and suppresses auto-skip during this pass
    const undoTime = engine.undoSkip('s1');
    expect(undoTime).toBe(10);
    const afterUndo = engine.tick(11, {
      isAdPlaying: false,
      currentlyMuted: false,
      videoDuration: 120,
    });
    expect(afterUndo.seekTo).toBeUndefined();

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
});
