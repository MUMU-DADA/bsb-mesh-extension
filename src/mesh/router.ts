import { DEFAULT_SUBMIT_POW_BITS, DEFAULT_VOTE_POW_BITS } from '../core/crypto';
import type {
  ConsensusCheckResult,
  ConsensusNodeSample,
  MeshNetworkSnapshot,
  MeshNodeListing,
  MeshNodeRecord,
  NodeWork,
  ServiceName,
} from '../core/types';

export type RouteIntent = 'read' | 'write';

export interface NodeSelectionOptions {
  /** The site the request is about; left out when any node of the network will do. */
  service?: ServiceName;
  intent: RouteIntent;
  expectedNetworkId?: string;
  now?: number;
  pinnedNodeUrl?: string | null;
  /** Also use addresses that only community nodes vouch for (the user's own choice). */
  allowCommunity?: boolean;
}

/**
 * How long a list of addresses is good for. It is fetched again only when the extension is in use
 * and the list is older than this: an idle browser asks the network nothing.
 */
export const LISTING_MAX_AGE_MS = 6 * 60 * 60_000;

/** A node's answer about itself (PoW difficulty, readiness) is trusted for this long before a write. */
export const SNAPSHOT_MAX_AGE_MS = 60_000;

/** Assumed for a node that has not answered anything yet, so that it gets its turn. */
const UNKNOWN_RTT_MS = 400;

/** A node gets half as many lookups for every so many milliseconds one waits longer for it. */
const HALF_SHARE_MS = 200;

/** A node one waits so much longer for than for the fastest one is left out. */
const TOO_SLOW_MS = 600;

/**
 * So many lookups are remembered per node, and the middle one counts: a single slow one says little,
 * and so does one that the browser answered out of its own cache.
 */
const LOOKUPS_KEPT = 5;

/** No node is called slow before so many of them: the first one also opens the connection. */
const LOOKUPS_TO_JUDGE = 3;

/** More nodes than this one browser does not use at a time: each needs a connection of its own. */
const MAX_NODES_AT_ONCE = 8;

/** A node that is left out is asked again after this long (`nodeToTryAgain`). */
const TRY_AGAIN_AFTER_MS = 15 * 60_000;

/**
 * Normalizes a bsb-mesh node base URL.
 * Accepts HTTPS public endpoints and explicit loopback HTTP endpoints for local development.
 */
export function normalizeNodeUrl(raw: string, allowLoopbackHttp = false): string | null {
  try {
    const parsed = new URL(raw.trim());
    const isLoopback =
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '[::1]';
    if (
      parsed.protocol !== 'https:' &&
      !(allowLoopbackHttp && parsed.protocol === 'http:' && isLoopback)
    ) {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.protocol}//${parsed.host}${cleanPath}`;
  } catch {
    return null;
  }
}

/** An address known before anything was asked: built in (`seed`) or entered by the user (`custom`). */
export function createSeedNodeRecord(
  url: string,
  source: MeshNodeRecord['source'] = 'seed',
): MeshNodeRecord {
  return {
    url,
    source,
    byAnchor: source === 'seed',
    established: true,
    isAnchor: source === 'seed',
    enabledServices: [],
    submitPowBits: DEFAULT_SUBMIT_POW_BITS,
    votePowBits: DEFAULT_VOTE_POW_BITS,
    profilePowBits: DEFAULT_VOTE_POW_BITS,
    lagEvents: 0,
    rttMs: null,
    consecutiveFailures: 0,
    lastCheckedAt: 0,
    probedAt: 0,
    cooldownUntil: 0,
  };
}

/**
 * Takes over a node's list of addresses clients can use (`GET /mesh/v1/nodes`).
 *
 * Built-in and user-entered addresses always stay. Listed addresses that are no longer in the list
 * go. What a node has shown about itself (response times, failures) is kept across lists.
 */
export function mergeNodeListing(
  known: readonly MeshNodeRecord[],
  listing: MeshNodeListing,
  now: number = Date.now(),
): MeshNodeRecord[] {
  const byUrl = new Map<string, MeshNodeRecord>(known.map((n) => [n.url, n]));
  const listed = new Set<string>();

  for (const entry of listing.nodes ?? []) {
    const url = normalizeNodeUrl(entry.url ?? '', false);
    if (!url) continue;
    listed.add(url);
    const behind = entry.nodes?.[0];
    const base = byUrl.get(url) ?? createSeedNodeRecord(url, 'listed');
    byUrl.set(url, {
      ...base,
      // An address the user entered or that is built in keeps that standing.
      byAnchor: base.source === 'listed' ? entry.by_anchor === true : base.byAnchor,
      isAnchor: (entry.nodes ?? []).some((n) => n.is_anchor),
      nodeName: behind?.name || base.nodeName,
      nodePubkey: behind?.node_pubkey || base.nodePubkey,
      version: entry.version || base.version,
      enabledServices: Array.isArray(entry.sites) ? [...entry.sites] : base.enabledServices,
      lastCheckedAt: now,
    });
  }

  return [...byUrl.values()].filter((n) => n.source !== 'listed' || listed.has(n.url));
}

