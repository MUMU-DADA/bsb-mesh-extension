import { describe, expect, it } from 'vitest';
import {
  buildClientAccept,
  clientAccept,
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
    expect(buildClientAccept('0.6.0', 'chrome', 'windows')).toBe(
      'application/json;client=bsb-mesh-extension;v=0.6.0;platform=chrome;os=windows',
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
      'application/json;client=bsb-mesh-extension;v=0;platform=other;os=other',
    );
  });

  it('is left out where the user has not agreed to technical data (Firefox)', () => {
    setClientMarkAllowed(false);
    expect(clientAccept()).toBe('application/json');
    setClientMarkAllowed(true);
    expect(clientAccept()).toContain('client=bsb-mesh-extension');
  });
});
