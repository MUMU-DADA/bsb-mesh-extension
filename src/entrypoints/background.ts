import {
  buildSignedDisplayProfileV1,
  buildSignedEventV2,
  DEFAULT_SUBMIT_POW_BITS,
  DEFAULT_VOTE_POW_BITS,
  deriveNativeKeypair,
  formatDefaultDisplayName,
  generateMasterSeedHex,
  MAX_DISPLAY_PROFILE_POW_BITS,
  nextProfileRev,
  parseMasterSeedHex,
  resolveEffectiveDisplayName,
  type NativeHybridKeypair,
  type NativeSegmentSubmitPayload,
  type NativeSegmentVotePayload,
  type SignedEventV2,
} from '../core/crypto';
import {
  dismissAnnouncement,
  emptyAnnouncementState,
  parseAnnouncements,
  pruneAnnouncementState,
  readAnnouncementState,
  unreadAnnouncements,
  type AnnouncementLevel,
  type AnnouncementState,
} from '../core/announcements';
import { decodeAvatar, isNoAvatar, NO_AVATAR } from '../core/avatar';
import { clientChannel, learnInstallType, setClientMarkAllowed } from '../core/client-mark';
import { labelToShow, MAX_LABEL_IDS_PER_ASK } from '../core/cover-labels';
import { CAN_CONTRIBUTE, IS_USERSCRIPT } from '../core/edition';
import { hashPrefixLengthFor, videoIdHashPrefix } from '../core/hash';
import {
  defaultNetworkName,
  isMainNetwork,
  MAINNET_PROFILE,
  profileFromSighting,
  readProfile,
  readSighting,
  removeNetwork,
  useNetwork,
  withRestoredNetworks,
} from '../core/networks';
import {
  givenNow,
  keepNetworks,
  partsToGive,
  PROFILE_PARTS,
  readProfileSync,
  revOf,
  startingState,
  withGiven,
  type GivenRevs,
  type ProfilePart,
  type ProfileSyncState,
} from '../core/profile-sync';
import { hasHostAccess, isFirefoxFamily, maySendTechnicalData } from '../core/platform';
import {
  canLookForUpdate,
  isUpdateDue,
  newerVersion,
  readUpdateState,
  UPDATE_SOURCES,
  updateKeeper,
  type UpdateState,
} from '../core/update';
import { getMessages, type MessageCatalog } from '../i18n';
import {
  buildSignedStatementV1,
  checkBio,
  tidyBio,
  type StatementBody,
} from '../core/statements';
import type {
  LocalStats,
  MeshNodeListing,
  MeshNodeRecord,
  SegmentCategory,
  ServiceName,
  UserInfoResponse,
} from '../core/types';
import {
  CONTRIBUTION_FRESH_MS,
  CONTRIBUTION_REPEAT_MS,
  contributionOf,
  hasContributed,
  isOlderThan,
  keepContributions,
  readContributions,
  withContribution,
  withOldContribution,
  type ContributionRecord,
} from '../core/contribution';
import {
  activeIdentity,
  addIdentity,
  emptyKeyring,
  findIdentity,
  isFull,
  isRetiredIn,
  markRetired,
  MAX_IDENTITIES,
  removeIdentity,
  retiredAfter,
  sortedForDisplay,
  switchIdentity,
  updateIdentity,
  usableIdentities,
  type KeptIdentity,
  type Keyring,
} from '../storage/keyring';
import {
  fetchLockCategoriesByHash,
  fetchLockReasons,
  fetchMeshNetwork,
  fetchAnnouncements,
  fetchNewestVersion,
  fetchNodeListing,
  fetchNodeRoots,
  fetchSegmentsByHash,
  fetchUserInfoByKeyId,
  fetchWholeLabelsByPrefix,
  postMeshEvents,
  postMeshProfiles,
  postMeshStatements,
  reportSkippedSegment,
} from '../mesh/protocol';
import { powIsBearable, waitOf, whatNow, type NextStep } from '../mesh/refusal';
import {
  applyNetworkSnapshot,
  createSeedNodeRecord,
  evaluateRootConsensus,
  LISTING_MAX_AGE_MS,
  mergeNodeListing,
  normalizeNodeUrl,
  isVouchedFor,
  nodesForGroup,
  nodeToTryAgain,
  rankNodesForRequest,
  recordLookup,
  recordNodeFailure,
  recordNodeSuccess,
  SNAPSHOT_MAX_AGE_MS,
  type RouteIntent,
} from '../mesh/router';
import type {
  AnnouncementsResponse,
  BasicActionResponse,
  ExportKeyResponse,
  IdentityListResponse,
  ImportIdentityResponse,
  ConsensusResponse,
  ContributionResponse,
  ExtensionRequest,
  FetchSegmentsResponse,
  LockReasonsResponse,
  MeshStatusResponse,
  NativeIdentityResponse,
  NetworkLookResponse,
  SubmitSegmentsResponse,
  UpdateResponse,
  VideoLabelsResponse,
  VoteSegmentResponse,
} from '../messaging/protocol';
import { answerWith, askTab } from '../messaging/channel';
import {
  closeStorageToPageScripts,
  readIdentityRecord,
  readKeyringRecord,
  removeIdentityRecord,
  writeIdentityRecord,
  writeKeyringRecord,
} from '../storage/identity-store';
import {
  createDefaultLocalStats,
  createDefaultSettings,
  LEGACY_IDENTITY_FIELDS,
  mergeSettingsWithDefaults,
  NETWORK_SETTING_FIELDS,
  readStoredIdentity,
  freshIdentity,
  STORAGE_KEYS,
  type ExtensionSettings,
  type MeshPoolState,
  type PersistedVideoDrafts,
  type StoredIdentity,
} from '../storage/schema';

const SEGMENT_CACHE_TTL_MS = 90_000;
const SEGMENT_CACHE_MAX_ENTRIES = 120;
const MAX_VOTE_REV = 32;
const MAX_PERSISTED_DRAFT_VIDEOS = 40;
const DRAFT_TTL_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * What a script in a video page may ask of the background worker. Everything else (the identity,
 * where requests go, resetting) is for the extension's own pages only: a page script runs next to
 * a website, and must not be able to do more than its job needs.
 */
const PAGE_SCRIPT_MESSAGES: ReadonlySet<ExtensionRequest['type']> = new Set([
  'GET_SETTINGS',
  'SAVE_SETTINGS',
  'RECORD_LOCAL_SKIP',
  'FETCH_SEGMENTS',
  'FETCH_VIDEO_LABELS',
  'FETCH_LOCK_REASONS',
  'SUBMIT_SEGMENTS',
  'VOTE_SEGMENT',
  'LOAD_DRAFTS',
  'SAVE_DRAFTS',
  // (The panel in the player of the script edition says when there is a newer version.)
  'GET_UPDATE',
  'HIDE_UPDATE',
]);

/** What takes an identity: not part of the script edition (`core/edition.ts`). */
const IDENTITY_MESSAGES: ReadonlySet<ExtensionRequest['type']> = new Set([
  'SUBMIT_SEGMENTS',
  'VOTE_SEGMENT',
  'GET_NATIVE_IDENTITY',
  'GET_CONTRIBUTION',
  'LIST_IDENTITIES',
  'IMPORT_MASTER_SEED',
  'NEW_IDENTITY',
  'SWITCH_IDENTITY',
  'REMOVE_IDENTITY',
  'EXPORT_IDENTITY_KEY',
  'SET_DISPLAY_NAME',
  'SET_BIO',
  'SET_AVATAR',
  'DEACTIVATE_IDENTITY',
]);

interface CachedSegmentPayload {
  expiresAt: number;
  response: FetchSegmentsResponse;
}

/** The labels for whole videos of one group of videos (`service|prefix`), as a node gave them. */
interface CachedLabelGroup {
  expiresAt: number;
  byVideo: Record<string, SegmentCategory[]>;
}

/** Such a label changes seldom, and a list is looked at again and again: kept for half an hour. */
const LABEL_GROUP_TTL_MS = 30 * 60_000;
const LABEL_GROUP_CACHE_MAX_ENTRIES = 4_000;
/** A list shows dozens of covers at once: this many of their groups are asked for at a time. */
const LABEL_ASKS_AT_ONCE = 6;
const labelGroupCache = new Map<string, CachedLabelGroup>();
const labelGroupsInFlight = new Map<string, Promise<Record<string, SegmentCategory[]> | null>>();

const segmentCache = new Map<string, CachedSegmentPayload>();
const inFlightSegmentQueries = new Map<string, Promise<FetchSegmentsResponse>>();
let listingInFlight: Promise<MeshPoolState> | null = null;
let announcementsInFlight: Promise<AnnouncementState> | null = null;
let tryAgainInFlight: Promise<void> | null = null;

/**
 * The node that took the user's last submission for a group of videos (`service/prefix`). The others
 * hear of it some seconds later, and caches hold older answers for a while. So the group is looked
 * up where the submission went, and past the caches: the user wants to see it.
 */
const submittedTo = new Map<string, { url: string; until: number }>();
const OTHERS_KNOW_AFTER_MS = 2 * 60_000;
/** While the popup or the settings page is looked at, announcements older than this are asked for again. */
const ANNOUNCEMENTS_MAX_AGE_MS = 30 * 60_000;
let cachedKeypair: NativeHybridKeypair | null = null;
const defaultProfileClaimInFlight = new Set<string>();

/** Is the sender one of the extension's own pages (options, popup), and not a script in a website? */
function isOwnPage(sender: { url?: string } | undefined): boolean {
  return Boolean(sender?.url && sender.url.startsWith(browser.runtime.getURL('')));
}

async function loadSettings(): Promise<ExtensionSettings> {
  const stored = await browser.storage.local.get(STORAGE_KEYS.SETTINGS);
  const raw = stored[STORAGE_KEYS.SETTINGS] as Partial<ExtensionSettings> | undefined;
  return mergeSettingsWithDefaults(raw);
}

/** The texts of the user's language, for what the worker has to say when something fails. */
/**
 * A node's "no" in the user's words, when it is one this extension knows (`mesh/refusal.ts`):
 * too fast, the day used up, the node busy. `null`: say what the node said.
 */
function refusalText(t: MessageCatalog, step: NextStep): string | null {
  return step.kind ? t.errors.refused[step.kind](t.errors.wait(waitOf(step.retryAfterSecs))) : null;
}

/** What to say after a write failed at one node, and whether to leave the other nodes alone. */
function afterFailure(t: MessageCatalog, err: unknown): { say: string; stop: boolean } {
  const step = whatNow(err);
  return {
    say: refusalText(t, step) ?? (err instanceof Error ? err.message : String(err)),
    stop: step.stop,
  };
}

async function texts(): Promise<MessageCatalog> {
  return getMessages((await loadSettings()).locale);
}

async function saveSettings(next: ExtensionSettings): Promise<ExtensionSettings> {
  await browser.storage.local.set({ [STORAGE_KEYS.SETTINGS]: next });
  void tellPagesAboutSettings(next);
  return next;
}

/**
 * Page scripts are kept out of the extension's storage (`storage/identity-store.ts`), so they are told
 * when the settings change.
 */
async function tellPagesAboutSettings(settings: ExtensionSettings): Promise<void> {
  try {
    const tabs = await browser.tabs.query({});
    await Promise.all(
      tabs.map((tab) =>
        tab.id === undefined
          ? undefined
          : askTab(tab.id, { type: 'SETTINGS_CHANGED', settings }).catch(() => undefined),
      ),
    );
  } catch {
    // No page is listening.
  }
}

/**
 * The single identity of versions before the list of identities: in a place of its own, or (up to
 * 0.6.0) inside the settings, from where it is moved out the first time it is read.
 */
async function loadLegacyIdentity(): Promise<StoredIdentity> {
  const own = await readIdentityRecord();
  const stored = await browser.storage.local.get(STORAGE_KEYS.SETTINGS);
  const settings = stored[STORAGE_KEYS.SETTINGS] as Record<string, unknown> | undefined;
  const hasLegacy = Boolean(settings && LEGACY_IDENTITY_FIELDS.some((f) => f in settings));
  if (!hasLegacy || !settings) {
    return readStoredIdentity(own);
  }
  const cleaned = { ...settings };
  for (const field of LEGACY_IDENTITY_FIELDS) delete cleaned[field];
  if (own?.masterSeedHex) {
    await browser.storage.local.set({ [STORAGE_KEYS.SETTINGS]: cleaned });
    return readStoredIdentity(own);
  }
  const moved = readStoredIdentity(settings as Partial<StoredIdentity>);
  // First into its new place, then out of the settings.
  await writeIdentityRecord(moved);
  await browser.storage.local.set({ [STORAGE_KEYS.SETTINGS]: cleaned });
  return moved;
}

