import type {
  ActionType,
  MeshNodeRecord,
  SegmentCategory,
  ServiceName,
  SkipSegment,
} from '../core/types';

/** Typed messages sent from Content Scripts / Popup / Options to the Background Worker. */
export type ExtensionRequest =
  | {
      type: 'GET_MESH_STATUS';
    }
  | {
      type: 'REFRESH_MESH_POOL';
    }
  | {
      type: 'FETCH_SEGMENTS';
      service: ServiceName;
      videoId: string;
      cid?: string;
      categories: SegmentCategory[];
      actionTypes: ActionType[];
    };

export interface MeshStatusResponse {
  networkName: string;
  networkId: string;
  nodes: MeshNodeRecord[];
  lastDiscoveryAt: number;
}

export interface FetchSegmentsResponse {
  ok: boolean;
  nodeUrl?: string;
  rttMs?: number;
  segments: SkipSegment[];
  error?: string;
}
