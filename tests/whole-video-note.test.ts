import { describe, expect, it } from 'vitest';
import { playerFillsWindow } from '../src/ui/whole-video-note';

describe('where the label for the whole video goes', () => {
  it('stays next to the player in the ordinary page, and in the wide ("theatre") mode', () => {
    expect(playerFillsWindow({ width: 1130, height: 636 }, 1920, 969)).toBe(false);
    // As wide as the window, but the title and the rest are still below it.
    expect(playerFillsWindow({ width: 1920, height: 820 }, 1920, 969)).toBe(false);
  });

  it('goes into the picture when the player fills the window (full screen, full page)', () => {
    expect(playerFillsWindow({ width: 1920, height: 1080 }, 1920, 1080)).toBe(true);
    // A pixel short for rounding: the same thing.
    expect(playerFillsWindow({ width: 1919.4, height: 968.5 }, 1920, 969)).toBe(true);
  });
});
