import { IS_USERSCRIPT } from '../core/edition';
import type { SegmentCategory } from '../core/types';
import type { LocaleCode, LocaleSetting } from '../storage/schema';
import type { MessageCatalog } from './catalog';
import { EN } from './en';
import { USERSCRIPT_TEXTS, withTexts } from './userscript';
import { ZH_CN } from './zh-CN';

export type { MessageCatalog } from './catalog';

/**
 * The languages of the interface, each under its own name. To add one: write its catalog
 * (`src/i18n/<code>.ts`), add it here, to `LocaleCode` and to `userscript.ts`, and add
 * `public/_locales/<code>/`.
 */
export const LOCALES: readonly { code: LocaleCode; name: string; catalog: MessageCatalog }[] = [
  { code: 'zh-CN', name: '简体中文', catalog: textsOf('zh-CN', ZH_CN) },
  { code: 'en', name: 'English', catalog: textsOf('en', EN) },
];

/** The script edition says a few things differently (`userscript.ts`). */
function textsOf(code: LocaleCode, catalog: MessageCatalog): MessageCatalog {
  return IS_USERSCRIPT ? withTexts(catalog, USERSCRIPT_TEXTS[code]) : catalog;
}

/** The language everybody gets whose browser speaks none of ours. */
const FALLBACK: LocaleCode = 'en';

/** The language of the browser's own interface, as the browser names it (`zh-CN`, `en-GB`, …). */
function browserLanguage(): string {
  try {
    const fromBrowser = browser.i18n.getUILanguage();
    if (fromBrowser) return fromBrowser;
  } catch {
    // Not running inside an extension (unit tests).
  }
  return typeof navigator !== 'undefined' && navigator.language ? navigator.language : FALLBACK;
}

/**
 * Which of our languages fits a browser language best: the same one, else one of the same
 * family (any Chinese reads Simplified Chinese more easily than English), else English.
 */
export function matchLocale(browserLang: string): LocaleCode {
  const wanted = browserLang.toLowerCase().replace('_', '-');
  const exact = LOCALES.find((l) => l.code.toLowerCase() === wanted);
  if (exact) return exact.code;
  const family = wanted.split('-')[0];
  const sameFamily = LOCALES.find((l) => l.code.toLowerCase().split('-')[0] === family);
  return sameFamily ? sameFamily.code : FALLBACK;
}

/** The language to show: the one the user chose, or the browser's when they chose none. */
export function resolveLocale(setting: LocaleSetting | undefined): LocaleCode {
  if (setting && setting !== 'auto' && LOCALES.some((l) => l.code === setting)) {
    return setting;
  }
  return matchLocale(browserLanguage());
}

export function getMessages(setting: LocaleSetting | undefined): MessageCatalog {
  const code = resolveLocale(setting);
  return (LOCALES.find((l) => l.code === code) ?? LOCALES[0]!).catalog;
}

export function getCategoryLabel(
  setting: LocaleSetting | undefined,
  category: SegmentCategory,
): string {
  return getMessages(setting).categories[category]?.name ?? category;
}

/** The few letters that stand for a category where its name does not fit; `null`: it has none. */
export function getCategoryShort(
  setting: LocaleSetting | undefined,
  category: SegmentCategory,
): string | null {
  return getMessages(setting).categories[category]?.short ?? null;
}

/** A length of time in words, as short as it can be said: "42 秒", "3 分 20 秒", "2 小时 14 分". */
export function formatDuration(t: MessageCatalog, seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 1) return t.duration.seconds(0);
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours > 0) return t.duration.hours(hours, minutes);
  if (minutes > 0) return t.duration.minutes(minutes, total % 60);
  return t.duration.seconds(total);
}
