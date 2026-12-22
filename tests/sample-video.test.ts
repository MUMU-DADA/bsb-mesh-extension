import { describe, expect, it } from 'vitest';
import { CATEGORY_METAS, getAllowedBehaviorsForCategory } from '../src/core/categories';
import type { BuiltinCategory, CategoryBehavior } from '../src/core/types';
import { getMessages } from '../src/i18n';
import { createDefaultSettings } from '../src/storage/schema';
import {
  behaviorOf,
  effectOf,
  outcomeOf,
  SAMPLE_CHAPTERS,
  SAMPLE_LENGTH,
  SAMPLE_SEGMENTS,
} from '../src/ui/sample-video';

const find = (category: BuiltinCategory) => SAMPLE_SEGMENTS.find((s) => s.category === category)!;
const having = (category: BuiltinCategory, behavior: CategoryBehavior) => {
  const settings = createDefaultSettings();
  settings.categoryBehaviors = { ...settings.categoryBehaviors, [category]: behavior };
  return settings;
};

describe('the made-up video of the settings page', () => {
  it('has one place for every kind of segment that can have one, in order and apart', () => {
    const wanted = CATEGORY_METAS.filter((m) => m.group === 'skip' || m.group === 'highlight');
    expect(SAMPLE_SEGMENTS.map((s) => s.category).sort()).toEqual(wanted.map((m) => m.id).sort());
    let before = -1;
    for (const { category, start, end } of SAMPLE_SEGMENTS) {
      expect(start, category).toBeGreaterThan(before);
      expect(end, category).toBeLessThanOrEqual(SAMPLE_LENGTH);
      if (category === 'poi_highlight') expect(end).toBe(start);
      else expect(end, category).toBeGreaterThan(start);
      before = end;
    }
  });

  it('has a name for each of its chapters in every language', () => {
    expect(SAMPLE_CHAPTERS[0]).toBe(0);
    expect([...SAMPLE_CHAPTERS].sort((a, b) => a - b)).toEqual([...SAMPLE_CHAPTERS]);
    expect(SAMPLE_CHAPTERS.at(-1)).toBeLessThan(SAMPLE_LENGTH);
    for (const locale of ['zh-CN', 'en'] as const) {
      expect(getMessages(locale).options.preview.chapters).toHaveLength(SAMPLE_CHAPTERS.length);
    }
  });

  it('adds up what a new user gets: sponsors and empty parts are skipped', () => {
    const sponsor = find('sponsor');
    const padding = find('padding');
    expect(outcomeOf(createDefaultSettings())).toEqual({
      skipped: sponsor.end - sponsor.start + (padding.end - padding.start),
      counts: { auto_skip: 2, manual_skip: 5, mute: 1, show_only: 3, ignore: 0 },
    });
  });

  it('follows every choice the settings page offers', () => {
    const before = outcomeOf(createDefaultSettings());
    for (const segment of SAMPLE_SEGMENTS) {
      if (segment.category === 'poi_highlight') continue;
      const length = segment.end - segment.start;
      const was = behaviorOf(createDefaultSettings(), segment.category);
      for (const behavior of getAllowedBehaviorsForCategory(segment.category)) {
        const after = outcomeOf(having(segment.category, behavior));
        const change = (behavior === 'auto_skip' ? length : 0) - (was === 'auto_skip' ? length : 0);
        expect(after.skipped - before.skipped, `${segment.category} ${behavior}`).toBe(change);
        expect(Object.values(after.counts).reduce((a, b) => a + b)).toBe(SAMPLE_SEGMENTS.length - 1);
      }
    }
  });

  it('leaves segments shorter than the limit alone, as the player does', () => {
    const padding = find('padding');
    const limit = (seconds: number) => ({ ...createDefaultSettings(), minSkipDurationSec: seconds });
    expect(effectOf(limit(padding.end - padding.start), padding)).toBe('auto_skip');
    expect(effectOf(limit(padding.end - padding.start + 1), padding)).toBe('show_only');
    // The limit is about skipping by itself: nothing else is touched by it.
    expect(effectOf(limit(60), find('intro'))).toBe('manual_skip');
    expect(effectOf(limit(60), find('jumpscare'))).toBe('mute');
  });

  it('takes a stored choice that is no longer allowed for the first one that is', () => {
    const settings = having('jumpscare', 'auto_skip');
    expect(getAllowedBehaviorsForCategory('jumpscare')).not.toContain('auto_skip');
    expect(behaviorOf(settings, 'jumpscare')).toBe(getAllowedBehaviorsForCategory('jumpscare')[0]);
  });
});
