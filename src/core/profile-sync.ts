/**
 * The identity is the same in every network (`core/networks.ts`), and so is what it says about
 * itself: its name, its introduction and its picture. A network is given them when the identity
 * writes there (a segment or a vote), and given them again when one of them was changed while
 * another network was in use. Nothing goes to a network the identity does not write to.
 *
 * Kept per network and per identity: the revision of each part that network was last given from
 * this browser. A part whose revision here is newer goes there. A network that was never given
 * anything of an identity gets every part the identity has.
 *
 * Plain functions over plain data; the background worker keeps the record and does the sending.
 */
import { isNoAvatar } from './avatar';
import type { AvatarBody } from './avatar';

export type ProfilePart = 'name' | 'bio' | 'avatar';
export const PROFILE_PARTS: readonly ProfilePart[] = ['name', 'bio', 'avatar'];

/** The revisions of the parts one network was last given of one identity. */
export interface GivenRevs {
  name: number;
  bio: number;
  avatar: number;
}

/** network ID -> key ID -> what that network was given. */
export type ProfileSyncState = Record<string, Record<string, GivenRevs>>;

/** What of an identity is looked at here (a part of `StoredIdentity`). */
export interface IdentityProfile {
  displayName: string | null;
  displayProfileRev: number;
  bio: string | null;
  bioRev: number;
  avatar: AvatarBody | null;
  avatarRev: number;
}

export function revOf(identity: IdentityProfile, part: ProfilePart): number {
  return part === 'name'
    ? identity.displayProfileRev
    : part === 'bio'
      ? identity.bioRev
      : identity.avatarRev;
}

/** Everything as it is here: what a network has once it was given all of it. */
export function givenNow(identity: IdentityProfile): GivenRevs {
  return { name: identity.displayProfileRev, bio: identity.bioRev, avatar: identity.avatarRev };
}

/**
 * The parts a network has not been given yet. Never given anything: every part there is (an
 * empty one says nothing a network needs to hear). Given before: every part changed since,
 * clearing the introduction or the picture included.
 */
export function partsToGive(
  identity: IdentityProfile,
  given: GivenRevs | undefined,
): ProfilePart[] {
  const has: Record<ProfilePart, boolean> = {
    name: Boolean(identity.displayName),
    bio: Boolean(identity.bio),
    avatar: !isNoAvatar(identity.avatar),
  };
  if (!given) {
    return PROFILE_PARTS.filter((part) => has[part]);
  }
  return PROFILE_PARTS.filter((part) =>
    // (A name is never taken back, only replaced: no name here means nothing to give.)
    part === 'name'
      ? has.name && identity.displayProfileRev > given.name
      : revOf(identity, part) > given[part],
  );
}

const isHex64 = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const revNumber = (value: unknown): number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;

/** The stored record as it can be used; `null` if there is none yet (this version runs first). */
export function readProfileSync(raw: unknown): ProfileSyncState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: ProfileSyncState = {};
  for (const [networkId, perKey] of Object.entries(raw as Record<string, unknown>)) {
    if (!isHex64(networkId) || !perKey || typeof perKey !== 'object') continue;
    const keys: Record<string, GivenRevs> = {};
    for (const [keyId, revs] of Object.entries(perKey as Record<string, unknown>)) {
      if (!isHex64(keyId) || !revs || typeof revs !== 'object') continue;
      const r = revs as Partial<GivenRevs>;
      keys[keyId] = { name: revNumber(r.name), bio: revNumber(r.bio), avatar: revNumber(r.avatar) };
    }
    out[networkId] = keys;
  }
  return out;
}

/**
 * The record a browser starts with when it gets this version: before it, there was one network,
 * and everything was published to the network in use. So that network has all of it.
 */
export function startingState(
  networkId: string,
  identities: ReadonlyArray<IdentityProfile & { keyId: string }>,
): ProfileSyncState {
  const keys: Record<string, GivenRevs> = {};
  for (const identity of identities) keys[identity.keyId] = givenNow(identity);
  return { [networkId]: keys };
}

/** The record after a network was given some parts of an identity (at these revisions). */
export function withGiven(
  state: ProfileSyncState,
  networkId: string,
  keyId: string,
  revs: Partial<GivenRevs>,
): ProfileSyncState {
  const before = state[networkId]?.[keyId] ?? { name: 0, bio: 0, avatar: 0 };
  const after: GivenRevs = {
    name: Math.max(before.name, revs.name ?? 0),
    bio: Math.max(before.bio, revs.bio ?? 0),
    avatar: Math.max(before.avatar, revs.avatar ?? 0),
  };
  return { ...state, [networkId]: { ...(state[networkId] ?? {}), [keyId]: after } };
}

/** The record without the networks that are no longer in the list. */
export function keepNetworks(
  state: ProfileSyncState,
  networkIds: Iterable<string>,
): ProfileSyncState {
  const keep = new Set(networkIds);
  return Object.fromEntries(Object.entries(state).filter(([networkId]) => keep.has(networkId)));
}
