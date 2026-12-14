/**
 * Core protocol and domain types aligned with bsb-mesh server contracts
 * (see bsb-mesh: src/sites.rs, src/api/bsb.rs, src/api/fed.rs, src/api/telemetry.rs).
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

export interface DraftSegment {
  id: string;
  start: number;
  end: number;
  category: SegmentCategory;
  actionType: ActionType;
  description: string;
}

export interface HashedVideoResult {
  videoID: string;
  hash: string;
  segments: SkipSegment[];
}

export interface LockCategoryItem {
  videoID?: string;
  hash?: string;
  categories: SegmentCategory[];
  reason?: string;
  actionTypes?: ActionType[];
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
  security?: {
    adaptive_pow_active: boolean;
    effective_submit_pow_bits: number;
    effective_vote_pow_bits: number;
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
  enabledServices: ServiceName[];
  submitPowBits: number;
  votePowBits: number;
  siteRootsXor?: Record<string, string>;
  globalRootXor?: string;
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
  partIndex?: number;
}

export interface UserInfoResponse {
  userID?: string;
  userName?: string;
  minutesSaved?: number;
  segmentCount?: number;
  ignoredSegmentCount?: number;
  viewCount?: number;
  ignoredViewCount?: number;
  warnings?: number;
  warningReason?: string;
  reputation?: number;
  vip?: boolean;
  lastSegmentID?: string | null;
}

export interface ConsensusNodeSample {
  url: string;
  nodeName: string;
  siteRootsXor: Record<string, string>;
  globalRootXor: string;
}

export interface ConsensusCheckResult {
  checkedAt: number;
  consistent: boolean;
  comparedNodes: number;
  samples: ConsensusNodeSample[];
  mismatches: string[];
}

export interface LocalStats {
  totalSkips: number;
  totalSavedSeconds: number;
}
