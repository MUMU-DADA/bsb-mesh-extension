/** The script edition: what it tells the script manager, and the adapter it runs on. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MATCHES, NEWEST, userscriptHeader } from '../scripts/userscript-header.mjs';
import { buildClientAccept, channelOf, scriptManagerOf } from '../src/core/client-mark';
import { LOCALES } from '../src/i18n';
import { USERSCRIPT_TEXTS, withTexts } from '../src/i18n/userscript';

describe('the header', () => {
  const values = (header: string, key: string) =>
    [...header.matchAll(new RegExp(`^// @${key} +(.+)$`, 'gm'))].map((found) => found[1]);

  it('names the published script, its version and where newer ones are', () => {
    const header = userscriptHeader({ version: '1.2.3', release: true });
    expect(header.startsWith('// ==UserScript==\n')).toBe(true);
    expect(header.endsWith('// ==/UserScript==\n')).toBe(true);
    expect(values(header, 'name')).toEqual(['bsb-mesh']);
    expect(values(header, 'version')).toEqual(['1.2.3']);
    expect(values(header, 'updateURL')).toEqual([`${NEWEST}bsb-mesh.meta.js`]);
    expect(values(header, 'downloadURL')).toEqual([`${NEWEST}bsb-mesh.user.js`]);
    expect(values(header, 'grant')).toEqual(['GM.getValue', 'GM.setValue', 'GM.deleteValue']);
    expect(values(header, 'inject-into')).toEqual(['content']);
  });

  it('marks a test build, which must not be replaced by the published script', () => {
    const header = userscriptHeader({ version: '1.2.3', release: false });
    expect(values(header, 'name')).toEqual(['bsb-mesh (Dev)']);
    expect(header).not.toContain('updateURL');
    expect(header).not.toContain('downloadURL');
  });

  it('runs in the pages the extension runs in, and in the settings page', async () => {
    vi.stubGlobal('defineContentScript', (script: unknown) => script);
    const scripts = await Promise.all([
      import('../src/entrypoints/bilibili.content'),
      import('../src/entrypoints/youtube.content'),
    ]);
    vi.unstubAllGlobals();
    const { SETTINGS_PAGE } = await import('../src/userscript/browser');
    const extension = scripts.flatMap((script) => (script.default as { matches: string[] }).matches);
    expect(MATCHES).toEqual([...extension, `${SETTINGS_PAGE}*`]);
  });
});

describe('the mark on its requests', () => {
  it('says that it is the script, and which manager runs it', () => {
    const release = { build: 'release', firefox: false, id: 'userscript', updateUrl: undefined, installType: undefined };
    expect(channelOf({ ...release, userscript: true })).toBe('userscript');
    expect(channelOf({ ...release, userscript: true, build: 'dev' })).toBe('dev');
    expect(['Tampermonkey', 'Violentmonkey', 'Userscripts', 'ScriptCat', 'Greasemonkey', 'Stay'].map(scriptManagerOf)).toEqual([
      'tampermonkey',
      'violentmonkey',
      'userscripts',
      'scriptcat',
      'greasemonkey',
      'stay',
    ]);
    expect(scriptManagerOf('Something New 2')).toBe('other');
    expect(scriptManagerOf(undefined)).toBe('other');
    expect(buildClientAccept('0.9.0', 'safari', 'macos', 'userscript', 'userscripts')).toBe(
      'application/json;client=bsb-mesh-extension;v=0.9.0;ch=userscript;platform=safari;os=macos;via=userscripts',
    );
  });

  it('stays short enough to be sent without asking the node first', () => {
    const longest = buildClientAccept('12.345.6789-beta.1', 'firefox', 'chromeos', 'userscript', 'violentmonkey');
    expect(longest.length).toBeLessThanOrEqual(128);
  });
});

describe('its texts', () => {
  const paths = (value: object, at = ''): string[] =>
    Object.entries(value).flatMap(([key, inner]) =>
      inner && typeof inner === 'object' && !Array.isArray(inner) ? paths(inner, `${at}.${key}`) : [`${at}.${key}`],
    );

  it('replace the same ones in every language, and only texts there are', () => {
    const reference = paths(USERSCRIPT_TEXTS['zh-CN']).sort();
    for (const { code, catalog } of LOCALES) {
      expect(paths(USERSCRIPT_TEXTS[code]).sort(), code).toEqual(reference);
      const all = new Set(paths(catalog));
      expect(reference.filter((path) => !all.has(path)), code).toEqual([]);
    }
  });

  it('leave the rest, and the catalog itself, alone', () => {
    const { catalog } = LOCALES[0]!;
    const before = catalog.options.about.thisCopy;
    const script = withTexts(catalog, USERSCRIPT_TEXTS['zh-CN']);
    expect(script.options.about.thisCopy).toBe('这个脚本');
    expect(script.options.about.version).toBe(catalog.options.about.version);
    expect(script.player.undo).toBe(catalog.player.undo);
    expect(catalog.options.about.thisCopy).toBe(before);
  });
});

describe('the browser functions without an extension', () => {
  const kept = new Map<string, unknown>();
  beforeEach(() => {
    kept.clear();
    vi.resetModules();
    vi.stubGlobal('__BSB_VERSION__', '1.2.3');
    vi.stubGlobal('window', { location: { href: 'https://www.bilibili.com/video/BV1xx411c7mD/' } });
    vi.stubGlobal('GM', {
      getValue: async (key: string) => kept.get(key),
      setValue: async (key: string, value: unknown) => void kept.set(key, value),
      deleteValue: async (key: string) => void kept.delete(key),
      info: { scriptHandler: 'Userscripts' },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps what the background worker stores in the script manager', async () => {
    const { browser } = await import('../src/userscript/browser');
    await browser.storage.local.set({ a: { b: [1, 2] }, c: 'd' });
    expect(kept.get('a')).toEqual({ b: [1, 2] });
    expect(await browser.storage.local.get(['a', 'nothing'])).toEqual({ a: { b: [1, 2] } });
    expect(await browser.storage.local.get('c')).toEqual({ c: 'd' });
    await browser.storage.local.remove('a');
    expect(await browser.storage.local.get('a')).toEqual({});
    expect(browser.runtime.getManifest()).toEqual({ version: '1.2.3', script_manager: 'Userscripts' });
  });

  it('carries messages between the page and the worker, as copies', async () => {
    const { browser, tellPage, workerHasStarted } = await import('../src/userscript/browser');
    const { answerWith } = await import('../src/messaging/channel');
    const held = { list: [1] };
    const seen: unknown[] = [];
    browser.runtime.onMessage.addListener(
      answerWith((message, sender: { url?: string }) => {
        seen.push([message, sender.url]);
        return (message as { type: string }).type === 'GET' ? Promise.resolve(held) : undefined;
      }),
    );
    workerHasStarted();
    const told: unknown[] = [];
    browser.runtime.onMessage.addListener(
      answerWith((message) => {
        told.push(message);
        return Promise.resolve('page');
      }),
    );

    // The page asks: the worker answers, not the page's own listener.
    const answer = (await browser.runtime.sendMessage({ type: 'GET' })) as typeof held;
    expect(answer).toEqual(held);
    answer.list.push(2);
    expect(held.list).toEqual([1]);
    expect(seen).toEqual([[{ type: 'GET' }, 'https://www.bilibili.com/video/BV1xx411c7mD/']]);
    expect(told).toEqual([]);

    // The worker tells the page something.
    expect(await tellPage({ type: 'GET_TAB_STATE' })).toBe('page');
    expect(told).toEqual([{ type: 'GET_TAB_STATE' }]);
    expect(seen.length).toBe(1);

    // Nobody answers: the asker is told, as in an extension.
    await expect(browser.runtime.sendMessage({ type: 'UNKNOWN' })).rejects.toThrow();
  });
});
