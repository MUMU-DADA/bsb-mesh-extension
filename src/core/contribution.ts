/**
 * What an identity has done for others, as the network counts it: the figures the popup shows. They
 * are kept in this browser, so that the popup has them at once, and brought up to date rarely.
 *
 * Asking for them tells a node the public ID of the key. So it is done by itself only for an
 * identity that has contributed in that network, which knows the key already; whoever only
 * watches asks nothing. And at most once an hour: the figures move slowly.
 *
 * Plain functions over plain data; the background worker keeps the record and does the asking.
 */
import type { GivenRevs } from './profile-sync';
import type { UserInfoResponse } from './types';

export interface Contribution {
  /** Segments submitted that others see. */
  segments: number;
  /** How often they were skipped. */
  skips: number;
  /** The time that saved everybody, in minutes. */
  minutesSaved: number;
  /** When a node said so. */
  at: number;
}

/** network ID -> key ID -> what that network last said. */
export type ContributionRecord = Record<string, Record<string, Contribution>>;

/** After this long the popup asks again by itself. */
export const CONTRIBUTION_FRESH_MS = 60 * 60_000;
/** Pressing the button again sooner than this answers with what is known. */
export const CONTRIBUTION_REPEAT_MS = 30_000;

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;

/** What a node answered about a key, as it is kept. */
export function contributionOf(
  info: Pick<UserInfoResponse, 'segmentCount' | 'viewCount' | 'minutesSaved'>,
  now: number,
): Contribution {
  return {
    segments: Math.trunc(count(info.segmentCount)),
    skips: Math.trunc(count(info.viewCount)),
    minutesSaved: count(info.minutesSaved),
    at: now,
  };
}

/**
 * Whether the identity has contributed in a network: it was given a name there (that happens with
 * the first segment or vote) or anything else it says about itself, or the network counted
 * something of it before.
 */
export function hasContributed(
  given: GivenRevs | undefined,
  known: Contribution | undefined,
): boolean {
  return (
    Boolean(given && (given.name > 0 || given.bio > 0 || given.avatar > 0)) ||
    Boolean(known && (known.segments > 0 || known.skips > 0))
  );
}

/** Whether what is known is old enough to be asked for again (a clock set back counts as old). */
export function isOlderThan(known: Contribution | undefined, age: number, now: number): boolean {
  return !known || now - known.at >= age || known.at > now;
}

const isHex64 = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

/** The stored record as it can be used, whatever is found there. */
export function readContributions(raw: unknown): ContributionRecord {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: ContributionRecord = {};
  for (const [networkId, perKey] of Object.entries(raw as Record<string, unknown>)) {
    if (!isHex64(networkId) || !perKey || typeof perKey !== 'object') continue;
    const keys: Record<string, Contribution> = {};
    for (const [keyId, value] of Object.entries(perKey as Record<string, unknown>)) {
      if (!isHex64(keyId) || !value || typeof value !== 'object') continue;
      const c = value as Partial<Contribution>;
      keys[keyId] = {
        segments: count(c.segments),
        skips: count(c.skips),
        minutesSaved: count(c.minutesSaved),
        at: count(c.at),
      };
    }
    out[networkId] = keys;
  }
  return out;
}

export function withContribution(
  record: ContributionRecord,
  networkId: string,
  keyId: string,
  next: Contribution,
): ContributionRecord {
  return { ...record, [networkId]: { ...(record[networkId] ?? {}), [keyId]: next } };
}

/** The same figures, marked as old: the identity has just added something to them. */
export function withOldContribution(
  record: ContributionRecord,
  networkId: string,
  keyId: string,
): ContributionRecord {
  const known = record[networkId]?.[keyId];
  return known ? withContribution(record, networkId, keyId, { ...known, at: 0 }) : record;
}

/** The record without networks and identities that are no longer in their lists. */
export function keepContributions(
  record: ContributionRecord,
  networkIds: Iterable<string>,
  keyIds: Iterable<string>,
): ContributionRecord {
  const networks = new Set(networkIds);
  const keys = new Set(keyIds);
  const out: ContributionRecord = {};
  for (const [networkId, perKey] of Object.entries(record)) {
    if (!networks.has(networkId)) continue;
    out[networkId] = Object.fromEntries(Object.entries(perKey).filter(([keyId]) => keys.has(keyId)));
  }
  return out;
}
