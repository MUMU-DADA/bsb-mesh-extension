import { describe, expect, it } from 'vitest';
import {
  formatFrameDurationMs,
  FrameRateDetector,
  snapVideoFps,
  stepByFrames,
} from '../src/core/frame-timing';

describe('frame timing & single-frame stepping', () => {
  it('snaps standard integer and NTSC frame rates accurately', () => {
    expect(snapVideoFps(30.01)).toBe(30);
    expect(snapVideoFps(29.97002997)).toBe(29.97);
    expect(snapVideoFps(23.97602397)).toBe(23.976);
    expect(snapVideoFps(24.02)).toBe(24);
    expect(snapVideoFps(25.0)).toBe(25);
    expect(snapVideoFps(59.94005994)).toBe(59.94);
    expect(snapVideoFps(60.05)).toBe(60);
    expect(snapVideoFps(120.2)).toBe(120);
    expect(snapVideoFps(15.04)).toBe(15);
    expect(formatFrameDurationMs(30)).toBe('33.3ms');
    expect(formatFrameDurationMs(60)).toBe('16.7ms');
  });

  it('steps single frames without cumulative millisecond drift on standard frame grids', () => {
    // 3 consecutive +1f steps at 30fps from 74.000s -> 74.033 -> 74.067 -> 74.100 (zero drift)
    const s1 = stepByFrames(74.0, 1, 30, 300);
    expect(s1.displayTimeSec).toBe(74.033);
    expect(s1.seekTimeSec).toBeGreaterThan(74 + 1 / 30);

    const s2 = stepByFrames(s1.displayTimeSec, 1, 30, 300);
    expect(s2.displayTimeSec).toBe(74.067);

    const s3 = stepByFrames(s2.displayTimeSec, 1, 30, 300);
    expect(s3.displayTimeSec).toBe(74.1);

    // Step backward 3 times returns cleanly to 74.000
    const b1 = stepByFrames(s3.displayTimeSec, -1, 30, 300);
    const b2 = stepByFrames(b1.displayTimeSec, -1, 30, 300);
    const b3 = stepByFrames(b2.displayTimeSec, -1, 30, 300);
    expect(b3.displayTimeSec).toBe(74);

    // 60fps 6 consecutive steps from 10.000 -> 10.100
    let t = 10;
    for (let i = 0; i < 6; i += 1) {
      t = stepByFrames(t, 1, 60, 300).displayTimeSec;
    }
    expect(t).toBe(10.1);
  });

  it('preserves arbitrary non-grid millisecond offsets and clamps bounds', () => {
    const offGrid = stepByFrames(74.015, 1, 30, 300);
    expect(offGrid.displayTimeSec).toBe(74.048);

    const atZero = stepByFrames(0.01, -1, 30, 300);
    expect(atZero.displayTimeSec).toBe(0);
    expect(atZero.seekTimeSec).toBe(0);

    const atEnd = stepByFrames(299.99, 1, 30, 300);
    expect(atEnd.displayTimeSec).toBe(300);
    expect(atEnd.seekTimeSec).toBeLessThanOrEqual(299.995);
  });

  it('detects true FPS from rVFC mediaTime even with dropped frames, seeks, and 2x speed', () => {
    const detector = new FrameRateDetector();

    // Feed 2x playback samples first -> should be ignored
    detector.observe(0, 2);
    detector.observe(0.0333, 2);
    expect(detector.getDetectedFps()).toBeNull();

    // Feed 60fps frames at 1x speed with 2 dropped frames (2x interval) and a seek jump
    const dt60 = 1 / 60;
    let mediaTime = 10.0;
    detector.observe(mediaTime, 1);
    for (let i = 1; i <= 10; i += 1) {
      if (i === 4 || i === 8) {
        mediaTime += dt60 * 2; // dropped frame
      } else {
        mediaTime += dt60;
      }
      detector.observe(mediaTime, 1);
    }
    expect(detector.getDetectedFps()).toBe(60);

    // Large seek jump shouldn't corrupt estimation
    detector.observe(120.5, 1);
    expect(detector.getDetectedFps()).toBe(60);

    // Continue until locked
    let t = 120.5;
    for (let i = 0; i < 20; i += 1) {
      t += dt60;
      detector.observe(t, 1);
    }
    expect(detector.isLocked()).toBe(true);
    expect(detector.getDetectedFps()).toBe(60);

    detector.reset();
    expect(detector.getDetectedFps()).toBeNull();
    expect(detector.isLocked()).toBe(false);
  });
});
