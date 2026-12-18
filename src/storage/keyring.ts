/**
 * The identities this browser holds. There used to be one; replacing it threw the old key away,
 * and with it whatever the user had built up under it. Now a new or imported identity is added to
 * a list and the old ones stay: the user switches between them, downloads any key, and only
 * removing an entry lets a key go.
 *
 * An identity that was retired for the whole network stays in the list too (greyed in the page):
 * it cannot be switched to, but its key is kept, should a way to bring it back ever be wanted.
 *
 * Plain functions over plain data; where the list is kept is `identity-store.ts`'s business.
 */
import { readStoredIdentity, type StoredIdentity } from './schema';

/** One entry of the list: the identity, the ID its key gives it, and when it was added and used. */
export interface KeptIdentity extends StoredIdentity {
  /** Public key ID (64 hex characters), worked out from the seed once and kept. */
  keyId: string;
  addedAt: number;
  lastUsedAt: number;
}

export interface Keyring {
  /** The identity in use; `null` only before the first one is made. */
  activeId: string | null;
  identities: KeptIdentity[];
}

/** More than anybody needs, few enough to look through. */
export const MAX_IDENTITIES = 12;

export function emptyKeyring(): Keyring {
  return { activeId: null, identities: [] };
}

const isKeyId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

/** Stored data of any shape as a list that can be used; entries without key or ID are dropped. */
export function readKeyring(raw: unknown): Keyring {
  const stored = raw as Partial<Keyring> | undefined;
  if (!stored || typeof stored !== 'object' || !Array.isArray(stored.identities)) {
    return emptyKeyring();
  }
  const seen = new Set<string>();
  const identities: KeptIdentity[] = [];
  for (const entry of stored.identities) {
    const identity = readStoredIdentity(entry as Partial<StoredIdentity>);
    const keyId = (entry as Partial<KeptIdentity> | null)?.keyId;
    if (!identity.masterSeedHex || !isKeyId(keyId) || seen.has(keyId)) continue;
    seen.add(keyId);
    const time = (value: unknown) => (typeof value === 'number' && value > 0 ? value : 0);
    identities.push({
      ...identity,
      keyId,
      addedAt: time((entry as KeptIdentity).addedAt),
      lastUsedAt: time((entry as KeptIdentity).lastUsedAt),
    });
  }
  const activeId =
    isKeyId(stored.activeId) && seen.has(stored.activeId) ? stored.activeId : null;
  return { activeId, identities };
}

export function activeIdentity(ring: Keyring): KeptIdentity | null {
  return ring.identities.find((entry) => entry.keyId === ring.activeId) ?? null;
}

export function findIdentity(ring: Keyring, keyId: string): KeptIdentity | null {
  return ring.identities.find((entry) => entry.keyId === keyId) ?? null;
}

/** Those that can be used: not retired for the whole network. */
export function usableIdentities(ring: Keyring): KeptIdentity[] {
  return ring.identities.filter((entry) => !entry.deactivated);
}

export function isFull(ring: Keyring): boolean {
  return ring.identities.length >= MAX_IDENTITIES;
}

/**
 * Adds an identity (or brings the entry of the same key up to date) and, unless it is retired,
 * makes it the one in use. `null`: the list is full.
 */
export function addIdentity(
  ring: Keyring,
  identity: StoredIdentity,
  keyId: string,
  now: number,
): Keyring | null {
  const known = findIdentity(ring, keyId);
  if (!known && isFull(ring)) return null;
  const entry: KeptIdentity = {
    ...(known ?? {}),
    ...identity,
    keyId,
    addedAt: known?.addedAt || now,
    lastUsedAt: identity.deactivated ? (known?.lastUsedAt ?? 0) : now,
  };
  const identities = known
    ? ring.identities.map((other) => (other.keyId === keyId ? entry : other))
    : [...ring.identities, entry];
  return { activeId: entry.deactivated ? ring.activeId : keyId, identities };
}

/** Changes what is kept about one identity (its name, picture, …); the key itself never changes. */
export function updateIdentity(
  ring: Keyring,
  keyId: string,
  next: StoredIdentity,
): Keyring {
  return {
    ...ring,
    identities: ring.identities.map((entry) =>
      entry.keyId === keyId ? { ...entry, ...next, masterSeedHex: entry.masterSeedHex } : entry,
    ),
  };
}

/** Makes another identity of the list the one in use. `null`: not in the list, or retired. */
export function switchIdentity(ring: Keyring, keyId: string, now: number): Keyring | null {
  const target = findIdentity(ring, keyId);
  if (!target || target.deactivated) return null;
  return {
    activeId: keyId,
    identities: ring.identities.map((entry) =>
      entry.keyId === keyId ? { ...entry, lastUsedAt: now } : entry,
    ),
  };
}

/**
 * Takes an identity out of the list: its key is gone from this browser. The one in use cannot be
 * removed (switch first), so there is always an identity. `null`: not possible.
 */
export function removeIdentity(ring: Keyring, keyId: string): Keyring | null {
  if (keyId === ring.activeId || !findIdentity(ring, keyId)) return null;
  return { ...ring, identities: ring.identities.filter((entry) => entry.keyId !== keyId) };
}

/**
 * Whether an identity counts as retired once a node was asked about it. Retired here stays
 * retired: a node that has not heard of the retiring yet (and still answers "in use") must not
 * bring it back, or the identity would be unlocked for as long as that node is behind. Removing
 * the identity and importing its key again asks the network afresh.
 */
export function retiredAfter(known: boolean, nodeSays: boolean | undefined): boolean {
  return known || nodeSays === true;
}

/** Marks an identity as retired for the whole network. It stays in the list, key and all. */
export function markRetired(ring: Keyring, keyId: string): Keyring {
  return {
    activeId: ring.activeId === keyId ? null : ring.activeId,
    identities: ring.identities.map((entry) =>
      entry.keyId === keyId ? { ...entry, deactivated: true } : entry,
    ),
  };
}

/** The list for the page: the one in use first, then by last use; the retired ones at the end. */
export function sortedForDisplay(ring: Keyring): KeptIdentity[] {
  const rank = (entry: KeptIdentity) =>
    entry.keyId === ring.activeId ? 0 : entry.deactivated ? 2 : 1;
  return [...ring.identities].sort(
    (a, b) => rank(a) - rank(b) || b.lastUsedAt - a.lastUsedAt || a.addedAt - b.addedAt,
  );
}
