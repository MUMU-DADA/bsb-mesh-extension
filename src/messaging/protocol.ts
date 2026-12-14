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
import type { SubmitSegmentItem } from '../mesh/protocol';
import type { ExtensionSettings } from '../storage/schema';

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
      videoDuration: number;
      segments: SubmitSegmentItem[];
    }
  | {
      type: 'VOTE_SEGMENT';
      service: ServiceName;
      uuid: string;
      voteType?: 0 | 1 | 20;
      category?: SegmentCategory;
    }
  | {
      type: 'GET_USER_INFO';
      service?: ServiceName;
    }
  | {
      type: 'SET_USERNAME';
      username: string;
      service?: ServiceName;
    };

export interface MeshStatusResponse {
  networkName: string;
  networkId: string;
  pinnedNodeUrl: string | null;
  nodes: MeshNodeRecord[];
  lastDiscoveryAt: number;
  localStats: LocalStats;
}

export interface FetchSegmentsResponse {
  ok: boolean;
  nodeUrl?: string;
  nodeName?: string;
  rttMs?: number;
  segments: SkipSegment[];
  lockedCategories: SegmentCategory[];
  fromCache?: boolean;
  error?: string;
}

export interface SubmitSegmentsResponse {
  ok: boolean;
  nodeUrl?: string;
  nodeName?: string;
  created: SkipSegment[];
  error?: string;
}

export interface VoteSegmentResponse {
  ok: boolean;
  nodeUrl?: string;
  error?: string;
}

export interface UserInfoResultResponse {
  ok: boolean;
  userId: string;
  info?: UserInfoResponse;
  error?: string;
}

export interface BasicActionResponse {
  ok: boolean;
  error?: string;
}

export type ConsensusResponse = ConsensusCheckResult;
