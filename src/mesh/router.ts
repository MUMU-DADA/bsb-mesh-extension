import { DEFAULT_SUBMIT_POW_BITS, DEFAULT_VOTE_POW_BITS } from '../core/crypto';
import type {
  ConsensusCheckResult,
  ConsensusNodeSample,
  FedNetworkSnapshot,
  MeshNodeRecord,
  NodeCapabilities,
  ServiceName,
} from '../core/types';

export type RouteIntent = 'read' | 'write';

export interface NodeSelectionOptions {
  service: ServiceName;
  intent: RouteIntent;
  expectedNetworkId?: string;
  now?: number;
  pinnedNodeUrl?: string | null;
}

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

export function createSeedNodeRecord(
  url: string,
  source: MeshNodeRecord['source'] = 'seed',
): MeshNodeRecord {
  return {
    url,
    source,
    established: true,
    isAnchor: source === 'seed',
    enabledServices: [],
    submitPowBits: DEFAULT_SUBMIT_POW_BITS,
    votePowBits: DEFAULT_VOTE_POW_BITS,
    lagEvents: 0,
    rttMs: null,
    consecutiveFailures: 0,
    lastCheckedAt: 0,
    cooldownUntil: 0,
  };
}

/**
 * Merges live probe results (`/fed/v1/network` + `/api/capabilities`) into a node record,
 * returning null if the node belongs to a different bsb-mesh network_id.
 */
export function applyProbeSnapshot(
  existing: MeshNodeRecord,
  snapshot: FedNetworkSnapshot,
  capabilities: NodeCapabilities | null,
  rttMs: number,
  expectedNetworkId?: string,
  now: number = Date.now(),
): MeshNodeRecord | null {
  if (expectedNetworkId && snapshot.self_node.network_id !== expectedNetworkId) {
    return null;
  }

  return {
    ...existing,
    nodePubkey: snapshot.self_node.node_pubkey,
    nodeName: snapshot.self_node.node_name,
    networkId: snapshot.self_node.network_id,
    genesisHash: snapshot.self_node.genesis_hash,
    established: snapshot.trust.established,
    isAnchor: capabilities?.isAnchor ?? snapshot.trust.self_is_anchor,
    enabledServices: capabilities?.enabledServices ?? snapshot.self_node.enabled_services,
    submitPowBits: snapshot.security?.effective_submit_pow_bits ?? DEFAULT_SUBMIT_POW_BITS,
    votePowBits: snapshot.security?.effective_vote_pow_bits ?? DEFAULT_VOTE_POW_BITS,
    siteRootsXor: snapshot.reconcile?.site_roots_xor,
    globalRootXor: snapshot.reconcile?.global_root_xor,
    lagEvents: 0,
    rttMs: Math.max(0, Math.round(rttMs)),
    consecutiveFailures: 0,
    lastCheckedAt: now,
    cooldownUntil: 0,
  };
}

/**
 * Selects ordered candidate nodes for a given site and read/write intent.
 *
 * Because all writes are native post-quantum `SignedEvent`s sent to `/fed/v1/events`,
 * ANY healthy established node hosting the site can ingest them (no dependency on legacy bridges).
 * For writes, nodes with lower effective PoW (non-surging) and lower latency are preferred.
 */
export function rankNodesForRequest(
  nodes: readonly MeshNodeRecord[],
  options: NodeSelectionOptions,
): MeshNodeRecord[] {
  const now = options.now ?? Date.now();
  const pinned = options.pinnedNodeUrl ? normalizeNodeUrl(options.pinnedNodeUrl, true) : null;

  const eligible = nodes.filter((node) => {
    if (pinned && node.url !== pinned) {
      return false;
    }
    if (!pinned && node.cooldownUntil > now) {
      return false;
    }
    if (
      options.expectedNetworkId &&
      node.networkId &&
      node.networkId !== options.expectedNetworkId
    ) {
      return false;
    }
    if (node.enabledServices.length > 0 && !node.enabledServices.includes(options.service)) {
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
    if (a.lagEvents !== b.lagEvents) {
      return a.lagEvents - b.lagEvents;
    }
    const rttA = a.rttMs ?? Number.MAX_SAFE_INTEGER;
    const rttB = b.rttMs ?? Number.MAX_SAFE_INTEGER;
    if (rttA !== rttB) {
      return rttA - rttB;
    }
    if (a.isAnchor !== b.isAnchor) {
      return a.isAnchor ? -1 : 1;
    }
    return a.url.localeCompare(b.url);
  });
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
