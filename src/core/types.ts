/**
 * Core protocol and domain types aligned with bsb-mesh server contracts
 * (see bsb-mesh: src/sites.rs, src/api/mesh.rs, src/api/statements.rs).
 */
import type { AvatarBody } from './avatar';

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

/** One address clients can use, from `GET /mesh/v1/nodes`. */
export interface MeshNodeListingEntry {
  url: string;
  /**
   * An anchor node declared this address. If false, only community nodes vouch for it, and a
   * community node may answer as it likes: such an address is only used if the user chose so.
   */
  by_anchor: boolean;
  last_ok_ms?: number;
  sites?: ServiceName[];
  version?: string;
  nodes?: Array<{ name?: string; node_pubkey?: string; is_anchor?: boolean }>;
}

/** Response from `GET /mesh/v1/nodes`. */
export interface MeshNodeListing {
  network_id: string;
  checked_every_secs?: number;
  nodes: MeshNodeListingEntry[];
}

/** Subset of `GET /mesh/v1/network` consumed by the extension. */
export interface MeshNetworkSnapshot {
  protocol: string;
  version: string;
  network_id: string;
  genesis_hash: string;
  node_pubkey: string;
  node_name: string;
  established: boolean;
  /** The rule set the node's program was built for, and the one in force on the network now. */
  rules_version?: number;
  active_rules_version?: number;
  /** `false`: the node's program is too old for the rules in force; it refuses writes. */
  rules_supported?: boolean;
  enabled_services: ServiceName[];
  /** The anchor nodes' keys (older nodes may not say). */
  anchors?: string[];
  pow?: {
    effective_submit_pow_bits: number;
    effective_vote_pow_bits: number;
    profile_pow_bits: number;
    /** For signed statements (introduction, picture); nodes before 0.1.6 do not say. */
    statement_pow_bits?: number;
    adaptive_pow_active?: boolean;
  };
  /** The lookups of the last minutes, and how long one took in the node; nodes up to 0.2.3 do not say. */
  recent_lookups?: { minutes: number; count: number; avg_ms: number; avg_queue_ms: number };
}

/** How long a node works on a lookup, on average (ms), and how much of it is waiting in line there. */
export interface NodeWork {
  avgMs: number;
  queueMs: number;
}

/** Subset of `GET /fed/v1/info`, only read when the user asks to compare the nodes' data. */
export interface NodeRootSample {
  network_id: string;
  global_root_xor: string;
  site_roots_xor: Record<string, string>;
}

export interface MeshNodeRecord {
  url: string;
  /** Built in, entered by the user, or taken from a node's list of addresses. */
  source: 'seed' | 'listed' | 'custom';
  /** Vouched for by an anchor node (always true for built-in addresses). */
  byAnchor: boolean;
  nodePubkey?: string;
  nodeName?: string;
  version?: string;
  networkId?: string;
  genesisHash?: string;
  established: boolean;
  /** The rule set in force on the network, as this node said when it was last asked. */
  activeRulesVersion?: number;
  isAnchor: boolean;
  enabledServices: ServiceName[];
  submitPowBits: number;
  votePowBits: number;
  profilePowBits: number;
  /** For signed statements; missing in records stored by earlier versions. */
  statementPowBits?: number;
  siteRootsXor?: Record<string, string>;
  globalRootXor?: string;
  lagEvents: number;
  /** Smoothed response time of the requests the user's videos needed; null before the first. */
  rttMs: number | null;
  /**
   * How long the last few lookups of videos took there (ms), the newest last: they decide how many of
   * the lookups the node gets (`nodesForGroup`). Missing: none yet, or stored by 0.8.3 or before.
   */
  lookups?: number[];
  /** What the node said about its own work when it was last asked about itself, if it said anything. */
  work?: NodeWork;
  consecutiveFailures: number;
  lastCheckedAt: number;
  /** When the node last answered about itself (`/mesh/v1/network`); 0 = never. */
  probedAt: number;
  cooldownUntil: number;
  /**
   * Firefox only: the permission for this node's site is missing, so requests to it would carry
   * the installation's own address. Such a node is not used until the user grants the permission.
   */
  noAccess?: boolean;
}

export interface MediaContext {
  service: ServiceName;
  videoId: string;
  cid?: string;
  url: string;
  isLive?: boolean;
  partIndex?: number;
  /**
   * `videoId` is only what the address says and not a name segments are stored under (a bangumi
   * episode): the adapter has to find the real one before the network is asked about anything.
   */
  provisional?: boolean;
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
  /** The key's one-line introduction, as the network shows it; empty: none. */
  bio?: string;
  /** The key's picture, as the network shows it. */
  avatar?: AvatarBody | null;
  /** Anchor nodes that hide this key's introduction and picture. */
  hiddenBy?: string[];
  /** The key's owner switched it off for the whole network. */
  deactivated?: boolean;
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
