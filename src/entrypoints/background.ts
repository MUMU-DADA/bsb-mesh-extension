import { generateUserId } from '../core/hash';
import { MAINNET_PROFILE } from '../core/networks';
import type { LocalStats, MeshNodeRecord, SegmentCategory, SkipSegment } from '../core/types';
import {
  fetchFedNetwork,
  fetchLockCategoriesByHash,
  fetchNodeCapabilities,
  fetchSkipSegmentsByHash,
  fetchUserInfo,
  reportViewedSegment,
  setRemoteUsername,
  submitSkipSegments,
  voteOnSegment,
} from '../mesh/protocol';
import {
  applyProbeSnapshot,
  createSeedNodeRecord,
  evaluateRootConsensus,
  normalizeNodeUrl,
  rankNodesForRequest,
  recordNodeFailure,
} from '../mesh/router';
import type {
  BasicActionResponse,
  ConsensusResponse,
  ExtensionRequest,
  FetchSegmentsResponse,
  MeshStatusResponse,
  SubmitSegmentsResponse,
  UserInfoResultResponse,
  VoteSegmentResponse,
} from '../messaging/protocol';
import {
  createDefaultLocalStats,
  createDefaultSettings,
  mergeSettingsWithDefaults,
  STORAGE_KEYS,
  type ExtensionSettings,
  type MeshPoolState,
} from '../storage/schema';

const DISCOVERY_ALARM = 'bsb-mesh-pool-discovery';
const SEGMENT_CACHE_TTL_MS = 90_000;
const SEGMENT_CACHE_MAX_ENTRIES = 120;

interface CachedSegmentPayload {
  expiresAt: number;
  response: FetchSegmentsResponse;
}

const segmentCache = new Map<string, CachedSegmentPayload>();
const inFlightSegmentQueries = new Map<string, Promise<FetchSegmentsResponse>>();
let discoveryInFlight: Promise<MeshPoolState> | null = null;

async function loadSettings(): Promise<ExtensionSettings> {
  const stored = await browser.storage.local.get(STORAGE_KEYS.SETTINGS);
  const raw = stored[STORAGE_KEYS.SETTINGS] as Partial<ExtensionSettings> | undefined;
  return mergeSettingsWithDefaults(raw);
}

async function saveSettings(next: ExtensionSettings): Promise<ExtensionSettings> {
  await browser.storage.local.set({ [STORAGE_KEYS.SETTINGS]: next });
  return next;
}

async function ensureUserId(): Promise<string> {
  const settings = await loadSettings();
  if (settings.userId && settings.userId.length >= 8) {
    return settings.userId;
  }
  const userId = generateUserId();
  await saveSettings({ ...settings, userId });
  return userId;
}

async function loadLocalStats(): Promise<LocalStats> {
  const stored = await browser.storage.local.get(STORAGE_KEYS.LOCAL_STATS);
  const raw = stored[STORAGE_KEYS.LOCAL_STATS] as Partial<LocalStats> | undefined;
  return {
    ...createDefaultLocalStats(),
    ...(raw ?? {}),
  };
}

async function recordLocalSkip(savedSeconds: number): Promise<LocalStats> {
  const current = await loadLocalStats();
  const safeSaved = Number.isFinite(savedSeconds) && savedSeconds > 0 ? Math.min(savedSeconds, 7200) : 0;
  const next: LocalStats = {
    totalSkips: current.totalSkips + 1,
    totalSavedSeconds: Math.round((current.totalSavedSeconds + safeSaved) * 10) / 10,
  };
  await browser.storage.local.set({ [STORAGE_KEYS.LOCAL_STATS]: next });
  return next;
}

