import { describe, expect, it } from 'vitest';
import {
  allowsCategoryAction,
  formatTime,
  parseTimeInput,
  validateDraftSegment,
} from '../src/core/categories';

describe('category rules & time formatting', () => {
  it('enforces site-specific category/action matrices matching bsb-mesh/src/sites.rs', () => {
    expect(allowsCategoryAction('Bilibili', 'aigc_video', 'full')).toBe(true);
    expect(allowsCategoryAction('Bilibili', 'aigc_video', 'skip')).toBe(false);
    expect(allowsCategoryAction('YouTube', 'aigc_video', 'full')).toBe(false);
    expect(allowsCategoryAction('YouTube', 'hook', 'skip')).toBe(true);
    expect(allowsCategoryAction('Bilibili', 'hook', 'skip')).toBe(false);
    expect(allowsCategoryAction('Bilibili', 'jumpscare', 'mute')).toBe(true);
    expect(allowsCategoryAction('Bilibili', 'jumpscare', 'skip')).toBe(false);
    expect(allowsCategoryAction('Bilibili', 'poi_highlight', 'poi')).toBe(true);
  });

  it('validates draft segment shapes', () => {
    expect(
      validateDraftSegment(
        'Bilibili',
        { id: '1', start: 0, end: 0, category: 'aigc_overall', actionType: 'full', description: '' },
        120,
      ).valid,
    ).toBe(true);

    expect(
      validateDraftSegment(
        'Bilibili',
        { id: '2', start: 10, end: 20, category: 'aigc_overall', actionType: 'full', description: '' },
        120,
      ),
    ).toEqual({ valid: false, reason: 'full_must_be_zero' });

    expect(
      validateDraftSegment(
        'YouTube',
        { id: '3', start: 42, end: 42, category: 'poi_highlight', actionType: 'poi', description: '' },
        120,
      ).valid,
    ).toBe(true);

    expect(
      validateDraftSegment(
        'YouTube',
        { id: '4', start: 10, end: 20, category: 'chapter', actionType: 'chapter', description: '' },
        120,
      ),
    ).toEqual({ valid: false, reason: 'chapter_needs_title' });
  });

  it('formats and parses timestamps cleanly with 1ms precision', () => {
    expect(formatTime(72.4, true)).toBe('1:12.400');
    expect(formatTime(74.947, true)).toBe('1:14.947');
    expect(formatTime(3665.008, true)).toBe('1:01:05.008');
    expect(formatTime(3665, false)).toBe('1:01:05');
    expect(formatTime(-1, true)).toBe('0:00.000');
    expect(parseTimeInput('1:12.5')).toBe(72.5);
    expect(parseTimeInput('1:14.947')).toBe(74.947);
    expect(parseTimeInput('1:01:05.008')).toBe(3665.008);
    expect(parseTimeInput('1:01:05')).toBe(3665);
    expect(parseTimeInput('42.5')).toBe(42.5);
    expect(parseTimeInput('invalid')).toBeNull();
  });
});