/**
 * The identities this browser holds (`storage/keyring.ts`), read from where they are kept. An
 * identity of a version before the list becomes its first entry; only once the list is written is
 * the old record removed. Only ever called in a turn of its own (`inKeyringTurn`): reading can
 * move the record to another place, which must not cross a change.
 */
async function readOrMigrateKeyring(): Promise<Keyring> {
  const kept = await readKeyringRecord();
  if (kept) {
    return kept;
  }
  const legacy = await loadLegacyIdentity();
  const seed = legacy.masterSeedHex ? parseMasterSeedHex(legacy.masterSeedHex) : null;
  if (!seed) {
    return emptyKeyring();
  }
  const list = addIdentity(
    emptyKeyring(),
    { ...legacy, masterSeedHex: seed },
    deriveNativeKeypair(seed).keyId,
    Date.now(),
    await networkInUse(),
  );
  if (!list) {
    return emptyKeyring();
  }
  await moveRememberedVotesTo(list.identities[0]!.keyId);
  await writeKeyringRecord(list);
  await removeIdentityRecord();
  return list;
}

/**
 * Everything that reads or changes the list takes its turn here, one after another. Without it,
 * two things happening at once (a node's answer about one identity arriving while the user
 * switches to another) could each write the list they had read, and one change would be lost.
 */
let keyringTurns: Promise<unknown> = Promise.resolve();
function inKeyringTurn<T>(work: () => Promise<T>): Promise<T> {
  const run = keyringTurns.then(work);
  keyringTurns = run.catch(() => undefined);
  return run;
}

function loadKeyring(): Promise<Keyring> {
  return inKeyringTurn(readOrMigrateKeyring);
}

/**
 * One change to the list: read, change, write, with nothing in between. `change` answers with the
 * new list (`null`: nothing to write) and whatever the caller wants to know. It must not wait for
 * anything, and must not ask for the list itself.
 */
function changeKeyring<T>(change: (list: Keyring) => [Keyring | null, T]): Promise<T> {
  return inKeyringTurn(async () => {
    const [next, result] = change(await readOrMigrateKeyring());
    if (next) {
      await writeKeyringRecord(next);
    }
    return result;
  });
}

/**
 * Keeps what changed about ONE identity (its name, picture, revisions…), named by its key ID:
 * by the time a node has answered, another identity may be the one in use.
 */
function patchIdentity(
  keyId: string,
  change: (latest: KeptIdentity) => Partial<StoredIdentity>,
): Promise<void> {
  return changeKeyring((list) => {
    const latest = findIdentity(list, keyId);
    return [
      latest ? updateIdentity(list, keyId, { ...latest, ...change(latest) }) : null,
      undefined,
    ];
  });
}

/** The network in use: an identity can be retired in one network and in use in another. */
async function networkInUse(): Promise<string> {
  return (await loadSettings()).activeNetwork.networkId;
}

/** A brand-new identity, added to the list and put in use. `null`: the list is full. */
function withNewIdentity(list: Keyring): Keyring | null {
  const seed = generateMasterSeedHex();
  const kp = deriveNativeKeypair(seed);
  // (Retired nowhere, so whichever network is in use, this one can be.)
  const next = addIdentity(list, freshIdentity(seed), kp.keyId, Date.now(), '');
  if (next) {
    cachedKeypair = kp;
  }
  return next;
}

/**
 * Firefox: which of the nodes may be used without telling users apart (`core/platform.ts`), and
 * whether the user agreed to technical data. Checked whenever the nodes are read, because the user
 * can grant and take back both at any time.
 */
async function markAccess(nodes: MeshNodeRecord[]): Promise<MeshNodeRecord[]> {
  if (!isFirefoxFamily()) return nodes;
  setClientMarkAllowed(await maySendTechnicalData());
  return Promise.all(
    nodes.map(async (node) => ({ ...node, noAccess: !(await hasHostAccess(node.url)) })),
  );
}

/**
 * The identity in use and its Suite-1 (`Ed25519 + ML-DSA-44`) hybrid keypair, from one look at the
 * list. If nothing is in use, the most recently used identity that can be is put in use, or a
 * first one is made. The 32-byte master seed never leaves extension storage.
 */
async function ensureIdentity(): Promise<{ identity: KeptIdentity; kp: NativeHybridKeypair }> {
  let identity = activeIdentity(await loadKeyring());
  if (!identity) {
    const networkId = await networkInUse();
    identity = await changeKeyring((list): [Keyring | null, KeptIdentity | null] => {
      const inUse = activeIdentity(list);
      if (inUse) {
        // Somebody else was faster.
        return [null, inUse];
      }
      const fallback = usableIdentities(list, networkId).sort(
        (a, b) => b.lastUsedAt - a.lastUsedAt,
      )[0];
      const next = fallback
        ? switchIdentity(list, fallback.keyId, Date.now(), networkId)
        : withNewIdentity(list);
      return [next, next ? activeIdentity(next) : null];
    });
    if (!identity) {
      throw new Error((await texts()).errors.listFull);
    }
  }
  const seed = identity.masterSeedHex!;
  if (!cachedKeypair || cachedKeypair.masterSeedHex !== seed) {
    cachedKeypair = deriveNativeKeypair(seed);
  }
  return { identity, kp: cachedKeypair };
}

async function ensureNativeKeypair(): Promise<NativeHybridKeypair> {
  return (await ensureIdentity()).kp;
}

async function allocateVoteRev(keyId: string, targetUuid: string): Promise<number> {
  const stored = await browser.storage.local.get(STORAGE_KEYS.VOTE_REVS);
  const map = (stored[STORAGE_KEYS.VOTE_REVS] as Record<string, number> | undefined) ?? {};
  const mapKey = `${keyId}:${targetUuid}`;
  const current = map[mapKey] ?? 0;
  if (current >= MAX_VOTE_REV) {
    throw new Error((await texts()).errors.voteLimit);
  }
  const nextRev = current + 1;
  map[mapKey] = nextRev;
  await browser.storage.local.set({ [STORAGE_KEYS.VOTE_REVS]: map });
  return nextRev;
}

const MAX_STORED_USER_VOTES = 500;

/**
 * A remembered vote belongs to the identity that cast it: after switching to another identity the
 * player must not show the first one's votes as "yours".
 */
const voteKey = (keyId: string, uuid: string) => `${keyId}:${uuid}`;

async function loadUserVotesMap(): Promise<Record<string, 'up' | 'down'>> {
  const stored = await browser.storage.local.get(STORAGE_KEYS.USER_VOTES);
  const raw = stored[STORAGE_KEYS.USER_VOTES] as Record<string, 'up' | 'down'> | undefined;
  return raw && typeof raw === 'object' ? { ...raw } : {};
}

/**
 * Votes remembered before there was a list of identities (kept under the segment's ID alone) were
 * cast by the only identity there was: they are moved under its name.
 */
async function moveRememberedVotesTo(keyId: string): Promise<void> {
  const map = await loadUserVotesMap();
  if (!Object.keys(map).some((key) => !key.includes(':'))) return;
  const next: Record<string, 'up' | 'down'> = {};
  for (const [key, vote] of Object.entries(map)) {
    next[key.includes(':') ? key : voteKey(keyId, key)] = vote;
  }
  await browser.storage.local.set({ [STORAGE_KEYS.USER_VOTES]: next });
}

