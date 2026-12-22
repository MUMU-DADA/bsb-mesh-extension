import { IS_USERSCRIPT } from '../core/edition';
import { readKeyring, type Keyring } from './keyring';
import { readStoredIdentity, STORAGE_KEYS, type StoredIdentity } from './schema';

/**
 * Where the identities are kept (the list of `keyring.ts`, with their keys), so that scripts in
 * web pages cannot get at them.
 *
 * Chrome and Edge from version 140 on can close the extension's storage to page scripts
 * (`storage.local.setAccessLevel`): there the identity stays in `storage.local`. Firefox, and Chrome
 * and Edge before 140, cannot. There it is kept in the extension's own IndexedDB, which belongs to
 * the extension's address and is out of reach of a script that runs in a web page. (Firefox keeps
 * an extension's IndexedDB when the user clears browsing data, cookies and site data: seen with
 * Firefox 159.)
 *
 * Browsers update themselves: an identity made by Chrome 139 sits in IndexedDB, and the Chrome 140
 * that replaces it looks in `storage.local`. So whichever place is home, the other one is looked at
 * too, and what is found there is moved home (`settleRecord`). Never read one place only: the
 * user would get a new identity and lose the old ones.
 *
 * Versions before the list kept a single identity under a key of its own; it is still read, so
 * that it can join the list (the background worker does that, it has the code to name a key).
 *
 * Only the background worker uses this.
 */

const DB_NAME = 'bsb-mesh';
const STORE = 'kv';

function storageCanBeClosed(): boolean {
  try {
    return (
      typeof (browser.storage.local as unknown as { setAccessLevel?: unknown }).setAccessLevel ===
      'function'
    );
  } catch {
    return false;
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB is not available'));
  });
}

async function dbGet<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

async function dbSet(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function dbDelete(key: string): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Closes the extension's storage to scripts in web pages, where the browser can do that. */
export function closeStorageToPageScripts(): void {
  try {
    const area = browser.storage.local as unknown as {
      setAccessLevel?: (options: { accessLevel: string }) => Promise<void>;
    };
    void area.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' })?.catch(() => undefined);
  } catch {
    // Not supported by this browser: the identity is kept elsewhere, see above.
  }
}

/** One of the two places a record can be kept in. */
export interface Place<T> {
  get(): Promise<unknown>;
  set(value: T): Promise<void>;
  remove(): Promise<void>;
}

/** (The name the tests of the single identity know it by.) */
export type IdentityPlace = Place<StoredIdentity>;

function places<T>(key: string): { storage: Place<T>; db: Place<T> } {
  return {
    storage: {
      async get() {
        return (await browser.storage.local.get(key))[key];
      },
      async set(value) {
        await browser.storage.local.set({ [key]: value });
      },
      async remove() {
        await browser.storage.local.remove(key);
      },
    },
    // (The script edition holds no identity, and the database it could open is the website's.)
    db: IS_USERSCRIPT
      ? { get: async () => undefined, set: async () => undefined, remove: async () => undefined }
      : {
          get: () => dbGet<unknown>(key),
          set: (value) => dbSet(key, value),
          remove: () => dbDelete(key),
        },
  };
}

/**
 * A record wherever it was left, or `null` if there is none:
 *
 * - the storage can be closed (home is `storage`): a record that an older browser kept in the
 *   database is moved into the storage;
 * - it cannot (home is the database): a record found in the storage, within reach of page
 *   scripts, is moved into the database, and no copy is left behind there.
 *
 * `read` makes sense of what a place holds and answers `null` for "nothing here". A record is
 * only removed from where it was once the home is seen to hold it.
 */
export async function settleRecord<T>(
  closable: boolean,
  storage: Place<T>,
  db: Place<T>,
  read: (raw: unknown) => T | null,
  same: (a: T, b: T) => boolean,
): Promise<T | null> {
  const moveHome = async (found: T, home: Place<T>, away: Place<T>): Promise<T> => {
    await home.set(found);
    const moved = read(await home.get());
    if (!moved || !same(moved, found)) {
      return found;
    }
    await away.remove();
    return moved;
  };

  if (closable) {
    const here = read(await storage.get());
    if (here) {
      return here;
    }
    let older: T | null;
    try {
      older = read(await db.get());
    } catch {
      // No database in this browser: then nothing was ever kept there.
      older = null;
    }
    return older ? moveHome(older, storage, db) : null;
  }
  const own = read(await db.get());
  const leftRaw = await storage.get();
  if (leftRaw === undefined || leftRaw === null) {
    return own;
  }
  const left = read(leftRaw);
  if (!own && left) {
    return moveHome(left, db, storage);
  }
  await storage.remove();
  return own;
}

const readIdentity = (raw: unknown): StoredIdentity | null => {
  const identity = readStoredIdentity(raw as Partial<StoredIdentity> | undefined);
  return identity.masterSeedHex ? identity : null;
};

/** The single identity of earlier versions, wherever it was left (see `settleRecord`). */
export async function settleIdentity(
  closable: boolean,
  storage: IdentityPlace,
  db: IdentityPlace,
): Promise<StoredIdentity | undefined> {
  const found = await settleRecord(
    closable,
    storage,
    db,
    readIdentity,
    (a, b) => a.masterSeedHex === b.masterSeedHex,
  );
  return found ?? undefined;
}

const legacy = places<StoredIdentity>(STORAGE_KEYS.IDENTITY);
const ring = places<Keyring>(STORAGE_KEYS.KEYRING);

/** The one identity a version before the list of identities left behind, if any. */
export async function readIdentityRecord(): Promise<StoredIdentity | undefined> {
  return settleIdentity(storageCanBeClosed(), legacy.storage, legacy.db);
}

export async function writeIdentityRecord(identity: StoredIdentity): Promise<void> {
  await (storageCanBeClosed() ? legacy.storage : legacy.db).set(identity);
}

/** Removes the single identity of earlier versions from both places (after it joined the list). */
export async function removeIdentityRecord(): Promise<void> {
  await legacy.storage.remove();
  await legacy.db.remove().catch(() => undefined);
}

const readRing = (raw: unknown): Keyring | null => {
  const list = readKeyring(raw);
  return list.identities.length > 0 ? list : null;
};

/** The list of identities, moved to where this browser keeps it if it was left elsewhere. */
export async function readKeyringRecord(): Promise<Keyring | null> {
  return settleRecord(
    storageCanBeClosed(),
    ring.storage,
    ring.db,
    readRing,
    (a, b) =>
      a.activeId === b.activeId &&
      a.identities.length === b.identities.length &&
      a.identities.every((entry, index) => entry.keyId === b.identities[index]?.keyId),
  );
}

export async function writeKeyringRecord(list: Keyring): Promise<void> {
  await (storageCanBeClosed() ? ring.storage : ring.db).set(list);
}