async function loadPool(settings: ExtensionSettings): Promise<MeshPoolState> {
  const stored = await browser.storage.local.get(STORAGE_KEYS.MESH_POOL);
  const raw = stored[STORAGE_KEYS.MESH_POOL] as MeshPoolState | undefined;
  const byUrl = new Map<string, MeshNodeRecord>();

  if (raw && Array.isArray(raw.nodes)) {
    for (const node of raw.nodes) {
      byUrl.set(node.url, node);
    }
  }

  for (const seed of settings.activeNetwork.bootstrapPeers) {
    const norm = normalizeNodeUrl(seed, true);
    if (norm && !byUrl.has(norm)) {
      byUrl.set(norm, createSeedNodeRecord(norm, 'seed'));
    }
  }

  for (const custom of settings.customNodes) {
    const norm = normalizeNodeUrl(custom, true);
    if (norm && !byUrl.has(norm)) {
      byUrl.set(norm, createSeedNodeRecord(norm, 'custom'));
    }
  }

  return {
    nodes: [...byUrl.values()],
    lastDiscoveryAt: raw?.lastDiscoveryAt ?? 0,
  };
}

async function savePool(pool: MeshPoolState): Promise<void> {
  await browser.storage.local.set({ [STORAGE_KEYS.MESH_POOL]: pool });
}

async function updateNodeInPool(updated: MeshNodeRecord): Promise<void> {
  const settings = await loadSettings();
  const pool = await loadPool(settings);
  const nodes = pool.nodes.map((n) => (n.url === updated.url ? updated : n));
  await savePool({ ...pool, nodes });
}

async function refreshMeshPoolInternal(): Promise<MeshPoolState> {
  const settings = await loadSettings();
  const pool = await loadPool(settings);
  const byUrl = new Map<string, MeshNodeRecord>(pool.nodes.map((n) => [n.url, n]));
  const now = Date.now();
  const discoveredUrls = new Set<string>();

  const probeOne = async (node: MeshNodeRecord): Promise<void> => {
    try {
      const [{ data: networkSnap, rttMs }, capResult] = await Promise.all([
        fetchFedNetwork(node.url, { timeoutMs: 6_000 }),
        fetchNodeCapabilities(node.url, { timeoutMs: 6_000 }).catch(() => null),
      ]);
      const updated = applyProbeSnapshot(
        node,
        networkSnap,
        capResult?.data ?? null,
        rttMs,
        settings.activeNetwork.networkId || undefined,
        now,
      );
      if (!updated) {
        if (node.source === 'discovered') {
          byUrl.delete(node.url);
        } else {
          byUrl.set(node.url, recordNodeFailure(node, now));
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
  };

  await Promise.all([...byUrl.values()].map(probeOne));

  // Immediately probe newly discovered peers so their capabilities/RTT are ready on first cycle.
  if (discoveredUrls.size > 0) {
    const newcomers: MeshNodeRecord[] = [];
    for (const url of discoveredUrls) {
      const rec = createSeedNodeRecord(url, 'discovered');
      byUrl.set(url, rec);
      newcomers.push(rec);
    }
    await Promise.all(newcomers.map(probeOne));
  }

  const nextPool: MeshPoolState = {
    nodes: [...byUrl.values()],
    lastDiscoveryAt: now,
  };
  await savePool(nextPool);
  return nextPool;
}

function refreshMeshPool(): Promise<MeshPoolState> {
  if (!discoveryInFlight) {
    discoveryInFlight = refreshMeshPoolInternal().finally(() => {
      discoveryInFlight = null;
    });
  }
  return discoveryInFlight;
}

function setSegmentCacheEntry(key: string, response: FetchSegmentsResponse): void {
  if (segmentCache.size >= SEGMENT_CACHE_MAX_ENTRIES) {
    const oldestKey = segmentCache.keys().next().value;
    if (oldestKey) {
      segmentCache.delete(oldestKey);
    }
  }
  segmentCache.set(key, {
    expiresAt: Date.now() + SEGMENT_CACHE_TTL_MS,
    response,
  });
}

function invalidateVideoCache(service: string, videoId: string): void {
  const prefix = `${service}|${videoId}|`;
  for (const key of segmentCache.keys()) {
    if (key.startsWith(prefix)) {
      segmentCache.delete(key);
    }
  }
}

async function handleFetchSegments(
  msg: Extract<ExtensionRequest, { type: 'FETCH_SEGMENTS' }>,
): Promise<FetchSegmentsResponse> {
  const cacheKey = `${msg.service}|${msg.videoId}|${msg.cid ?? ''}`;
  if (!msg.forceRefresh) {
    const cached = segmentCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.response, fromCache: true };
    }
  }

  const existing = inFlightSegmentQueries.get(cacheKey);
  if (existing && !msg.forceRefresh) {
    return existing;
  }

  const task = (async (): Promise<FetchSegmentsResponse> => {
    const settings = await loadSettings();
    let pool = await loadPool(settings);
    if (pool.lastDiscoveryAt === 0) {
      // Trigger non-blocking discovery while immediately serving from seed nodes.
      void refreshMeshPool();
    }

    const ranked = rankNodesForRequest(pool.nodes, {
      service: msg.service,
      intent: 'read',
      expectedNetworkId: settings.activeNetwork.networkId || undefined,
      pinnedNodeUrl: settings.pinnedNodeUrl,
    });

    if (ranked.length === 0) {
      pool = await refreshMeshPool();
      const retried = rankNodesForRequest(pool.nodes, {
        service: msg.service,
        intent: 'read',
        expectedNetworkId: settings.activeNetwork.networkId || undefined,
        pinnedNodeUrl: settings.pinnedNodeUrl,
      });
      if (retried.length === 0) {
        return {
          ok: false,
          segments: [],
          lockedCategories: [],
          error: 'No eligible bsb-mesh nodes available',
        };
      }
      ranked.push(...retried);
    }

    let lastError = 'All candidate nodes failed';
    for (const candidate of ranked.slice(0, 3)) {
      try {
        const [{ segments, rttMs }, lockedCategories] = await Promise.all([
          fetchSkipSegmentsByHash(
            candidate.url,
            msg.videoId,
            {
              service: msg.service,
              categories: msg.categories,
              actionTypes: msg.actionTypes,
            },
            msg.cid,
            msg.usesCid,
          ),
          fetchLockCategoriesByHash(candidate.url, msg.videoId, msg.service).catch(
            (): SegmentCategory[] => [],
          ),
        ]);

        const result: FetchSegmentsResponse = {
          ok: true,
          nodeUrl: candidate.url,
          nodeName: candidate.nodeName || new URL(candidate.url).hostname,
          rttMs: Math.round(rttMs),
          segments,
          lockedCategories,
        };
        setSegmentCacheEntry(cacheKey, result);
        return result;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        void updateNodeInPool(recordNodeFailure(candidate));
      }
    }
    return { ok: false, segments: [], lockedCategories: [], error: lastError };
  })();

  inFlightSegmentQueries.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inFlightSegmentQueries.delete(cacheKey);
  }
}

