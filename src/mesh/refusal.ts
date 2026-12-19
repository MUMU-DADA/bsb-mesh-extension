/**
 * What a node says when it does not take what was handed to it.
 *
 * A node has a door of its own (bsb-mesh `[risk]`): how much one contributor, one address, one
 * video may put through it. Over a limit it answers `429` with `Retry-After` (seconds until the
 * window or the day ends) and names the limit at the end of each line of `errors`, in
 * parentheses. This module reads that answer; what to do about it is decided in one place
 * (`whatNow`), so that every write of the extension behaves alike:
 *
 * - a limit that is about the user (their ten minutes, their day, their address, the video):
 *   stop, and say when to come back. Going to the next node instead would be walking around the
 *   door, and each node's door is there for a reason;
 * - a node that is busy as a whole (`surge_gate`): another node may take it;
 * - anything else (a node that is down, an answer that makes no sense): another node may take it.
 */

/** The limits a node names (`src/risk.rs` of bsb-mesh), and the two refusals that are no limits. */
export type RefusalRule =
  | 'ident_10min'
  | 'ident_day_submits'
  | 'ident_day_votes'
  | 'ident_day_against'
  | 'ident_day_against_author'
  | 'ident_day_statements'
  | 'addr_10min'
  | 'addr_day'
  | 'addr_identities'
  | 'video_day'
  | 'surge_gate'
  | 'trusted_cap'
  | 'stale_date'
  | 'duplicate';

const KNOWN_RULES: ReadonlySet<string> = new Set<RefusalRule>([
  'ident_10min',
  'ident_day_submits',
  'ident_day_votes',
  'ident_day_against',
  'ident_day_against_author',
  'ident_day_statements',
  'addr_10min',
  'addr_day',
  'addr_identities',
  'video_day',
  'surge_gate',
  'trusted_cap',
  'stale_date',
  'duplicate',
]);

/** A node's "no", with what it said about why. */
export class NodeRefusal extends Error {
  constructor(
    readonly status: number,
    /** Seconds after which the same will be taken again, if the node said so. */
    readonly retryAfterSecs: number | null,
    /** The limits the node named, in the order it named them. */
    readonly rules: readonly RefusalRule[],
    detail: string,
  ) {
    super(detail);
    this.name = 'NodeRefusal';
  }
}

/** A day at most: a node that asks for more is not believed. */
const MAX_RETRY_AFTER_SECS = 86_400;

function parseRetryAfter(header: string | null, body: unknown): number | null {
  const fromBody =
    body && typeof body === 'object' ? (body as { retry_after_secs?: unknown }).retry_after_secs : null;
  for (const raw of [header, fromBody]) {
    const n = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\d{1,6}$/.test(raw.trim()) ? Number(raw) : NaN;
    if (Number.isFinite(n) && n > 0) {
      return Math.min(Math.ceil(n), MAX_RETRY_AFTER_SECS);
    }
  }
  return null;
}

/**
 * Reads a node's answer to a write that was not taken. `text` is the body as it came; a body
 * that is no JSON (the old interface answers in plain words) is kept as the detail.
 */
export function parseRefusal(status: number, retryAfterHeader: string | null, text: string): NodeRefusal {
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  const errors: string[] =
    body && typeof body === 'object' && Array.isArray((body as { errors?: unknown }).errors)
      ? ((body as { errors: unknown[] }).errors.filter((e) => typeof e === 'string') as string[])
      : [];
  const rules: RefusalRule[] = [];
  for (const line of errors) {
    const m = /\(([a-z0-9_]{1,40})\)\s*$/.exec(line);
    if (m && KNOWN_RULES.has(m[1]!) && !rules.includes(m[1] as RefusalRule)) {
      rules.push(m[1] as RefusalRule);
    }
  }
  const detail = (errors.join('; ') || text || `HTTP ${status}`).slice(0, 300);
  return new NodeRefusal(status, parseRetryAfter(retryAfterHeader, body), rules, detail);
}

/** What the user is told, as a kind; the words are in the catalogs (`errors.*`). */
export type RefusalKind =
  | 'slowDown'
  | 'dayUsed'
  | 'votesUsed'
  | 'againstUsed'
  | 'againstAuthorUsed'
  | 'profileUsed'
  | 'addressBusy'
  | 'videoFull'
  | 'nodeBusy'
  | 'alreadySubmitted'
  | 'clockWrong';

const KIND_OF_RULE: Record<RefusalRule, RefusalKind> = {
  ident_10min: 'slowDown',
  ident_day_submits: 'dayUsed',
  ident_day_votes: 'votesUsed',
  ident_day_against: 'againstUsed',
  ident_day_against_author: 'againstAuthorUsed',
  ident_day_statements: 'profileUsed',
  addr_10min: 'addressBusy',
  addr_day: 'addressBusy',
  addr_identities: 'addressBusy',
  video_day: 'videoFull',
  surge_gate: 'nodeBusy',
  trusted_cap: 'dayUsed',
  stale_date: 'clockWrong',
  duplicate: 'alreadySubmitted',
};

export interface NextStep {
  /** `true`: do not hand the same to another node. */
  stop: boolean;
  /** What to tell the user, if the node's answer is one this extension knows. */
  kind: RefusalKind | null;
  retryAfterSecs: number | null;
}

/**
 * What to do after a write failed at one node. Anything that is not a `NodeRefusal` (the node
 * did not answer, the answer broke off) leaves the next node to try, as before.
 */
export function whatNow(err: unknown): NextStep {
  if (!(err instanceof NodeRefusal)) {
    return { stop: false, kind: null, retryAfterSecs: null };
  }
  const rule = err.rules[0];
  if (rule) {
    const kind = KIND_OF_RULE[rule];
    return { stop: kind !== 'nodeBusy', kind, retryAfterSecs: err.retryAfterSecs };
  }
  if (err.status === 429) {
    // A node that says "wait" without a reason this extension knows: believed all the same.
    return { stop: true, kind: 'slowDown', retryAfterSecs: err.retryAfterSecs };
  }
  return { stop: false, kind: null, retryAfterSecs: null };
}

/** A wait as the catalogs word it: under a minute, minutes, or hours. */
export type Wait = { unit: 'moment' } | { unit: 'minutes'; count: number } | { unit: 'hours'; count: number };

export function waitOf(secs: number | null): Wait {
  if (secs === null || secs < 60) {
    return { unit: 'moment' };
  }
  if (secs < 5400) {
    return { unit: 'minutes', count: Math.ceil(secs / 60) };
  }
  return { unit: 'hours', count: Math.ceil(secs / 3600) };
}

/**
 * How much proof-of-work a node may ask of this extension: the network's usual level and the
 * four bits a node adds while it is under load. A node that asks for more is not written to (in
 * a browser every further bit doubles a wait that is already seconds long); another node is
 * tried instead.
 */
export const MAX_EXTRA_POW_BITS = 4;

export function powIsBearable(asked: number | undefined, usual: number): boolean {
  return (asked ?? usual) <= usual + MAX_EXTRA_POW_BITS;
}
