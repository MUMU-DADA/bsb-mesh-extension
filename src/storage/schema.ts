import type { AvatarBody } from '../core/avatar';
import { DEFAULT_KEYBINDS, type KeybindConfig } from '../core/keybinds';
import {
  MAINNET_PROFILE,
  readProfile,
  readSavedNetworks,
  type NetworkProfile,
  type SavedNetwork,
} from '../core/networks';
import type {
  BuiltinCategory,
  CategoryBehavior,
  DraftSegment,
  LocalStats,
  MeshNodeRecord,
  SegmentCategory,
  ServiceName,
} from '../core/types';

/** A language the interface is written in. */
export type LocaleCode = 'zh-CN' | 'en';
/** What the user chose: one of them, or `auto` to follow the browser's own language. */
export type LocaleSetting = 'auto' | LocaleCode;

export interface WhitelistedChannel {
  service: ServiceName;
  id: string;
  name: string;
  addedAt: number;
}

export interface PersistedVideoDrafts {
  drafts: DraftSegment[];
  pendingMarkStart: number | null;
  updatedAt: number;
}

export interface ExtensionSettings {
  enabled: boolean;
  locale: LocaleSetting;
  /** The network in use (`core/networks.ts`). */
  activeNetwork: NetworkProfile;
  /**
   * Every network the user can switch to, the main network and the one in use included, with
   * what they chose about its nodes when they last left it. (For the network in use, the three
   * fields below count, not its entry here.)
   */
  savedNetworks: SavedNetwork[];
  /** The user's own nodes, the pinned node and the community switch: of the network in use. */
  customNodes: string[];
  pinnedNodeUrl: string | null;
  /**
   * Also use addresses that only community nodes vouch for. Off unless the user switches it on:
   * a community node may answer as it likes, and nobody is to be taken there unasked.
   */
  useCommunityNodes: boolean;
  /** Per-site enable toggles; absent keys default to true so future sites auto-enable. */
  enabledSites: Record<ServiceName, boolean>;
  categoryBehaviors: Partial<Record<SegmentCategory, CategoryBehavior>>;
  /** Optional custom hex colors (`#rrggbb`) overriding default category colors. */
  categoryColors: Partial<Record<SegmentCategory, string>>;
  showProgressBarSegments: boolean;
  showFullVideoLabels: boolean;
  /** Mark videos that carry a label for the whole video on their covers in lists (home, search, ...). */
  showCoverLabels: boolean;
  showPlayerButtons: boolean;
  /** When false, auto-skip runs silently without popping up the skip toast. */
  showSkipNotice: boolean;
  noticeDurationMs: number;
  /** Skip auto-skipping segments shorter than this threshold (seconds, 0 = disabled). */
  minSkipDurationSec: number;
  /** Creators/channels whose videos should not be auto-skipped or auto-muted. */
  whitelistedChannels: WhitelistedChannel[];
  /** Report anonymous segment skip counts to `/api/viewedVideoSponsorTime`. */
  trackSkipViews: boolean;
  /** Look for a newer version once a day at most: only in copies nobody else looks after (`core/update.ts`). */
  checkForUpdates: boolean;
  keybinds: KeybindConfig;
}

/**
 * The user's identity. It is kept apart from the settings on purpose: the settings are handed to
 * the scripts in video pages, the identity never is. Only the background worker reads and writes
 * it; the options page gets the seed from there, on request, to show or export it.
 */
export interface StoredIdentity {
  /**
   * Local Suite-1 (`Ed25519 + ML-DSA-44`) 32-byte master seed encoded as 64 lowercase hex chars.
   * Never leaves the browser — all events and display profiles are signed locally.
   */
  masterSeedHex: string | null;
  /** Cached self-signed display name (null means using concise `User(<8-hex>)` default). */
  displayName: string | null;
  /** Highest revision of the self-signed `SignedDisplayProfile` this browser has published. */
  displayProfileRev: number;
  /**
   * What this key last said about itself from this browser (signed statements): its one-line
   * introduction and its picture, with their revisions. Kept so that they show at once and
   * without asking a node. `null`: nothing published from here.
   */
  bio: string | null;
  bioRev: number;
  avatar: AvatarBody | null;
  avatarRev: number;
  /**
   * The networks this key was retired in, by network ID: a signed `account` statement holds in the
   * one network it was made for, whose nodes take no new segments or votes of the key. Everywhere
   * else the identity goes on as before. Learned from the network when the key is retired,
   * imported or looked at.
   */
  retiredIn: string[];
  accountRev: number;
}

