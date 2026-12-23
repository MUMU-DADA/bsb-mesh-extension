import type {
  ActionType,
  ConsensusCheckResult,
  LocalStats,
  MeshNodeRecord,
  SegmentCategory,
  ServiceName,
  SkipSegment,
  UserInfoResponse,
} from '../core/types';
import type { Announcement } from '../core/announcements';
import type { AvatarBody } from '../core/avatar';
import type { Contribution } from '../core/contribution';
import type { ClientChannel } from '../core/client-mark';
import type { NetworkSighting } from '../core/networks';
import type { UpdateKeeper } from '../core/update';
import type { ExtensionSettings, PersistedVideoDrafts } from '../storage/schema';

export interface SubmitSegmentInput {
  segment: [number, number];
  category: SegmentCategory;
  actionType: ActionType;
  description?: string;
}

/** Typed messages sent from Content Scripts / Popup / Options to the Background Worker. */
export type ExtensionRequest =
  | { type: 'GET_MESH_STATUS' }
  | { type: 'REFRESH_MESH_POOL' }
  | { type: 'VERIFY_CONSENSUS' }
  | { type: 'GET_SETTINGS' }
  | { type: 'SAVE_SETTINGS'; patch: Partial<ExtensionSettings> }
  | { type: 'RESET_SETTINGS' }
  | { type: 'GET_LOCAL_STATS' }
  | {
      type: 'RECORD_LOCAL_SKIP';
      savedSeconds: number;
      uuid?: string;
      service?: ServiceName;
      /** The video the segment belongs to. It decides which node is told, and is not sent there. */
      videoId?: string;
    }
  /** Unsent segments of one video. Page scripts keep them here: they have no storage of their own. */
  | { type: 'LOAD_DRAFTS'; key: string }
  | { type: 'SAVE_DRAFTS'; key: string; value: PersistedVideoDrafts | null }
  | { type: 'ADD_CUSTOM_NODE'; url: string }
  | { type: 'REMOVE_CUSTOM_NODE'; url: string }
  | {
      type: 'FETCH_SEGMENTS';
      service: ServiceName;
      videoId: string;
      cid?: string;
      usesCid: boolean;
      categories: SegmentCategory[];
      actionTypes: ActionType[];
      /** Nothing kept anywhere will do: after a submission, or when the user asks to load again. */
      forceRefresh?: boolean;
    }
  | {
      /**
       * The labels for whole videos of the covers a list shows (`core/cover-labels.ts`). Asked by
       * hash prefix, as for playing.
       */
      type: 'FETCH_VIDEO_LABELS';
      service: ServiceName;
      videoIds: string[];
    }
  | {
      /** Why categories of a video are locked. Sends the full video ID, so only on the user's request. */
      type: 'FETCH_LOCK_REASONS';
      service: ServiceName;
      videoId: string;
      categories: SegmentCategory[];
    }
  | {
      type: 'SUBMIT_SEGMENTS';
      service: ServiceName;
      videoId: string;
      cid?: string;
      usesCid: boolean;
      videoDuration: number;
      segments: SubmitSegmentInput[];
    }
  | {
      type: 'VOTE_SEGMENT';
      service: ServiceName;
      uuid: string;
      voteType: 'up' | 'down' | 'undo' | 'category';
      category?: SegmentCategory;
    }
  | {
      type: 'GET_NATIVE_IDENTITY';
      service?: ServiceName;
    }
  /**
   * What the identity in use has done for others in the network in use, for the popup. Answers with
   * what is known; `ask` lets a node be asked first (`auto`: only for somebody who has contributed,
   * and rarely; `now`: the user pressed the button).
   */
  | { type: 'GET_CONTRIBUTION'; ask?: 'auto' | 'now' }
  /** The identities this browser holds (never their keys). */
  | { type: 'LIST_IDENTITIES' }
  /**
   * Adds the identity of a key to the list and puts it in use (a retired one is only added). With
   * `keepInUse` (the keys of a bundle) it is only added, and the identity in use stays.
   */
  | {
      type: 'IMPORT_MASTER_SEED';
      masterSeedHex: string;
      keepInUse?: boolean;
    }
  /** Makes a brand-new identity, adds it to the list and puts it in use. */
  | { type: 'NEW_IDENTITY' }
  /** Puts another identity of the list in use. */
  | { type: 'SWITCH_IDENTITY'; keyId: string }
  /** Takes an identity out of the list; its key is gone from this browser then. */
  | { type: 'REMOVE_IDENTITY'; keyId: string }
  /** The key of one identity of the list, to save it as a file. */
  | { type: 'EXPORT_IDENTITY_KEY'; keyId: string }
  | {
      type: 'SET_DISPLAY_NAME';
      displayName: string;
      service?: ServiceName;
    }
  /** The one-line introduction shown next to the name; empty text takes it away. */
  | { type: 'SET_BIO'; text: string }
  /** The picture (32 x 32 pixels, 16 colours); `null` takes it away. */
  | { type: 'SET_AVATAR'; avatar: AvatarBody | null }
  /**
   * Retires the identity in use in the network in use; in the other networks the user joined it
   * goes on as before. Once a node has taken that, it stays in the list (retired here, key and all)
   * and another one is put in use: `next` names one of the list, without it a new one is made.
   * There is no way back in the extension.
   */
  | { type: 'DEACTIVATE_IDENTITY'; next?: string }
  /** The announcements the user has not closed; asks a node again if what is kept is old. */
  | { type: 'GET_ANNOUNCEMENTS' }
  /** Closes one announcement (`key` = `anchor:updatedAt`). */
  | { type: 'DISMISS_ANNOUNCEMENT'; key: string }
  /**
   * Asks the node at `url` which network it belongs to, before the user decides to join it
   * (`core/networks.ts`). Changes nothing.
   */
  | { type: 'LOOK_AT_NETWORK'; url: string }
  /**
   * Joins the network of the node at `url` and puts it in use. `networkId` is the one the user
   * saw and agreed to: if the node names another one now, nothing is done.
   */
  | { type: 'JOIN_NETWORK'; url: string; networkId: string; name: string }
  /** Puts a network of the list in use. */
  | { type: 'SWITCH_NETWORK'; networkId: string }
  /** Takes a network out of the list (not the main network, not the one in use). */
  | { type: 'REMOVE_NETWORK'; networkId: string }
  /**
   * Which version there is (`core/update.ts`). Without `look` nobody is asked; `auto` looks if it is
   * time to and the user has not switched that off, `now` in any case.
   */
  | { type: 'GET_UPDATE'; look?: 'auto' | 'now' }
  /** Says no more about this version. */
  | { type: 'HIDE_UPDATE'; version: string }
  /** The new files are in the folder: starts the extension again with them, and opens About. */
  | { type: 'RELOAD_FOR_UPDATE' };