async function handleSubmitSegments(
  msg: Extract<ExtensionRequest, { type: 'SUBMIT_SEGMENTS' }>,
): Promise<SubmitSegmentsResponse> {
  const settings = await loadSettings();
  const userId = await ensureUserId();
  let pool = await loadPool(settings);
  if (pool.lastDiscoveryAt === 0) {
    pool = await refreshMeshPool();
  }

  const ranked = rankNodesForRequest(pool.nodes, {
    service: msg.service,
    intent: 'write',
    expectedNetworkId: settings.activeNetwork.networkId || undefined,
    pinnedNodeUrl: settings.pinnedNodeUrl,
  });

  if (ranked.length === 0) {
    return {
      ok: false,
      created: [],
      error: settings.pinnedNodeUrl
        ? 'Pinned node is read-only or unavailable for writing'
        : 'No writable bsb-mesh bridge node available',
    };
  }

  let lastError = 'Submission failed';
  for (const candidate of ranked.slice(0, 2)) {
    try {
      const { created } = await submitSkipSegments(candidate.url, {
        videoID: msg.videoId,
        userID: userId,
        service: msg.service,
        cid: msg.cid,
        videoDuration: msg.videoDuration,
        segments: msg.segments,
      });
      invalidateVideoCache(msg.service, msg.videoId);
      return {
        ok: true,
        nodeUrl: candidate.url,
        nodeName: candidate.nodeName || new URL(candidate.url).hostname,
        created,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      // Do not fail over on deterministic client/policy rejection (locked, duplicate, validation).
      if (
        lastError.includes('已被提交') ||
        lastError.includes('locked') ||
        lastError.includes('invalid') ||
        lastError.includes('exceeds')
      ) {
        break;
      }
    }
  }
  return { ok: false, created: [], error: lastError };
}

async function handleVoteSegment(
  msg: Extract<ExtensionRequest, { type: 'VOTE_SEGMENT' }>,
): Promise<VoteSegmentResponse> {
  const settings = await loadSettings();
  const userId = await ensureUserId();
  const pool = await loadPool(settings);
  const ranked = rankNodesForRequest(pool.nodes, {
    service: msg.service,
    intent: 'write',
    expectedNetworkId: settings.activeNetwork.networkId || undefined,
    pinnedNodeUrl: settings.pinnedNodeUrl,
  });

  if (ranked.length === 0) {
    return { ok: false, error: 'No writable bsb-mesh node available for voting' };
  }

  let lastError = 'Vote failed';
  for (const candidate of ranked.slice(0, 2)) {
    try {
      await voteOnSegment(candidate.url, {
        UUID: msg.uuid,
        userID: userId,
        type: msg.voteType,
        category: msg.category,
      });
      return { ok: true, nodeUrl: candidate.url };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  return { ok: false, error: lastError };
}

async function handleReportSkipView(uuid: string): Promise<void> {
  const settings = await loadSettings();
  if (!settings.trackSkipViews) {
    return;
  }
  const pool = await loadPool(settings);
  const candidate = rankNodesForRequest(pool.nodes, {
    service: 'Bilibili',
    intent: 'read',
    expectedNetworkId: settings.activeNetwork.networkId || undefined,
    pinnedNodeUrl: settings.pinnedNodeUrl,
  })[0] ?? pool.nodes[0];

  if (!candidate) {
    return;
  }
  await reportViewedSegment(candidate.url, uuid).catch(() => undefined);
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    void refreshMeshPool();
    void browser.alarms.create(DISCOVERY_ALARM, { periodInMinutes: 15 });
  });

  browser.runtime.onStartup.addListener(() => {
    void refreshMeshPool();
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

    switch (message.type) {
      case 'GET_MESH_STATUS':
        return (async (): Promise<MeshStatusResponse> => {
          const [settings, localStats] = await Promise.all([loadSettings(), loadLocalStats()]);
          const pool = await loadPool(settings);
          return {
            networkName: settings.activeNetwork.name || MAINNET_PROFILE.name,
            networkId: settings.activeNetwork.networkId,
            pinnedNodeUrl: settings.pinnedNodeUrl,
            nodes: pool.nodes,
            lastDiscoveryAt: pool.lastDiscoveryAt,
            localStats,
          };
        })();

      case 'REFRESH_MESH_POOL':
        return (async (): Promise<MeshStatusResponse> => {
          const [settings, pool, localStats] = await Promise.all([
            loadSettings(),
            refreshMeshPool(),
            loadLocalStats(),
          ]);
          return {
            networkName: settings.activeNetwork.name,
            networkId: settings.activeNetwork.networkId,
            pinnedNodeUrl: settings.pinnedNodeUrl,
            nodes: pool.nodes,
            lastDiscoveryAt: pool.lastDiscoveryAt,
            localStats,
          };
        })();

      case 'VERIFY_CONSENSUS':
        return (async (): Promise<ConsensusResponse> => {
          const pool = await refreshMeshPool();
          const first = evaluateRootConsensus(pool.nodes);
          if (first.consistent || first.comparedNodes < 2) {
            return first;
          }
          // Brief retry to avoid false positives while a brand-new event is propagating across peers.
          await new Promise((r) => setTimeout(r, 2_000));
          const retriedPool = await refreshMeshPool();
          return evaluateRootConsensus(retriedPool.nodes);
        })();

      case 'GET_SETTINGS':
        return loadSettings();

      case 'SAVE_SETTINGS':
        return (async (): Promise<ExtensionSettings> => {
          const current = await loadSettings();
          const next = mergeSettingsWithDefaults({
            ...current,
            ...message.patch,
            enabledSites: {
              ...current.enabledSites,
              ...(message.patch.enabledSites ?? {}),
            },
            categoryBehaviors: {
              ...current.categoryBehaviors,
              ...(message.patch.categoryBehaviors ?? {}),
            },
            keybinds: {
              ...current.keybinds,
              ...(message.patch.keybinds ?? {}),
            },
          });
          await saveSettings(next);
          if (
            message.patch.activeNetwork &&
            message.patch.activeNetwork.networkId !== current.activeNetwork.networkId
          ) {
            segmentCache.clear();
            await savePool({ nodes: [], lastDiscoveryAt: 0 });
            void refreshMeshPool();
          }
          return next;
        })();

      case 'RESET_SETTINGS':
        return (async (): Promise<ExtensionSettings> => {
          const current = await loadSettings();
          const defaults = createDefaultSettings();
          // Preserve local userId so users do not accidentally lose submission identity.
          const next: ExtensionSettings = { ...defaults, userId: current.userId };
          await saveSettings(next);
          segmentCache.clear();
          return next;
        })();

      case 'GET_LOCAL_STATS':
        return loadLocalStats();

      case 'RECORD_LOCAL_SKIP':
        return (async (): Promise<LocalStats> => {
          const stats = await recordLocalSkip(message.savedSeconds);
          if (message.uuid) {
            void handleReportSkipView(message.uuid);
          }
          return stats;
        })();

      case 'ADD_CUSTOM_NODE':
        return (async (): Promise<BasicActionResponse> => {
          const norm = normalizeNodeUrl(message.url, true);
          if (!norm) {
            return { ok: false, error: 'Invalid HTTPS or loopback HTTP node URL' };
          }
          const settings = await loadSettings();
          if (!settings.customNodes.includes(norm)) {
            await saveSettings({ ...settings, customNodes: [...settings.customNodes, norm] });
          }
          await refreshMeshPool();
          return { ok: true };
        })();

      case 'REMOVE_CUSTOM_NODE':
        return (async (): Promise<BasicActionResponse> => {
          const norm = normalizeNodeUrl(message.url, true) ?? message.url;
          const settings = await loadSettings();
          const nextCustom = settings.customNodes.filter((u) => u !== norm);
          const nextPinned = settings.pinnedNodeUrl === norm ? null : settings.pinnedNodeUrl;
          await saveSettings({ ...settings, customNodes: nextCustom, pinnedNodeUrl: nextPinned });
          const pool = await loadPool(settings);
          await savePool({
            ...pool,
            nodes: pool.nodes.filter((n) => n.url !== norm),
          });
          return { ok: true };
        })();

      case 'FETCH_SEGMENTS':
        return handleFetchSegments(message);

      case 'SUBMIT_SEGMENTS':
        return handleSubmitSegments(message);

      case 'VOTE_SEGMENT':
        return handleVoteSegment(message);

      case 'GET_USER_INFO':
        return (async (): Promise<UserInfoResultResponse> => {
          const userId = await ensureUserId();
          const settings = await loadSettings();
          const pool = await loadPool(settings);
          const ranked = rankNodesForRequest(pool.nodes, {
            service: message.service ?? 'Bilibili',
            intent: 'read',
            expectedNetworkId: settings.activeNetwork.networkId || undefined,
            pinnedNodeUrl: settings.pinnedNodeUrl,
          });
          const node = ranked[0] ?? pool.nodes[0];
          if (!node) {
            return { ok: false, userId, error: 'No node available' };
          }
          try {
            const info = await fetchUserInfo(node.url, userId);
            return { ok: true, userId, info };
          } catch (err) {
            return {
              ok: false,
              userId,
              error: err instanceof Error ? err.message : String(err),
            };
          }
        })();

      case 'SET_USERNAME':
        return (async (): Promise<BasicActionResponse> => {
          const userId = await ensureUserId();
          const settings = await loadSettings();
          const pool = await loadPool(settings);
          const node = rankNodesForRequest(pool.nodes, {
            service: message.service ?? 'Bilibili',
            intent: 'write',
            expectedNetworkId: settings.activeNetwork.networkId || undefined,
            pinnedNodeUrl: settings.pinnedNodeUrl,
          })[0];
          if (!node) {
            return { ok: false, error: 'No writable node available' };
          }
          try {
            await setRemoteUsername(node.url, userId, message.username.trim());
            return { ok: true };
          } catch (err) {
            return { ok: false, error: err instanceof Error ? err.message : String(err) };
          }
        })();

      default:
        return undefined;
    }
  });
});