/** (A node that had nothing to do lately cannot say how long it takes.) */
function workOf(said: MeshNetworkSnapshot['recent_lookups']): NodeWork | undefined {
  const { count, avg_ms: avgMs, avg_queue_ms: queueMs } = said ?? {};
  const isTime = (ms: unknown): ms is number => typeof ms === 'number' && ms >= 0;
  return count && isTime(avgMs) && isTime(queueMs) ? { avgMs, queueMs } : undefined;
}

/**
 * Takes over what a node says about itself (`GET /mesh/v1/network`), or returns null if it belongs
 * to another network.
 */
export function applyNetworkSnapshot(
  existing: MeshNodeRecord,
  snapshot: MeshNetworkSnapshot,
  expectedNetworkId?: string,
  now: number = Date.now(),
): MeshNodeRecord | null {
  if (expectedNetworkId && snapshot.network_id !== expectedNetworkId) {
    return null;
  }
  return {
    ...existing,
    nodePubkey: snapshot.node_pubkey || existing.nodePubkey,
    nodeName: snapshot.node_name || existing.nodeName,
    version: snapshot.version || existing.version,
    networkId: snapshot.network_id,
    genesisHash: snapshot.genesis_hash,
    // Whether it is an anchor node, as it says itself (for the page only: an address the user
    // gave to join a network is not taken for an anchor node's).
    isAnchor:
      Array.isArray(snapshot.anchors) && snapshot.node_pubkey
        ? snapshot.anchors.includes(snapshot.node_pubkey)
        : existing.isAnchor,
    established: snapshot.established !== false && snapshot.rules_supported !== false,
    activeRulesVersion:
      typeof snapshot.active_rules_version === 'number'
        ? snapshot.active_rules_version
        : existing.activeRulesVersion,
    enabledServices: snapshot.enabled_services ?? existing.enabledServices,
    submitPowBits: snapshot.pow?.effective_submit_pow_bits ?? DEFAULT_SUBMIT_POW_BITS,
    votePowBits: snapshot.pow?.effective_vote_pow_bits ?? DEFAULT_VOTE_POW_BITS,
    profilePowBits: snapshot.pow?.profile_pow_bits ?? DEFAULT_VOTE_POW_BITS,
    statementPowBits: snapshot.pow?.statement_pow_bits ?? DEFAULT_SUBMIT_POW_BITS,
    work: workOf(snapshot.recent_lookups),
    lastCheckedAt: now,
    probedAt: now,
  };
}

/**
 * The rule set in force on a network, as its nodes report it: the newest number any usable node of
 * that network gave. `fallback` (what this version of the extension was built with) is shown until
 * a node has been asked. The number is for the user's eyes only: nothing the extension does
 * depends on it, the nodes apply the rules.
 */
export function rulesInForce(
  nodes: readonly MeshNodeRecord[],
  networkId: string,
  fallback: number,
): number {
  let newest: number | null = null;
  for (const node of nodes) {
    if (node.networkId !== networkId || !node.established) continue;
    const said = node.activeRulesVersion;
    if (typeof said === 'number' && (newest === null || said > newest)) newest = said;
  }
  return newest ?? fallback;
}

/** May requests go to this address without the user having said so? */
export function isVouchedFor(node: MeshNodeRecord): boolean {
  return node.source !== 'listed' || node.byAnchor;
}

/**
 * Selects ordered candidate nodes for a given site and read/write intent.
 *
 * An address that only community nodes vouch for is left out unless the user chose to use those
 * (or pinned it): a community node may answer as it likes, and nobody is to be taken there unasked.
 */
export function rankNodesForRequest(
  nodes: readonly MeshNodeRecord[],
  options: NodeSelectionOptions,
): MeshNodeRecord[] {
  const now = options.now ?? Date.now();
  const pinned = options.pinnedNodeUrl ? normalizeNodeUrl(options.pinnedNodeUrl, true) : null;

  const eligible = nodes.filter((node) => {
    if (node.noAccess) {
      return false;
    }
    if (pinned) {
      return node.url === pinned;
    }
    if (node.cooldownUntil > now) {
      return false;
    }
    if (!options.allowCommunity && !isVouchedFor(node)) {
      return false;
    }
    if (
      options.expectedNetworkId &&
      node.networkId &&
      node.networkId !== options.expectedNetworkId
    ) {
      return false;
    }
    if (
      options.service &&
      node.enabledServices.length > 0 &&
      !node.enabledServices.includes(options.service)
    ) {
      return false;
    }
    return true;
  });

  return eligible.sort((a, b) => {
    if (a.established !== b.established) {
      return a.established ? -1 : 1;
    }
    if (a.consecutiveFailures !== b.consecutiveFailures) {
      return a.consecutiveFailures - b.consecutiveFailures;
    }
    if (options.intent === 'write' && a.submitPowBits !== b.submitPowBits) {
      return a.submitPowBits - b.submitPowBits;
    }
    const rttA = a.rttMs ?? UNKNOWN_RTT_MS;
    const rttB = b.rttMs ?? UNKNOWN_RTT_MS;
    if (rttA !== rttB) {
      return rttA - rttB;
    }
    if (a.byAnchor !== b.byAnchor) {
      return a.byAnchor ? -1 : 1;
    }
    return a.url.localeCompare(b.url);
  });
}