export interface MeshStatusResponse {
  networkName: string;
  networkId: string;
  pinnedNodeUrl: string | null;
  nodes: MeshNodeRecord[];
  lastDiscoveryAt: number;
  localStats: LocalStats;
  keyId: string;
  displayName: string;
  /** The user's picture as last sent from this browser, for the popup. */
  avatar: AvatarBody | null;
}

export interface FetchSegmentsResponse {
  ok: boolean;
  nodeUrl?: string;
  nodeName?: string;
  rttMs?: number;
  segments: SkipSegment[];
  lockedCategories: SegmentCategory[];
  userVotes?: Record<string, 'up' | 'down'>;
  fromCache?: boolean;
  error?: string;
}

export interface VideoLabelsResponse {
  ok: boolean;
  /**
   * For each video a node could be asked about: its label for the whole video, or `null` when it
   * has none. A video that is missing here could not be asked about (try again later).
   */
  labels: Record<string, SegmentCategory | null>;
  error?: string;
}

export interface LockReasonsResponse {
  ok: boolean;
  lockReasons: Partial<Record<SegmentCategory, string>>;
}

export interface SubmitSegmentsResponse {
  ok: boolean;
  nodeUrl?: string;
  nodeName?: string;
  eventIds: string[];
  accepted: number;
  duplicates: number;
  error?: string;
}

export interface VoteSegmentResponse {
  ok: boolean;
  nodeUrl?: string;
  eventId?: string;
  rev?: number;
  activeVote?: 'up' | 'down' | null;
  error?: string;
}

/**
 * Messages to a video tab's content script: from the popup, and from the background worker when
 * the settings change (a content script cannot watch the extension's storage itself).
 */
