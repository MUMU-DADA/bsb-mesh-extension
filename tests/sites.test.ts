import { describe, expect, it } from 'vitest';
import { createDefaultSiteRegistry } from '../src/sites';

describe('site adapters & registry', () => {
  const registry = createDefaultSiteRegistry();

  it('extracts Bilibili BV, av, and bangumi ep IDs', () => {
    const bvUrl = new URL('https://www.bilibili.com/video/BV1xx411c7mD/?p=2');
    const adapter = registry.matchUrl(bvUrl);
    expect(adapter?.service).toBe('Bilibili');
    expect(adapter?.usesCid).toBe(true);
    expect(adapter?.extractMediaContext(bvUrl)?.videoId).toBe('BV1xx411c7mD');

    const epUrl = new URL('https://www.bilibili.com/bangumi/play/ep123456');
    expect(adapter?.extractMediaContext(epUrl)?.videoId).toBe('ep123456');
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
