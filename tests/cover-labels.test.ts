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

describe('the short word for a category in a text-only list', () => {
  it('exists in both languages for every category that can label a whole video, and is short', async () => {
    const { getCategoryShort } = await import('../src/i18n');
    const { CATEGORY_METAS } = await import('../src/core/categories');
    const whole = ['sponsor', 'selfpromo', ...CATEGORY_METAS.filter((c) => c.group === 'full_label').map((c) => c.id)];
    for (const category of new Set(whole)) {
      const zh = getCategoryShort('zh-CN', category as never);
      const en = getCategoryShort('en', category as never);
      expect(zh, `${category} zh`).toBeTruthy();
      expect(en, `${category} en`).toBeTruthy();
      // Two characters of Chinese, a short word of English: what fits in a line next to a title.
      expect([...zh!].length).toBeLessThanOrEqual(2);
      expect(en!.length).toBeLessThanOrEqual(5);
    }
    // A category that only marks a part of a video has none: the dot alone is shown.
    expect(getCategoryShort('zh-CN', 'intro')).toBeNull();
  });

  it('writes less on a cover the narrower it is', async () => {
    const { coverBadgeSize } = await import('../src/ui/cover-badge');
    // Next to a video on YouTube (168 wide) and on Bilibili (141): the name, as before.
    expect(coverBadgeSize(168, true)).toBe('small');
    expect(coverBadgeSize(141, true)).toBe('small');
    expect(coverBadgeSize(320, true)).toBe('full');
    // A line of YouTube's playlist panel (100 wide, the length of the video sits in its corner).
    expect(coverBadgeSize(100, true)).toBe('short');
    expect(coverBadgeSize(129, true)).toBe('short');
    // No short word for the category: the name stays, cut off if need be.
    expect(coverBadgeSize(100, false)).toBe('small');
    expect(coverBadgeSize(95, true)).toBe('dot');
  });
});
