import { DEFAULT_KEYBINDS, type KeybindConfig } from '../core/keybinds';
import { MAINNET_PROFILE, type NetworkProfile } from '../core/networks';
import type {
  BuiltinCategory,
  CategoryBehavior,
  LocalStats,
  MeshNodeRecord,
  SegmentCategory,
  ServiceName,
} from '../core/types';

export type LocaleCode = 'zh-CN' | 'en';

export interface ExtensionSettings {
  enabled: boolean;
  locale: LocaleCode;
  activeNetwork: NetworkProfile;
  customNetworks: NetworkProfile[];
  customNodes: string[];
  pinnedNodeUrl: string | null;
  /** Per-site enable toggles; absent keys default to true so future sites auto-enable. */
  enabledSites: Record<ServiceName, boolean>;
  categoryBehaviors: Partial<Record<SegmentCategory, CategoryBehavior>>;
  showProgressBarSegments: boolean;
  showFullVideoLabels: boolean;
  showPlayerButtons: boolean;
  noticeDurationMs: number;
  /** Report anonymous segment skip counts to `/api/viewedVideoSponsorTime`. */
  trackSkipViews: boolean;
  keybinds: KeybindConfig;
  /**
   * Local Suite-1 (`Ed25519 + ML-DSA-44`) 32-byte master seed encoded as 64 lowercase hex chars.
   * Never leaves the browser — all events and display profiles are signed locally.
   */
  masterSeedHex: string | null;
  /** Cached self-signed display name (null means using concise `User(<8-hex>)` default). */
  displayName: string | null;
  /** Monotonic revision counter for self-signed `SignedDisplayProfile` (`1..=1_000_000`). */
  displayProfileRev: number;
}

export interface MeshPoolState {
  nodes: MeshNodeRecord[];
  lastDiscoveryAt: number;
}

export const STORAGE_KEYS = {
  SETTINGS: 'bsb_mesh_settings_v2',
  MESH_POOL: 'bsb_mesh_pool_v2',
  LOCAL_STATS: 'bsb_mesh_local_stats_v1',
  VOTE_REVS: 'bsb_mesh_vote_revs_v1',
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
    locale: 'zh-CN',
    activeNetwork: MAINNET_PROFILE,
    customNetworks: [],
    customNodes: [],
    pinnedNodeUrl: null,
    enabledSites: {
      Bilibili: true,
      YouTube: true,
    },
    categoryBehaviors: { ...DEFAULT_CATEGORY_BEHAVIORS },
    showProgressBarSegments: true,
    showFullVideoLabels: true,
    showPlayerButtons: true,
    noticeDurationMs: 5_000,
    trackSkipViews: true,
    keybinds: { ...DEFAULT_KEYBINDS },
    masterSeedHex: null,
    displayName: null,
    displayProfileRev: 0,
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
  raw: Partial<ExtensionSettings> | undefined,
): ExtensionSettings {
  const defaults = createDefaultSettings();
  if (!raw) {
    return defaults;
  }
  return {
    ...defaults,
    ...raw,
    activeNetwork: raw.activeNetwork?.networkId ? raw.activeNetwork : defaults.activeNetwork,
    customNetworks: Array.isArray(raw.customNetworks) ? raw.customNetworks : defaults.customNetworks,
    customNodes: Array.isArray(raw.customNodes) ? raw.customNodes : defaults.customNodes,
    enabledSites: {
      ...defaults.enabledSites,
      ...(raw.enabledSites ?? {}),
    },
    categoryBehaviors: {
      ...defaults.categoryBehaviors,
      ...(raw.categoryBehaviors ?? {}),
    },
    keybinds: {
      ...defaults.keybinds,
      ...(raw.keybinds ?? {}),
    },
    displayProfileRev:
      typeof raw.displayProfileRev === 'number' && raw.displayProfileRev >= 0
        ? Math.trunc(raw.displayProfileRev)
        : 0,
  };
}
