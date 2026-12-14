/**
 * Core protocol and domain types aligned with bsb-mesh server contracts
 * (see bsb-mesh: src/sites.rs, src/api/bsb.rs, src/api/telemetry.rs).
 */

export const BUILTIN_SERVICES = ['Bilibili', 'YouTube'] as const;
export type BuiltinServiceName = (typeof BUILTIN_SERVICES)[number];

/** Open string union so future sites added to bsb-mesh work without breaking core types. */
export type ServiceName = BuiltinServiceName | (string & {});

export type ActionType = 'skip' | 'mute' | 'full' | 'poi' | 'chapter';

export type BuiltinCategory =
  | 'sponsor'
  | 'selfpromo'
  | 'exclusive_access'
  | 'interaction'
  | 'poi_highlight'
  | 'intro'
  | 'outro'
  | 'preview'
  | 'hook'
  | 'filler'
  | 'padding'
  | 'jumpscare'
  | 'music_offtopic'
  | 'chapter'
  | 'aigc_voiceover'
  | 'aigc_script'
  | 'aigc_video'
  | 'aigc_overall';

export type SegmentCategory = BuiltinCategory | (string & {});

export type CategoryBehavior =
  | 'auto_skip'
  | 'manual_skip'
  | 'mute'
  | 'show_only'
  | 'ignore';

export interface SkipSegment {
  UUID: string;
  segment: [number, number];
  category: SegmentCategory;
  actionType: ActionType;
  locked: number;
  votes: number;
  videoDuration: number;
  description?: string;
  cid?: string;
}

export interface HashedVideoResult {
  videoID: string;
  hash: string;
  segments: SkipSegment[];
}

export interface ServiceCapability {
  name: ServiceName;
  enabled: boolean;
  usesCid: boolean;
  categories: SegmentCategory[];
  actionTypes: ActionType[];
}

/** Response from `GET /api/capabilities`. */
export interface NodeCapabilities {
  apiVersion: number;
  role: string;
  isAnchor: boolean;
  readOnly: boolean;
  writePolicy: 'disabled' | 'local' | (string & {});
  dataSource: string;
  supportedServices: ServiceName[];
  enabledServices: ServiceName[];
  configuredServices: ServiceName[];
  services: ServiceCapability[];
}

/** Subset of `GET /fed/v1/network` consumed by the extension's mesh router. */
export interface FedNetworkSnapshot {
  self_node: {
    protocol: string;
    version: string;
    node_pubkey: string;
    node_name: string;
    public_url: string;
    genesis_hash: string;
    network_id: string;
    supported_services: ServiceName[];
    enabled_services: ServiceName[];
  };
  reconcile?: {
    root_xor_hash: string;
    global_root_xor: string;
    site_roots_xor: Record<string, string>;
  };
  peers: {
    total: number;
    healthy: number;
    list: FedPeerEntry[];
  };
  trust: {
    rules_version: number;
    established: boolean;
    self_is_anchor: boolean;
    bridge_counts_in_full: boolean;
  };
}

export interface FedPeerEntry {
  url: string;
  pinned: boolean;
  state: 'healthy' | 'degraded' | 'quarantined' | 'pending' | (string & {});
  node_pubkey: string | null;
  node_name: string;
  genesis_match: boolean | null;
  lag_events: number;
  rtt_ms: number | null;
  fail_count: number;
  bad_score: number;
}

export interface MeshNodeRecord {
  url: string;
  source: 'seed' | 'discovered' | 'custom';
  nodePubkey?: string;
  nodeName?: string;
  networkId?: string;
  genesisHash?: string;
  established: boolean;
  isAnchor: boolean;
  readOnly: boolean;
  bridgeCountsInFull: boolean;
  enabledServices: ServiceName[];
  lagEvents: number;
  rttMs: number | null;
  consecutiveFailures: number;
  lastCheckedAt: number;
  cooldownUntil: number;
}

export interface MediaContext {
  service: ServiceName;
  videoId: string;
  cid?: string;
  url: string;
  isLive?: boolean;
}