/** An identity that has published nothing yet. */
export function freshIdentity(masterSeedHex: string, displayName: string | null = null): StoredIdentity {
  return {
    masterSeedHex,
    displayName,
    displayProfileRev: displayName ? 1 : 0,
    bio: null,
    bioRev: 0,
    avatar: null,
    avatarRev: 0,
    retiredIn: [],
    accountRev: 0,
  };
}

/** What settings of older versions carried along, before the identity had a place of its own. */
export const LEGACY_IDENTITY_FIELDS = ['masterSeedHex', 'displayName', 'displayProfileRev'] as const;

/** Settings a page script may not change: they decide where requests go. */
export const NETWORK_SETTING_FIELDS = [
  'activeNetwork',
  'savedNetworks',
  'customNodes',
  'pinnedNodeUrl',
  'useCommunityNodes',
] as const;

export function createEmptyIdentity(): StoredIdentity {
  return readStoredIdentity(undefined);
}

/** Reads an identity from stored data of any version, with safe values for what is missing. */
export function readStoredIdentity(raw: Partial<StoredIdentity> | undefined): StoredIdentity {
  return {
    masterSeedHex: typeof raw?.masterSeedHex === 'string' ? raw.masterSeedHex : null,
    displayName: typeof raw?.displayName === 'string' ? raw.displayName : null,
    displayProfileRev: rev(raw?.displayProfileRev),
    bio: typeof raw?.bio === 'string' ? raw.bio : null,
    bioRev: rev(raw?.bioRev),
    avatar:
      raw?.avatar && typeof raw.avatar.palette === 'string' && typeof raw.avatar.pixels === 'string'
        ? { palette: raw.avatar.palette, pixels: raw.avatar.pixels }
        : null,
    avatarRev: rev(raw?.avatarRev),
    retiredIn: readRetiredIn(raw),
    accountRev: rev(raw?.accountRev),
  };
}

/**
 * Up to 0.8.2 an identity was either in use or retired, for every network at once (`deactivated`).
 * There the main network is the one that was told: other networks had been joinable for a day.
 */
function readRetiredIn(raw: unknown): string[] {
  const stored = raw as { retiredIn?: unknown; deactivated?: unknown } | null | undefined;
  const ids = (Array.isArray(stored?.retiredIn) ? stored.retiredIn : []).filter(
    (id): id is string => typeof id === 'string' && /^[0-9a-f]{64}$/.test(id),
  );
  if (stored?.deactivated === true) ids.push(MAINNET_PROFILE.networkId);
  return [...new Set(ids)];
}

function rev(value: unknown): number {
  return typeof value === 'number' && value >= 0 ? Math.trunc(value) : 0;
}

export interface MeshPoolState {
  nodes: MeshNodeRecord[];
  lastDiscoveryAt: number;
  /**
   * The network these nodes belong to. A pool of another network than the one in use (an answer
   * that came in after the user switched) is neither kept nor used. Absent: stored by 0.8.0 or
   * before, when there was one network.
   */
  networkId?: string;
  /**
   * Made at random once and never sent anywhere. In a network with very many nodes it picks the few
   * this browser keeps to (`nodesForGroup`).
   */
  salt?: string;
}

export const STORAGE_KEYS = {
  SETTINGS: 'bsb_mesh_settings_v2',
  /** The one identity of versions before the list of identities; moved into `KEYRING` when found. */
  IDENTITY: 'bsb_mesh_identity_v1',
  /** The identities this browser holds, and which of them is in use (`storage/keyring.ts`). */
  KEYRING: 'bsb_mesh_keyring_v1',
  MESH_POOL: 'bsb_mesh_pool_v3',
  LOCAL_STATS: 'bsb_mesh_local_stats_v1',
  VOTE_REVS: 'bsb_mesh_vote_revs_v1',
  DRAFTS: 'bsb_mesh_drafts_v1',
  USER_VOTES: 'bsb_mesh_user_votes_v1',
  /** The network's announcements as last received, and which of them the user closed. */
  ANNOUNCEMENTS: 'bsb_mesh_announcements_v1',
  /**
   * What each network was last given of each identity's name, introduction and picture
   * (`core/profile-sync.ts`): the identity is the same everywhere, so is what it says of itself.
   */
  PROFILE_SYNC: 'bsb_mesh_profile_sync_v1',
  /** What each network last said an identity has done for others (`core/contribution.ts`). */
  CONTRIBUTIONS: 'bsb_mesh_contributions_v1',
  /** The newest version there is, and whether the user wants to hear of it (`core/update.ts`). */
  UPDATE: 'bsb_mesh_update_v1',
} as const;

