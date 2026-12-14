export const DEFAULT_VIDEO_FPS = 30;

/**
 * Common video frame rates found on Bilibili, YouTube, and broadcast media.
 * NTSC drop-frame rates are paired with their integer counterparts for exact snapping.
 */
const NTSC_FPS_CANDIDATES = [
  { exact: 24000 / 1001, label: 23.976 },
  { exact: 30000 / 1001, label: 29.97 },
  { exact: 60000 / 1001, label: 59.94 },
] as const;

const INTEGER_FPS_CANDIDATES = [24, 25, 30, 50, 60, 120] as const;

/** Quick-select presets shown in the editor FPS override menu. */
export const MANUAL_FPS_PRESETS = [24, 25, 30, 50, 60, 120] as const;
export type ManualFpsOption = 'auto' | (typeof MANUAL_FPS_PRESETS)[number];

export interface FrameStepResult {
  /** Clean 1ms-rounded timestamp (`MM:SS.mmm`) saved in the form & submitted to bsb-mesh. */
  displayTimeSec: number;
  /**
   * Video seek timestamp nudged slightly into the target frame so HTML5 decoders
   * always display the target frame instead of sticking on the preceding frame
   * when 1ms rounding falls slightly below the exact rational frame PTS.
   */
  seekTimeSec: number;
  /** Exact duration of one frame in seconds (`1 / fps`). */
  frameDurationSec: number;
}

/**
 * Snaps an empirically measured frame rate to a standard video FPS when close,
 * or rounds cleanly to 1 decimal place for non-standard sources (e.g. 15fps screencasts).
 */
export function snapVideoFps(rawFps: number): number {
  if (!Number.isFinite(rawFps) || rawFps < 10 || rawFps > 240) {
    return DEFAULT_VIDEO_FPS;
  }

  for (const ntsc of NTSC_FPS_CANDIDATES) {
    const intCounterpart = Math.round(ntsc.exact);
    const distNtsc = Math.abs(rawFps - ntsc.exact) / ntsc.exact;
    const distInt = Math.abs(rawFps - intCounterpart) / intCounterpart;
    // Distinguish 23.976 / 29.97 / 59.94 from integer rates when mediaTime is clearly NTSC.
    if (distNtsc <= 0.0007 && distNtsc < distInt) {
      return ntsc.label;
    }
  }

  let closestInt: number | null = null;
  let closestRelErr = Infinity;
  for (const candidate of INTEGER_FPS_CANDIDATES) {
    const relErr = Math.abs(rawFps - candidate) / candidate;
    if (relErr < closestRelErr) {
      closestRelErr = relErr;
      closestInt = candidate;
    }
  }
  if (closestInt !== null && closestRelErr <= 0.04) {
    return closestInt;
  }

  return Math.round(rawFps * 10) / 10;
}

/**
 * Computes the exact timestamp for stepping forward or backward by `deltaFrames`
 * without cumulative millisecond rounding drift on consecutive frame clicks.
 */
export function stepByFrames(
  currentSec: number,
  deltaFrames: number,
  fps: number,
  maxDurationSec: number,
): FrameStepResult {
  const safeFps = Number.isFinite(fps) && fps >= 10 && fps <= 240 ? fps : DEFAULT_VIDEO_FPS;
  const frameDurationSec = 1 / safeFps;
  const safeCurrent = Number.isFinite(currentSec) && currentSec > 0 ? currentSec : 0;

  let nextExact: number;
  const nearestFrameIdx = Math.round(safeCurrent * safeFps);
  const nearestFrameSec = nearestFrameIdx / safeFps;

  // If already aligned within 1ms of a frame boundary, step on the exact rational frame grid
  // so 3 clicks at 30fps advance cleanly: .000 -> .033 -> .067 -> .100 (zero drift).
  if (Math.abs(safeCurrent - nearestFrameSec) <= 0.0011) {
    nextExact = (nearestFrameIdx + deltaFrames) / safeFps;
  } else {
    nextExact = safeCurrent + deltaFrames * frameDurationSec;
  }

  const maxClamp = Number.isFinite(maxDurationSec) && maxDurationSec > 0 ? maxDurationSec : Infinity;
  const clampedExact = Math.max(0, Math.min(maxClamp, nextExact));
  const displayTimeSec = Math.round(clampedExact * 1000) / 1000;

  // Land slightly inside the target frame (<= 2ms or 10% of frame) so the video decoder
  // displays frame `k` rather than underflowing into frame `k-1`.
  const frameBias = clampedExact <= 0 ? 0 : Math.min(0.002, frameDurationSec * 0.1);
  const seekLimit =
    Number.isFinite(maxDurationSec) && maxDurationSec > 0
      ? Math.max(0, maxDurationSec - 0.005)
      : Infinity;
  const seekTimeSec = Math.max(0, Math.min(seekLimit, clampedExact + frameBias));

  return {
    displayTimeSec,
    seekTimeSec,
    frameDurationSec,
  };
}

