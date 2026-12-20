import { describe, expect, it } from 'vitest';
import { NO_AVATAR } from '../src/core/avatar';
import {
  keepNetworks,
  partsToGive,
  readProfileSync,
  startingState,
  withGiven,
  type IdentityProfile,
} from '../src/core/profile-sync';

const MAIN = 'aa'.repeat(32);
const LAB = 'bb'.repeat(32);
const KEY = '11'.repeat(32);
const KEY2 = '22'.repeat(32);
const PICTURE = { palette: '#ffffff', pixels: 'AAAA' };

function identity(over: Partial<IdentityProfile> = {}): IdentityProfile {
  return {
    displayName: 'Mumu',
    displayProfileRev: 40,
    bio: 'hello',
    bioRev: 41,
    avatar: PICTURE,
    avatarRev: 42,
    ...over,
  };
}

describe('what a network is given of an identity', () => {
  it('a network never given anything gets every part there is', () => {
    expect(partsToGive(identity(), undefined)).toEqual(['name', 'bio', 'avatar']);
    expect(partsToGive(identity({ bio: null, avatar: NO_AVATAR }), undefined)).toEqual(['name']);
    // (A name the network does not have yet is claimed separately.)
    expect(partsToGive(identity({ displayName: null, avatar: null }), undefined)).toEqual(['bio']);
  });

  it('a network given parts before gets those changed since, clearing included', () => {
    const given = { name: 40, bio: 41, avatar: 42 };
    expect(partsToGive(identity(), given)).toEqual([]);
    expect(partsToGive(identity({ displayProfileRev: 50 }), given)).toEqual(['name']);
    const cleared = identity({ bio: null, bioRev: 60, avatar: NO_AVATAR, avatarRev: 61 });
    expect(partsToGive(cleared, given)).toEqual(['bio', 'avatar']);
    // An older revision here than there (given by this browser before an import): nothing.
    expect(partsToGive(identity(), { name: 99, bio: 99, avatar: 99 })).toEqual([]);
  });

  it('the network in use when this version first runs has everything already', () => {
    const one = { ...identity(), keyId: KEY };
    const two = { ...identity({ displayName: null, displayProfileRev: 0 }), keyId: KEY2 };
    const state = startingState(MAIN, [one, two]);
    expect(partsToGive(one, state[MAIN]?.[KEY])).toEqual([]);
    expect(partsToGive(two, state[MAIN]?.[KEY2])).toEqual([]);
    // Any other network has nothing.
    expect(partsToGive(one, state[LAB]?.[KEY])).toEqual(['name', 'bio', 'avatar']);
  });

  it('notes what was given without ever going back', () => {
    let state = withGiven({}, LAB, KEY, { name: 40 });
    expect(state[LAB]?.[KEY]).toEqual({ name: 40, bio: 0, avatar: 0 });
    state = withGiven(state, LAB, KEY, { name: 30, bio: 41 });
    expect(state[LAB]?.[KEY]).toEqual({ name: 40, bio: 41, avatar: 0 });
    state = withGiven(state, MAIN, KEY2, { avatar: 5 });
    expect(Object.keys(state).sort()).toEqual([MAIN, LAB].sort());
    expect(keepNetworks(state, [MAIN])).toEqual({ [MAIN]: { [KEY2]: { name: 0, bio: 0, avatar: 5 } } });
  });

  it('reads the stored record, or nothing if this version has not run yet', () => {
    expect(readProfileSync(undefined)).toBeNull();
    expect(readProfileSync([])).toBeNull();
    expect(
      readProfileSync({
        [LAB]: { [KEY]: { name: 3, bio: -1, avatar: 'x' }, short: { name: 1 } },
        notanid: { [KEY]: { name: 1 } },
      }),
    ).toEqual({ [LAB]: { [KEY]: { name: 3, bio: 0, avatar: 0 } } });
  });
});
