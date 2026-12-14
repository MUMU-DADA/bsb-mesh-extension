import { describe, expect, it } from 'vitest';
import {
  buildCanonicalSkipSegmentsPath,
  sha256Hex,
  videoIdHashPrefix,
} from '../src/core/hash';

describe('hash-prefix helpers', () => {
  it('computes known SHA-256 hex digest and 4-char prefix', async () => {
    const { hash, prefix } = await videoIdHashPrefix('BV1xx411c7mD');
    expect(hash).toBe(await sha256Hex('BV1xx411c7mD'));
    expect(hash).toHaveLength(64);
    expect(prefix).toBe(hash.slice(0, 4));
  });

  it('canonicalizes category and actionType ordering for edge cache hits', () => {
    const a = buildCanonicalSkipSegmentsPath('ABCD', {
      service: 'Bilibili',
      categories: ['sponsor', 'intro', 'sponsor'],
      actionTypes: ['mute', 'skip'],
      cid: '123456',
    });
    const b = buildCanonicalSkipSegmentsPath('abcd', {
      service: 'Bilibili',
      categories: ['intro', 'sponsor'],
      actionTypes: ['skip', 'mute'],
      cid: '123456',
    });
    expect(a).toBe(b);
    expect(a).toBe(
      '/api/skipSegments/abcd?category=intro&category=sponsor&actionType=mute&actionType=skip&service=Bilibili&cid=123456',
    );
  });
});
