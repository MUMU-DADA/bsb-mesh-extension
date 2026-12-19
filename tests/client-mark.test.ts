import { describe, expect, it } from 'vitest';
import {
  buildClientAccept,
  channelOf,
  CHROME_WEB_STORE_ID,
  clientAccept,
  clientChannel,
  osOf,
  platformOf,
  setClientMarkAllowed,
} from '../src/core/client-mark';

const WIN_CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const WIN_EDGE = `${WIN_CHROME} Edg/159.0.0.0`;
const MAC_FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0';
const LINUX_CHROMIUM =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36';
const ANDROID_FIREFOX = 'Mozilla/5.0 (Android 15; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0';

describe('the mark every request carries', () => {
  it('names the extension, its version, the browser and the system', () => {
    expect(buildClientAccept('0.7.1', 'chrome', 'windows', 'cws')).toBe(
      'application/json;client=bsb-mesh-extension;v=0.7.1;ch=cws;platform=chrome;os=windows',
    );
    expect(platformOf(WIN_CHROME)).toBe('chrome');
    expect(platformOf(WIN_EDGE)).toBe('edge');
    expect(platformOf(MAC_FIREFOX)).toBe('firefox');
    expect(platformOf(LINUX_CHROMIUM)).toBe('chrome');
    expect(platformOf(LINUX_CHROMIUM.replace('Chrome/', 'HeadlessChrome/'))).toBe('chrome');
    expect(platformOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15')).toBe('safari');
    expect(platformOf('', 'firefox')).toBe('firefox');
    expect(platformOf('')).toBe('other');
    expect([WIN_EDGE, MAC_FIREFOX, LINUX_CHROMIUM, ANDROID_FIREFOX, ''].map(osOf)).toEqual([
      'windows',
      'macos',
      'linux',
      'android',
      'other',
    ]);
  });

  it('stays within what a browser sends without asking the node first', () => {
    // (A longer value, or one of these characters, would cost an extra request each time.)
    const unsafe = /[\x00-\x1f"():<>?@[\\\]{}\x7f]/;
    for (const value of [
      buildClientAccept('0.6.0', 'chrome', 'windows'),
      buildClientAccept('12.345.6789-beta.1', 'firefox', 'chromeos'),
      buildClientAccept('1.0"(evil)<x>?@[y]{z}', 'a b\nc', ''),
      clientAccept(),
    ]) {
      expect(value.length).toBeLessThanOrEqual(128);
      expect(unsafe.test(value)).toBe(false);
      expect(value.startsWith('application/json;client=bsb-mesh-extension;v=')).toBe(true);
    }
    expect(buildClientAccept('', '', '')).toBe(
      'application/json;client=bsb-mesh-extension;v=0;ch=other;platform=other;os=other',
    );
    expect(buildClientAccept('0.7.1', 'edge', 'windows', 'edge-store')).toContain(';ch=edge-store;');
    expect(buildClientAccept('0.7.1', 'edge', 'windows', 'a b"(c)')).toContain(';ch=abc;');
  });

  it('says where the copy came from, from what the browser tells without a permission', () => {
    const release = { build: 'release', firefox: false, id: 'x'.repeat(32), updateUrl: undefined, installType: undefined };
    // A build without the release mark is a developer's, wherever it is installed.
    expect(channelOf({ ...release, build: undefined, updateUrl: 'https://clients2.google.com/service/update2/crx' })).toBe('dev');
    expect(channelOf({ ...release, build: 'dev', id: CHROME_WEB_STORE_ID })).toBe('dev');
    // The shops put their address into the installed manifest.
    expect(channelOf({ ...release, updateUrl: 'https://clients2.google.com/service/update2/crx' })).toBe('cws');
    expect(channelOf({ ...release, id: CHROME_WEB_STORE_ID })).toBe('cws');
    expect(channelOf({ ...release, updateUrl: 'https://edge.microsoft.com/extensionwebstorebase/v1/crx' })).toBe('edge-store');
    expect(channelOf({ ...release, updateUrl: 'https://shop.example/update' })).toBe('other');
    // Unpacked by hand from the release: likely before the browser said so, certain after.
    expect(channelOf(release)).toBe('github');
    expect(channelOf({ ...release, installType: 'development' })).toBe('github');
    expect(channelOf({ ...release, installType: 'admin' })).toBe('other');
    expect(channelOf({ ...release, installType: 'sideload' })).toBe('other');
    // Firefox installs only what is signed, unless it is loaded for a session.
    expect(channelOf({ ...release, firefox: true })).toBe('amo');
    expect(channelOf({ ...release, firefox: true, installType: 'normal' })).toBe('amo');
    expect(channelOf({ ...release, firefox: true, installType: 'development' })).toBe('github');
    // The tests are no release build.
    expect(clientChannel()).toBe('dev');
    expect(clientAccept()).toContain(';ch=dev;');
  });

  it('is left out where the user has not agreed to technical data (Firefox)', () => {
    setClientMarkAllowed(false);
    expect(clientAccept()).toBe('application/json');
    setClientMarkAllowed(true);
    expect(clientAccept()).toContain('client=bsb-mesh-extension');
  });
});
