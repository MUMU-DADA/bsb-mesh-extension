import { describe, expect, it } from 'vitest';
import { createDefaultSiteRegistry } from '../src/sites';
import { extractCidFromInitialStateText } from '../src/sites/bilibili/adapter';

describe('site adapters & registry', () => {
  const registry = createDefaultSiteRegistry();

  it('extracts Bilibili BV, av, and bangumi ep IDs with part numbers', () => {
    const bvUrl = new URL('https://www.bilibili.com/video/BV1xx411c7mD/?p=2');
    const adapter = registry.matchUrl(bvUrl);
    expect(adapter?.service).toBe('Bilibili');
    expect(adapter?.usesCid).toBe(true);
    const ctx = adapter?.extractMediaContext(bvUrl);
    expect(ctx?.videoId).toBe('BV1xx411c7mD');
    expect(ctx?.partIndex).toBe(2);

    const epUrl = new URL('https://www.bilibili.com/bangumi/play/ep123456');
    expect(adapter?.extractMediaContext(epUrl)?.videoId).toBe('ep123456');

    const watchlaterUrl = new URL(
      'https://www.bilibili.com/list/watchlater?bvid=BV16he4z2EP7&oid=12345',
    );
    expect(adapter?.extractMediaContext(watchlaterUrl)?.videoId).toBe('BV16he4z2EP7');

    const embedUrl = new URL(
      'https://player.bilibili.com/player.html?bvid=BV16he4z2EP7&cid=31869960582&p=1',
    );
    const embedCtx = registry.matchUrl(embedUrl)?.extractMediaContext(embedUrl);
    expect(embedCtx?.videoId).toBe('BV16he4z2EP7');
    expect(embedCtx?.cid).toBe('31869960582');
  });

  it('treats the original Bilibili address and the one with a language prefix as the same video', () => {
    const adapter = registry.matchUrl(new URL('https://www.bilibili.com/'));
    const idOf = (href: string) => adapter?.extractMediaContext(new URL(href));

    // What visitors from abroad are sent to, next to the original address.
    const original = idOf('https://www.bilibili.com/video/BV1xx411c7mD/?p=2');
    const english = idOf('https://www.bilibili.com/en/video/BV1xx411c7mD/?p=2');
    expect(english?.videoId).toBe('BV1xx411c7mD');
    expect(english?.partIndex).toBe(2);
    expect(english?.videoId).toBe(original?.videoId);
    expect(english?.service).toBe(original?.service);

    expect(idOf('https://www.bilibili.com/zh-Hant/video/BV1xx411c7mD')?.videoId).toBe(
      'BV1xx411c7mD',
    );
    // (The old av number is turned into the BV number segments are stored under.)
    expect(idOf('https://www.bilibili.com/en/video/av170001')?.videoId).toBe('BV17x411w7KC');
    expect(idOf('https://www.bilibili.com/en/bangumi/play/ep123456')?.videoId).toBe('ep123456');
    expect(idOf('https://www.bilibili.com/en/festival/2026bnj/BV1xx411c7mD')?.videoId).toBe(
      'BV1xx411c7mD',
    );
    expect(
      idOf('https://www.bilibili.com/en/list/watchlater?bvid=BV16he4z2EP7&oid=12345')?.videoId,
    ).toBe('BV16he4z2EP7');

    // A prefix only counts as a language in front of a known path.
    expect(idOf('https://www.bilibili.com/en/')).toBeNull();
    expect(idOf('https://www.bilibili.com/english/video/BV1xx411c7mD')).toBeNull();
    expect(idOf('https://www.bilibili.com/en/fr/video/BV1xx411c7mD')).toBeNull();
    expect(idOf('https://www.bilibili.com/read/cv123456')).toBeNull();
  });

  it('parses Bilibili multi-part cid from SSR __INITIAL_STATE__ text safely', () => {
    const fakeScript =
      'window.__INITIAL_STATE__={"bvid":"BV1xx411c7mD","videoData":{"cid":10001,"pages":[{"cid":10001,"page":1},{"cid":20002,"page":2}]}};';
    expect(extractCidFromInitialStateText(fakeScript, 'BV1xx411c7mD', 1)).toBe('10001');
    expect(extractCidFromInitialStateText(fakeScript, 'BV1xx411c7mD', 2)).toBe('20002');
    // Stale SSR script from previous video must be ignored
    expect(extractCidFromInitialStateText(fakeScript, 'BV1otherVideo', 1)).toBeUndefined();
  });

  it('extracts YouTube watch, shorts, and youtu.be IDs', () => {
    const watchUrl = new URL('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s');
    const adapter = registry.matchUrl(watchUrl);
    expect(adapter?.service).toBe('YouTube');
    expect(adapter?.usesCid).toBe(false);
    expect(adapter?.extractMediaContext(watchUrl)?.videoId).toBe('dQw4w9WgXcQ');

    const shortsUrl = new URL('https://www.youtube.com/shorts/dQw4w9WgXcQ');
    expect(adapter?.extractMediaContext(shortsUrl)?.videoId).toBe('dQw4w9WgXcQ');

    const shortHostUrl = new URL('https://youtu.be/dQw4w9WgXcQ?si=abc');
    expect(registry.matchUrl(shortHostUrl)?.extractMediaContext(shortHostUrl)?.videoId).toBe(
      'dQw4w9WgXcQ',
    );
  });

  it('returns undefined for unsupported hosts', () => {
    expect(registry.matchUrl(new URL('https://example.com/watch?v=123'))).toBeUndefined();
  });
});

describe('when a Bilibili page may be touched', () => {
  // Stand-ins for the two things the rule looks at: the page, and the element a node would go into.
  const page = (marked: boolean, readyState: string) =>
    ({ readyState, querySelector: () => (marked ? {} : null) }) as unknown as Document;
  const inside = (marked: boolean) => ({ closest: () => (marked ? {} : null) }) as unknown as Element;

  it('at once where no server-made part is waiting to be taken over', () => {
    const adapter = createDefaultSiteRegistry().matchUrl(new URL('https://www.bilibili.com/'))!;
    expect(adapter.pageCanBeTouched?.(page(false, 'loading'))).toBe(true);
    // Another part of the page is still waiting, the one asked about is not.
    expect(adapter.pageCanBeTouched?.(page(true, 'loading'), inside(false))).toBe(true);
  });

  it('not while the part around the element is still waiting, also right after the page has loaded', () => {
    const adapter = createDefaultSiteRegistry().matchUrl(new URL('https://www.bilibili.com/'))!;
    expect(adapter.pageCanBeTouched?.(page(true, 'loading'), inside(true))).toBe(false);
    expect(adapter.pageCanBeTouched?.(page(true, 'interactive'))).toBe(false);
    expect(adapter.pageCanBeTouched?.(page(true, 'complete'), inside(true))).toBe(false);
  });

  it('YouTube pages have no such wait', () => {
    const adapter = createDefaultSiteRegistry().matchUrl(new URL('https://www.youtube.com/'))!;
    expect(adapter.pageCanBeTouched).toBeUndefined();
  });
});
