import { describe, expect, it } from 'vitest';
import { settleIdentity, settleRecord, type IdentityPlace, type Place } from '../src/storage/identity-store';
import { addIdentity, emptyKeyring, readKeyring, type Keyring } from '../src/storage/keyring';
import { freshIdentity, type StoredIdentity } from '../src/storage/schema';

const SEED = 'ab'.repeat(32);
const OTHER_SEED = 'cd'.repeat(32);

function identity(seed: string, name: string | null = null): StoredIdentity {
  return { ...freshIdentity(seed, name), displayProfileRev: name ? 7 : 0, bio: name ? 'hello' : null };
}

/** A place in memory that counts how often it is used. */
function place(initial?: Partial<StoredIdentity>, options: { keeps?: boolean; broken?: boolean } = {}) {
  const state = { value: initial, gets: 0, sets: 0, removes: 0 };
  const api: IdentityPlace = {
    async get() {
      state.gets += 1;
      if (options.broken) throw new Error('not available');
      return state.value;
    },
    async set(next) {
      state.sets += 1;
      if (options.keeps !== false) state.value = next;
    },
    async remove() {
      state.removes += 1;
      state.value = undefined;
    },
  };
  return { api, state };
}

describe('a browser that can close its storage (Chrome and Edge from 140)', () => {
  it('uses the identity in the storage and leaves the database alone', async () => {
    const storage = place(identity(SEED, 'mumu'));
    const db = place();
    expect(await settleIdentity(true, storage.api, db.api)).toEqual(identity(SEED, 'mumu'));
    expect(db.state.gets).toBe(0);
  });

  it('brings home the identity an older browser kept in the database', async () => {
    // Made by Chrome 139 or older, read after the browser updated itself.
    const storage = place();
    const db = place(identity(SEED, 'mumu'));
    expect(await settleIdentity(true, storage.api, db.api)).toEqual(identity(SEED, 'mumu'));
    expect(storage.state.value).toEqual(identity(SEED, 'mumu'));
    expect(db.state.value).toBeUndefined();
    // The next read needs the storage only.
    expect(await settleIdentity(true, storage.api, db.api)).toEqual(identity(SEED, 'mumu'));
    expect(db.state.gets).toBe(1);
  });

  it('keeps the old copy if the storage did not take it', async () => {
    const storage = place(undefined, { keeps: false });
    const db = place(identity(SEED));
    expect((await settleIdentity(true, storage.api, db.api))?.masterSeedHex).toBe(SEED);
    expect(db.state.value?.masterSeedHex).toBe(SEED);
    expect(db.state.removes).toBe(0);
  });

  it('answers "none yet" when there is none anywhere', async () => {
    expect(await settleIdentity(true, place().api, place().api)).toBeUndefined();
  });

  it('does not fail where there is no database', async () => {
    expect(await settleIdentity(true, place().api, place(undefined, { broken: true }).api)).toBeUndefined();
  });
});

describe('a browser that cannot (Firefox; Chrome and Edge before 140)', () => {
  it('uses the identity in the database', async () => {
    const storage = place();
    const db = place(identity(SEED, 'mumu'));
    expect(await settleIdentity(false, storage.api, db.api)).toEqual(identity(SEED, 'mumu'));
    expect(storage.state.sets).toBe(0);
  });

  it('moves an identity out of the storage, where page scripts could read it', async () => {
    const storage = place(identity(SEED, 'mumu'));
    const db = place();
    expect(await settleIdentity(false, storage.api, db.api)).toEqual(identity(SEED, 'mumu'));
    expect(db.state.value).toEqual(identity(SEED, 'mumu'));
    expect(storage.state.value).toBeUndefined();
  });

  it('keeps it in the storage if the database did not take it', async () => {
    const storage = place(identity(SEED));
    const db = place(undefined, { keeps: false });
    expect((await settleIdentity(false, storage.api, db.api))?.masterSeedHex).toBe(SEED);
    expect(storage.state.value?.masterSeedHex).toBe(SEED);
  });

  it('lets the database win when both hold one, and leaves no copy in the storage', async () => {
    const storage = place(identity(OTHER_SEED));
    const db = place(identity(SEED));
    expect((await settleIdentity(false, storage.api, db.api))?.masterSeedHex).toBe(SEED);
    expect(storage.state.value).toBeUndefined();
  });
});

describe('the same identity through a browser update', () => {
  it('survives Chrome 139 -> 140', async () => {
    const storage = place();
    const db = place();
    // Chrome 139: made and kept in the database.
    await db.api.set(identity(SEED, 'mumu'));
    expect((await settleIdentity(false, storage.api, db.api))?.masterSeedHex).toBe(SEED);
    // Chrome 140 takes over the same profile.
    expect(await settleIdentity(true, storage.api, db.api)).toEqual(identity(SEED, 'mumu'));
    expect(await settleIdentity(true, storage.api, db.api)).toEqual(identity(SEED, 'mumu'));
  });
});

describe('the list of identities through a browser update', () => {
  /** A place in memory for a list. */
  function listPlace() {
    const state: { value: Keyring | undefined } = { value: undefined };
    const api: Place<Keyring> = {
      async get() {
        return state.value;
      },
      async set(next) {
        state.value = next;
      },
      async remove() {
        state.value = undefined;
      },
    };
    return { api, state };
  }
  const read = (raw: unknown) => {
    const list = readKeyring(raw);
    return list.identities.length > 0 ? list : null;
  };
  const same = (a: Keyring, b: Keyring) =>
    a.activeId === b.activeId && a.identities.length === b.identities.length;

  it('survives Chrome 139 -> 140 with every identity and the one in use', async () => {
    const net = 'ee'.repeat(32);
    let list = addIdentity(emptyKeyring(), identity(SEED, 'mumu'), 'aa'.repeat(32), 1_000, net)!;
    list = addIdentity(list, identity(OTHER_SEED, 'second'), 'bb'.repeat(32), 2_000, net)!;
    const storage = listPlace();
    const db = listPlace();
    // Chrome 139 keeps the list in the database.
    await db.api.set(list);
    expect(await settleRecord(false, storage.api, db.api, read, same)).toEqual(list);
    expect(storage.state.value).toBeUndefined();
    // Chrome 140 takes over the same profile: the list moves into the storage it can close.
    expect(await settleRecord(true, storage.api, db.api, read, same)).toEqual(list);
    expect(storage.state.value).toEqual(list);
    expect(db.state.value).toBeUndefined();
    expect(await settleRecord(true, storage.api, db.api, read, same)).toEqual(list);
  });

  it('answers "none yet" for an empty list', async () => {
    const storage = listPlace();
    const db = listPlace();
    await storage.api.set(emptyKeyring());
    expect(await settleRecord(true, storage.api, db.api, read, same)).toBeNull();
  });
});
