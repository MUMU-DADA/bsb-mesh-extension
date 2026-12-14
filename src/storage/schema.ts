import { MAINNET_PROFILE, type NetworkProfile } from '../core/networks';
import type {
  BuiltinCategory,
  CategoryBehavior,
  MeshNodeRecord,
  SegmentCategory,
} from '../core/types';

export type LocaleCode = 'zh-CN' | 'en';

export interface ExtensionSettings {
  enabled: boolean;
  locale: LocaleCode;
  activeNetwork: NetworkProfile;
  pinnedNodeUrl: string | null;
  categoryBehaviors: Partial<Record<SegmentCategory, CategoryBehavior>>;
  /** Local anonymous SponsorBlock/BSB userID (generated lazily on first write/setup). */
  userId: string | null;
}

export interface MeshPoolState {
  nodes: MeshNodeRecord[];
  lastDiscoveryAt: number;
}

export const STORAGE_KEYS = {
  SETTINGS: 'bsb_mesh_settings_v1',
  MESH_POOL: 'bsb_mesh_pool_v1',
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
    pinnedNodeUrl: null,
    categoryBehaviors: { ...DEFAULT_CATEGORY_BEHAVIORS },
    userId: null,
  };
}
