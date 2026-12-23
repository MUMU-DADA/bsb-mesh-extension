/** Newer versions: which copies look for them, when, and what is believed of the answer. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NEWEST, userscriptHeader } from '../scripts/userscript-header.mjs';
import type { ClientChannel } from '../src/core/client-mark';
import {
  canLookForUpdate,
  isNewerVersion,
  isUpdateDue,
  isVersion,
  newerVersion,
  packageLinks,
  readUpdateState,
  scriptLinks,
  UPDATE_SOURCES,
  updateKeeper,
  versionInHeader,
} from '../src/core/update';
import { fetchNewestVersion } from '../src/mesh/protocol';
import { createDefaultSettings, mergeSettingsWithDefaults } from '../src/storage/schema';

const HOUR = 3_600_000;
const NOW = 1_800_000_000_000;

describe('who brings a copy up to date', () => {
  it('is its user only where nobody else does', () => {
    const channels: ClientChannel[] = ['cws', 'edge-store', 'amo', 'github', 'userscript', 'dev', 'other'];
    expect(channels.map((channel) => updateKeeper(channel))).toEqual([
      'shop', 'shop', 'firefox', 'user', 'user', 'developer', 'unknown',
    ]);
    // Unpacked into Firefox it is gone when the browser closes: somebody is trying it out.
    expect(updateKeeper('github', true)).toBe('developer');
    expect(updateKeeper('amo', true)).toBe('firefox');
    // A shop has a new version days after it was published: its users are not to be told before.
    expect(channels.filter(canLookForUpdate)).toEqual(['amo', 'github', 'userscript', 'dev']);
  });

  it('is asked for by default, and stays off once switched off', () => {
    expect(createDefaultSettings().checkForUpdates).toBe(true);
    expect(mergeSettingsWithDefaults({}).checkForUpdates).toBe(true);
    expect(mergeSettingsWithDefaults({ checkForUpdates: false }).checkForUpdates).toBe(false);
  });
});

describe('versions', () => {
  it('are compared number by number', () => {
    expect(isNewerVersion('0.8.4', '0.8.3')).toBe(true);
    expect(isNewerVersion('0.10.0', '0.9.9')).toBe(true);
    expect(isNewerVersion('1.0', '0.99.99')).toBe(true);
    expect(isNewerVersion('0.8.3.1', '0.8.3')).toBe(true);
    for (const same of ['0.8.3', '0.8.3.0']) expect(isNewerVersion(same, '0.8.3')).toBe(false);
    expect(isNewerVersion('0.8.2', '0.8.3')).toBe(false);
    expect(isNewerVersion('0.8.3', '0.8.3.0')).toBe(false);
  });

  it('are numbers and dots only: they become part of an address', () => {
    for (const good of ['0.8.4', '1.0', '12.345.6789', '0.8.4.1']) expect(isVersion(good), good).toBe(true);
    for (const bad of ['', '1', '0.8.4-beta', '0.8.4/../../evil', '0.8.4 ', 'v0.8.4', '1.2.3.4.5', '123456.0', '0..8', null, 8]) {
      expect(isVersion(bad), String(bad)).toBe(false);
    }
  });

  it('are found in the header of the published script, and nowhere else', () => {
    const header = userscriptHeader({ version: '0.8.4', release: true });
    expect(versionInHeader(header)).toBe('0.8.4');
    // (The whole script is as good as its header; a server may send other line ends.)
    expect(versionInHeader(`${header}\nconst x = 1;\n// @version 9.9.9\n`)).toBe('0.8.4');
    expect(versionInHeader('// @version 9.9.9')).toBeNull();
    expect(versionInHeader('<!doctype html><title>Not found</title>')).toBeNull();
    expect(versionInHeader('')).toBeNull();
    expect(versionInHeader(header.replace('0.8.4', '0.8.4/../x'))).toBeNull();
    expect(versionInHeader(header.replace(/.*@version.*\n/, ''))).toBeNull();
  });
});

describe('what is kept', () => {
  it('is read with care', () => {
    const empty = { triedAt: 0, checkedAt: 0, latest: null, hidden: null, reloadedFrom: null };
    for (const nothing of [undefined, null, {}, 'x', { triedAt: 'soon', checkedAt: -1, latest: 'javascript:1', hidden: 4, reloadedFrom: {} }]) {
      expect(readUpdateState(nothing)).toEqual(empty);
    }
    const state = { triedAt: 2, checkedAt: 1, latest: '0.8.4', hidden: '0.8.4', reloadedFrom: '0.8.3' };
    expect(readUpdateState(state)).toEqual(state);
  });

  it('says when to look again: a day after an answer, sooner after none', () => {
    const at = (triedAt: number, checkedAt = triedAt) => readUpdateState({ triedAt, checkedAt });
    expect(isUpdateDue(readUpdateState(undefined), NOW)).toBe(true);
    expect(isUpdateDue(at(NOW - 23 * HOUR), NOW)).toBe(false);
    expect(isUpdateDue(at(NOW - 24 * HOUR), NOW)).toBe(true);
    expect(isUpdateDue(at(NOW - 3 * HOUR, NOW - 50 * HOUR), NOW)).toBe(false);
    expect(isUpdateDue(at(NOW - 4 * HOUR, NOW - 50 * HOUR), NOW)).toBe(true);
    // The clock was set back.
    expect(isUpdateDue(at(NOW + HOUR), NOW)).toBe(true);
  });

  it('is no news once the copy is as new', () => {
    const state = readUpdateState({ latest: '0.8.4' });
    expect(newerVersion(state, '0.8.3')).toBe('0.8.4');
    expect(newerVersion(state, '0.8.4')).toBeNull();
    expect(newerVersion(state, '0.9.0')).toBeNull();
    expect(newerVersion(readUpdateState({}), '0.8.3')).toBeNull();
  });
});

describe('the addresses', () => {
  it('are the project’s own, the one in reach in China first', () => {
    expect(UPDATE_SOURCES).toEqual([
      `${NEWEST}bsb-mesh.meta.js`,
      'https://mumu-dada.github.io/bsb-mesh-extension/bsb-mesh.meta.js',
    ]);
    expect(packageLinks('0.8.4')).toEqual({
      mirror: 'https://dl.mumudada.xyz/bsb-mesh-extension/v0.8.4/bsb-mesh-extension-0.8.4-chrome.zip',
      github:
        'https://github.com/MUMU-DADA/bsb-mesh-extension/releases/download/v0.8.4/bsb-mesh-extension-0.8.4-chrome.zip',
    });
    expect(scriptLinks('0.8.4')).toEqual({
      mirror: 'https://dl.mumudada.xyz/bsb-mesh-extension/v0.8.4/bsb-mesh.user.js',
      github: 'https://mumu-dada.github.io/bsb-mesh-extension/bsb-mesh.user.js',
    });
  });
});

describe('asking', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends nothing of the user’s and nothing about the copy', async () => {
    const fetched = vi.fn(async () => new Response(userscriptHeader({ version: '0.8.4', release: true })));
    vi.stubGlobal('fetch', fetched);
    expect(await fetchNewestVersion(UPDATE_SOURCES[0]!)).toBe('0.8.4');
    const [url, init] = fetched.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(UPDATE_SOURCES[0]);
    expect(init).toMatchObject({ method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    expect(init.headers).toBeUndefined();
    expect(init.body).toBeUndefined();
  });

  it('takes a page that is no header, or an error, for no answer', async () => {
    vi.stubGlobal('fetch', async () => new Response('Not Found', { status: 404 }));
    await expect(fetchNewestVersion(UPDATE_SOURCES[0]!)).rejects.toThrow('404');
    vi.stubGlobal('fetch', async () => new Response('<h1>Please log in to the hotel’s network</h1>'));
    await expect(fetchNewestVersion(UPDATE_SOURCES[0]!)).rejects.toThrow('No version');
  });
});
