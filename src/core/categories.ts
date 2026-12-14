import type {
  ActionType,
  BuiltinCategory,
  CategoryBehavior,
  DraftSegment,
  SegmentCategory,
  ServiceName,
} from './types';

export interface CategoryMeta {
  id: BuiltinCategory;
  color: string;
  defaultBehavior: CategoryBehavior;
  /** Sites that support this category natively ('*' means all standard sites). */
  sites: readonly ('*' | 'Bilibili' | 'YouTube')[];
  group: 'skip' | 'highlight' | 'chapter' | 'full_label';
}

/**
 * Color palette and metadata inspired by familiar SponsorBlock / BilibiliSponsorBlock
 * visual conventions while remaining cleanly defined for bsb-mesh multi-site rules.
 */
export const CATEGORY_METAS: readonly CategoryMeta[] = [
  { id: 'sponsor', color: '#00d400', defaultBehavior: 'auto_skip', sites: ['*'], group: 'skip' },
  { id: 'selfpromo', color: '#ffff00', defaultBehavior: 'manual_skip', sites: ['*'], group: 'skip' },
  { id: 'exclusive_access', color: '#008a5c', defaultBehavior: 'show_only', sites: ['*'], group: 'full_label' },
  { id: 'interaction', color: '#cc00ff', defaultBehavior: 'manual_skip', sites: ['*'], group: 'skip' },
  { id: 'poi_highlight', color: '#ff1684', defaultBehavior: 'show_only', sites: ['*'], group: 'highlight' },
  { id: 'intro', color: '#00ffff', defaultBehavior: 'manual_skip', sites: ['*'], group: 'skip' },
  { id: 'outro', color: '#0202ed', defaultBehavior: 'manual_skip', sites: ['*'], group: 'skip' },
  { id: 'preview', color: '#008fd6', defaultBehavior: 'show_only', sites: ['*'], group: 'skip' },
  { id: 'hook', color: '#395699', defaultBehavior: 'show_only', sites: ['YouTube'], group: 'skip' },
  { id: 'filler', color: '#7300ff', defaultBehavior: 'show_only', sites: ['*'], group: 'skip' },
  { id: 'padding', color: '#222222', defaultBehavior: 'auto_skip', sites: ['Bilibili'], group: 'skip' },
  { id: 'jumpscare', color: '#e63946', defaultBehavior: 'mute', sites: ['Bilibili'], group: 'skip' },
  { id: 'music_offtopic', color: '#ff9900', defaultBehavior: 'manual_skip', sites: ['*'], group: 'skip' },
  { id: 'chapter', color: '#f59e0b', defaultBehavior: 'show_only', sites: ['*'], group: 'chapter' },
  { id: 'aigc_voiceover', color: '#06b6d4', defaultBehavior: 'show_only', sites: ['Bilibili'], group: 'full_label' },
  { id: 'aigc_script', color: '#8b5cf6', defaultBehavior: 'show_only', sites: ['Bilibili'], group: 'full_label' },
  { id: 'aigc_video', color: '#ec4899', defaultBehavior: 'show_only', sites: ['Bilibili'], group: 'full_label' },
  { id: 'aigc_overall', color: '#f97316', defaultBehavior: 'show_only', sites: ['Bilibili'], group: 'full_label' },
] as const;

const META_BY_ID = new Map<string, CategoryMeta>(CATEGORY_METAS.map((m) => [m.id, m]));

export function getCategoryColor(category: SegmentCategory): string {
  return META_BY_ID.get(category)?.color ?? '#38bdf8';
}

export function getCategoryMeta(category: SegmentCategory): CategoryMeta | undefined {
  return META_BY_ID.get(category);
}

/**
 * Mirrors `SiteSpec::allows_category_action` in `bsb-mesh/src/sites.rs` so client-side
 * submission forms never allow invalid `(service, category, actionType)` pairs.
 */
