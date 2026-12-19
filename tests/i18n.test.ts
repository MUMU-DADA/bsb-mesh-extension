import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatDuration, getMessages, LOCALES, matchLocale, resolveLocale } from '../src/i18n';
import { createDefaultSettings, mergeSettingsWithDefaults } from '../src/storage/schema';

/** Every path of a catalog with the kind of thing found there: `popup.netReady:function`. */
function shape(value: unknown, path = ''): string[] {
  if (Array.isArray(value)) return [`${path}:array(${value.length})`];
  if (value && typeof value === 'object') {
    return Object.keys(value)
      .sort()
      .flatMap((key) => shape((value as Record<string, unknown>)[key], path ? `${path}.${key}` : key));
  }
  return [`${path}:${typeof value}`];
}

describe('languages', () => {
  it('follows the browser unless the user chose a language', () => {
    expect(createDefaultSettings().locale).toBe('auto');
    expect(mergeSettingsWithDefaults({}).locale).toBe('auto');
    expect(mergeSettingsWithDefaults({ locale: 'en' }).locale).toBe('en');
    expect(resolveLocale('en')).toBe('en');
    expect(resolveLocale('zh-CN')).toBe('zh-CN');
    // Whatever this machine speaks, `auto` ends at one of ours.
    expect(LOCALES.map((l) => l.code)).toContain(resolveLocale('auto'));
    expect(LOCALES.map((l) => l.code)).toContain(resolveLocale(undefined));
  });

  it('finds the nearest of our languages for a browser language', () => {
    expect(matchLocale('zh-CN')).toBe('zh-CN');
    expect(matchLocale('zh_CN')).toBe('zh-CN');
    expect(matchLocale('zh')).toBe('zh-CN');
    // Traditional Chinese readers get Chinese, not English.
    expect(matchLocale('zh-TW')).toBe('zh-CN');
    expect(matchLocale('en-GB')).toBe('en');
    expect(matchLocale('ja')).toBe('en');
    expect(matchLocale('')).toBe('en');
  });

  it('says the same things in every language', () => {
    const reference = shape(LOCALES[0]!.catalog);
    expect(reference.length).toBeGreaterThan(200);
    for (const locale of LOCALES) {
      expect(shape(locale.catalog), locale.code).toEqual(reference);
    }
  });

  it('has no empty text', () => {
    for (const locale of LOCALES) {
      const empty = (value: unknown, path: string): string[] =>
        typeof value === 'string'
          ? value.trim()
            ? []
            : [path]
          : value && typeof value === 'object'
            ? Object.entries(value).flatMap(([k, v]) => empty(v, `${path}.${k}`))
            : [];
      expect(empty(locale.catalog, locale.code)).toEqual([]);
    }
  });

  it('gives the browser a description in every language', () => {
    const read = (code: string) => {
      const file = resolve(__dirname, `../public/_locales/${code.replace('-', '_')}/messages.json`);
      expect(existsSync(file), file).toBe(true);
      return JSON.parse(readFileSync(file, 'utf8')) as Record<string, { message: string }>;
    };
    const reference = Object.keys(read('en')).sort();
    expect(reference).toContain('extDescription');
    for (const locale of LOCALES) {
      const messages = read(locale.code);
      expect(Object.keys(messages).sort(), locale.code).toEqual(reference);
      // The stores cut a description off after 132 characters.
      expect(messages.extDescription!.message.length).toBeLessThanOrEqual(132);
      // A name can be 75 characters at most; ours begins with the project's own name.
      const name = messages.extName!.message;
      expect([...name].length, locale.code).toBeLessThanOrEqual(75);
      expect(name.startsWith('bsb-mesh'), locale.code).toBe(true);
      // The short name is what fits under an icon.
      expect(messages.extShortName!.message).toBe('bsb-mesh');
    }
  });

  it('takes name and description of the manifest from those files', () => {
    const config = readFileSync(resolve(__dirname, '../wxt.config.ts'), 'utf8');
    // A release build carries the name as it is; any other build adds "(Dev)" to it, so that
    // it can sit next to the shop's copy in one browser.
    expect(config).toContain(
      "name: BUILD_CHANNEL === 'release' ? '__MSG_extName__' : '__MSG_extName__ (Dev)'",
    );
    expect(config).toContain("process.env.BSB_BUILD_CHANNEL === 'release' ? 'release' : 'dev'");
    expect(config).toContain("short_name: '__MSG_extShortName__'");
    expect(config).toContain("description: '__MSG_extDescription__'");
    expect(config).toContain("default_locale: 'en'");
  });

  it('says a length of time as shortly as it can', () => {
    const zh = getMessages('zh-CN');
    const en = getMessages('en');
    expect(formatDuration(zh, 0)).toBe('0 秒');
    expect(formatDuration(zh, 42)).toBe('42 秒');
    expect(formatDuration(zh, 200)).toBe('3 分 20 秒');
    expect(formatDuration(zh, 180)).toBe('3 分钟');
    expect(formatDuration(zh, 8040)).toBe('2 小时 14 分');
    expect(formatDuration(zh, 7200)).toBe('2 小时');
    expect(formatDuration(en, 8040)).toBe('2 h 14 min');
    expect(formatDuration(en, Number.NaN)).toBe('0 s');
  });
});