export const DEFAULT_CATEGORY_BEHAVIORS: Record<BuiltinCategory, CategoryBehavior> = {
  sponsor: 'auto_skip',
  selfpromo: 'manual_skip',
  exclusive_access: 'show_only',
  interaction: 'manual_skip',
  poi_highlight: 'show_only',
  intro: 'manual_skip',
  outro: 'manual_skip',
  preview: 'show_only',
  hook: 'show_only',
  filler: 'show_only',
  padding: 'auto_skip',
  jumpscare: 'mute',
  music_offtopic: 'manual_skip',
  chapter: 'show_only',
  aigc_voiceover: 'show_only',
  aigc_script: 'show_only',
  aigc_video: 'show_only',
  aigc_overall: 'show_only',
};

export function createDefaultSettings(): ExtensionSettings {
  return {
    enabled: true,
    locale: 'auto',
    activeNetwork: MAINNET_PROFILE,
    savedNetworks: readSavedNetworks([], MAINNET_PROFILE),
    customNodes: [],
    pinnedNodeUrl: null,
    useCommunityNodes: false,
    enabledSites: {
      Bilibili: true,
      YouTube: true,
    },
    categoryBehaviors: { ...DEFAULT_CATEGORY_BEHAVIORS },
    categoryColors: {},
    showProgressBarSegments: true,
    showFullVideoLabels: true,
    showCoverLabels: true,
    showPlayerButtons: true,
    showSkipNotice: true,
    noticeDurationMs: 5_000,
    minSkipDurationSec: 0,
    whitelistedChannels: [],
    trackSkipViews: true,
    checkForUpdates: true,
    keybinds: { ...DEFAULT_KEYBINDS },
  };
}

export function createDefaultLocalStats(): LocalStats {
  return {
    totalSkips: 0,
    totalSavedSeconds: 0,
  };
}

/** Merges persisted partial settings safely with defaults across version upgrades. */
export function mergeSettingsWithDefaults(
  stored: Partial<ExtensionSettings> | undefined,
): ExtensionSettings {
  const defaults = createDefaultSettings();
  if (!stored) {
    return defaults;
  }
  // Settings never carry the identity, whatever an older version stored in them.
  const raw: Partial<ExtensionSettings> = { ...stored };
  for (const field of LEGACY_IDENTITY_FIELDS) {
    delete (raw as Record<string, unknown>)[field];
  }
  // (A field of versions up to 0.8.0 that was never filled.)
  delete (raw as Record<string, unknown>).customNetworks;
  // The main network is always the one this version knows; another stored one as it can be used.
  const activeNetwork = readProfile(raw.activeNetwork) ?? defaults.activeNetwork;
  return {
    ...defaults,
    ...raw,
    locale: typeof raw.locale === 'string' ? raw.locale : defaults.locale,
    activeNetwork,
    savedNetworks: readSavedNetworks(raw.savedNetworks, activeNetwork),
    customNodes: Array.isArray(raw.customNodes)
      ? raw.customNodes.filter((u): u is string => typeof u === 'string')
      : defaults.customNodes,
    pinnedNodeUrl: typeof raw.pinnedNodeUrl === 'string' ? raw.pinnedNodeUrl : null,
    useCommunityNodes: raw.useCommunityNodes === true,
    checkForUpdates: raw.checkForUpdates !== false,
    enabledSites: {
      ...defaults.enabledSites,
      ...(raw.enabledSites ?? {}),
    },
    categoryBehaviors: {
      ...defaults.categoryBehaviors,
      ...(raw.categoryBehaviors ?? {}),
    },
    categoryColors: {
      ...(raw.categoryColors ?? {}),
    },
    minSkipDurationSec:
      typeof raw.minSkipDurationSec === 'number' &&
      Number.isFinite(raw.minSkipDurationSec) &&
      raw.minSkipDurationSec >= 0
        ? Math.min(60, raw.minSkipDurationSec)
        : defaults.minSkipDurationSec,
    whitelistedChannels: Array.isArray(raw.whitelistedChannels)
      ? raw.whitelistedChannels.filter(
          (ch): ch is WhitelistedChannel =>
            Boolean(ch && typeof ch.service === 'string' && typeof ch.id === 'string'),
        )
      : defaults.whitelistedChannels,
    keybinds: {
      ...defaults.keybinds,
      ...(raw.keybinds ?? {}),
    },
  };
}
