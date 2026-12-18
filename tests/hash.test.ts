import { describe, expect, it } from 'vitest';
import {
  filterSegmentsByCid,
  hashPrefixLengthFor,
  meshLocksPath,
  meshSegmentsPath,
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

  it('asks with the same address for everybody, and with five characters on YouTube', async () => {
    // No query: the address says nothing about a user's settings, and one cached answer serves all.
    expect(meshSegmentsPath('Bilibili', 'ABCD')).toBe('/mesh/v1/segments/Bilibili/abcd');
    expect(meshLocksPath('YouTube', 'abcde')).toBe('/mesh/v1/locks/YouTube/abcde');
    expect(meshSegmentsPath('Bilibili', 'abcd')).not.toContain('?');

    expect(hashPrefixLengthFor('Bilibili')).toBe(4);
    expect(hashPrefixLengthFor('YouTube')).toBe(5);
    expect(hashPrefixLengthFor('SomeFutureSite')).toBe(4);
    const { hash, prefix } = await videoIdHashPrefix('dQw4w9WgXcQ', hashPrefixLengthFor('YouTube'));
    expect(prefix).toBe(hash.slice(0, 5));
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
});
