import { MAINNET_PROFILE } from '../core/networks';
import type { MeshNodeRecord } from '../core/types';
import { fetchFedNetwork, fetchNodeCapabilities, fetchSkipSegmentsByHash } from '../mesh/protocol';
import {
  applyProbeSnapshot,
  createSeedNodeRecord,
  normalizeNodeUrl,
  rankNodesForRequest,
  recordNodeFailure,
} from '../mesh/router';
import type {
  ExtensionRequest,
  FetchSegmentsResponse,
  MeshStatusResponse,
} from '../messaging/protocol';
import {
  createDefaultSettings,
  STORAGE_KEYS,
  type ExtensionSettings,
  type MeshPoolState,
} from '../storage/schema';

const DISCOVERY_ALARM = 'bsb-mesh-pool-discovery';

async function loadSettings(): Promise<ExtensionSettings> {
  const stored = await browser.storage.local.get(STORAGE_KEYS.SETTINGS);
  const raw = stored[STORAGE_KEYS.SETTINGS] as ExtensionSettings | undefined;
  return raw ?? createDefaultSettings();
}

async function loadPool(settings: ExtensionSettings): Promise<MeshPoolState> {
  const stored = await browser.storage.local.get(STORAGE_KEYS.MESH_POOL);
  const raw = stored[STORAGE_KEYS.MESH_POOL] as MeshPoolState | undefined;
  if (raw && Array.isArray(raw.nodes) && raw.nodes.length > 0) {
    return raw;
  }
  const seeds = settings.activeNetwork.bootstrapPeers
    .map((u) => normalizeNodeUrl(u, true))
    .filter((u): u is string => Boolean(u))
    .map(createSeedNodeRecord);
  return { nodes: seeds, lastDiscoveryAt: 0 };
}

async function savePool(pool: MeshPoolState): Promise<void> {
  await browser.storage.local.set({ [STORAGE_KEYS.MESH_POOL]: pool });
}

async function refreshMeshPool(): Promise<MeshPoolState> {
  const settings = await loadSettings();
  const pool = await loadPool(settings);
  const byUrl = new Map<string, MeshNodeRecord>(pool.nodes.map((n) => [n.url, n]));

  for (const seed of settings.activeNetwork.bootstrapPeers) {
    const norm = normalizeNodeUrl(seed, true);
    if (norm && !byUrl.has(norm)) {
      byUrl.set(norm, createSeedNodeRecord(norm));
    }
  }

  const now = Date.now();
  const discoveredUrls = new Set<string>();

  await Promise.all(
    [...byUrl.values()].map(async (node) => {
      try {
        const [{ data: networkSnap, rttMs }, capResult] = await Promise.all([
          fetchFedNetwork(node.url, { timeoutMs: 5_000 }),
          fetchNodeCapabilities(node.url, { timeoutMs: 5_000 }).catch(() => null),
        ]);
        const updated = applyProbeSnapshot(
          node,
          networkSnap,
          capResult?.data ?? null,
          rttMs,
          settings.activeNetwork.networkId,
          now,
        );
        if (!updated) {
          // Network ID mismatch: drop non-seed node from pool.
          if (node.source !== 'seed') {
            byUrl.delete(node.url);
          }
          return;
        }
        byUrl.set(node.url, updated);
        for (const peer of networkSnap.peers.list) {
          if (peer.state !== 'healthy' || peer.genesis_match === false) {
            continue;
          }
          const peerUrl = normalizeNodeUrl(peer.url, false);
          if (peerUrl && !byUrl.has(peerUrl)) {
            discoveredUrls.add(peerUrl);
          }
        }
      } catch {
        byUrl.set(node.url, recordNodeFailure(node, now));
      }
    }),
  );

  for (const url of discoveredUrls) {
    byUrl.set(url, {
      ...createSeedNodeRecord(url),
      source: 'discovered',
      isAnchor: false,
      bridgeCountsInFull: false,
    });
  }

  const nextPool: MeshPoolState = {
    nodes: [...byUrl.values()],
    lastDiscoveryAt: now,
  };
  await savePool(nextPool);
  return nextPool;
}

async function handleFetchSegments(
  msg: Extract<ExtensionRequest, { type: 'FETCH_SEGMENTS' }>,
): Promise<FetchSegmentsResponse> {
  const settings = await loadSettings();
  const pool = await loadPool(settings);
  const ranked = rankNodesForRequest(pool.nodes, {
    service: msg.service,
    intent: 'read',
    expectedNetworkId: settings.activeNetwork.networkId,
    pinnedNodeUrl: settings.pinnedNodeUrl,
  });

  if (ranked.length === 0) {
    return { ok: false, segments: [], error: 'No eligible bsb-mesh nodes available' };
  }

  let lastError = 'All candidate nodes failed';
  for (const candidate of ranked.slice(0, 3)) {
    try {
      const { segments, rttMs } = await fetchSkipSegmentsByHash(candidate.url, msg.videoId, {
        service: msg.service,
        categories: msg.categories,
        actionTypes: msg.actionTypes,
        cid: msg.cid,
      });
      return { ok: true, nodeUrl: candidate.url, rttMs: Math.round(rttMs), segments };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  return { ok: false, segments: [], error: lastError };
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    void refreshMeshPool();
    void browser.alarms.create(DISCOVERY_ALARM, { periodInMinutes: 15 });
  });

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === DISCOVERY_ALARM) {
      void refreshMeshPool();
    }
  });

  browser.runtime.onMessage.addListener((rawMessage: unknown) => {
    const message = rawMessage as ExtensionRequest | undefined;
    if (!message || typeof message !== 'object' || !('type' in message)) {
      return undefined;
    }

    if (message.type === 'GET_MESH_STATUS') {
      return (async (): Promise<MeshStatusResponse> => {
        const settings = await loadSettings();
        const pool = await loadPool(settings);
        return {
          networkName: settings.activeNetwork.name || MAINNET_PROFILE.name,
          networkId: settings.activeNetwork.networkId,
          nodes: pool.nodes,
          lastDiscoveryAt: pool.lastDiscoveryAt,
        };
      })();
    }

    if (message.type === 'REFRESH_MESH_POOL') {
      return (async (): Promise<MeshStatusResponse> => {
        const settings = await loadSettings();
        const pool = await refreshMeshPool();
        return {
          networkName: settings.activeNetwork.name,
          networkId: settings.activeNetwork.networkId,
          nodes: pool.nodes,
          lastDiscoveryAt: pool.lastDiscoveryAt,
        };
      })();
    }

    if (message.type === 'FETCH_SEGMENTS') {
      return handleFetchSegments(message);
    }

    return undefined;
  });
});
