import { describe, expect, it } from 'vitest';
import {
  activeIdentity,
  addIdentity,
  emptyKeyring,
  findIdentity,
  isFull,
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
import { freshIdentity } from '../src/storage/schema';

/** A seed and a key ID that only have to look right: nothing here works anything out. */
const seed = (n: number) => n.toString(16).padStart(2, '0').repeat(32);
const id = (n: number) => (n + 0x80).toString(16).padStart(2, '0').repeat(32);

/** A list with `count` identities, added one after another (the last one is in use). */
function ringOf(count: number): Keyring {
  let ring = emptyKeyring();
  for (let n = 1; n <= count; n += 1) {
    ring = addIdentity(ring, freshIdentity(seed(n), `name ${n}`), id(n), n * 1_000)!;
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
    const ring = addIdentity(ringOf(3), freshIdentity(seed(1), 'name 1'), id(1), 9_000)!;
    expect(ring.identities).toHaveLength(3);
    expect(ring.activeId).toBe(id(1));
    expect(findIdentity(ring, id(1))).toMatchObject({ addedAt: 1_000, lastUsedAt: 9_000 });
  });

  it('a retired one is added, but the identity in use stays', () => {
    const ring = addIdentity(
      ringOf(2),
      { ...freshIdentity(seed(7)), deactivated: true },
      id(7),
      9_000,
    )!;
    expect(ring.identities).toHaveLength(3);
    expect(ring.activeId).toBe(id(2));
    expect(findIdentity(ring, id(7))?.deactivated).toBe(true);
  });

  it(`stops at ${MAX_IDENTITIES}`, () => {
    const ring = ringOf(MAX_IDENTITIES);
    expect(isFull(ring)).toBe(true);
    expect(addIdentity(ring, freshIdentity(seed(50)), id(50), 1)).toBeNull();
    // A key of the list can still be put in use through the same door.
    expect(addIdentity(ring, freshIdentity(seed(1)), id(1), 1)?.activeId).toBe(id(1));
  });
});

describe('switching', () => {
  it('puts another identity of the list in use and notes when', () => {
    const ring = switchIdentity(ringOf(3), id(1), 7_000)!;
    expect(ring.activeId).toBe(id(1));
    expect(findIdentity(ring, id(1))?.lastUsedAt).toBe(7_000);
    expect(ring.identities).toHaveLength(3);
  });

  it('refuses one that is not in the list', () => {
    expect(switchIdentity(ringOf(2), id(9), 1)).toBeNull();
  });

  it('refuses a retired one', () => {
    const ring = markRetired(ringOf(3), id(1));
    expect(switchIdentity(ring, id(1), 1)).toBeNull();
  });
});

describe('retiring', () => {
  it('keeps the identity and its key, and leaves nothing in use if it was the one', () => {
    const ring = markRetired(ringOf(2), id(2));
    expect(ring.activeId).toBeNull();
    expect(findIdentity(ring, id(2))).toMatchObject({ deactivated: true, masterSeedHex: seed(2) });
    expect(usableIdentities(ring).map((entry) => entry.keyId)).toEqual([id(1)]);
  });

  it('leaves the identity in use alone when another one is retired', () => {
    expect(markRetired(ringOf(2), id(1)).activeId).toBe(id(2));
  });
});

describe('what a node says about an identity', () => {
  it('a node that shows it as retired makes it retired here', () => {
    expect(retiredAfter(false, true)).toBe(true);
  });

  it('a node that is behind does not bring a retired identity back', () => {
    expect(retiredAfter(true, false)).toBe(true);
    expect(retiredAfter(true, undefined)).toBe(true);
  });

  it('an identity in use stays in use', () => {
    expect(retiredAfter(false, false)).toBe(false);
    expect(retiredAfter(false, undefined)).toBe(false);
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
    const ring = removeIdentity(markRetired(ringOf(3), id(1)), id(1))!;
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
    ring = switchIdentity(ring, id(2), 9_000)!; // 2 in use now; 4 was used at 4000, 3 at 3000
    ring = markRetired(ring, id(4));
    expect(sortedForDisplay(ring).map((entry) => entry.keyId)).toEqual([id(2), id(3), id(1), id(4)]);
  });
});

describe('reading what was stored', () => {
  it('gives back a stored list as it was', () => {
    const ring = markRetired(ringOf(3), id(1));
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
      deactivated: false,
      addedAt: 0,
      lastUsedAt: 0,
    });
  });
});
