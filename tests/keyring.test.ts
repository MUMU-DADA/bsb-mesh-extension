import { describe, expect, it } from 'vitest';
import {
  activeIdentity,
  addIdentity,
  emptyKeyring,
  findIdentity,
  isFull,
  isRetiredIn,
  markRetired,
  MAX_IDENTITIES,
  readKeyring,
  removeIdentity,
  retiredAfter,
  sortedForDisplay,
  switchIdentity,
  updateIdentity,
  usableIdentities,
  type Keyring,
} from '../src/storage/keyring';
import { MAINNET_PROFILE } from '../src/core/networks';
import { freshIdentity } from '../src/storage/schema';

/** A seed and a key ID that only have to look right: nothing here works anything out. */
const seed = (n: number) => n.toString(16).padStart(2, '0').repeat(32);
const id = (n: number) => (n + 0x80).toString(16).padStart(2, '0').repeat(32);

/** Two networks: the one in use in most of these tests, and another one. */
const NET = 'e1'.repeat(32);
const OTHER_NET = 'e2'.repeat(32);

/** A list with `count` identities, added one after another (the last one is in use). */
function ringOf(count: number): Keyring {
  let ring = emptyKeyring();
  for (let n = 1; n <= count; n += 1) {
    ring = addIdentity(ring, freshIdentity(seed(n), `name ${n}`), id(n), n * 1_000, NET)!;
  }
  return ring;
}

describe('adding an identity', () => {
  it('keeps the earlier ones and puts the new one in use', () => {
    const ring = ringOf(3);
    expect(ring.identities.map((entry) => entry.keyId)).toEqual([id(1), id(2), id(3)]);
    expect(ring.activeId).toBe(id(3));
    expect(activeIdentity(ring)?.masterSeedHex).toBe(seed(3));
    expect(findIdentity(ring, id(1))?.masterSeedHex).toBe(seed(1));
  });

  it('remembers when each one was added and last used', () => {
    const ring = ringOf(2);
    expect(findIdentity(ring, id(1))).toMatchObject({ addedAt: 1_000, lastUsedAt: 1_000 });
    expect(findIdentity(ring, id(2))).toMatchObject({ addedAt: 2_000, lastUsedAt: 2_000 });
  });

  it('a key that is in the list already is not added twice: it is put in use', () => {
    const ring = addIdentity(ringOf(3), freshIdentity(seed(1), 'name 1'), id(1), 9_000, NET)!;
    expect(ring.identities).toHaveLength(3);
    expect(ring.activeId).toBe(id(1));
    expect(findIdentity(ring, id(1))).toMatchObject({ addedAt: 1_000, lastUsedAt: 9_000 });
  });

  it('one that is retired in this network is added, but the identity in use stays', () => {
    const retired = { ...freshIdentity(seed(7)), retiredIn: [NET] };
    const ring = addIdentity(ringOf(2), retired, id(7), 9_000, NET)!;
    expect(ring.identities).toHaveLength(3);
    expect(ring.activeId).toBe(id(2));
    expect(findIdentity(ring, id(7))?.retiredIn).toEqual([NET]);
  });

  it('one that is retired in another network only is put in use here', () => {
    const retired = { ...freshIdentity(seed(7)), retiredIn: [OTHER_NET] };
    const ring = addIdentity(ringOf(2), retired, id(7), 9_000, NET)!;
    expect(ring.activeId).toBe(id(7));
    expect(findIdentity(ring, id(7))).toMatchObject({ retiredIn: [OTHER_NET], lastUsedAt: 9_000 });
  });

  it(`stops at ${MAX_IDENTITIES}`, () => {
    const ring = ringOf(MAX_IDENTITIES);
    expect(isFull(ring)).toBe(true);
    expect(addIdentity(ring, freshIdentity(seed(50)), id(50), 1, NET)).toBeNull();
    // A key of the list can still be put in use through the same door.
    expect(addIdentity(ring, freshIdentity(seed(1)), id(1), 1, NET)?.activeId).toBe(id(1));
  });
});

describe('switching', () => {
  it('puts another identity of the list in use and notes when', () => {
    const ring = switchIdentity(ringOf(3), id(1), 7_000, NET)!;
    expect(ring.activeId).toBe(id(1));
    expect(findIdentity(ring, id(1))?.lastUsedAt).toBe(7_000);
    expect(ring.identities).toHaveLength(3);
  });

  it('refuses one that is not in the list', () => {
    expect(switchIdentity(ringOf(2), id(9), 1, NET)).toBeNull();
  });

  it('refuses one that is retired in the network in use, and only there', () => {
    const ring = markRetired(ringOf(3), id(1), NET);
    expect(switchIdentity(ring, id(1), 1, NET)).toBeNull();
    expect(switchIdentity(ring, id(1), 1, OTHER_NET)?.activeId).toBe(id(1));
  });
});

describe('retiring', () => {
  it('keeps the identity and its key, and leaves nothing in use if it was the one', () => {
    const ring = markRetired(ringOf(2), id(2), NET);
    expect(ring.activeId).toBeNull();
    expect(findIdentity(ring, id(2))).toMatchObject({ retiredIn: [NET], masterSeedHex: seed(2) });
    expect(usableIdentities(ring, NET).map((entry) => entry.keyId)).toEqual([id(1)]);
  });

  it('is a matter of one network: in every other one the identity goes on', () => {
    const ring = markRetired(ringOf(2), id(2), NET);
    expect(usableIdentities(ring, OTHER_NET).map((entry) => entry.keyId)).toEqual([id(1), id(2)]);
    expect(isRetiredIn(findIdentity(ring, id(2))!, NET)).toBe(true);
    expect(isRetiredIn(findIdentity(ring, id(2))!, OTHER_NET)).toBe(false);
  });

  it('can be done in one network after another, and once in each', () => {
    let ring = markRetired(ringOf(2), id(2), NET);
    ring = markRetired(ring, id(2), OTHER_NET);
    ring = markRetired(ring, id(2), NET);
    expect(findIdentity(ring, id(2))?.retiredIn).toEqual([NET, OTHER_NET]);
  });

  it('leaves the identity in use alone when another one is retired', () => {
    expect(markRetired(ringOf(2), id(1), NET).activeId).toBe(id(2));
  });
});