/**
 * Formats frame duration nicely for UI chips, e.g. `33.3ms` (30fps) or `16.7ms` (60fps).
 */
export function formatFrameDurationMs(fps: number): string {
  const safeFps = Number.isFinite(fps) && fps >= 10 ? fps : DEFAULT_VIDEO_FPS;
  return `${(1000 / safeFps).toFixed(1)}ms`;
}

/**
 * Online FPS detector fed by `HTMLVideoElement.requestVideoFrameCallback` media timestamps.
 *
 * Tolerates occasional dropped frames (2x/3x deltas), seeks, pauses, and non-1x playback
 * by clustering inliers around the lower quartile of observed positive `mediaTime` intervals.
 */
export class FrameRateDetector {
  private lastMediaTime: number | null = null;
  private readonly deltas: number[] = [];
  private detectedFps: number | null = null;
  private locked = false;

  private readonly minSamples = 6;
  private readonly maxSamples = 24;

  reset(): void {
    this.lastMediaTime = null;
    this.deltas.length = 0;
    this.detectedFps = null;
    this.locked = false;
  }

  getDetectedFps(): number | null {
    return this.detectedFps;
  }

  isLocked(): boolean {
    return this.locked;
  }

  /**
   * Feeds a `requestVideoFrameCallback` sample.
   * Returns the newly estimated/refined FPS when the estimate changes, or `null` otherwise.
   */
  observe(mediaTime: number, playbackRate = 1): number | null {
    if (this.locked || !Number.isFinite(mediaTime)) {
      return null;
    }

    // Only collect intervals near 1x speed so compositor frame-skipping at 2x doesn't bias FPS.
    if (Math.abs(playbackRate - 1) > 0.08) {
      this.lastMediaTime = mediaTime;
      return null;
    }

    const prev = this.lastMediaTime;
    this.lastMediaTime = mediaTime;
    if (prev === null) {
      return null;
    }

    const dt = mediaTime - prev;
    // Ignore duplicates (dt <= 0), sub-4ms jitter (>250fps), or seeks/stalls (>120ms, <8.3fps).
    if (dt < 0.004 || dt > 0.12) {
      return null;
    }

    this.deltas.push(dt);
    if (this.deltas.length < this.minSamples) {
      return null;
    }

    const sorted = [...this.deltas].sort((a, b) => a - b);
    const p25 = sorted[Math.floor(sorted.length * 0.25)]!;
    // Keep inliers around the single-frame interval, rejecting 2x/3x dropped-frame multiples.
    const inliers = sorted.filter((d) => d >= p25 * 0.78 && d <= p25 * 1.32);
    if (inliers.length < 4) {
      return null;
    }

    const avgDt = inliers.reduce((sum, d) => sum + d, 0) / inliers.length;
    const snapped = snapVideoFps(1 / avgDt);

    if (this.deltas.length >= this.maxSamples) {
      this.locked = true;
    }

    if (snapped !== this.detectedFps) {
      this.detectedFps = snapped;
      return snapped;
    }
    return null;
  }
}
