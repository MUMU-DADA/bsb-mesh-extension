import {
  buildSignedDisplayProfileV1,
  buildSignedEventV2,
  DEFAULT_SUBMIT_POW_BITS,
  DEFAULT_VOTE_POW_BITS,
  deriveNativeKeypair,
  formatDefaultDisplayName,
  generateMasterSeedHex,
  MAX_DISPLAY_PROFILE_POW_BITS,
  parseMasterSeedHex,
  resolveEffectiveDisplayName,
  type NativeHybridKeypair,
  type NativeSegmentSubmitPayload,
  type NativeSegmentVotePayload,
  type SignedEventV2,
} from '../core/crypto';
import { MAINNET_PROFILE } from '../core/networks';
import type { LocalStats, MeshNodeRecord, SegmentCategory } from '../core/types';
import {
  fetchFedNetwork,
  fetchLockCategoriesByHash,
  fetchLockReasons,
  fetchNodeCapabilities,
  fetchRemoteProfileState,
  fetchSkipSegmentsByHash,
  fetchUserInfoByKeyId,
  postFedEvents,
  postFedProfiles,
  reportViewedSegment,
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
  NativeIdentityResponse,
  SubmitSegmentsResponse,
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
const MAX_VOTE_REV = 32;

interface CachedSegmentPayload {
  expiresAt: number;
  response: FetchSegmentsResponse;
}

const segmentCache = new Map<string, CachedSegmentPayload>();
const inFlightSegmentQueries = new Map<string, Promise<FetchSegmentsResponse>>();
let discoveryInFlight: Promise<MeshPoolState> | null = null;
let cachedKeypair: NativeHybridKeypair | null = null;
const defaultProfileClaimInFlight = new Set<string>();

async function loadSettings(): Promise<ExtensionSettings> {
  const stored = await browser.storage.local.get(STORAGE_KEYS.SETTINGS);
  const raw = stored[STORAGE_KEYS.SETTINGS] as Partial<ExtensionSettings> | undefined;
  return mergeSettingsWithDefaults(raw);
}

async function saveSettings(next: ExtensionSettings): Promise<ExtensionSettings> {
  await browser.storage.local.set({ [STORAGE_KEYS.SETTINGS]: next });
  return next;
}

/**
 * Ensures the browser holds a local Suite-1 (`Ed25519 + ML-DSA-44`) hybrid keypair.
 * The 32-byte master seed never leaves extension storage.
 */
async function ensureNativeKeypair(): Promise<NativeHybridKeypair> {
  const settings = await loadSettings();
  let seed = settings.masterSeedHex ? parseMasterSeedHex(settings.masterSeedHex) : null;
  if (!seed) {
    seed = generateMasterSeedHex();
    await saveSettings({ ...settings, masterSeedHex: seed, displayProfileRev: 0 });
  }
  if (cachedKeypair && cachedKeypair.masterSeedHex === seed) {
    return cachedKeypair;
  }
  cachedKeypair = deriveNativeKeypair(seed);
  return cachedKeypair;
}

async function allocateVoteRev(keyId: string, targetUuid: string): Promise<number> {
  const stored = await browser.storage.local.get(STORAGE_KEYS.VOTE_REVS);
  const map = (stored[STORAGE_KEYS.VOTE_REVS] as Record<string, number> | undefined) ?? {};
  const mapKey = `${keyId}:${targetUuid}`;
  const current = map[mapKey] ?? 0;
  if (current >= MAX_VOTE_REV) {
    throw new Error(`Maximum vote revision limit (${MAX_VOTE_REV}) reached for this segment`);
  }
  const nextRev = current + 1;
  map[mapKey] = nextRev;
  await browser.storage.local.set({ [STORAGE_KEYS.VOTE_REVS]: map });
  return nextRev;
}

const MAX_STORED_USER_VOTES = 500;

async function loadUserVotesMap(): Promise<Record<string, 'up' | 'down'>> {
  const stored = await browser.storage.local.get(STORAGE_KEYS.USER_VOTES);
  const raw = stored[STORAGE_KEYS.USER_VOTES] as Record<string, 'up' | 'down'> | undefined;
  return raw && typeof raw === 'object' ? { ...raw } : {};
}

async function persistUserVote(
  uuid: string,
  voteType: 'up' | 'down' | 'undo' | 'category',
): Promise<'up' | 'down' | null | undefined> {
  if (voteType === 'category') return undefined;
  const map = await loadUserVotesMap();
  if (voteType === 'undo') {
    delete map[uuid];
  } else {
    map[uuid] = voteType;
    const keys = Object.keys(map);
    if (keys.length > MAX_STORED_USER_VOTES) {
      for (const oldKey of keys.slice(0, keys.length - MAX_STORED_USER_VOTES)) {
        delete map[oldKey];
      }
    }
  }
  await browser.storage.local.set({ [STORAGE_KEYS.USER_VOTES]: map });
  return voteType === 'undo' ? null : voteType;
}

function pickUserVotesForSegments(
  allVotes: Record<string, 'up' | 'down'>,
  uuids: readonly string[],
): Record<string, 'up' | 'down'> {
  const picked: Record<string, 'up' | 'down'> = {};
  for (const uuid of uuids) {
    const v = allVotes[uuid];
    if (v === 'up' || v === 'down') {
      picked[uuid] = v;
    }
  }
  return picked;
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
  const safeSaved =
    Number.isFinite(savedSeconds) && savedSeconds > 0 ? Math.min(savedSeconds, 7200) : 0;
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
      const allVotes = await loadUserVotesMap();
      return {
        ...cached.response,
        userVotes: pickUserVotesForSegments(
          allVotes,
          cached.response.segments.map((s) => s.UUID),
        ),
        fromCache: true,
      };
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

        const [lockReasons, allVotes] = await Promise.all([
          lockedCategories.length > 0
            ? fetchLockReasons(candidate.url, msg.videoId, msg.service, lockedCategories).catch(
                () => ({}),
              )
            : Promise.resolve({}),
          loadUserVotesMap(),
        ]);

        const result: FetchSegmentsResponse = {
          ok: true,
          nodeUrl: candidate.url,
          nodeName: candidate.nodeName || new URL(candidate.url).hostname,
          rttMs: Math.round(rttMs),
          segments,
          lockedCategories,
          lockReasons,
          userVotes: pickUserVotesForSegments(
            allVotes,
            segments.map((s) => s.UUID),
          ),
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
  if (msg.segments.length === 0 || msg.segments.length > 25) {
    return {
      ok: false,
      eventIds: [],
      accepted: 0,
      duplicates: 0,
      error: 'Segments batch must contain 1..=25 items',
    };
  }

  const settings = await loadSettings();
  const kp = await ensureNativeKeypair();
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
      eventIds: [],
      accepted: 0,
      duplicates: 0,
      error: 'No healthy bsb-mesh node available',
    };
  }

  const targetPowBits = Math.max(
    DEFAULT_SUBMIT_POW_BITS,
    ranked[0]!.submitPowBits ?? DEFAULT_SUBMIT_POW_BITS,
  );
  const nowMs = Date.now();
  const videoDurationMs =
    Number.isFinite(msg.videoDuration) && msg.videoDuration >= 0
      ? Math.round(msg.videoDuration * 1000)
      : 0;

  const signedEvents: SignedEventV2[] = [];
  for (let i = 0; i < msg.segments.length; i += 1) {
    const item = msg.segments[i]!;
    const payload: NativeSegmentSubmitPayload = {
      video_id: msg.videoId,
      cid: msg.usesCid ? (msg.cid ?? '') : '',
      start_ms: Math.max(0, Math.round(item.segment[0] * 1000)),
      end_ms: Math.max(0, Math.round(item.segment[1] * 1000)),
      video_duration_ms: videoDurationMs,
      category: item.category,
      action_type: item.actionType,
      description: (item.description ?? '').trim(),
      service: msg.service,
    };
    signedEvents.push(
      await buildSignedEventV2(kp, 'segment.submit', payload, nowMs + i, targetPowBits),
    );
  }

  let lastError = 'Broadcast failed';
  for (const candidate of ranked.slice(0, 3)) {
    try {
      const { result } = await postFedEvents(candidate.url, signedEvents);
      if (result.accepted > 0 || result.duplicates > 0) {
        invalidateVideoCache(msg.service, msg.videoId);
        void ensureDefaultDisplayProfileOnFirstWrite(kp, candidate);
        return {
          ok: true,
          nodeUrl: candidate.url,
          nodeName: candidate.nodeName || new URL(candidate.url).hostname,
          eventIds: signedEvents.map((e) => e.event_id),
          accepted: result.accepted,
          duplicates: result.duplicates,
        };
      }
      lastError = result.errors.join('; ') || 'Event rejected by node';
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  return { ok: false, eventIds: [], accepted: 0, duplicates: 0, error: lastError };
}

async function handleVoteSegment(
  msg: Extract<ExtensionRequest, { type: 'VOTE_SEGMENT' }>,
): Promise<VoteSegmentResponse> {
  const settings = await loadSettings();
  const kp = await ensureNativeKeypair();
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
    return { ok: false, error: 'No healthy bsb-mesh node available for voting' };
  }

  const votePowBits = Math.max(
    DEFAULT_VOTE_POW_BITS,
    ranked[0]!.votePowBits ?? DEFAULT_VOTE_POW_BITS,
  );

  let rev: number;
  try {
    rev = await allocateVoteRev(kp.keyId, msg.uuid);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }

  const payload: NativeSegmentVotePayload = {
    target_uuid: msg.uuid,
    rev,
    vote_type: msg.voteType,
    service: msg.service,
    ...(msg.voteType === 'category' && msg.category ? { category: msg.category } : {}),
  };
  const signed = await buildSignedEventV2(kp, 'segment.vote', payload, Date.now(), votePowBits);

  let lastError = 'Vote broadcast failed';
  for (const candidate of ranked.slice(0, 3)) {
    try {
      const { result } = await postFedEvents(candidate.url, [signed]);
      if (result.accepted > 0 || result.duplicates > 0) {
        const activeVote = await persistUserVote(msg.uuid, msg.voteType);
        void ensureDefaultDisplayProfileOnFirstWrite(kp, candidate);
        return {
          ok: true,
          nodeUrl: candidate.url,
          eventId: signed.event_id,
          rev,
          activeVote,
        };
      }
      lastError = result.errors.join('; ') || 'Vote rejected by node';
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  return { ok: false, error: lastError };
}

async function ensureDefaultDisplayProfileOnFirstWrite(
  kp: NativeHybridKeypair,
  targetNode: MeshNodeRecord,
): Promise<void> {
  if (defaultProfileClaimInFlight.has(kp.keyId)) {
    return;
  }
  const settings = await loadSettings();
  if (settings.displayProfileRev > 0 || settings.displayName) {
    return;
  }

  defaultProfileClaimInFlight.add(kp.keyId);
  try {
    // Check if this key_id already has an on-chain profile (e.g. imported identity) so we never overwrite it.
    const remote = await fetchRemoteProfileState(targetNode.url, kp.keyId, {
      timeoutMs: 5_000,
    }).catch(() => ({ displayName: null, maxRev: 0 }));

    if (remote.maxRev > 0) {
      const latest = await loadSettings();
      await saveSettings({
        ...latest,
        displayName: remote.displayName ?? latest.displayName,
        displayProfileRev: Math.max(latest.displayProfileRev, remote.maxRev),
      });
      return;
    }

    const defaultName = formatDefaultDisplayName(kp.keyId);
    const powBits = Math.min(
      MAX_DISPLAY_PROFILE_POW_BITS,
      targetNode.votePowBits ?? MAX_DISPLAY_PROFILE_POW_BITS,
    );
    const signedProfile = await buildSignedDisplayProfileV1(kp, defaultName, 1, Date.now(), powBits);
    const { result } = await postFedProfiles(targetNode.url, [signedProfile]);
    if (result.accepted > 0 || result.duplicates > 0) {
      const latest = await loadSettings();
      await saveSettings({
        ...latest,
        displayName: defaultName,
        displayProfileRev: Math.max(latest.displayProfileRev, 1),
      });
    }
  } catch {
    // Best-effort background claim; user can still set/broadcast explicitly in Options.
  } finally {
    defaultProfileClaimInFlight.delete(kp.keyId);
  }
}

async function handleSetDisplayName(
  displayName: string,
  service?: string,
): Promise<BasicActionResponse> {
  const settings = await loadSettings();
  const kp = await ensureNativeKeypair();
  let pool = await loadPool(settings);
  if (pool.lastDiscoveryAt === 0) {
    pool = await refreshMeshPool();
  }

  const ranked = rankNodesForRequest(pool.nodes, {
    service: service ?? 'Bilibili',
    intent: 'write',
    expectedNetworkId: settings.activeNetwork.networkId || undefined,
    pinnedNodeUrl: settings.pinnedNodeUrl,
  });

  if (ranked.length === 0) {
    return { ok: false, error: 'No healthy bsb-mesh node available' };
  }

  const remote = await fetchRemoteProfileState(ranked[0]!.url, kp.keyId, {
    timeoutMs: 4_000,
  }).catch(() => ({ displayName: null, maxRev: 0 }));
  const nextRev = Math.max(settings.displayProfileRev, remote.maxRev) + 1;
  const powBits = Math.min(
    MAX_DISPLAY_PROFILE_POW_BITS,
    ranked[0]!.votePowBits ?? MAX_DISPLAY_PROFILE_POW_BITS,
  );

  let signedProfile;
  try {
    signedProfile = await buildSignedDisplayProfileV1(kp, displayName, nextRev, Date.now(), powBits);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }

  let lastError = 'Failed to broadcast display profile';
  for (const candidate of ranked.slice(0, 3)) {
    try {
      const { result } = await postFedProfiles(candidate.url, [signedProfile]);
      if (result.accepted > 0 || result.duplicates > 0) {
        await saveSettings({
          ...settings,
          displayName: signedProfile.display_name,
          displayProfileRev: nextRev,
        });
        return { ok: true };
      }
      lastError = result.errors.join('; ') || 'Profile rejected by node';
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
  const candidate =
    rankNodesForRequest(pool.nodes, {
      service: 'Bilibili',
      intent: 'read',
      expectedNetworkId: settings.activeNetwork.networkId || undefined,
      pinnedNodeUrl: settings.pinnedNodeUrl,
    })[0] ?? pool.nodes[0];

  if (!candidate) return;
  await reportViewedSegment(candidate.url, uuid).catch(() => undefined);
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    void ensureNativeKeypair();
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
          const [settings, localStats, kp] = await Promise.all([
            loadSettings(),
            loadLocalStats(),
            ensureNativeKeypair(),
          ]);
          const pool = await loadPool(settings);
          const resolvedName = resolveEffectiveDisplayName(
            undefined,
            kp.keyId,
            settings.displayName,
          );
          return {
            networkName: settings.activeNetwork.name || MAINNET_PROFILE.name,
            networkId: settings.activeNetwork.networkId,
            pinnedNodeUrl: settings.pinnedNodeUrl,
            nodes: pool.nodes,
            lastDiscoveryAt: pool.lastDiscoveryAt,
            localStats,
            keyId: kp.keyId,
            displayName: resolvedName.displayName,
          };
        })();

      case 'REFRESH_MESH_POOL':
        return (async (): Promise<MeshStatusResponse> => {
          const [settings, pool, localStats, kp] = await Promise.all([
            loadSettings(),
            refreshMeshPool(),
            loadLocalStats(),
            ensureNativeKeypair(),
          ]);
          const resolvedName = resolveEffectiveDisplayName(
            undefined,
            kp.keyId,
            settings.displayName,
          );
          return {
            networkName: settings.activeNetwork.name,
            networkId: settings.activeNetwork.networkId,
            pinnedNodeUrl: settings.pinnedNodeUrl,
            nodes: pool.nodes,
            lastDiscoveryAt: pool.lastDiscoveryAt,
            localStats,
            keyId: kp.keyId,
            displayName: resolvedName.displayName,
          };
        })();

      case 'VERIFY_CONSENSUS':
        return (async (): Promise<ConsensusResponse> => {
          const pool = await refreshMeshPool();
          const first = evaluateRootConsensus(pool.nodes);
          if (first.consistent || first.comparedNodes < 2) {
            return first;
          }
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
          // Preserve local Suite-1 identity seed & displayProfileRev on settings reset.
          const next: ExtensionSettings = {
            ...defaults,
            masterSeedHex: current.masterSeedHex,
            displayName: current.displayName,
            displayProfileRev: current.displayProfileRev,
          };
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

      case 'GET_NATIVE_IDENTITY':
        return (async (): Promise<NativeIdentityResponse> => {
          const settings = await loadSettings();
          const kp = await ensureNativeKeypair();
          const pool = await loadPool(settings);
          const ranked = rankNodesForRequest(pool.nodes, {
            service: message.service ?? 'Bilibili',
            intent: 'read',
            expectedNetworkId: settings.activeNetwork.networkId || undefined,
            pinnedNodeUrl: settings.pinnedNodeUrl,
          });
          const node = ranked[0] ?? pool.nodes[0];
          if (!node) {
            const resolved = resolveEffectiveDisplayName(undefined, kp.keyId, settings.displayName);
            return {
              ok: true,
              suite: 1,
              suiteLabel: 'Ed25519 + ML-DSA-44',
              keyId: kp.keyId,
              pubkeyB64: kp.pubkeyB64,
              masterSeedHex: kp.masterSeedHex,
              displayName: resolved.displayName,
              isDefaultDisplayName: resolved.isDefault,
              displayProfileRev: settings.displayProfileRev,
            };
          }
          try {
            const info = await fetchUserInfoByKeyId(node.url, kp.keyId);
            const resolved = resolveEffectiveDisplayName(
              info.userName,
              kp.keyId,
              settings.displayName,
            );
            return {
              ok: true,
              suite: 1,
              suiteLabel: 'Ed25519 + ML-DSA-44',
              keyId: kp.keyId,
              pubkeyB64: kp.pubkeyB64,
              masterSeedHex: kp.masterSeedHex,
              displayName: resolved.displayName,
              isDefaultDisplayName: resolved.isDefault,
              displayProfileRev: settings.displayProfileRev,
              info,
            };
          } catch (err) {
            const resolved = resolveEffectiveDisplayName(undefined, kp.keyId, settings.displayName);
            return {
              ok: false,
              suite: 1,
              suiteLabel: 'Ed25519 + ML-DSA-44',
              keyId: kp.keyId,
              pubkeyB64: kp.pubkeyB64,
              masterSeedHex: kp.masterSeedHex,
              displayName: resolved.displayName,
              isDefaultDisplayName: resolved.isDefault,
              displayProfileRev: settings.displayProfileRev,
              error: err instanceof Error ? err.message : String(err),
            };
          }
        })();

      case 'IMPORT_MASTER_SEED':
        return (async (): Promise<BasicActionResponse> => {
          const parsed = parseMasterSeedHex(message.masterSeedHex);
          if (!parsed) {
            return {
              ok: false,
              error: 'Master seed must be exactly 64 lowercase hexadecimal characters',
            };
          }
          const settings = await loadSettings();
          cachedKeypair = deriveNativeKeypair(parsed);
          const pool = await loadPool(settings);
          const node =
            rankNodesForRequest(pool.nodes, {
              service: 'Bilibili',
              intent: 'read',
              expectedNetworkId: settings.activeNetwork.networkId || undefined,
              pinnedNodeUrl: settings.pinnedNodeUrl,
            })[0] ?? pool.nodes[0];
          const remote = node
            ? await fetchRemoteProfileState(node.url, cachedKeypair.keyId, {
                timeoutMs: 4_000,
              }).catch(() => ({ displayName: null, maxRev: 0 }))
            : { displayName: null, maxRev: 0 };
          await saveSettings({
            ...settings,
            masterSeedHex: parsed,
            displayName: remote.displayName,
            displayProfileRev: remote.maxRev,
          });
          return { ok: true };
        })();

      case 'ROTATE_MASTER_SEED':
        return (async (): Promise<BasicActionResponse> => {
          const settings = await loadSettings();
          const nextSeed = generateMasterSeedHex();
          cachedKeypair = deriveNativeKeypair(nextSeed);
          await saveSettings({
            ...settings,
            masterSeedHex: nextSeed,
            displayName: null,
            displayProfileRev: 0,
          });
          return { ok: true };
        })();

      case 'SET_DISPLAY_NAME':
        return handleSetDisplayName(message.displayName, message.service);

      default:
        return undefined;
    }
  });
});