export type TabContentRequest =
  | { type: 'GET_TAB_STATE' }
  | { type: 'SETTINGS_CHANGED'; settings: ExtensionSettings }
  | {
      type: 'TAB_ACTION';
      action: 'open_panel' | 'toggle_mark' | 'refresh_segments' | 'toggle_whitelist';
    };

/** One segment as the popup needs it: where it is and what it is. */
export interface TabSegmentSummary {
  start: number;
  end: number;
  category: SegmentCategory;
  actionType: ActionType;
}

export interface TabVideoStateResponse {
  active: boolean;
  service?: ServiceName;
  videoId?: string;
  cid?: string;
  segmentCount?: number;
  autoSkippedSeconds?: number;
  netDurationSeconds?: number;
  /** Length of the video in seconds; 0 while the player does not know it yet. */
  durationSeconds?: number;
  /** The segments the user sees, for the popup's small timeline (at most 200). */
  segments?: TabSegmentSummary[];
  channelId?: string;
  channelName?: string;
  channelWhitelisted?: boolean;
  sourceNodeName?: string;
  sourceRttMs?: number;
  isMarking?: boolean;
}

export interface NativeIdentityResponse {
  ok: boolean;
  suite: 1;
  suiteLabel: 'Ed25519 + ML-DSA-44';
  keyId: string;
  pubkeyB64: string;
  displayName: string;
  isDefaultDisplayName: boolean;
  displayProfileRev: number;
  /** The introduction and picture of this key: what the network shows, else what was last sent. */
  bio: string;
  avatar: AvatarBody | null;
  /** Anchor nodes that hide them from others, if any. */
  hiddenBy: string[];
  /** The key was retired in the network in use: there it can no longer submit or vote. */
  deactivated: boolean;
  info?: UserInfoResponse;
  error?: string;
}

/** The figures the popup shows of the identity in use (`core/contribution.ts`). */
export interface ContributionResponse {
  /** False: a node was to be asked and did not answer. What was known is there all the same. */
  ok: boolean;
  keyId: string;
  contributed: boolean;
  figures: Contribution | null;
  /** The figures are old enough to be asked for again by itself. */
  due: boolean;
  /** The identity was retired in the network in use. */
  retired: boolean;
}

export interface BasicActionResponse {
  ok: boolean;
  error?: string;
}

/** What there is to say about newer versions of this copy. */
export interface UpdateResponse {
  current: string;
  channel: ClientChannel;
  keeper: UpdateKeeper;
  /** The newer version there is, or `null`. */
  newer: string | null;
  /** The user does not want to be told about that one, or about any. */
  hidden: boolean;
  /** When the answer is from; 0: never looked. */
  checkedAt: number;
  /** It was looked for just now, and nobody answered. */
  failed: boolean;
  /** The version before the last start, if that start was for new files. */
  updatedFrom: string | null;
}

export interface AnnouncementsResponse {
  announcements: Announcement[];
}

/** One identity of the list, as the settings page shows it. */
export interface IdentityEntry {
  keyId: string;
  displayName: string;
  isDefaultDisplayName: boolean;
  bio: string;
  avatar: AvatarBody | null;
  /** Retired in the network in use: kept, but it cannot be put in use there. */
  deactivated: boolean;
  /** The other networks it was retired in (their IDs). */
  retiredElsewhere: string[];
  active: boolean;
  addedAt: number;
  lastUsedAt: number;
}

export interface IdentityListResponse {
  identities: IdentityEntry[];
  max: number;
}

/** The answer to importing a key. */
export interface ImportIdentityResponse extends BasicActionResponse {
  /** The identity is in use now. False: it was only added (it is retired, or `keepInUse`). */
  switched?: boolean;
  /** It was in the list already. */
  alreadyThere?: boolean;
}

export interface ExportKeyResponse extends BasicActionResponse {
  keyId?: string;
  masterSeedHex?: string;
}

export type ConsensusResponse = ConsensusCheckResult;

/** What a node said about its network, for the user to decide whether to join it. */
export interface NetworkLookResponse extends BasicActionResponse {
  /** The address as it will be kept. */
  url?: string;
  sighting?: NetworkSighting;
  isMain?: boolean;
  /** It is the network in use already. */
  isActive?: boolean;
  /** The name it has in the list, if the user joined it before. */
  knownName?: string | null;
  /** What it is called unless the user names it: the host of the address. */
  suggestedName?: string;
}
