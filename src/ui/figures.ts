/** Figures for small places: a time in the one unit that suits it, and large counts in short. */
import type { MessageCatalog } from '../i18n';

const oneDigit = (value: number, locale: string): string =>
  value.toLocaleString(locale, { maximumFractionDigits: value < 100 ? 1 : 0 });

/** A stretch of time as a number and its unit: "41" "minutes", "4.2" "hours", "18.2" "days". */
export function timeInOneUnit(
  units: MessageCatalog['popup']['work']['units'],
  minutes: number,
  locale: string,
): [string, string] {
  const total = Number.isFinite(minutes) && minutes > 0 ? minutes : 0;
  const hours = total / 60;
  const days = hours / 24;
  const [unit, text] =
    total < 60
      ? (['minutes', Math.floor(total).toLocaleString(locale)] as const)
      : hours < 48
        ? (['hours', oneDigit(hours, locale)] as const)
        : days < 730
          ? (['days', oneDigit(days, locale)] as const)
          : (['years', oneDigit(days / 365.25, locale)] as const);
  return [text, units[unit](text)];
}

/** A count in full, or in short once it would be too wide ("123,456", "1.2M", "123万"). */
export function shortCount(value: number, locale: string): string {
  return value < 1_000_000
    ? value.toLocaleString(locale)
    : value.toLocaleString(locale, { notation: 'compact', maximumFractionDigits: 1 });
}
