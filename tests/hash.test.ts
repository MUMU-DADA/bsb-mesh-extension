import { describe, expect, it } from 'vitest';
import {
  buildCanonicalSkipSegmentsPath,
  filterSegmentsByCid,
  generateUserId,
  sha256Hex,
  videoIdHashPrefix,
} from '../src/core/hash';
import type { SkipSegment } from '../src/core/types';

describe('hash-prefix & cid helpers', () => {
  it('computes known SHA-256 hex digest and 4-char prefix', async () => {
    const { hash, prefix } = await videoIdHashPrefix('BV1xx411c7mD');
    expect(hash).toBe(await sha256Hex('BV1xx411c7mD'));
    expect(hash).toHaveLength(64);
    expect(prefix).toBe(hash.slice(0, 4));
  });

  it('canonicalizes category and actionType ordering without cid for edge cache hits', () => {
    const a = buildCanonicalSkipSegmentsPath('ABCD', {
      service: 'Bilibili',
      categories: ['sponsor', 'intro', 'sponsor'],
      actionTypes: ['mute', 'skip'],
    });
    const b = buildCanonicalSkipSegmentsPath('abcd', {
      service: 'Bilibili',
      categories: ['intro', 'sponsor'],
      actionTypes: ['skip', 'mute'],
    });
    expect(a).toBe(b);
    expect(a).toBe(
      '/api/skipSegments/abcd?category=intro&category=sponsor&actionType=mute&actionType=skip&service=Bilibili',
    );
  });

  it('filters multi-part Bilibili segments by cid while keeping global/full labels', () => {
    const segs: SkipSegment[] = [
      { UUID: 'p1', segment: [10, 20], category: 'sponsor', actionType: 'skip', locked: 0, votes: 2, videoDuration: 100, cid: '111' },
      { UUID: 'p2', segment: [30, 40], category: 'sponsor', actionType: 'skip', locked: 0, votes: 2, videoDuration: 100, cid: '222' },
      { UUID: 'legacy', segment: [5, 8], category: 'intro', actionType: 'skip', locked: 0, votes: 1, videoDuration: 100, cid: '' },
      { UUID: 'full', segment: [0, 0], category: 'aigc_voiceover', actionType: 'full', locked: 0, votes: 3, videoDuration: 100, cid: '999' },
    ];

    expect(filterSegmentsByCid(segs, '111', true).map((s) => s.UUID)).toEqual([
      'p1',
      'legacy',
      'full',
    ]);
    expect(filterSegmentsByCid(segs, '111', false).map((s) => s.UUID)).toEqual([
      'p1',
      'p2',
      'legacy',
      'full',
    ]);
  });

  it('generates valid 36-char alphanumeric user IDs', () => {
    const id = generateUserId();
    expect(id).toMatch(/^[A-Za-z0-9]{36}$/);
  });
});