async function persistUserVote(
  keyId: string,
  uuid: string,
  voteType: 'up' | 'down' | 'undo' | 'category',
): Promise<'up' | 'down' | null | undefined> {
  if (voteType === 'category') return undefined;
  const map = await loadUserVotesMap();
  const mapKey = voteKey(keyId, uuid);
  if (voteType === 'undo') {
    delete map[mapKey];
  } else {
    // Put at the end again, so that the oldest are the ones dropped.
    delete map[mapKey];
    map[mapKey] = voteType;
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
  keyId: string | null,
  uuids: readonly string[],
): Record<string, 'up' | 'down'> {
  const picked: Record<string, 'up' | 'down'> = {};
  if (!keyId) return picked;
  for (const uuid of uuids) {
    const v = allVotes[voteKey(keyId, uuid)];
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

type DraftMap = Record<string, PersistedVideoDrafts>;

async function loadDraftMap(): Promise<DraftMap> {
  const stored = await browser.storage.local.get(STORAGE_KEYS.DRAFTS);
  return (stored[STORAGE_KEYS.DRAFTS] as DraftMap | undefined) ?? {};
}

/** Unsent segments of one video, kept for the page script (which has no storage of its own). */
async function loadDrafts(key: string): Promise<PersistedVideoDrafts | null> {
  const saved = (await loadDraftMap())[key];
  return saved && Date.now() - saved.updatedAt <= DRAFT_TTL_MS ? saved : null;
}

async function saveDrafts(key: string, value: PersistedVideoDrafts | null): Promise<void> {
  const map = await loadDraftMap();
  const now = Date.now();
  for (const k of Object.keys(map)) {
    if (!map[k] || now - map[k]!.updatedAt > DRAFT_TTL_MS) {
      delete map[k];
    }
  }
  if (!value || (value.drafts.length === 0 && value.pendingMarkStart === null)) {
    delete map[key];
  } else {
    map[key] = { drafts: value.drafts, pendingMarkStart: value.pendingMarkStart, updatedAt: now };
    const entries = Object.entries(map).sort((a, b) => b[1].updatedAt - a[1].updatedAt);
    for (const [oldKey] of entries.slice(MAX_PERSISTED_DRAFT_VIDEOS)) {
      delete map[oldKey];
    }
  }
  await browser.storage.local.set({ [STORAGE_KEYS.DRAFTS]: map });
}

async function loadPool(settings: ExtensionSettings): Promise<MeshPoolState> {
  const stored = await browser.storage.local.get(STORAGE_KEYS.MESH_POOL);
  const kept = stored[STORAGE_KEYS.MESH_POOL] as MeshPoolState | undefined;
  const networkId = settings.activeNetwork.networkId;
  // (The nodes of another network are no use here.)
  const raw = kept && (!kept.networkId || kept.networkId === networkId) ? kept : undefined;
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
    nodes: await markAccess([...byUrl.values()]),
    lastDiscoveryAt: raw?.lastDiscoveryAt ?? 0,
    networkId,
    salt: raw?.salt,
  };
}

async function savePool(pool: MeshPoolState): Promise<void> {
  // What was found out about the nodes of a network the user has left meanwhile is dropped.
  if (pool.networkId && pool.networkId !== (await loadSettings()).activeNetwork.networkId) {
    return;
  }
  await browser.storage.local.set({ [STORAGE_KEYS.MESH_POOL]: pool });
}

/**
 * Everything that changes the list of nodes takes its turn here, one after another: several nodes can
 * answer at the same moment, and each change has to be made to the list as it is by then. Otherwise
 * the last one to be written would undo the others. `change` must not wait for a node.
 */
let poolTurns: Promise<unknown> = Promise.resolve();
function changePool(
  change: (pool: MeshPoolState) => MeshPoolState | Promise<MeshPoolState>,
): Promise<MeshPoolState> {
  const run = poolTurns.then(async () => {
    const next = await change(await loadPool(await loadSettings()));
    await savePool(next);
    return next;
  });
  poolTurns = run.catch(() => undefined);
  return run;
}

type NodeNote = (node: MeshNodeRecord) => MeshNodeRecord;

/** Writes down what requests showed about nodes (by address). */
function noteNodes(notes: ReadonlyMap<string, NodeNote>): Promise<MeshPoolState> {
  return changePool((pool) => ({
    ...pool,
    nodes: pool.nodes.map((n) => notes.get(n.url)?.(n) ?? n),
  }));
}

function noteNode(url: string, note: NodeNote): Promise<MeshPoolState> {
  return noteNodes(new Map([[url, note]]));
}

function rank(
  pool: MeshPoolState,
  settings: ExtensionSettings,
  service: ServiceName | undefined,
  intent: RouteIntent,
): MeshNodeRecord[] {
  return rankNodesForRequest(pool.nodes, {
    service,
    intent,
    expectedNetworkId: settings.activeNetwork.networkId || undefined,
    pinnedNodeUrl: settings.pinnedNodeUrl,
    allowCommunity: settings.useCommunityNodes,
  });
}

/** The node to which the user has just submitted something for this group of videos, if they have. */
function justSubmittedTo(service: ServiceName, prefix: string): string | undefined {
  const last = submittedTo.get(`${service}/${prefix}`);
  return last && last.until >= Date.now() ? last.url : undefined;
}

/**
 * Whom to ask about one group of videos (`ranked`: `rank`), best first. Every group has a node of
 * its own (`nodesForGroup`), except shortly after the user submitted something for it.
 */
function rankForGroup(
  pool: MeshPoolState,
  ranked: readonly MeshNodeRecord[],
  service: ServiceName,
  prefix: string,
): MeshNodeRecord[] {
  const order = nodesForGroup(ranked, `${service}/${prefix}`, { salt: pool.salt });
  const knows = justSubmittedTo(service, prefix);
  return [...order.filter((n) => n.url === knows), ...order.filter((n) => n.url !== knows)];
}

/**
 * Asks one node that is known for the addresses clients can use, and takes the list over. The
 * first known node that answers for the right network is enough; the others are only asked if it
 * does not. This is the only thing the extension asks the network without a video needing it,
 * and the answer comes from the edge cache.
 */
async function refreshNodeListingInternal(): Promise<MeshPoolState> {
  const settings = await loadSettings();
  const pool = await loadPool(settings);
  const now = Date.now();
  const expected = settings.activeNetwork.networkId || undefined;
  // Addresses that are built in or the user's own come first: the list is taken from those.
  const askable = rankNodesForRequest(pool.nodes, {
    intent: 'read',
    expectedNetworkId: expected,
    allowCommunity: false,
  }).sort((a, b) => Number(b.source !== 'listed') - Number(a.source !== 'listed'));

  const notes = new Map<string, NodeNote>();
  let listing: MeshNodeListing | null = null;
  for (const candidate of askable.slice(0, 3)) {
    notes.set(candidate.url, (node) => recordNodeFailure(node, now));
    try {
      const { data, rttMs } = await fetchNodeListing(candidate.url, { timeoutMs: 6_000 });
      if (expected && data.network_id !== expected) continue;
      notes.set(candidate.url, (node) => recordNodeSuccess(node, rttMs, now));
      listing = data;
      break;
    } catch {
      // The next one.
    }
  }

  const nextPool = await changePool(async (latest) => {
    // (The user may have gone to another network meanwhile.)
    if (latest.networkId !== pool.networkId) return latest;
    const nodes = listing ? mergeNodeListing(latest.nodes, listing, now) : latest.nodes;
    return {
      ...latest,
      nodes: await markAccess(nodes.map((n) => notes.get(n.url)?.(n) ?? n)),
      // A failed attempt is not repeated at once: the next one is due in a tenth of the usual time.
      lastDiscoveryAt: listing ? now : now - LISTING_MAX_AGE_MS + LISTING_MAX_AGE_MS / 10,
      salt: latest.salt ?? crypto.randomUUID(),
    };
  });
  if (listing) {
    // The announcements come along with the list: both from the edge cache, a few times a day.
    void refreshAnnouncements();
  }
  // (Here because this runs a few times a day, and only while videos are watched.)
  void lookForUpdate('auto').catch(() => undefined);
  return nextPool;
}

/**
 * What is kept of the announcements, per network: the user who closes an announcement, goes to
 * another network and comes back does not see it again. (Up to 0.8.0 there was one record, of the
 * network in use, with its ID beside it.)
 */
type StoredAnnouncements = Partial<AnnouncementState> & {
  networkId?: string;
  networks?: Record<string, Partial<AnnouncementState>>;
};

async function readStoredAnnouncements(): Promise<Record<string, Partial<AnnouncementState>>> {
  const stored = await browser.storage.local.get(STORAGE_KEYS.ANNOUNCEMENTS);
  const raw = stored[STORAGE_KEYS.ANNOUNCEMENTS] as StoredAnnouncements | undefined;
  if (!raw || typeof raw !== 'object') return {};
  if (raw.networks && typeof raw.networks === 'object') return { ...raw.networks };
  if (typeof raw.networkId === 'string') {
    const { networkId, ...state } = raw;
    return { [networkId]: state };
  }
  return {};
}

/** What is kept of the network's announcements; nothing if it was never asked. */
async function loadAnnouncements(settings?: ExtensionSettings): Promise<AnnouncementState> {
  const networkId = (settings ?? (await loadSettings())).activeNetwork.networkId;
  const mine = (await readStoredAnnouncements())[networkId];
  return mine ? readAnnouncementState(mine, Date.now()) : emptyAnnouncementState();
}

async function saveAnnouncements(
  state: AnnouncementState,
  settings: ExtensionSettings,
): Promise<void> {
  const networks = await readStoredAnnouncements();
  networks[settings.activeNetwork.networkId] = state;
  // Only the networks the user still has.
  const kept = new Set(settings.savedNetworks.map((entry) => entry.profile.networkId));
  kept.add(settings.activeNetwork.networkId);
  await browser.storage.local.set({
    [STORAGE_KEYS.ANNOUNCEMENTS]: {
      networks: Object.fromEntries(Object.entries(networks).filter(([id]) => kept.has(id))),
    },
  });
  // (Answers that come in after the user switched networks are kept, not shown.)
  if ((await loadSettings()).activeNetwork.networkId === settings.activeNetwork.networkId) {
    await showAnnouncementBadge(state);
  }
}

const BADGE_COLOURS: Record<AnnouncementLevel, string> = {
  info: '#338ced',
  maintenance: '#e0a00f',
  critical: '#dc3c3d',
};

/** An arrow up: there is a newer version. */
const UPDATE_BADGE_COLOUR = '#14a44d';

/**
 * The number of announcements not yet closed, on the toolbar button. When there is none: the arrow
 * for a newer version, if there is one to offer, or nothing.
 */
async function showAnnouncementBadge(state: AnnouncementState): Promise<void> {
  try {
    const unread = unreadAnnouncements(state, Date.now());
    await browser.action.setBadgeText({ text: unread.length > 0 ? String(unread.length) : '' });
    if (unread[0]) {
      await browser.action.setBadgeBackgroundColor({ color: BADGE_COLOURS[unread[0].level] });
    } else if (await updateToOffer()) {
      await browser.action.setBadgeText({ text: '↑' });
      await browser.action.setBadgeBackgroundColor({ color: UPDATE_BADGE_COLOUR });
    }
  } catch {
    // No toolbar button in this browser.
  }
}

/**
 * Asks a node for the announcements. Only an address an anchor node vouches for (or the user
 * entered) is asked, even if the user lets community nodes answer for segments: a node hands
 * announcements out without their signatures, and they may carry a link.
 */
async function refreshAnnouncementsInternal(): Promise<AnnouncementState> {
  const settings = await loadSettings();
  const pool = await loadPool(settings);
  const kept = await loadAnnouncements(settings);
  const now = Date.now();
  const askable = rank(pool, settings, undefined, 'read').filter(isVouchedFor);
  for (const candidate of askable.slice(0, 2)) {
    try {
      const { data } = await fetchAnnouncements(candidate.url, { timeoutMs: 5_000 });
      const next = pruneAnnouncementState(
        { fetchedAt: now, items: parseAnnouncements(data, now), dismissed: kept.dismissed },
        now,
      );
      await saveAnnouncements(next, settings);
      return next;
    } catch {
      // The next one.
    }
  }
  // Nobody answered: what is kept stays, and nobody is asked again for a while.
  const next: AnnouncementState = {
    ...kept,
    fetchedAt: now - ANNOUNCEMENTS_MAX_AGE_MS + ANNOUNCEMENTS_MAX_AGE_MS / 6,
  };
  await saveAnnouncements(next, settings);
  return next;
}

function refreshAnnouncements(): Promise<AnnouncementState> {
  if (!announcementsInFlight) {
    announcementsInFlight = refreshAnnouncementsInternal().finally(() => {
      announcementsInFlight = null;
    });
  }
  return announcementsInFlight;
}

/** For the popup and the settings page: asks again if what is kept is old, but does not wait long. */
async function announcementsForPages(): Promise<AnnouncementsResponse> {
  let state = await loadAnnouncements();
  if (Date.now() - state.fetchedAt > ANNOUNCEMENTS_MAX_AGE_MS) {
    const kept = state;
    state = await Promise.race([
      refreshAnnouncements(),
      new Promise<AnnouncementState>((resolve) => setTimeout(() => resolve(kept), 2_500)),
    ]);
  }
  return { announcements: unreadAnnouncements(state, Date.now()) };
}

function refreshNodeListing(): Promise<MeshPoolState> {
  if (!listingInFlight) {
    listingInFlight = refreshNodeListingInternal().finally(() => {
      listingInFlight = null;
    });
  }
  return listingInFlight;
}

/** Fetches the list of addresses again if it is old, without holding up what asked. */
function refreshListingIfOld(pool: MeshPoolState): void {
  if (Date.now() - pool.lastDiscoveryAt > LISTING_MAX_AGE_MS) {
    void refreshNodeListing();
  }
}

/** Asks a node about itself and takes the answer over; a node of another network counts as failed. */
async function probeNode(
  node: MeshNodeRecord,
  settings: ExtensionSettings,
): Promise<MeshNodeRecord | null> {
  const now = Date.now();
  try {
    const { data } = await fetchMeshNetwork(node.url, { timeoutMs: 6_000 });
    const withAnswer = (n: MeshNodeRecord) =>
      applyNetworkSnapshot(n, data, settings.activeNetwork.networkId || undefined, now);
    await noteNode(node.url, (n) => withAnswer(n) ?? recordNodeFailure(n, now));
    return withAnswer(node);
  } catch {
    await noteNode(node.url, (n) => recordNodeFailure(n, now));
    return null;
  }
}

/**
 * The nodes a write can go to, best first. The first one has just said that it is ready and how
 * much proof of work it wants; that is asked here, right before the write, and not all day long.
 */
async function writeTargets(
  settings: ExtensionSettings,
  service: ServiceName,
): Promise<MeshNodeRecord[]> {
  let pool = await loadPool(settings);
  if (pool.lastDiscoveryAt === 0) {
    pool = await refreshNodeListing();
  } else {
    refreshListingIfOld(pool);
  }
  const ranked = rank(pool, settings, service, 'write');
  const ready: MeshNodeRecord[] = [];
  for (const candidate of ranked.slice(0, 3)) {
    const fresh =
      Date.now() - candidate.probedAt <= SNAPSHOT_MAX_AGE_MS
        ? candidate
        : await probeNode(candidate, settings);
    if (!fresh || !fresh.established) continue;
    if (fresh.enabledServices.length > 0 && !fresh.enabledServices.includes(service)) continue;
    ready.push(fresh);
    if (ready.length === 1) {
      // The others are only needed if this one fails; they are asked then.
      ready.push(...ranked.filter((n) => n.url !== fresh.url).slice(0, 2));
      break;
    }
  }
  return ready;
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
  // (The user may just have given the video a label for the whole of it, or voted on one.)
  void videoIdHashPrefix(videoId, hashPrefixLengthFor(service as ServiceName)).then(({ prefix: p }) =>
    labelGroupCache.delete(`${service}|${p}`),
  );
}

/**
 * The labels for whole videos of the covers a page shows. Each video is asked about by the first
 * characters of its hash, one group at a time and a few groups at once; what a node said is kept,
 * so a list that is scrolled back and forth asks once.
 */
async function handleFetchVideoLabels(
  msg: Extract<ExtensionRequest, { type: 'FETCH_VIDEO_LABELS' }>,
): Promise<VideoLabelsResponse> {
  const ids = [
    ...new Set(
      (Array.isArray(msg.videoIds) ? msg.videoIds : []).filter(
        (id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 64,
      ),
    ),
  ].slice(0, MAX_LABEL_IDS_PER_ASK);
  const settings = await loadSettings();
  if (
    ids.length === 0 ||
    !settings.enabled ||
    !settings.showCoverLabels ||
    settings.enabledSites[msg.service] === false
  ) {
    return { ok: true, labels: {} };
  }

  const groups = new Map<string, string[]>();
  for (const id of ids) {
    const { prefix } = await videoIdHashPrefix(id, hashPrefixLengthFor(msg.service));
    groups.set(prefix, [...(groups.get(prefix) ?? []), id]);
  }

  const labels: Record<string, SegmentCategory | null> = {};
  const answerFor = (prefix: string, byVideo: Record<string, SegmentCategory[]>) => {
    for (const id of groups.get(prefix) ?? []) {
      labels[id] = labelToShow(byVideo[id], settings.categoryBehaviors);
    }
  };
  const toAsk: string[] = [];
  const now = Date.now();
  for (const prefix of groups.keys()) {
    const kept = labelGroupCache.get(`${msg.service}|${prefix}`);
    if (kept && kept.expiresAt > now) answerFor(prefix, kept.byVideo);
    else toAsk.push(prefix);
  }
  if (toAsk.length === 0) {
    return { ok: true, labels };
  }

  let pool = await loadPool(settings);
  refreshListingIfOld(pool);
  let ranked = rank(pool, settings, msg.service, 'read');
  if (ranked.length === 0) {
    pool = await refreshNodeListing();
    ranked = rank(pool, settings, msg.service, 'read');
  }
  if (ranked.length === 0) {
    return { ok: Object.keys(labels).length > 0, labels, error: (await texts()).errors.noNode };
  }

  // What happened to each node during this round: written to the list of nodes once at the end,
  // not once for every cover.
  const answered = new Map<string, number>();
  const failed = new Set<string>();
  const askGroup = async (prefix: string): Promise<Record<string, SegmentCategory[]> | null> => {
    const key = `${msg.service}|${prefix}`;
    const running = labelGroupsInFlight.get(key);
    if (running) return running;
    const task = (async () => {
      for (const node of rankForGroup(pool, ranked, msg.service, prefix).slice(0, 3)) {
        // (A node that just failed is not waited for again by every other cover of the page.)
        if (failed.has(node.url)) continue;
        try {
          const res = await fetchWholeLabelsByPrefix(node.url, msg.service, prefix, {
            timeoutMs: 6_000,
            fresh: justSubmittedTo(msg.service, prefix) !== undefined,
          });
          answered.set(node.url, res.rttMs);
          if (labelGroupCache.size >= LABEL_GROUP_CACHE_MAX_ENTRIES) {
            const oldest = labelGroupCache.keys().next().value;
            if (oldest) labelGroupCache.delete(oldest);
          }
          labelGroupCache.set(key, {
            expiresAt: Date.now() + LABEL_GROUP_TTL_MS,
            byVideo: res.labels,
          });
          return res.labels;
        } catch {
          failed.add(node.url);
        }
      }
      return null;
    })();
    labelGroupsInFlight.set(key, task);
    try {
      return await task;
    } finally {
      labelGroupsInFlight.delete(key);
    }
  };

  let next = 0;
  const worker = async () => {
    while (next < toAsk.length) {
      const prefix = toAsk[next]!;
      next += 1;
      const byVideo = await askGroup(prefix);
      if (byVideo) answerFor(prefix, byVideo);
    }
  };
  await Promise.all(Array.from({ length: Math.min(LABEL_ASKS_AT_ONCE, toAsk.length) }, worker));

  const notes = new Map<string, NodeNote>();
  for (const url of failed) notes.set(url, (node) => recordNodeFailure(node));
  for (const [url, rtt] of answered) notes.set(url, (node) => recordNodeSuccess(node, rtt));
  if (notes.size > 0) void noteNodes(notes);
  return { ok: true, labels };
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
          (await loadKeyring()).activeId,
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
    refreshListingIfOld(pool);

    let ranked = rank(pool, settings, msg.service, 'read');
    if (ranked.length === 0) {
      // Every known node is resting after a failure, or none hosts this site: ask for the list now.
      pool = await refreshNodeListing();
      ranked = rank(pool, settings, msg.service, 'read');
      if (ranked.length === 0) {
        return {
          ok: false,
          segments: [],
          lockedCategories: [],
          error: (await texts()).errors.noNode,
        };
      }
    }

    let lastError = 'All candidate nodes failed';
    const { prefix } = await videoIdHashPrefix(msg.videoId, hashPrefixLengthFor(msg.service));
    for (const candidate of rankForGroup(pool, ranked, msg.service, prefix).slice(0, 3)) {
      try {
        const [{ segments, rttMs }, lockedCategories] = await Promise.all([
          fetchSegmentsByHash(
            candidate.url,
            msg.service,
            msg.videoId,
            { categories: msg.categories, actionTypes: msg.actionTypes },
            msg.cid,
            msg.usesCid,
            { fresh: msg.forceRefresh || justSubmittedTo(msg.service, prefix) !== undefined },
          ),
          fetchLockCategoriesByHash(candidate.url, msg.videoId, msg.service).catch(
            (): SegmentCategory[] => [],
          ),
        ]);

        const allVotes = await loadUserVotesMap();
        void noteNode(candidate.url, (node) => recordLookup(node, rttMs));
        tryOneAgain(pool, ranked, candidate, settings, msg);

        const result: FetchSegmentsResponse = {
          ok: true,
          nodeUrl: candidate.url,
          nodeName: candidate.nodeName || new URL(candidate.url).hostname,
          rttMs: Math.round(rttMs),
          segments,
          lockedCategories,
          userVotes: pickUserVotesForSegments(
            allVotes,
            (await loadKeyring()).activeId,
            segments.map((s) => s.UUID),
          ),
        };
        setSegmentCacheEntry(cacheKey, result);
        return result;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        void noteNode(candidate.url, (node) => recordNodeFailure(node));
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

/**
 * After `answeredBy` answered a lookup: is it another node's turn that was left out so far, because
 * it had failed, was not ready or too slow (`nodeToTryAgain`)? Then it is asked the same. The user
 * does not wait for it.
 */
function tryOneAgain(
  pool: MeshPoolState,
  ranked: readonly MeshNodeRecord[],
  answeredBy: MeshNodeRecord,
  settings: ExtensionSettings,
  { service, videoId }: { service: ServiceName; videoId: string },
): void {
  const node = nodeToTryAgain(ranked, { salt: pool.salt });
  if (!node || node.url === answeredBy.url || tryAgainInFlight) return;
  tryAgainInFlight = (async () => {
    // (What it says about itself comes first: whether it is ready. That also opens the connection, so
    // that the time of the lookup can be compared with the other nodes'.)
    const said = await probeNode(node, settings);
    if (!said?.established) return;
    try {
      const all = { categories: [], actionTypes: [] };
      const { rttMs } = await fetchSegmentsByHash(node.url, service, videoId, all, undefined, false);
      await noteNode(node.url, (n) => recordLookup(n, rttMs));
    } catch {
      await noteNode(node.url, (n) => recordNodeFailure(n));
    }
  })()
    .catch(() => undefined)
    .finally(() => {
      tryAgainInFlight = null;
    });
}

/**
 * Looking a video up needs only the first characters of its hash. Asking why a category is locked
 * needs the video ID itself, so it is not part of that lookup: the pages ask for it when the user
 * opens the panel on a video that has locked categories, and never otherwise.
 */
async function handleFetchLockReasons(
  msg: Extract<ExtensionRequest, { type: 'FETCH_LOCK_REASONS' }>,
): Promise<LockReasonsResponse> {
  if (msg.categories.length === 0) {
    return { ok: true, lockReasons: {} };
  }
  const settings = await loadSettings();
  const pool = await loadPool(settings);
  // (The node that was asked about this video's group before: no further one needs to learn its ID.)
  const { prefix } = await videoIdHashPrefix(msg.videoId, hashPrefixLengthFor(msg.service));
  const ranked = rank(pool, settings, msg.service, 'read');
  for (const candidate of rankForGroup(pool, ranked, msg.service, prefix).slice(0, 2)) {
    try {
      const lockReasons = await fetchLockReasons(
        candidate.url,
        msg.videoId,
        msg.service,
        msg.categories,
      );
      return { ok: true, lockReasons };
    } catch {
      // The next node may answer.
    }
  }
  return { ok: false, lockReasons: {} };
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
      error: (await texts()).errors.batchSize,
    };
  }
  const { identity, kp } = await ensureIdentity();
  const settings = await loadSettings();
  if (isRetiredIn(identity, settings.activeNetwork.networkId)) {
    return {
      ok: false,
      eventIds: [],
      accepted: 0,
      duplicates: 0,
      error: (await texts()).errors.identityOff,
    };
  }

  const targets = await writeTargets(settings, msg.service);

  if (targets.length === 0) {
    return {
      ok: false,
      eventIds: [],
      accepted: 0,
      duplicates: 0,
      error: (await texts()).errors.noNode,
    };
  }

  const t = await texts();
  // A node that asks for far more work than usual is not written to (`MAX_EXTRA_POW_BITS`).
  const bearable = targets.filter((n) => powIsBearable(n.submitPowBits, DEFAULT_SUBMIT_POW_BITS));
  if (bearable.length === 0) {
    return { ok: false, eventIds: [], accepted: 0, duplicates: 0, error: t.errors.powTooHigh };
  }
  const nowMs = Date.now();
  const videoDurationMs =
    Number.isFinite(msg.videoDuration) && msg.videoDuration >= 0
      ? Math.round(msg.videoDuration * 1000)
      : 0;

  // Signed for the node they go to first; signed again only if a later node asks for more work.
  let signedEvents: SignedEventV2[] = [];
  let signedBits = -1;
  const signFor = async (bits: number): Promise<void> => {
    const out: SignedEventV2[] = [];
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
      out.push(await buildSignedEventV2(kp, 'segment.submit', payload, nowMs + i, bits));
    }
    signedEvents = out;
    signedBits = bits;
  };

  let lastError = t.errors.notTaken;
  for (const candidate of bearable) {
    try {
      const bits = Math.max(DEFAULT_SUBMIT_POW_BITS, candidate.submitPowBits ?? DEFAULT_SUBMIT_POW_BITS);
      if (bits > signedBits) {
        await signFor(bits);
      }
      const { result } = await postMeshEvents(candidate.url, signedEvents);
      if (result.accepted > 0 || result.duplicates > 0) {
        invalidateVideoCache(msg.service, msg.videoId);
        const { prefix } = await videoIdHashPrefix(msg.videoId, hashPrefixLengthFor(msg.service));
        submittedTo.set(`${msg.service}/${prefix}`, {
          url: candidate.url,
          until: Date.now() + OTHERS_KNOW_AFTER_MS,
        });
        void bringProfileUpToDate(kp, candidate);
        // (What the popup shows of this identity's work is out of date from now on.)
        void changeContributions((record) =>
          withOldContribution(record, settings.activeNetwork.networkId, kp.keyId),
        ).catch(() => undefined);
        return {
          ok: true,
          nodeUrl: candidate.url,
          nodeName: candidate.nodeName || new URL(candidate.url).hostname,
          eventIds: signedEvents.map((e) => e.event_id),
          accepted: result.accepted,
          duplicates: result.duplicates,
        };
      }
      lastError = result.errors.join('; ') || t.errors.notTaken;
    } catch (err) {
      const failed = afterFailure(t, err);
      lastError = failed.say;
      if (failed.stop) {
        break;
      }
    }
  }
  return { ok: false, eventIds: [], accepted: 0, duplicates: 0, error: lastError };
}

async function handleVoteSegment(
  msg: Extract<ExtensionRequest, { type: 'VOTE_SEGMENT' }>,
): Promise<VoteSegmentResponse> {
  const { identity, kp } = await ensureIdentity();
  const settings = await loadSettings();
  if (isRetiredIn(identity, settings.activeNetwork.networkId)) {
    return { ok: false, error: (await texts()).errors.identityOff };
  }
  const targets = await writeTargets(settings, msg.service);

  if (targets.length === 0) {
    return { ok: false, error: (await texts()).errors.noNode };
  }

  const t = await texts();
  const bearable = targets.filter((n) => powIsBearable(n.votePowBits, DEFAULT_VOTE_POW_BITS));
  if (bearable.length === 0) {
    return { ok: false, error: t.errors.powTooHigh };
  }
  const votePowBits = Math.max(
    DEFAULT_VOTE_POW_BITS,
    bearable[0]!.votePowBits ?? DEFAULT_VOTE_POW_BITS,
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

  let lastError = t.errors.notTaken;
  for (const candidate of bearable) {
    try {
      const { result } = await postMeshEvents(candidate.url, [signed]);
      if (result.accepted > 0 || result.duplicates > 0) {
        const activeVote = await persistUserVote(kp.keyId, msg.uuid, msg.voteType);
        void bringProfileUpToDate(kp, candidate);
        return {
          ok: true,
          nodeUrl: candidate.url,
          eventId: signed.event_id,
          rev,
          activeVote,
        };
      }
      lastError = result.errors.join('; ') || t.errors.notTaken;
    } catch (err) {
      const failed = afterFailure(t, err);
      lastError = failed.say;
      if (failed.stop) {
        break;
      }
    }
  }
  return { ok: false, error: lastError };
}

/**
 * A key that has contributed gets a short name (`User(1a2b3c4d)`) instead of 64 characters, unless
 * it has a name already: an imported identity keeps the one the network knows. True: the network
 * of `targetNode` has the identity's name now (it knew it, or was given the short one).
 */
async function claimDefaultName(
  kp: NativeHybridKeypair,
  targetNode: MeshNodeRecord,
): Promise<boolean> {
  if (defaultProfileClaimInFlight.has(kp.keyId)) {
    return false;
  }
  const identity = findIdentity(await loadKeyring(), kp.keyId);
  if (!identity || identity.displayProfileRev > 0 || identity.displayName) {
    return false;
  }

  defaultProfileClaimInFlight.add(kp.keyId);
  try {
    const known = await fetchUserInfoByKeyId(targetNode.url, kp.keyId, { timeoutMs: 5_000 }).catch(
      () => null,
    );
    if (known?.userName) {
      const userName = known.userName;
      await patchIdentity(kp.keyId, (latest) => ({
        displayName: userName,
        displayProfileRev: Math.max(latest.displayProfileRev, 1),
      }));
      return true;
    }

    const defaultName = formatDefaultDisplayName(kp.keyId);
    const rev = nextProfileRev(identity.displayProfileRev);
    const powBits = Math.min(
      MAX_DISPLAY_PROFILE_POW_BITS,
      targetNode.profilePowBits ?? MAX_DISPLAY_PROFILE_POW_BITS,
    );
    const signedProfile = await buildSignedDisplayProfileV1(kp, defaultName, rev, Date.now(), powBits);
    const { result } = await postMeshProfiles(targetNode.url, [signedProfile]);
    if (result.accepted > 0 || result.duplicates > 0) {
      await patchIdentity(kp.keyId, (latest) => ({
        displayName: defaultName,
        displayProfileRev: Math.max(latest.displayProfileRev, rev),
      }));
      return true;
    }
    return false;
  } catch {
    // Best-effort background claim; user can still set/broadcast explicitly in Options.
    return false;
  } finally {
    defaultProfileClaimInFlight.delete(kp.keyId);
  }
}

/*
 * What each network was given of each identity's name, introduction and picture
 * (`core/profile-sync.ts`). Read and changed one after another, like the list of identities.
 */
let profileSyncTurns: Promise<unknown> = Promise.resolve();
function inProfileSyncTurn<T>(work: () => Promise<T>): Promise<T> {
  const run = profileSyncTurns.then(work);
  profileSyncTurns = run.catch(() => undefined);
  return run;
}

/**
 * The record, made the first time this version runs: then everything an identity said about
 * itself had been said to the network in use, the only one there was. So the record is started
 * before the network in use can change (at start-up, and before any switch).
 */
async function readOrStartProfileSync(): Promise<ProfileSyncState> {
  const stored = await browser.storage.local.get(STORAGE_KEYS.PROFILE_SYNC);
  const kept = readProfileSync(stored[STORAGE_KEYS.PROFILE_SYNC]);
  if (kept) {
    return kept;
  }
  const settings = await loadSettings();
  const start = startingState(settings.activeNetwork.networkId, (await loadKeyring()).identities);
  await browser.storage.local.set({ [STORAGE_KEYS.PROFILE_SYNC]: start });
  return start;
}

function loadProfileSync(): Promise<ProfileSyncState> {
  return inProfileSyncTurn(readOrStartProfileSync);
}

function changeProfileSync(change: (state: ProfileSyncState) => ProfileSyncState): Promise<void> {
  return inProfileSyncTurn(async () => {
    const next = change(await readOrStartProfileSync());
    await browser.storage.local.set({ [STORAGE_KEYS.PROFILE_SYNC]: next });
  });
}

/** Notes that a network now has these parts of an identity, at these revisions. */
function markGiven(networkId: string, keyId: string, revs: Partial<GivenRevs>): Promise<void> {
  return changeProfileSync((state) => withGiven(state, networkId, keyId, revs)).catch(
    () => undefined,
  );
}

/*
 * What each network last said an identity has done for others (`core/contribution.ts`). Read and
 * changed one after another, like the records above.
 */
let contributionTurns: Promise<unknown> = Promise.resolve();
function changeContributions(
  change: (record: ContributionRecord) => ContributionRecord,
): Promise<ContributionRecord> {
  const run = contributionTurns.then(async () => {
    const stored = await browser.storage.local.get(STORAGE_KEYS.CONTRIBUTIONS);
    const before = readContributions(stored[STORAGE_KEYS.CONTRIBUTIONS]);
    const next = change(before);
    if (next !== before) {
      await browser.storage.local.set({ [STORAGE_KEYS.CONTRIBUTIONS]: next });
    }
    return next;
  });
  contributionTurns = run.catch(() => undefined);
  return run;
}

/** Keeps what a node just said about an identity, whoever asked and why. */
function rememberContribution(
  networkId: string,
  keyId: string,
  info: UserInfoResponse,
): Promise<unknown> {
  return changeContributions((record) =>
    withContribution(record, networkId, keyId, contributionOf(info, Date.now())),
  ).catch(() => undefined);
}

/** Drops the figures of networks and identities that are no longer in their lists. */
async function forgetOldContributions(): Promise<void> {
  const [settings, list] = await Promise.all([loadSettings(), loadKeyring()]);
  await changeContributions((record) =>
    keepContributions(
      record,
      [
        settings.activeNetwork.networkId,
        ...settings.savedNetworks.map((entry) => entry.profile.networkId),
      ],
      list.identities.map((entry) => entry.keyId),
    ),
  ).catch(() => undefined);
}

/** When a node was last asked for the figures of an identity (in this run of the worker). */
const contributionAsked = new Map<string, number>();

/**
 * The figures for the popup. What is known is answered at once and without asking anybody. With
 * `ask` a node is asked first: `auto` (the popup was opened) only for an identity that has
 * contributed in this network, and only when what is known is old; `now` (the user pressed the
 * button) always, though not twice in a moment.
 */
async function contributionForPopup(ask?: 'auto' | 'now'): Promise<ContributionResponse> {
  const [settings, { identity, kp }] = await Promise.all([loadSettings(), ensureIdentity()]);
  const networkId = settings.activeNetwork.networkId;
  const look = async (): Promise<ContributionResponse> => {
    const known = (await changeContributions((record) => record))[networkId]?.[kp.keyId];
    const given = (await loadProfileSync())[networkId]?.[kp.keyId];
    const contributed = hasContributed(given, known);
    const retired = isRetiredIn(findIdentity(await loadKeyring(), kp.keyId) ?? identity, networkId);
    return {
      ok: true,
      keyId: kp.keyId,
      contributed,
      figures: known ?? null,
      // (Switched off, the extension asks nothing by itself.)
      due:
        settings.enabled &&
        contributed &&
        isOlderThan(known, CONTRIBUTION_FRESH_MS, Date.now()),
      retired,
    };
  };
  const before = await look();
  if (!ask || (ask === 'auto' && !before.due)) {
    return before;
  }
  const asked = `${networkId}:${kp.keyId}`;
  const since = Date.now() - (contributionAsked.get(asked) ?? 0);
  if (since >= 0 && since < CONTRIBUTION_REPEAT_MS) {
    return before;
  }
  contributionAsked.set(asked, Date.now());
  // (The same question the identity page asks; the answer is kept there.)
  const answer = await nativeIdentity(undefined);
  return { ...(await look()), ok: answer.ok && Boolean(answer.info) };
}

const profileSyncInFlight = new Set<string>();

/**
 * Gives one part of an identity to the network of `targetNode`: signs it again at the revision it
 * has here and sends it there. A part that has no revision yet (taken over from a network when the
 * key was imported) gets one first. Answers with the revision given, or null.
 */
async function givePart(
  kp: NativeHybridKeypair,
  part: ProfilePart,
  targetNode: MeshNodeRecord,
  networkId: string,
): Promise<number | null> {
  let identity = findIdentity(await loadKeyring(), kp.keyId);
  if (!identity) return null;
  if (revOf(identity, part) === 0) {
    const fresh = nextProfileRev(0);
    await patchIdentity(kp.keyId, (latest) =>
      part === 'name'
        ? { displayProfileRev: Math.max(latest.displayProfileRev, fresh) }
        : part === 'bio'
          ? { bioRev: Math.max(latest.bioRev, fresh) }
          : { avatarRev: Math.max(latest.avatarRev, fresh) },
    );
    identity = findIdentity(await loadKeyring(), kp.keyId);
    if (!identity) return null;
  }
  const rev = revOf(identity, part);
  try {
    if (part === 'name') {
      if (!identity.displayName) return null;
      const powBits = Math.min(
        MAX_DISPLAY_PROFILE_POW_BITS,
        targetNode.profilePowBits ?? MAX_DISPLAY_PROFILE_POW_BITS,
      );
      const signed = await buildSignedDisplayProfileV1(
        kp,
        identity.displayName,
        rev,
        Date.now(),
        powBits,
      );
      const { result } = await postMeshProfiles(targetNode.url, [signed]);
      return result.accepted > 0 || result.duplicates > 0 ? rev : null;
    }
    const statement: StatementBody =
      part === 'bio'
        ? { kind: 'bio', body: { text: identity.bio ?? '' } }
        : { kind: 'avatar', body: identity.avatar ?? NO_AVATAR };
    const signed = await buildSignedStatementV1(
      kp,
      networkId,
      statement,
      rev,
      Date.now(),
      targetNode.statementPowBits ?? DEFAULT_SUBMIT_POW_BITS,
    );
    const { result } = await postMeshStatements(targetNode.url, [signed]);
    return result.accepted > 0 || result.duplicates > 0 ? rev : null;
  } catch {
    return null;
  }
}

/**
 * After a write of an identity reached a node: that node's network is given what it does not have
 * yet of the identity's name, introduction and picture (`core/profile-sync.ts`). An identity
 * without a name gets its short one first, or the one the network knows for it. Best effort, in the
 * background: what fails is given at the next write.
 */
async function bringProfileUpToDate(
  kp: NativeHybridKeypair,
  targetNode: MeshNodeRecord,
): Promise<void> {
  const settings = await loadSettings();
  const networkId = settings.activeNetwork.networkId;
  // (The user may have changed networks since the write went out.)
  if (targetNode.networkId && targetNode.networkId !== networkId) {
    return;
  }
  const flight = `${networkId}:${kp.keyId}`;
  if (profileSyncInFlight.has(flight)) {
    return;
  }
  profileSyncInFlight.add(flight);
  try {
    if (await claimDefaultName(kp, targetNode)) {
      const named = findIdentity(await loadKeyring(), kp.keyId);
      if (named) await markGiven(networkId, kp.keyId, { name: named.displayProfileRev });
    }
    const identity = findIdentity(await loadKeyring(), kp.keyId);
    if (!identity || isRetiredIn(identity, networkId)) {
      return;
    }
    const given = (await loadProfileSync())[networkId]?.[kp.keyId];
    const parts = partsToGive(identity, given);
    const done: Partial<GivenRevs> = {};
    if (!given) {
      // Never given anything: the parts there is nothing of count as given.
      for (const part of PROFILE_PARTS) {
        if (!parts.includes(part)) done[part] = revOf(identity, part);
      }
    }
    for (const part of parts) {
      const rev = await givePart(kp, part, targetNode, networkId);
      if (rev !== null) done[part] = rev;
    }
    await markGiven(networkId, kp.keyId, done);
  } catch {
    // Given at the next write.
  } finally {
    profileSyncInFlight.delete(flight);
  }
}

async function handleSetDisplayName(
  displayName: string,
  service?: string,
): Promise<BasicActionResponse> {
  const settings = await loadSettings();
  const { identity, kp } = await ensureIdentity();
  if (isRetiredIn(identity, settings.activeNetwork.networkId)) {
    return { ok: false, error: (await texts()).errors.identityOff };
  }
  const targets = await writeTargets(settings, service ?? 'Bilibili');

  if (targets.length === 0) {
    return { ok: false, error: (await texts()).errors.noNode };
  }

  const rev = nextProfileRev(identity.displayProfileRev);
  const powBits = Math.min(
    MAX_DISPLAY_PROFILE_POW_BITS,
    targets[0]!.profilePowBits ?? MAX_DISPLAY_PROFILE_POW_BITS,
  );

  let signedProfile;
  try {
    signedProfile = await buildSignedDisplayProfileV1(kp, displayName, rev, Date.now(), powBits);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }

  let lastError = 'Failed to broadcast display profile';
  for (const candidate of targets) {
    try {
      const { result } = await postMeshProfiles(candidate.url, [signedProfile]);
      if (result.accepted > 0 || result.duplicates > 0) {
        // A node also answers "known already" to a name that lost against a newer one of the same
        // key (published by another browser whose clock runs ahead). Look at what it shows now.
        const shown = await fetchUserInfoByKeyId(candidate.url, kp.keyId, { timeoutMs: 5_000 })
          .then((info) => info.userName ?? '')
          .catch(() => signedProfile.display_name);
        if (shown && shown !== signedProfile.display_name) {
          return {
            ok: false,
            error: (await texts()).errors.newerName(shown),
          };
        }
        await patchIdentity(kp.keyId, (latest) => ({
          displayName: signedProfile.display_name,
          displayProfileRev: Math.max(latest.displayProfileRev, rev),
        }));
        await markGiven(settings.activeNetwork.networkId, kp.keyId, { name: rev });
        return { ok: true };
      }
      lastError = result.errors.join('; ') || 'Profile rejected by node';
    } catch (err) {
      const failed = afterFailure(await texts(), err);
      lastError = failed.say;
      if (failed.stop) {
        break;
      }
    }
  }
  return { ok: false, error: lastError };
}

/**
 * Signs and publishes what the key says about itself: its introduction or its picture. Revisions
 * follow the clock like those of the name (`nextProfileRev`), so a browser that just received
 * the key is above what was published before without having to believe a node about it.
 */
async function handleSetStatement(
  statement: Exclude<StatementBody, { kind: 'account' }>,
): Promise<BasicActionResponse> {
  const t = await texts();
  if (statement.kind === 'bio') {
    const problem = checkBio(statement.body.text);
    if (problem) {
      return {
        ok: false,
        error: problem === 'too_long' ? t.errors.bioTooLong : t.errors.bioBadCharacters,
      };
    }
  } else if (!isNoAvatar(statement.body) && !decodeAvatar(statement.body)) {
    return { ok: false, error: t.errors.badAvatar };
  }

  const settings = await loadSettings();
  const { identity, kp } = await ensureIdentity();
  if (isRetiredIn(identity, settings.activeNetwork.networkId)) {
    return { ok: false, error: t.errors.identityOff };
  }
  const targets = await writeTargets(settings, 'Bilibili');
  if (targets.length === 0) {
    return { ok: false, error: t.errors.noNode };
  }

  const rev = nextProfileRev(statement.kind === 'bio' ? identity.bioRev : identity.avatarRev);
  let signed;
  try {
    signed = await buildSignedStatementV1(
      kp,
      settings.activeNetwork.networkId,
      statement,
      rev,
      Date.now(),
      targets[0]!.statementPowBits ?? DEFAULT_SUBMIT_POW_BITS,
    );
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }

  let lastError = t.errors.notTaken;
  for (const candidate of targets) {
    try {
      const { result } = await postMeshStatements(candidate.url, [signed]);
      if (result.accepted > 0 || result.duplicates > 0) {
        await patchIdentity(kp.keyId, (latest) =>
          statement.kind === 'bio'
            ? { bio: statement.body.text || null, bioRev: Math.max(latest.bioRev, rev) }
            : {
                avatar: isNoAvatar(statement.body) ? null : statement.body,
                avatarRev: Math.max(latest.avatarRev, rev),
              },
        );
        await markGiven(
          settings.activeNetwork.networkId,
          kp.keyId,
          statement.kind === 'bio' ? { bio: rev } : { avatar: rev },
        );
        return { ok: true };
      }
      lastError = result.errors?.join('; ') || t.errors.notTaken;
    } catch (err) {
      const failed = afterFailure(t, err);
      lastError = failed.say;
      if (failed.stop) {
        break;
      }
    }
  }
  return { ok: false, error: lastError };
}

/**
 * Retires the identity in use in the network in use: a signed `account` statement, which holds in
 * that network only. In the other networks the user joined the identity goes on as before, in this
 * browser too. Then another one is put in use: the one of the list the user chose, or a new one.
 * Only once a node has taken the statement AND shows the key as switched off is the identity marked
 * as retired there; it stays in the list with its key.
 */
async function handleDeactivateIdentity(nextKeyId?: string): Promise<BasicActionResponse> {
  const t = await texts();
  const settings = await loadSettings();
  const networkId = settings.activeNetwork.networkId;
  const { identity, kp } = await ensureIdentity();
  const before = await loadKeyring();
  if (nextKeyId) {
    const wanted = findIdentity(before, nextKeyId);
    if (!wanted || isRetiredIn(wanted, networkId) || wanted.keyId === kp.keyId) {
      return { ok: false, error: t.errors.identityRetired };
    }
  } else if (
    isFull(before) &&
    !usableIdentities(before, networkId).some((entry) => entry.keyId !== kp.keyId)
  ) {
    // No room for a new identity and no other one to use: the user has to make room first.
    return { ok: false, error: t.errors.listFull };
  }
  const targets = await writeTargets(settings, 'Bilibili');
  if (targets.length === 0) {
    return { ok: false, error: t.errors.noNode };
  }
  let signed;
  try {
    signed = await buildSignedStatementV1(
      kp,
      networkId,
      { kind: 'account', body: { deactivated: true } },
      nextProfileRev(identity.accountRev),
      Date.now(),
      targets[0]!.statementPowBits ?? DEFAULT_SUBMIT_POW_BITS,
    );
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }

  let lastError = t.errors.notTaken;
  for (const candidate of targets) {
    try {
      const { result } = await postMeshStatements(candidate.url, [signed]);
      if (!(result.accepted > 0 || result.duplicates > 0)) {
        lastError = result.errors?.join('; ') || t.errors.notTaken;
        continue;
      }
      // "Known already" is also the answer to a statement that lost against a newer one of the
      // same key: look at what the node shows before the key goes.
      const shown = await fetchUserInfoByKeyId(candidate.url, kp.keyId, { timeoutMs: 6_000 });
      if (shown.deactivated !== true) {
        lastError = t.errors.notSwitchedOff;
        continue;
      }
      // It stays in the list with its key, but cannot be put in use again in this network.
      await changeKeyring((list): [Keyring | null, undefined] => {
        const retired = markRetired(list, kp.keyId, networkId);
        if (retired.activeId) {
          // Another identity was put in use in the meantime: that one stays.
          return [retired, undefined];
        }
        const now = Date.now();
        // What to use from now on: the identity the user chose, else a new one. (If there is no
        // room for a new one: the most recently used one that can be.)
        const spare = usableIdentities(retired, networkId).sort(
          (a, b) => b.lastUsedAt - a.lastUsedAt,
        )[0];
        const next =
          (nextKeyId ? switchIdentity(retired, nextKeyId, now, networkId) : null) ??
          withNewIdentity(retired) ??
          (spare ? switchIdentity(retired, spare.keyId, now, networkId) : null);
        return [next ?? retired, undefined];
      });
      return { ok: true };
    } catch (err) {
      const failed = afterFailure(t, err);
      lastError = failed.say;
      if (failed.stop) {
        break;
      }
    }
  }
  return { ok: false, error: lastError };
}

async function handleReportSkipView(
  uuid: string,
  service: ServiceName | undefined,
  videoId: string | undefined,
): Promise<void> {
  const settings = await loadSettings();
  if (!settings.trackSkipViews) {
    return;
  }
  // (Firefox: a count of how the add-on is used is technical data, sent only with consent.)
  if (!(await maySendTechnicalData())) {
    return;
  }
  const pool = await loadPool(settings);
  let ranked = rank(pool, settings, service ?? 'Bilibili', 'read');
  if (service && videoId) {
    // (The node that was asked about this video's group: no further one gets to know the segment.)
    const { prefix } = await videoIdHashPrefix(videoId, hashPrefixLengthFor(service));
    ranked = rankForGroup(pool, ranked, service, prefix);
  }
  const candidate = ranked[0];
  if (!candidate) return;
  await reportSkippedSegment(candidate.url, uuid, { withoutOrigin: isFirefoxFamily() }).catch(
    () => undefined,
  );
}

/**
 * For the node list the user is looking at: the list of addresses again, and each node that is in
 * use is asked about itself, so that the page shows who is ready and how fast.
 */
async function refreshForDisplay(): Promise<MeshPoolState> {
  await refreshNodeListing();
  const settings = await loadSettings();
  const pool = await loadPool(settings);
  const inUse = new Set(
    rankNodesForRequest(pool.nodes, {
      intent: 'read',
      expectedNetworkId: settings.activeNetwork.networkId || undefined,
      pinnedNodeUrl: settings.pinnedNodeUrl,
      allowCommunity: settings.useCommunityNodes,
      // A node that is resting after a failure is asked as well: the user wants to see it now.
      now: Number.MAX_SAFE_INTEGER,
    }).map((n) => n.url),
  );
  const now = Date.now();
  const notes = new Map<string, NodeNote>();
  await Promise.all(
    [...inUse].map(async (url) => {
      try {
        const { data, rttMs } = await fetchMeshNetwork(url, { timeoutMs: 6_000 });
        notes.set(url, (node) => {
          const id = settings.activeNetwork.networkId || undefined;
          const updated = applyNetworkSnapshot(node, data, id, now);
          return updated ? recordNodeSuccess(updated, rttMs, now) : recordNodeFailure(node, now);
        });
      } catch {
        notes.set(url, (node) => recordNodeFailure(node, now));
      }
    }),
  );
  return noteNodes(notes);
}

/** Reads the fingerprints of the nodes in use and compares them, when the user asks for it. */
async function compareNodeRoots(): Promise<ConsensusResponse> {
  const pool = await refreshForDisplay();
  const settings = await loadSettings();
  const expected = settings.activeNetwork.networkId || undefined;
  const asked = rank(pool, settings, undefined, 'read');
  const sampled = await Promise.all(
    asked.map(async (node) => {
      try {
        const { data } = await fetchNodeRoots(node.url, { timeoutMs: 6_000 });
        if (expected && data.network_id !== expected) return node;
        return { ...node, globalRootXor: data.global_root_xor, siteRootsXor: data.site_roots_xor };
      } catch {
        return node;
      }
    }),
  );
  await noteNodes(
    new Map(
      sampled.map(({ url, globalRootXor, siteRootsXor }) => [
        url,
        (node) => ({ ...node, globalRootXor, siteRootsXor }),
      ]),
    ),
  );
  return evaluateRootConsensus(sampled);
}

async function meshStatus(pool: MeshPoolState): Promise<MeshStatusResponse> {
  const [settings, { identity, kp }, localStats] = await Promise.all([
    loadSettings(),
    ensureIdentity(),
    loadLocalStats(),
  ]);
  const resolvedName = resolveEffectiveDisplayName(undefined, kp.keyId, identity.displayName);
  return {
    networkName: settings.activeNetwork.name || MAINNET_PROFILE.name,
    networkId: settings.activeNetwork.networkId,
    pinnedNodeUrl: settings.pinnedNodeUrl,
    nodes: pool.nodes,
    lastDiscoveryAt: pool.lastDiscoveryAt,
    localStats,
    keyId: kp.keyId,
    displayName: resolvedName.displayName,
    avatar: identity.avatar,
  };
}

async function nativeIdentity(service: ServiceName | undefined): Promise<NativeIdentityResponse> {
  const [settings, { identity, kp }] = await Promise.all([loadSettings(), ensureIdentity()]);
  const networkId = settings.activeNetwork.networkId;
  const base = (
    remoteName: string | undefined,
  ): Omit<NativeIdentityResponse, 'ok' | 'info' | 'error'> => {
    const resolved = resolveEffectiveDisplayName(remoteName, kp.keyId, identity.displayName);
    return {
      suite: 1,
      suiteLabel: 'Ed25519 + ML-DSA-44',
      keyId: kp.keyId,
      pubkeyB64: kp.pubkeyB64,
      displayName: resolved.displayName,
      isDefaultDisplayName: resolved.isDefault,
      displayProfileRev: identity.displayProfileRev,
      bio: identity.bio ?? '',
      avatar: identity.avatar,
      hiddenBy: [],
      deactivated: isRetiredIn(identity, networkId),
    };
  };
  const pool = await loadPool(settings);
  const node = rank(pool, settings, service ?? 'Bilibili', 'read')[0];
  if (!node) {
    return { ok: true, ...base(undefined) };
  }
  try {
    const info = await fetchUserInfoByKeyId(node.url, kp.keyId);
    const hiddenBy = info.hiddenBy ?? [];
    // That a key was retired is the network's to say, and it is remembered: for when no node can
    // be asked, and against a node that is behind and still shows the key as in use.
    const deactivated = info.deactivated === true || isRetiredIn(identity, networkId);
    if (deactivated !== isRetiredIn(identity, networkId)) {
      await patchIdentity(kp.keyId, (latest) => ({
        retiredIn: retiredAfter(latest.retiredIn, networkId, true),
      }));
    }
    await rememberContribution(networkId, kp.keyId, info);
    // What the network shows wins over what this browser last sent, unless anchor nodes hide it
    // (then the node answers with nothing, and the user still wants to see their own).
    const shown =
      hiddenBy.length > 0
        ? {}
        : {
            bio: info.bio || identity.bio || '',
            avatar: isNoAvatar(info.avatar) ? identity.avatar : (info.avatar ?? null),
          };
    return { ok: true, ...base(info.userName), ...shown, hiddenBy, deactivated, info };
  } catch (err) {
    return {
      ok: false,
      ...base(undefined),
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** After the network in use changed: nothing of the one before is used or shown any more. */
async function afterNetworkChange(): Promise<void> {
  segmentCache.clear();
  labelGroupCache.clear();
  await changePool(({ networkId }) => ({ nodes: [], lastDiscoveryAt: 0, networkId }));
  void refreshNodeListing();
  // (The toolbar button counts the announcements of the network in use.)
  void loadAnnouncements()
    .then(showAnnouncementBadge)
    .catch(() => undefined);
}

/**
 * Asks the node at `url` which network it belongs to, for the user to decide whether to join it
 * (`LOOK_AT_NETWORK`). Changes nothing.
 */
async function lookAtNetwork(raw: string): Promise<NetworkLookResponse> {
  const t = await texts();
  const url = normalizeNodeUrl(raw.trim(), true);
  if (!url) {
    return { ok: false, error: t.errors.invalidNodeUrl };
  }
  // Firefox: an address the user did not allow is not asked (the request would carry something
  // that tells this browser apart, `core/platform.ts`).
  if (!(await hasHostAccess(url))) {
    return { ok: false, error: t.errors.networkNeedsAccess };
  }
  let data: unknown;
  try {
    ({ data } = await fetchMeshNetwork(url, { timeoutMs: 8_000 }));
  } catch {
    return { ok: false, error: t.errors.networkUnreachable };
  }
  const sighting = readSighting(data);
  if (!sighting) {
    return { ok: false, error: t.errors.notANode };
  }
  const settings = await loadSettings();
  const known = settings.savedNetworks.find(
    (entry) => entry.profile.networkId === sighting.networkId,
  );
  return {
    ok: true,
    url,
    sighting,
    isMain: isMainNetwork(sighting.networkId),
    isActive: settings.activeNetwork.networkId === sighting.networkId,
    knownName: known ? known.profile.name : null,
    suggestedName: defaultNetworkName(url),
  };
}

async function loadUpdateState(): Promise<UpdateState> {
  const stored = await browser.storage.local.get(STORAGE_KEYS.UPDATE);
  return readUpdateState(stored[STORAGE_KEYS.UPDATE]);
}

/** Writes some of it: the rest is what is stored by now (an answer takes a while to arrive). */
async function saveUpdateState(patch: Partial<UpdateState>): Promise<UpdateState> {
  const next = { ...(await loadUpdateState()), ...patch };
  await browser.storage.local.set({ [STORAGE_KEYS.UPDATE]: next });
  await loadAnnouncements().then(showAnnouncementBadge);
  return next;
}

/** The newer version to tell the user about by itself: only where updating is left to them. */
async function updateToOffer(): Promise<string | null> {
  if (updateKeeper(clientChannel(), isFirefoxFamily()) !== 'user') return null;
  if (!(await loadSettings()).checkForUpdates) return null;
  const state = await loadUpdateState();
  const newer = newerVersion(state, browser.runtime.getManifest().version);
  return newer !== state.hidden ? newer : null;
}

let lookingForUpdate: Promise<boolean> | null = null;

/**
 * Looks for a newer version (`core/update.ts`); false: nobody answered. `auto` is for copies nobody
 * else looks after, when it is time to and the user has not switched it off.
 */
async function lookForUpdate(how: 'auto' | 'now'): Promise<boolean> {
  const channel = await learnInstallType();
  if (!canLookForUpdate(channel)) return true;
  if (how === 'auto') {
    if (updateKeeper(channel, isFirefoxFamily()) !== 'user' || !(await loadSettings()).checkForUpdates) return true;
    if (!isUpdateDue(await loadUpdateState(), Date.now())) return true;
  }
  lookingForUpdate ??= (async () => {
    // (Noted before asking: other parts, or other pages of the script, do not ask as well.)
    const triedAt = Date.now();
    await saveUpdateState({ triedAt });
    for (const source of UPDATE_SOURCES) {
      // (Firefox: without the permission the request would tell this installation apart.)
      if (!(await hasHostAccess(source))) continue;
      try {
        const latest = await fetchNewestVersion(source, { timeoutMs: 6_000 });
        await saveUpdateState({ latest, checkedAt: triedAt });
        return true;
      } catch {
        // The next one.
      }
    }
    return false;
  })().finally(() => {
    lookingForUpdate = null;
  });
  return lookingForUpdate;
}

async function updateForPages(look?: 'auto' | 'now'): Promise<UpdateResponse> {
  const answered = look ? await lookForUpdate(look) : true;
  const channel = await learnInstallType();
  const state = await loadUpdateState();
  const current = browser.runtime.getManifest().version;
  const newer = canLookForUpdate(channel) ? newerVersion(state, current) : null;
  return {
    current,
    channel,
    keeper: updateKeeper(channel, isFirefoxFamily()),
    newer,
    hidden: newer !== null && (newer === state.hidden || !(await loadSettings()).checkForUpdates),
    checkedAt: state.checkedAt,
    failed: !answered,
    updatedFrom,
  };
}

/** The version that ran before this start, if the user had new files loaded (`RELOAD_FOR_UPDATE`). */
let updatedFrom: string | null = null;

/** After such a start the page the user was on is gone: opens it again, to say what became of it. */
async function comeBackFromReload(): Promise<void> {
  const { reloadedFrom } = await loadUpdateState();
  if (reloadedFrom === null) return;
  // (The files may have been put back meanwhile.)
  if (reloadedFrom !== browser.runtime.getManifest().version) updatedFrom = reloadedFrom;
  await saveUpdateState({ reloadedFrom: null });
  await browser.tabs.create({ url: browser.runtime.getURL('/options.html#about') });
}

export default defineBackground(() => {
  closeStorageToPageScripts();
  // Made before anything can change the network in use (`readOrStartProfileSync`).
  if (CAN_CONTRIBUTE) void loadProfileSync().catch(() => undefined);
  void loadAnnouncements().then(showAnnouncementBadge);
  if (isFirefoxFamily()) {
    // Until the user's consent is known, nothing technical is sent.
    setClientMarkAllowed(false);
    void maySendTechnicalData().then(setClientMarkAllowed);
  }
  // How this copy was installed, for the mark its requests carry (no permission needed).
  void learnInstallType();
  if (!IS_USERSCRIPT) void comeBackFromReload().catch(() => undefined);

  browser.runtime.onInstalled.addListener(() => {
    void ensureNativeKeypair();
    void refreshNodeListing();
  });

  // Wrapped in `answerWith`: older Chrome and Edge drop an answer that is returned as a Promise.
  const onMessage = answerWith((rawMessage: unknown, sender: { url?: string }) => {
    const message = rawMessage as ExtensionRequest | undefined;
    if (!message || typeof message !== 'object' || !('type' in message)) {
      return undefined;
    }
    const ownPage = isOwnPage(sender);
    if (!ownPage && !PAGE_SCRIPT_MESSAGES.has(message.type)) {
      return Promise.resolve({ ok: false, error: 'Not available to page scripts' });
    }
    if (!CAN_CONTRIBUTE && IDENTITY_MESSAGES.has(message.type)) {
      return Promise.resolve({ ok: false, error: 'Not part of this edition' });
    }

    switch (message.type) {
      case 'GET_MESH_STATUS':
        return (async (): Promise<MeshStatusResponse> =>
          meshStatus(await loadPool(await loadSettings())))();

      case 'REFRESH_MESH_POOL':
        return (async (): Promise<MeshStatusResponse> => meshStatus(await refreshForDisplay()))();

      case 'VERIFY_CONSENSUS':
        return (async (): Promise<ConsensusResponse> => {
          const first = await compareNodeRoots();
          if (first.consistent || first.comparedNodes < 2) {
            return first;
          }
          // Nodes that are a moment apart look different: look once more.
          await new Promise((r) => setTimeout(r, 2_000));
          return compareNodeRoots();
        })();

      case 'GET_SETTINGS':
        return loadSettings();

      case 'SAVE_SETTINGS':
        return (async (): Promise<ExtensionSettings> => {
          const current = await loadSettings();
          const patch: Partial<ExtensionSettings> = { ...message.patch };
          if (!ownPage) {
            // A page script changes what belongs to its page (the whitelist), never where
            // requests go.
            for (const field of NETWORK_SETTING_FIELDS) delete patch[field];
          }
          // The list of networks changes through its own messages; a network named here is put
          // in use the same way as by them (`core/networks.ts`). A list given here comes from a
          // backup the user restores: its networks join the list.
          const restored = patch.savedNetworks;
          delete patch.savedNetworks;
          const wanted = patch.activeNetwork ? readProfile(patch.activeNetwork) : null;
          delete patch.activeNetwork;
          const changesNetwork =
            wanted !== null && wanted.networkId !== current.activeNetwork.networkId;
          // Choices about nodes that come with another network are that network's.
          const forThatNetwork: Record<string, unknown> = {};
          if (changesNetwork) {
            for (const field of ['customNodes', 'pinnedNodeUrl', 'useCommunityNodes'] as const) {
              if (field in patch) {
                forThatNetwork[field] = patch[field];
                delete patch[field];
              }
            }
          }
          let next = mergeSettingsWithDefaults({
            ...current,
            ...patch,
            enabledSites: {
              ...current.enabledSites,
              ...(patch.enabledSites ?? {}),
            },
            categoryBehaviors: {
              ...current.categoryBehaviors,
              ...(patch.categoryBehaviors ?? {}),
            },
            keybinds: {
              ...current.keybinds,
              ...(patch.keybinds ?? {}),
            },
          });
          if (wanted) {
            if (changesNetwork) {
              // (What the network before was given of the identities is noted before it changes.)
              await loadProfileSync().catch(() => undefined);
            }
            const switched = useNetwork(next, wanted, Date.now());
            if (switched) {
              next = mergeSettingsWithDefaults({ ...switched, ...forThatNetwork });
            }
          }
          if (restored !== undefined) {
            next = withRestoredNetworks(next, restored);
          }
          await saveSettings(next);
          if (next.activeNetwork.networkId !== current.activeNetwork.networkId) {
            await afterNetworkChange();
          }
          if (next.checkForUpdates !== current.checkForUpdates) {
            // (The arrow on the toolbar button comes or goes.)
            await loadAnnouncements(next).then(showAnnouncementBadge);
          }
          return next;
        })();

      case 'RESET_SETTINGS':
        return (async (): Promise<ExtensionSettings> => {
          // The identity is not part of the settings and stays. The networks the user joined are
          // settings: they are forgotten, and the main network is in use again.
          const before = await loadSettings();
          await loadProfileSync().catch(() => undefined);
          const next = await saveSettings(createDefaultSettings());
          segmentCache.clear();
          labelGroupCache.clear();
          if (before.activeNetwork.networkId !== next.activeNetwork.networkId) {
            await afterNetworkChange();
          }
          await changeProfileSync((state) =>
            keepNetworks(state, [next.activeNetwork.networkId]),
          ).catch(() => undefined);
          await forgetOldContributions();
          return next;
        })();

      case 'GET_LOCAL_STATS':
        return loadLocalStats();

      case 'RECORD_LOCAL_SKIP':
        return (async (): Promise<LocalStats> => {
          const stats = await recordLocalSkip(message.savedSeconds);
          if (message.uuid) {
            void handleReportSkipView(message.uuid, message.service, message.videoId);
          }
          return stats;
        })();

      case 'LOAD_DRAFTS':
        return loadDrafts(message.key);

      case 'SAVE_DRAFTS':
        return (async (): Promise<BasicActionResponse> => {
          await saveDrafts(message.key, message.value);
          return { ok: true };
        })();

      case 'ADD_CUSTOM_NODE':
        return (async (): Promise<BasicActionResponse> => {
          const norm = normalizeNodeUrl(message.url, true);
          if (!norm) {
            return { ok: false, error: (await texts()).errors.invalidNodeUrl };
          }
          const settings = await loadSettings();
          if (!settings.customNodes.includes(norm)) {
            await saveSettings({ ...settings, customNodes: [...settings.customNodes, norm] });
          }
          await refreshForDisplay();
          return { ok: true };
        })();

      case 'REMOVE_CUSTOM_NODE':
        return (async (): Promise<BasicActionResponse> => {
          const norm = normalizeNodeUrl(message.url, true) ?? message.url;
          const settings = await loadSettings();
          const nextCustom = settings.customNodes.filter((u) => u !== norm);
          const nextPinned = settings.pinnedNodeUrl === norm ? null : settings.pinnedNodeUrl;
          await saveSettings({ ...settings, customNodes: nextCustom, pinnedNodeUrl: nextPinned });
          await changePool((pool) => ({
            ...pool,
            nodes: pool.nodes.filter((n) => n.url !== norm),
          }));
          return { ok: true };
        })();

      case 'FETCH_SEGMENTS':
        return handleFetchSegments(message);

      case 'FETCH_VIDEO_LABELS':
        return handleFetchVideoLabels(message);

      case 'FETCH_LOCK_REASONS':
        return handleFetchLockReasons(message);

      case 'SUBMIT_SEGMENTS':
        return handleSubmitSegments(message);

      case 'VOTE_SEGMENT':
        return handleVoteSegment(message);

      case 'GET_NATIVE_IDENTITY':
        return nativeIdentity(message.service);

      case 'GET_CONTRIBUTION':
        return contributionForPopup(message.ask);

      case 'LIST_IDENTITIES':
        return (async (): Promise<IdentityListResponse> => {
          // (If no identity can be put in use, the list is still shown: the way out is in it.)
          await ensureNativeKeypair().catch(() => undefined);
          const list = await loadKeyring();
          const networkId = await networkInUse();
          return {
            max: MAX_IDENTITIES,
            identities: sortedForDisplay(list, networkId).map((entry) => {
              const name = resolveEffectiveDisplayName(undefined, entry.keyId, entry.displayName);
              return {
                keyId: entry.keyId,
                displayName: name.displayName,
                isDefaultDisplayName: name.isDefault,
                bio: entry.bio ?? '',
                avatar: entry.avatar,
                deactivated: isRetiredIn(entry, networkId),
                retiredElsewhere: entry.retiredIn.filter((id) => id !== networkId),
                active: entry.keyId === list.activeId,
                addedAt: entry.addedAt,
                lastUsedAt: entry.lastUsedAt,
              };
            }),
          };
        })();

      case 'IMPORT_MASTER_SEED':
        return (async (): Promise<ImportIdentityResponse> => {
          const t = await texts();
          const parsed = parseMasterSeedHex(message.masterSeedHex);
          if (!parsed) {
            return { ok: false, error: t.errors.invalidSeed };
          }
          const kp = deriveNativeKeypair(parsed);
          const before = await loadKeyring();
          if (!findIdentity(before, kp.keyId) && isFull(before)) {
            return { ok: false, error: t.errors.listFull };
          }
          const settings = await loadSettings();
          const networkId = settings.activeNetwork.networkId;
          const pool = await loadPool(settings);
          const node = rank(pool, settings, 'Bilibili', 'read')[0];
          // What the network shows of this key comes along: its name, introduction and picture,
          // whether it was retired there, and what it has done for others.
          const shown = node
            ? await fetchUserInfoByKeyId(node.url, kp.keyId, { timeoutMs: 4_000 }).catch(() => null)
            : null;
          // From a bundle of keys: only added, the identity in use stays (`core/key-bundle.ts`).
          const keepInUse = message.keepInUse === true;
          let wasThere = false;
          const switched = await changeKeyring((list): [Keyring | null, boolean | null] => {
            const known = findIdentity(list, kp.keyId);
            wasThere = Boolean(known);
            const base = known ?? freshIdentity(parsed, shown?.userName || null);
            let next = addIdentity(
              list,
              {
                ...base,
                masterSeedHex: parsed,
                ...(shown
                  ? {
                      displayName: shown.userName || base.displayName,
                      displayProfileRev: Math.max(base.displayProfileRev, shown.userName ? 1 : 0),
                      bio: shown.bio || base.bio,
                      avatar: isNoAvatar(shown.avatar) ? base.avatar : (shown.avatar ?? null),
                      // An identity retired there stays retired (`retiredAfter`).
                      retiredIn: retiredAfter(base.retiredIn, networkId, shown.deactivated),
                    }
                  : {}),
              },
              kp.keyId,
              Date.now(),
              networkId,
            );
            if (next && keepInUse && list.activeId) {
              // (Nor was it used just now: the list keeps its order.)
              next = {
                activeId: list.activeId,
                identities: next.identities.map((entry) =>
                  entry.keyId === kp.keyId ? { ...entry, lastUsedAt: known?.lastUsedAt ?? 0 } : entry,
                ),
              };
            }
            return [next, next ? next.activeId === kp.keyId : null];
          });
          if (switched === null) {
            return { ok: false, error: t.errors.listFull };
          }
          if (shown) {
            // What the identity has now came from the network in use, or the network had nothing.
            const imported = findIdentity(await loadKeyring(), kp.keyId);
            if (imported) {
              await markGiven(networkId, kp.keyId, givenNow(imported));
              await rememberContribution(networkId, kp.keyId, shown);
            }
          }
          return { ok: true, switched, alreadyThere: wasThere };
        })();

      case 'NEW_IDENTITY':
        return (async (): Promise<BasicActionResponse> => {
          const made = await changeKeyring((list): [Keyring | null, boolean] => {
            const next = withNewIdentity(list);
            return [next, next !== null];
          });
          return made ? { ok: true } : { ok: false, error: (await texts()).errors.listFull };
        })();

      case 'SWITCH_IDENTITY':
        return (async (): Promise<BasicActionResponse> => {
          const keyId = String(message.keyId);
          const networkId = await networkInUse();
          const done = await changeKeyring((list): [Keyring | null, boolean] => {
            const next = switchIdentity(list, keyId, Date.now(), networkId);
            return [next, next !== null];
          });
          return done ? { ok: true } : { ok: false, error: (await texts()).errors.identityRetired };
        })();

      case 'REMOVE_IDENTITY':
        return (async (): Promise<BasicActionResponse> => {
          const keyId = String(message.keyId);
          const done = await changeKeyring((list): [Keyring | null, boolean] => {
            const next = removeIdentity(list, keyId);
            return [next, next !== null];
          });
          if (done) await forgetOldContributions();
          return done
            ? { ok: true }
            : { ok: false, error: (await texts()).errors.cannotRemoveActive };
        })();

      case 'EXPORT_IDENTITY_KEY':
        // The only way a key leaves the background worker: when the user asks the settings page
        // to download, show or copy it. (Scripts in video pages may not send this message.)
        return (async (): Promise<ExportKeyResponse> => {
          const entry = findIdentity(await loadKeyring(), String(message.keyId));
          return entry?.masterSeedHex
            ? { ok: true, keyId: entry.keyId, masterSeedHex: entry.masterSeedHex }
            : { ok: false };
        })();

      case 'SET_DISPLAY_NAME':
        return handleSetDisplayName(message.displayName, message.service);

      case 'SET_BIO':
        return handleSetStatement({ kind: 'bio', body: { text: tidyBio(String(message.text ?? '')) } });

      case 'SET_AVATAR':
        return handleSetStatement({ kind: 'avatar', body: message.avatar ?? NO_AVATAR });

      case 'DEACTIVATE_IDENTITY':
        return handleDeactivateIdentity(message.next);

      case 'LOOK_AT_NETWORK':
        return lookAtNetwork(String(message.url ?? ''));

      case 'JOIN_NETWORK':
        return (async (): Promise<BasicActionResponse> => {
          const t = await texts();
          // Asked again: what the user agreed to is the network the node named a moment ago.
          const look = await lookAtNetwork(String(message.url ?? ''));
          if (!look.ok || !look.sighting || !look.url) {
            return { ok: false, error: look.error ?? t.common.failed };
          }
          if (look.sighting.networkId !== String(message.networkId ?? '')) {
            return { ok: false, error: t.errors.networkChanged };
          }
          await loadProfileSync().catch(() => undefined);
          const current = await loadSettings();
          const next = useNetwork(
            current,
            profileFromSighting(look.url, look.sighting, String(message.name ?? '')),
            Date.now(),
          );
          if (!next) {
            return { ok: false, error: t.errors.networkListFull };
          }
          await saveSettings(next);
          if (next.activeNetwork.networkId !== current.activeNetwork.networkId) {
            await afterNetworkChange();
          } else {
            void refreshNodeListing();
          }
          return { ok: true };
        })();

      case 'SWITCH_NETWORK':
        return (async (): Promise<BasicActionResponse> => {
          const t = await texts();
          const current = await loadSettings();
          const entry = current.savedNetworks.find(
            (candidate) => candidate.profile.networkId === String(message.networkId ?? ''),
          );
          if (!entry) {
            return { ok: false, error: t.errors.unknownNetwork };
          }
          if (entry.profile.networkId === current.activeNetwork.networkId) {
            return { ok: true };
          }
          await loadProfileSync().catch(() => undefined);
          const next = useNetwork(current, entry.profile, Date.now());
          if (!next) {
            return { ok: false, error: t.errors.networkListFull };
          }
          await saveSettings(next);
          await afterNetworkChange();
          return { ok: true };
        })();

      case 'REMOVE_NETWORK':
        return (async (): Promise<BasicActionResponse> => {
          const next = removeNetwork(await loadSettings(), String(message.networkId ?? ''));
          if (!next) {
            return { ok: false, error: (await texts()).errors.cannotRemoveNetwork };
          }
          await saveSettings(next);
          await changeProfileSync((state) =>
            keepNetworks(
              state,
              next.savedNetworks.map((entry) => entry.profile.networkId),
            ),
          ).catch(() => undefined);
          await forgetOldContributions();
          return { ok: true };
        })();

      case 'GET_ANNOUNCEMENTS':
        return announcementsForPages();

      case 'DISMISS_ANNOUNCEMENT':
        return (async (): Promise<AnnouncementsResponse> => {
          const settings = await loadSettings();
          const now = Date.now();
          const next = dismissAnnouncement(
            await loadAnnouncements(settings),
            String(message.key ?? ''),
            now,
          );
          await saveAnnouncements(next, settings);
          return { announcements: unreadAnnouncements(next, now) };
        })();

      case 'GET_UPDATE':
        // (Looking in any case is for the user's click in the settings.)
        return updateForPages(message.look === 'now' && !ownPage ? 'auto' : message.look);

      case 'HIDE_UPDATE':
        return (async (): Promise<UpdateResponse> => {
          const { latest } = await loadUpdateState();
          if (latest !== null && latest === message.version) {
            await saveUpdateState({ hidden: latest });
          }
          return updateForPages();
        })();

      case 'RELOAD_FOR_UPDATE':
        return (async (): Promise<BasicActionResponse> => {
          // (A script starts anew with its page.)
          if (IS_USERSCRIPT) return { ok: false };
          await saveUpdateState({ reloadedFrom: browser.runtime.getManifest().version });
          browser.runtime.reload();
          return { ok: true };
        })();

      default:
        return undefined;
    }
  });
  browser.runtime.onMessage.addListener(onMessage);
});
