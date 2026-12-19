import { describe, expect, it } from 'vitest';
import { labelToShow, rankWholeLabels, wholeLabelsOf } from '../src/core/cover-labels';
import { meshWholeLabelsPath } from '../src/core/hash';
import type { SkipSegment } from '../src/core/types';
import { createDefaultSiteRegistry } from '../src/sites';

const seg = (over: Partial<SkipSegment>): SkipSegment => ({
  UUID: 'u',
  category: 'sponsor',
  actionType: 'full',
  segment: [0, 0],
  videoDuration: 600,
  locked: 0,
  votes: 0,
  description: '',
  ...over,
});

describe('labels for whole videos on covers', () => {
  it('asks a node for the whole-video labels of a group, with one address for everybody', () => {
    expect(meshWholeLabelsPath('Bilibili', '9A87')).toBe(
      '/mesh/v1/segments/Bilibili/9a87?actionType=full',
    );
    expect(meshWholeLabelsPath('YouTube', '0f3c1')).toBe(
      '/mesh/v1/segments/YouTube/0f3c1?actionType=full',
    );
  });

  it('ranks a locked label before the others, then by votes, each category once', () => {
    expect(
      rankWholeLabels([
        seg({ category: 'selfpromo', votes: 9 }),
        seg({ category: 'sponsor', votes: 2 }),
        seg({ category: 'exclusive_access', votes: 1, locked: 1 }),
        seg({ category: 'sponsor', votes: 5 }),
        // Not a label for the whole video: never counted.
        seg({ category: 'intro', actionType: 'skip', votes: 99, segment: [1, 9] }),
      ]),
    ).toEqual(['exclusive_access', 'selfpromo', 'sponsor']);
    expect(rankWholeLabels([])).toEqual([]);
  });

  it('reads a node answer video by video and survives nonsense', () => {
    const answer = [
      { videoID: 'BV1xx411c7mD', hash: 'aa', segments: [seg({ category: 'sponsor' })] },
      { videoID: 'BV1yy411c7mE', hash: 'ab', segments: [seg({ actionType: 'skip', segment: [1, 2] })] },
      { videoID: 7, segments: [seg({})] },
      null,
    ];
    expect(wholeLabelsOf(answer)).toEqual({ BV1xx411c7mD: ['sponsor'] });
    expect(wholeLabelsOf({ error: 'x' })).toEqual({});
    expect(wholeLabelsOf(null)).toEqual({});
  });

  it('shows the first label of a category the user has not switched off', () => {
    expect(labelToShow(['sponsor', 'selfpromo'], {})).toBe('sponsor');
    expect(labelToShow(['sponsor', 'selfpromo'], { sponsor: 'ignore' })).toBe('selfpromo');
    expect(labelToShow(['sponsor'], { sponsor: 'ignore' })).toBeNull();
    expect(labelToShow(undefined, {})).toBeNull();
  });
});

describe('which video a link in a list leads to', () => {
  const registry = createDefaultSiteRegistry();
  const bili = registry.matchUrl(new URL('https://www.bilibili.com/'))!;
  const yt = registry.matchUrl(new URL('https://www.youtube.com/'))!;

  it('Bilibili: BV numbers, old av numbers, the address with a language in front', () => {
    const id = (href: string) => bili.videoIdOfLink?.(new URL(href, 'https://www.bilibili.com/'));
    expect(id('//www.bilibili.com/video/BV1cLmZzNEfV')).toBe('BV1cLmZzNEfV');
    expect(id('/video/BV1yu411L7uJ/?spm_id_from=333.788.recommend_more_video.0')).toBe('BV1yu411L7uJ');
    expect(id('https://www.bilibili.com/en/video/BV1xx411c7mD/?p=2')).toBe('BV1xx411c7mD');
    expect(id('https://www.bilibili.com/video/av170001')).toBe('BV17x411w7KC');
    // Not a video: a bangumi episode has to be asked for at Bilibili first, a creator's page is none.
    expect(id('https://www.bilibili.com/bangumi/play/ep123456')).toBeNull();
    expect(id('https://space.bilibili.com/946974')).toBeNull();
    expect(bili.coverLinkSelector).toContain('/video/BV');
  });

  it('YouTube: watch links and shorts', () => {
    const id = (href: string) => yt.videoIdOfLink?.(new URL(href, 'https://www.youtube.com/'));
    expect(id('/watch?v=dtp6b76pMak&t=12s')).toBe('dtp6b76pMak');
    expect(id('/shorts/abcdefghijk')).toBe('abcdefghijk');
    expect(id('/watch?v=short')).toBeNull();
    expect(id('/@somebody')).toBeNull();
  });
});