export function allowsCategoryAction(
  service: ServiceName,
  category: SegmentCategory,
  action: ActionType,
): boolean {
  if (service === 'Bilibili') {
    switch (category) {
      case 'sponsor':
      case 'selfpromo':
        return action === 'skip' || action === 'mute' || action === 'full';
      case 'exclusive_access':
      case 'aigc_voiceover':
      case 'aigc_script':
      case 'aigc_video':
      case 'aigc_overall':
        return action === 'full';
      case 'interaction':
      case 'intro':
      case 'outro':
      case 'preview':
      case 'filler':
        return action === 'skip' || action === 'mute';
      case 'music_offtopic':
      case 'padding':
        return action === 'skip';
      case 'poi_highlight':
        return action === 'poi';
      case 'jumpscare':
        return action === 'mute';
      case 'chapter':
        return action === 'chapter';
      default:
        return false;
    }
  }

  if (service === 'YouTube') {
    switch (category) {
      case 'sponsor':
      case 'selfpromo':
        return action === 'skip' || action === 'mute' || action === 'full';
      case 'exclusive_access':
        return action === 'full';
      case 'interaction':
      case 'intro':
      case 'outro':
      case 'preview':
      case 'hook':
      case 'filler':
        return action === 'skip' || action === 'mute';
      case 'music_offtopic':
        return action === 'skip';
      case 'poi_highlight':
        return action === 'poi';
      case 'chapter':
        return action === 'chapter';
      default:
        return false;
    }
  }

  // Forward-compatible fallback for future sites not yet hardcoded in client.
  if (category === 'poi_highlight') return action === 'poi';
  if (category === 'chapter') return action === 'chapter';
  if (category === 'exclusive_access') return action === 'full';
  return action === 'skip' || action === 'mute' || action === 'full';
}

export function getAllowedCategoriesForAction(
  service: ServiceName,
  action: ActionType,
  siteCategories: readonly SegmentCategory[],
): SegmentCategory[] {
  return siteCategories.filter((cat) => allowsCategoryAction(service, cat, action));
}

export function getAllowedActionsForCategory(
  service: ServiceName,
  category: SegmentCategory,
): ActionType[] {
  const all: ActionType[] = ['skip', 'mute', 'full', 'poi', 'chapter'];
  return all.filter((action) => allowsCategoryAction(service, category, action));
}

export interface DraftValidationResult {
  valid: boolean;
  reason?: string;
}

/**
 * Validates draft segment shape against bsb-mesh server rules before POSTing.
 */
export function validateDraftSegment(
  service: ServiceName,
  draft: DraftSegment,
  videoDuration: number,
): DraftValidationResult {
  if (!allowsCategoryAction(service, draft.category, draft.actionType)) {
    return { valid: false, reason: 'invalid_category_action' };
  }
  if (!Number.isFinite(draft.start) || !Number.isFinite(draft.end) || draft.start < 0 || draft.end < draft.start) {
    return { valid: false, reason: 'invalid_time_range' };
  }
  if (draft.actionType === 'full') {
    if (Math.round(draft.start * 1000) !== 0 || Math.round(draft.end * 1000) !== 0) {
      return { valid: false, reason: 'full_must_be_zero' };
    }
  } else if (draft.actionType === 'poi') {
    if (Math.round(draft.start * 1000) !== Math.round(draft.end * 1000)) {
      return { valid: false, reason: 'poi_must_be_point' };
    }
  } else if (draft.end - draft.start < 0.2) {
    return { valid: false, reason: 'segment_too_short' };
  }
  if (videoDuration > 0 && draft.end > videoDuration + 1) {
    return { valid: false, reason: 'exceeds_duration' };
  }
  if (draft.actionType === 'chapter' && draft.description.trim().length === 0) {
    return { valid: false, reason: 'chapter_needs_title' };
  }
  if (draft.description.length > 256) {
    return { valid: false, reason: 'description_too_long' };
  }
  return { valid: true };
}

export function formatTime(seconds: number, includeMillis = false): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return includeMillis ? '0:00.000' : '0:00';
  }
  const totalMillis = Math.round(seconds * 1000);
  const hours = Math.floor(totalMillis / 3_600_000);
  const mins = Math.floor((totalMillis % 3_600_000) / 60_000);
  const secs = Math.floor((totalMillis % 60_000) / 1000);
  const millis = totalMillis % 1000;

  const base =
    hours > 0
      ? `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      : `${mins}:${String(secs).padStart(2, '0')}`;
  return includeMillis ? `${base}.${String(millis).padStart(3, '0')}` : base;
}

export function parseTimeInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const val = Number(trimmed);
    return Number.isFinite(val) && val >= 0 ? Math.round(val * 1000) / 1000 : null;
  }
  const parts = trimmed.split(':');
  if (parts.length < 2 || parts.length > 3) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) {
    const [m, s] = nums as [number, number];
    return Math.round((m * 60 + s) * 1000) / 1000;
  }
  const [h, m, s] = nums as [number, number, number];
  return Math.round((h * 3600 + m * 60 + s) * 1000) / 1000;
}
