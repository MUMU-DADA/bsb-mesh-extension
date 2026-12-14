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
import type { ExtensionSettings } from '../storage/schema';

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
  | { type: 'RECORD_LOCAL_SKIP'; savedSeconds: number; uuid?: string }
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
      forceRefresh?: boolean;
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
  | {
      type: 'IMPORT_MASTER_SEED';
      masterSeedHex: string;
    }
  | {
      type: 'ROTATE_MASTER_SEED';
    }
  | {
      type: 'SET_DISPLAY_NAME';
      displayName: string;
      service?: ServiceName;
    };

export interface MeshStatusResponse {
  networkName: string;
  networkId: string;
  pinnedNodeUrl: string | null;
  nodes: MeshNodeRecord[];
  lastDiscoveryAt: number;
  localStats: LocalStats;
  keyId: string;
  displayName: string;
}

export interface FetchSegmentsResponse {
  ok: boolean;
  nodeUrl?: string;
  nodeName?: string;
  rttMs?: number;
  segments: SkipSegment[];
  lockedCategories: SegmentCategory[];
  lockReasons?: Partial<Record<SegmentCategory, string>>;
  userVotes?: Record<string, 'up' | 'down'>;
  fromCache?: boolean;
  error?: string;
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

/** Messages sent from Popup directly to the active video tab's content script. */
export type TabContentRequest =
  | { type: 'GET_TAB_STATE' }
  | {
      type: 'TAB_ACTION';
      action: 'open_panel' | 'toggle_mark' | 'refresh_segments' | 'toggle_whitelist';
    };

export interface TabVideoStateResponse {
  active: boolean;
  service?: ServiceName;
  videoId?: string;
  cid?: string;
  segmentCount?: number;
  autoSkippedSeconds?: number;
  netDurationSeconds?: number;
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
  masterSeedHex: string;
  displayName: string;
  isDefaultDisplayName: boolean;
  displayProfileRev: number;
  info?: UserInfoResponse;
  error?: string;
}

export interface BasicActionResponse {
  ok: boolean;
  error?: string;
}

export type ConsensusResponse = ConsensusCheckResult;