/** A number between 0 and 1 that is the same for the same text everywhere (FNV-1a, then mixed). */
function drawFor(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

/**
 * The nodes in the order of the numbers they draw for `what`. Each comes first as often as its
 * weight says, and when a node or a weight changes, only the draws it wins or loses change hands
 * (weighted rendezvous hashing).
 */
function inDrawOrder(
  nodes: readonly MeshNodeRecord[],
  what: string,
  weight: (node: MeshNodeRecord) => number = () => 1,
): MeshNodeRecord[] {
  return nodes
    .map((node) => ({ node, draw: weight(node) / -Math.log(drawFor(`${what}\n${node.url}`)) }))
    .sort((a, b) => b.draw - a.draw)
    .map(({ node }) => node);
}

/** How long one usually waits when a video is looked up at this node; null: too early to say. */
function usualWait(node: MeshNodeRecord): number | null {
  const waits = [...(node.lookups ?? [])].sort((a, b) => a - b);
  return waits.length < LOOKUPS_TO_JUDGE ? null : waits[(waits.length - 1) >> 1]!;
}

/**
 * How the lookups are shared out: a number for each node, in proportion to the others. 1 is for the
 * fastest and for those not known well enough yet. 0: left out for now, because it failed, is not
 * ready, or keeps the user waiting much longer. Missing: not needed, there are enough others.
 */
function sharesOf(ranked: readonly MeshNodeRecord[], salt: string): Map<MeshNodeRecord, number> {
  const ready = ranked.filter((n) => n.established && n.consecutiveFailures === 0);
  const vouched = ready.filter(isVouchedFor);
  const community = ready.filter((n) => !isVouchedFor(n));
  const waitsOf = (nodes: MeshNodeRecord[]) =>
    nodes.map(usualWait).filter((wait): wait is number => wait !== null);
  // (A community node next door does not make the vouched ones slow: those are compared with each other.)
  const waits = waitsOf(vouched);
  const fastest = Math.min(...(waits.length > 0 ? waits : waitsOf(community)));
  const bySpeed = (node: MeshNodeRecord) => {
    const longer = (usualWait(node) ?? 0) - fastest;
    return longer > TOO_SLOW_MS ? 0 : 2 ** (-Math.max(0, longer) / HALF_SHARE_MS);
  };

  const shares = new Map(ranked.map((node) => [node, 0]));
  /** Shares out among these nodes, all together no more than `most`; answers what they got. */
  const shareOut = (nodes: MeshNodeRecord[], most: number): number => {
    // Of very many nodes everybody keeps to a few. Chance picks them, so that all are used by somebody.
    const drawn = inDrawOrder(nodes.filter((n) => bySpeed(n) > 0), salt);
    const used = drawn.slice(0, MAX_NODES_AT_ONCE);
    const total = used.reduce((sum, n) => sum + bySpeed(n), 0);
    for (const node of used) shares.set(node, bySpeed(node) * Math.min(1, most / total));
    for (const node of drawn.slice(MAX_NODES_AT_ONCE)) shares.delete(node);
    return Math.min(most, total);
  };
  const given = shareOut(vouched, Infinity);
  // Anybody can run community nodes, and as many as they like. So their number counts for nothing:
  // together they get no more than those an anchor node vouches for (or the user entered).
  shareOut(community, given || Infinity);
  return shares;
}

/**
 * The order in which to ask the nodes about one group of videos (`group`: the site and the first
 * characters of the hash). `ranked` is what `rankNodesForRequest` found usable.
 *
 * Always asking the fastest node would leave nearly everybody at the one they happened to ask first.
 * Instead every group has a node of its own, by a draw that comes out nearly the same in all browsers
 * that know the same nodes (their shares differ a little, `sharesOf`). So the groups are spread over
 * any number of nodes, and the edge cache in front of a node is asked the same questions again and
 * again. A node that joins takes over its part of the groups and all others stay where they are;
 * when one leaves or fails, its groups are shared out among the rest.
 */
export function nodesForGroup(
  ranked: readonly MeshNodeRecord[],
  group: string,
  options: { salt?: string } = {},
): MeshNodeRecord[] {
  const shares = sharesOf(ranked, options.salt ?? '');
  const share = (node: MeshNodeRecord) => shares.get(node) ?? 0;
  const [own, ...others] = inDrawOrder(ranked.filter((n) => share(n) > 0), group, share);
  if (!own) return [...ranked];
  // (If it does not answer, one that is vouched for is next.)
  const order = [own, ...others.filter(isVouchedFor), ...others.filter((n) => !isVouchedFor(n))];
  return [...order, ...ranked.filter((n) => !order.includes(n))];
}

/**
 * The node that is due to be asked again although `nodesForGroup` leaves it out, if there is one.
 * Otherwise it would never get its share back. It is asked in passing, after another node has
 * answered: nobody waits for it.
 */
export function nodeToTryAgain(
  ranked: readonly MeshNodeRecord[],
  options: { now?: number; salt?: string } = {},
): MeshNodeRecord | undefined {
  const now = options.now ?? Date.now();
  const shares = sharesOf(ranked, options.salt ?? '');
  // (One that failed is not in `ranked` before its rest is over, which grows with every failure.)
  return ranked.find(
    (n) =>
      shares.get(n) === 0 &&
      (n.consecutiveFailures > 0 || now - n.lastCheckedAt >= TRY_AGAIN_AFTER_MS),
  );
}

/** Exponential backoff cooldown (15s -> 30s -> 60s -> ... capped at 10m). */
export function recordNodeFailure(node: MeshNodeRecord, now: number = Date.now()): MeshNodeRecord {
  const consecutiveFailures = node.consecutiveFailures + 1;
  const backoffMs = Math.min(10 * 60_000, 15_000 * 2 ** (consecutiveFailures - 1));
  return {
    ...node,
    consecutiveFailures,
    lastCheckedAt: now,
    cooldownUntil: now + backoffMs,
  };
}

/**
 * A node answered: it is healthy again, and its response time is remembered. Nodes are not asked
 * anything just to time them; the time comes from the requests the user's videos need anyway.
 */
export function recordNodeSuccess(
  node: MeshNodeRecord,
  rttMs: number,
  now: number = Date.now(),
): MeshNodeRecord {
  const sample = Math.max(0, Math.round(rttMs));
  return {
    ...node,
    rttMs: node.rttMs === null ? sample : Math.round(node.rttMs * 0.7 + sample * 0.3),
    consecutiveFailures: 0,
    cooldownUntil: 0,
    lastCheckedAt: now,
  };
}

/** The same for looking a video up, which is what the user waits for. */
export function recordLookup(
  node: MeshNodeRecord,
  waitMs: number,
  now: number = Date.now(),
): MeshNodeRecord {
  const wait = Math.max(0, Math.round(waitMs));
  return {
    ...recordNodeSuccess(node, waitMs, now),
    lookups: [...(node.lookups ?? []), wait].slice(-LOOKUPS_KEPT),
  };
}

/**
 * Cross-checks cryptographic reconciliation roots (`global_root_xor` & per-site `site_roots_xor`)
 * across multiple healthy nodes to detect split-brain or dishonest nodes.
 */
export function evaluateRootConsensus(
  nodes: readonly MeshNodeRecord[],
  now: number = Date.now(),
): ConsensusCheckResult {
  const samples: ConsensusNodeSample[] = [];
  for (const node of nodes) {
    if (
      node.consecutiveFailures === 0 &&
      node.established &&
      node.globalRootXor &&
      node.siteRootsXor
    ) {
      samples.push({
        url: node.url,
        nodeName: node.nodeName || node.url,
        globalRootXor: node.globalRootXor,
        siteRootsXor: node.siteRootsXor,
      });
    }
  }

  if (samples.length < 2) {
    return {
      checkedAt: now,
      consistent: true,
      comparedNodes: samples.length,
      samples,
      mismatches: [],
    };
  }

  const baseline = samples[0]!;
  const mismatches: string[] = [];

  for (let i = 1; i < samples.length; i += 1) {
    const sample = samples[i]!;
    if (sample.globalRootXor !== baseline.globalRootXor) {
      mismatches.push(`global_root_xor mismatch: ${baseline.nodeName} vs ${sample.nodeName}`);
    }
    for (const [site, root] of Object.entries(sample.siteRootsXor)) {
      const baseRoot = baseline.siteRootsXor[site];
      if (baseRoot && baseRoot !== root) {
        mismatches.push(
          `${site} site_roots_xor mismatch: ${baseline.nodeName} vs ${sample.nodeName}`,
        );
      }
    }
  }

  return {
    checkedAt: now,
    consistent: mismatches.length === 0,
    comparedNodes: samples.length,
    samples,
    mismatches,
  };
}
