import { describe, expect, it } from 'vitest';
import { getMessages } from '../src/i18n';
import { shortCount, timeInOneUnit } from '../src/ui/figures';

const zh = getMessages('zh-CN').popup.work.units;
const en = getMessages('en').popup.work.units;

describe('a time in the one unit that suits it', () => {
  it('goes from minutes to hours, days and years', () => {
    expect(timeInOneUnit(zh, 0, 'zh-CN')).toEqual(['0', '分钟']);
    expect(timeInOneUnit(zh, 59.4, 'zh-CN')).toEqual(['59', '分钟']);
    expect(timeInOneUnit(zh, 60, 'zh-CN')).toEqual(['1', '小时']);
    expect(timeInOneUnit(zh, 255, 'zh-CN')).toEqual(['4.3', '小时']);
    expect(timeInOneUnit(zh, 48 * 60, 'zh-CN')).toEqual(['2', '天']);
    expect(timeInOneUnit(zh, 26_208, 'zh-CN')).toEqual(['18.2', '天']);
    expect(timeInOneUnit(zh, 700 * 1440, 'zh-CN')).toEqual(['700', '天']);
    expect(timeInOneUnit(zh, 730 * 1440, 'zh-CN')).toEqual(['2', '年']);
    expect(timeInOneUnit(en, 400_000 * 1440, 'en')).toEqual(['1,095', 'years']);
  });

  it('one hour is not "1 hours" in English', () => {
    expect(timeInOneUnit(en, 61, 'en')).toEqual(['1', 'hour']);
    expect(timeInOneUnit(en, 66, 'en')).toEqual(['1.1', 'hours']);
    expect(timeInOneUnit(en, 1, 'en')).toEqual(['1', 'min']);
  });

  it('never says "60 minutes": just under the hour is still 59', () => {
    expect(timeInOneUnit(en, 59.9, 'en')).toEqual(['59', 'min']);
  });

  it('takes anything that is no time for none', () => {
    expect(timeInOneUnit(en, Number.NaN, 'en')).toEqual(['0', 'min']);
    expect(timeInOneUnit(en, -5, 'en')).toEqual(['0', 'min']);
  });
});

describe('a count', () => {
  it('in full below a million, in short above', () => {
    expect(shortCount(0, 'en')).toBe('0');
    expect(shortCount(12_345, 'en')).toBe('12,345');
    expect(shortCount(999_999, 'zh-CN')).toBe('999,999');
    expect(shortCount(1_234_567, 'en')).toBe('1.2M');
    expect(shortCount(1_234_567, 'zh-CN')).toBe('123.5万');
  });
});
