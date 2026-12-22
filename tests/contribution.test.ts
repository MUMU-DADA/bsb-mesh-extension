import { describe, expect, it } from 'vitest';
import {
  CONTRIBUTION_FRESH_MS,
  contributionOf,
  hasContributed,
  isOlderThan,
  keepContributions,
  readContributions,
  withContribution,
  withOldContribution,
  type ContributionRecord,
} from '../src/core/contribution';

const NET = 'e1'.repeat(32);
const OTHER_NET = 'e2'.repeat(32);
const KEY = 'a1'.repeat(32);
const OTHER_KEY = 'a2'.repeat(32);
const NOW = 1_800_000_000_000;

const figures = (segments: number, at = NOW) => ({ segments, skips: segments * 40, minutesSaved: 7.5, at });
const none = { name: 0, bio: 0, avatar: 0 };

describe('what a node answers', () => {
  it('is kept with the time it was said', () => {
    expect(contributionOf({ segmentCount: 12, viewCount: 480, minutesSaved: 96.4 }, NOW)).toEqual({
      segments: 12,
      skips: 480,
      minutesSaved: 96.4,
      at: NOW,
    });
  });

  it('a node that leaves figures out, or sends nonsense, counts as nothing', () => {
    expect(contributionOf({}, NOW)).toEqual({ segments: 0, skips: 0, minutesSaved: 0, at: NOW });
    const odd = { segmentCount: -3, viewCount: Number.NaN, minutesSaved: 'x' as unknown as number };
    expect(contributionOf(odd, NOW)).toEqual({ segments: 0, skips: 0, minutesSaved: 0, at: NOW });
  });
});

describe('whether an identity has contributed in a network', () => {
  it('somebody who only watches has not: nothing is asked about them', () => {
    expect(hasContributed(undefined, undefined)).toBe(false);
    expect(hasContributed(none, undefined)).toBe(false);
    expect(hasContributed(none, { ...figures(0), skips: 0 })).toBe(false);
  });

  it('a name, an introduction or a picture given to the network says so', () => {
    expect(hasContributed({ ...none, name: 1 }, undefined)).toBe(true);
    expect(hasContributed({ ...none, bio: 4 }, undefined)).toBe(true);
    expect(hasContributed({ ...none, avatar: 9 }, undefined)).toBe(true);
  });

  it('so do figures the network gave before', () => {
    expect(hasContributed(undefined, figures(3))).toBe(true);
  });
});

describe('when the figures are asked for again', () => {
  it('not within the hour', () => {
    expect(isOlderThan(figures(1, NOW - CONTRIBUTION_FRESH_MS + 1), CONTRIBUTION_FRESH_MS, NOW)).toBe(false);
    expect(isOlderThan(figures(1, NOW - CONTRIBUTION_FRESH_MS), CONTRIBUTION_FRESH_MS, NOW)).toBe(true);
  });

  it('if there are none, or the clock was set back', () => {
    expect(isOlderThan(undefined, CONTRIBUTION_FRESH_MS, NOW)).toBe(true);
    expect(isOlderThan(figures(1, NOW + 5_000), CONTRIBUTION_FRESH_MS, NOW)).toBe(true);
  });

  it('after the identity has added something, though the old figures stay to be shown', () => {
    const record = withOldContribution({ [NET]: { [KEY]: figures(3) } }, NET, KEY);
    expect(record[NET]?.[KEY]).toEqual({ ...figures(3), at: 0 });
    expect(isOlderThan(record[NET]?.[KEY], CONTRIBUTION_FRESH_MS, NOW)).toBe(true);
  });
});

describe('the record', () => {
  const full: ContributionRecord = {
    [NET]: { [KEY]: figures(3), [OTHER_KEY]: figures(5) },
    [OTHER_NET]: { [KEY]: figures(8) },
  };

  it('keeps each network and each identity apart', () => {
    const record = withContribution(full, OTHER_NET, OTHER_KEY, figures(1));
    expect(record[NET]).toEqual(full[NET]);
    expect(record[OTHER_NET]).toEqual({ [KEY]: figures(8), [OTHER_KEY]: figures(1) });
    // (The record it was made from is as it was.)
    expect(full[OTHER_NET]).toEqual({ [KEY]: figures(8) });
  });

  it('marking figures old does nothing where there are none', () => {
    expect(withOldContribution(full, OTHER_NET, OTHER_KEY)).toBe(full);
  });

  it('drops networks and identities that are gone from their lists', () => {
    expect(keepContributions(full, [NET], [KEY])).toEqual({ [NET]: { [KEY]: figures(3) } });
    expect(keepContributions(full, [NET, OTHER_NET], [KEY, OTHER_KEY])).toEqual(full);
    expect(keepContributions(full, [], [KEY])).toEqual({});
  });

  it('is read back as it was written', () => {
    expect(readContributions(JSON.parse(JSON.stringify(full)))).toEqual(full);
  });

  it('can be read whatever is found there', () => {
    for (const raw of [undefined, null, 'x', 7, []]) {
      expect(readContributions(raw)).toEqual({});
    }
    expect(
      readContributions({
        nonsense: { [KEY]: figures(1) },
        [OTHER_NET]: 'x',
        [NET]: { [KEY]: { segments: '9', skips: -1 }, nonsense: figures(1), [OTHER_KEY]: null },
      }),
    ).toEqual({ [NET]: { [KEY]: { segments: 0, skips: 0, minutesSaved: 0, at: 0 } } });
  });
});
