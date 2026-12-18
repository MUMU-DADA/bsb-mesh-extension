import { describe, expect, it } from 'vitest';
import { avToBv, episodeIdIn, parseSeasonEpisodes } from '../src/sites/bilibili/ids';
import { BilibiliAdapter } from '../src/sites/bilibili/adapter';

describe('the old av number of a video', () => {
  it('becomes the BV number segments are stored under', () => {
    // Pairs everybody knows: the site's most famous video, and its second upload.
    expect(avToBv(170001)).toBe('BV17x411w7KC');
    expect(avToBv('2')).toBe('BV1xx411c7mD');
  });

  it('is refused when it is no number of a video', () => {
    expect(avToBv(0)).toBeNull();
    expect(avToBv(-5)).toBeNull();
    expect(avToBv('abc')).toBeNull();
    expect(avToBv(2n ** 51n as unknown as number)).toBeNull();
  });

  it('is turned into the BV number as soon as the address is read', () => {
    const adapter = new BilibiliAdapter();
    const av = adapter.extractMediaContext(new URL('https://www.bilibili.com/video/av170001/'));
    expect(av?.videoId).toBe('BV17x411w7KC');
    const bv = adapter.extractMediaContext(new URL('https://www.bilibili.com/video/BV17x411w7KC?p=3'));
    expect(bv).toMatchObject({ videoId: 'BV17x411w7KC', partIndex: 3 });
    const byQuery = adapter.extractMediaContext(new URL('https://www.bilibili.com/list/watchlater?aid=170001'));
    expect(byQuery?.videoId).toBe('BV17x411w7KC');
  });
});

describe('a bangumi page', () => {
  const season = {
    code: 0,
    result: {
      episodes: [
        { ep_id: 424605, id: 424605, bvid: 'BV1Vv41137RM', cid: 425311294 },
        { id: 424606, bvid: 'BV1HR4y1J7Sp', cid: 428471132 },
        { ep_id: 1, bvid: 'not-a-bv', cid: 5 },
        { ep_id: 2, bvid: 'BV1HR4y1J7Sp' },
      ],
      section: [{ episodes: [{ ep_id: 500001, bvid: 'BV1dx411w7kp', cid: 49052509 }] }],
    },
  };

  it('takes BV number and cid of every episode from the season list', () => {
    expect(parseSeasonEpisodes(season)).toEqual([
      { epId: 424605, bvid: 'BV1Vv41137RM', cid: 425311294 },
      { epId: 424606, bvid: 'BV1HR4y1J7Sp', cid: 428471132 },
      { epId: 500001, bvid: 'BV1dx411w7kp', cid: 49052509 },
    ]);
  });

  it('takes nothing from an answer that is an error or something else', () => {
    expect(parseSeasonEpisodes({ code: -404, message: 'nothing' })).toEqual([]);
    expect(parseSeasonEpisodes(null)).toEqual([]);
    expect(parseSeasonEpisodes({ code: 0, result: { episodes: 'no' } })).toEqual([]);
  });

  it('finds the episode number in an address', () => {
    expect(episodeIdIn('https://www.bilibili.com/bangumi/play/ep424605?from=x')).toBe(424605);
    expect(episodeIdIn('https://www.bilibili.com/bangumi/play/ss39462')).toBeNull();
    expect(episodeIdIn(null)).toBeNull();
  });

  it('is not yet a video the network can be asked about when only the address is known', () => {
    // `ep…` is no name segments are stored under: it has to be resolved first (see the adapter).
    const adapter = new BilibiliAdapter();
    const base = adapter.extractMediaContext(new URL('https://www.bilibili.com/bangumi/play/ep424605'));
    expect(base?.videoId).toBe('ep424605');
  });
});
