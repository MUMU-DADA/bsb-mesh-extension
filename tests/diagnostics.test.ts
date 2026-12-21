import { describe, expect, it } from 'vitest';
import { browserMajor, buildDiagnostics, type DiagnosticsInput } from '../src/ui/diagnostics';

const WIN_CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const WIN_EDGE = `${WIN_CHROME} Edg/158.0.0.0`;
const MAC_FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0';
const MAC_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Safari/605.1.15';
const OPERA = `${WIN_CHROME} OPR/124.0.0.0`;

const input = (over: Partial<DiagnosticsInput> = {}): DiagnosticsInput => ({
  version: '0.8.1',
  channel: 'cws',
  userAgent: WIN_CHROME,
  locale: 'zh-CN',
  networkName: 'bsb-mesh-mainnet',
  mainNetwork: true,
  rulesVersion: 9,
  nodes: ['ok', 'ok', 'idle', 'fail', 'notUsed', 'needsAccess'],
  pinned: false,
  communityNodes: true,
  now: new Date('2026-12-21T13:45:30Z'),
  ...over,
});

describe('diagnostics for a bug report', () => {
  it('say which program, browser and network, and how the nodes stand', () => {
    expect(buildDiagnostics(input())).toBe(
      [
        'bsb-mesh-extension 0.8.1 (cws)',
        'browser: chrome 159, windows; pages in zh-CN',
        'network: main network "bsb-mesh-mainnet", rules 9',
        'nodes: 6 known; 2 answered, 1 not asked yet, 1 not answering, 1 without permission, 1 left out',
        'choices: pinned node no, community nodes on',
        'copied: 2026-12-21 13:45 UTC',
      ].join('\n'),
    );
  });

  it('read the major version of each browser', () => {
    expect(browserMajor(WIN_CHROME, 'chrome')).toBe('159');
    expect(browserMajor(WIN_EDGE, 'edge')).toBe('158');
    expect(browserMajor(MAC_FIREFOX, 'firefox')).toBe('146');
    expect(browserMajor(MAC_SAFARI, 'safari')).toBe('19');
    expect(browserMajor(OPERA, 'opera')).toBe('124');
    expect(browserMajor('something else', 'other')).toBe('?');
    expect(buildDiagnostics(input({ userAgent: MAC_FIREFOX, built: 'firefox' }))).toContain(
      'browser: firefox 146, macos;',
    );
  });

  it('keep a network name on one short line', () => {
    const text = buildDiagnostics(
      input({ networkName: `evil\nname\u202e${'x'.repeat(100)}`, mainNetwork: false, pinned: true }),
    );
    expect(text.split('\n')).toHaveLength(6);
    expect(text).toContain(`network: another network "evil name ${'x'.repeat(54)}", rules 9`);
    expect(text).toContain('pinned node yes');
  });

  it('only know what they are given: no keys, names, videos or node addresses', () => {
    // (The input has no field for any of them; this guards against one being added unnoticed.)
    const fields = Object.keys(input()).sort();
    expect(fields).toEqual(
      [
        'channel',
        'communityNodes',
        'locale',
        'mainNetwork',
        'networkName',
        'nodes',
        'now',
        'pinned',
        'rulesVersion',
        'userAgent',
        'version',
      ].sort(),
    );
    const text = buildDiagnostics(input());
    expect(text).not.toMatch(/https?:|\.xyz|BV1|[0-9a-f]{16}/);
  });
});