describe('what a node says about an identity', () => {
  it('a node that shows it as retired makes it retired in the network of that node', () => {
    expect(retiredAfter([], NET, true)).toEqual([NET]);
    expect(retiredAfter([OTHER_NET], NET, true)).toEqual([OTHER_NET, NET]);
    expect(retiredAfter([NET], NET, true)).toEqual([NET]);
  });

  it('a node that is behind does not bring a retired identity back', () => {
    expect(retiredAfter([NET], NET, false)).toEqual([NET]);
    expect(retiredAfter([NET], NET, undefined)).toEqual([NET]);
  });

  it('an identity in use stays in use', () => {
    expect(retiredAfter([], NET, false)).toEqual([]);
    expect(retiredAfter([], NET, undefined)).toEqual([]);
  });

  it('a node of one network says nothing about another network', () => {
    expect(retiredAfter([OTHER_NET], NET, false)).toEqual([OTHER_NET]);
  });
});

describe('removing', () => {
  it('takes an identity out of the list', () => {
    const ring = removeIdentity(ringOf(3), id(1))!;
    expect(ring.identities.map((entry) => entry.keyId)).toEqual([id(2), id(3)]);
    expect(ring.activeId).toBe(id(3));
  });

  it('never the one in use, so that there is always an identity', () => {
    expect(removeIdentity(ringOf(3), id(3))).toBeNull();
  });

  it('a retired one can go too', () => {
    const ring = removeIdentity(markRetired(ringOf(3), id(1), NET), id(1))!;
    expect(ring.identities).toHaveLength(2);
  });

  it('answers "not possible" for a key that is not there', () => {
    expect(removeIdentity(ringOf(2), id(9))).toBeNull();
  });
});

describe('changing what is kept about an identity', () => {
  it('changes its name and picture, never its key', () => {
    const ring = updateIdentity(ringOf(2), id(2), {
      ...freshIdentity(seed(99), 'renamed'),
      bio: 'hello',
    });
    expect(findIdentity(ring, id(2))).toMatchObject({
      displayName: 'renamed',
      bio: 'hello',
      masterSeedHex: seed(2),
      keyId: id(2),
      addedAt: 2_000,
    });
    expect(findIdentity(ring, id(1))?.displayName).toBe('name 1');
  });
});

describe('the order on the page', () => {
  it('the one in use first, then by last use, the retired ones last', () => {
    let ring = ringOf(4); // 4 is in use
    ring = switchIdentity(ring, id(2), 9_000, NET)!; // 2 in use now; 4 was used at 4000, 3 at 3000
    ring = markRetired(ring, id(4), NET);
    const order = (net: string) => sortedForDisplay(ring, net).map((entry) => entry.keyId);
    expect(order(NET)).toEqual([id(2), id(3), id(1), id(4)]);
    // In another network it is one like the others.
    expect(order(OTHER_NET)).toEqual([id(2), id(4), id(3), id(1)]);
  });
});

describe('reading what was stored', () => {
  it('gives back a stored list as it was', () => {
    const ring = markRetired(ringOf(3), id(1), NET);
    expect(readKeyring(JSON.parse(JSON.stringify(ring)))).toEqual(ring);
  });

  it('answers with an empty list for anything else', () => {
    for (const raw of [undefined, null, 'x', 7, {}, { identities: 'no' }]) {
      expect(readKeyring(raw)).toEqual(emptyKeyring());
    }
  });

  it('drops entries without a key or an ID, and the second of two with the same ID', () => {
    const good = ringOf(1).identities[0]!;
    const ring = readKeyring({
      activeId: id(1),
      identities: [
        good,
        { ...good, displayName: 'twin' },
        { ...good, keyId: id(2), masterSeedHex: null },
        { ...good, keyId: 'not an id' },
        null,
        'x',
      ],
    });
    expect(ring.identities).toHaveLength(1);
    expect(ring.identities[0]?.displayName).toBe('name 1');
    expect(ring.activeId).toBe(id(1));
  });

  it('forgets an identity "in use" that is not in the list', () => {
    const ring = readKeyring({ activeId: id(9), identities: ringOf(2).identities });
    expect(ring.activeId).toBeNull();
    expect(ring.identities).toHaveLength(2);
  });

  it('fills in what an entry of an older version lacks', () => {
    const ring = readKeyring({
      activeId: id(1),
      identities: [{ masterSeedHex: seed(1), keyId: id(1), displayName: 'old' }],
    });
    expect(ring.identities[0]).toMatchObject({
      displayName: 'old',
      bio: null,
      avatar: null,
      retiredIn: [],
      addedAt: 0,
      lastUsedAt: 0,
    });
  });

  it('an identity an older version called retired is retired in the main network', () => {
    const old = { masterSeedHex: seed(1), keyId: id(1), displayName: 'old', deactivated: true };
    const ring = readKeyring({ activeId: id(1), identities: [old] });
    expect(ring.identities[0]?.retiredIn).toEqual([MAINNET_PROFILE.networkId]);
    expect(ring.identities[0]).not.toHaveProperty('deactivated');
    // Written back and read again it says the same.
    expect(readKeyring(JSON.parse(JSON.stringify(ring)))).toEqual(ring);
  });
});
