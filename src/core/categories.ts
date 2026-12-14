import type {
  ActionType,
  BuiltinCategory,
  CategoryBehavior,
  DraftSegment,
  SegmentCategory,
  ServiceName,
  SkipSegment,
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

export function getCategoryColor(
  category: SegmentCategory,
  customColors?: Readonly<Partial<Record<SegmentCategory, string>>>,
): string {
  const custom = customColors?.[category];
  if (custom && /^#[0-9a-fA-F]{6}$/.test(custom)) {
    return custom;
  }
  return META_BY_ID.get(category)?.color ?? '#38bdf8';
}

export function getCategoryMeta(category: SegmentCategory): CategoryMeta | undefined {
  return META_BY_ID.get(category);
}

/**
 * Returns only the behavior choices that actually apply to a given category
 * (e.g. full-video labels & chapters cannot be auto-skipped or muted; highlights cannot be muted).
 */
export function getAllowedBehaviorsForCategory(
  category: SegmentCategory,
): readonly CategoryBehavior[] {
  const meta = META_BY_ID.get(category);
  if (!meta) {
    return ['auto_skip', 'manual_skip', 'mute', 'show_only', 'ignore'];
  }
  if (meta.group === 'full_label' || meta.group === 'chapter') {
    return ['show_only', 'ignore'];
  }
  if (meta.group === 'highlight') {
    return ['auto_skip', 'manual_skip', 'show_only', 'ignore'];
  }
  if (category === 'jumpscare') {
    return ['mute', 'show_only', 'ignore'];
  }
  if (category === 'padding' || category === 'music_offtopic') {
    return ['auto_skip', 'manual_skip', 'show_only', 'ignore'];
  }
  return ['auto_skip', 'manual_skip', 'mute', 'show_only', 'ignore'];
}

export interface SegmentOverlapMatch {
  source: 'community' | 'draft';
  category: SegmentCategory;
  actionType: ActionType;
  start: number;
  end: number;
  overlapRatio: number;
}

/**
 * Detects substantial overlap between a candidate submission and existing community segments
 * or locally queued drafts so contributors notice potential duplicates before submitting.
 */
export function findOverlappingSegments(
  candidate: { start: number; end: number; category: SegmentCategory; actionType: ActionType },
  existingSegments: readonly SkipSegment[],
  existingDrafts: readonly DraftSegment[] = [],
): SegmentOverlapMatch[] {
  const matches: SegmentOverlapMatch[] = [];
  const checkItem = (
    source: 'community' | 'draft',
    item: { start: number; end: number; category: SegmentCategory; actionType: ActionType },
  ) => {
    if (candidate.actionType === 'full') {
      if (item.actionType === 'full' && item.category === candidate.category) {
        matches.push({ source, ...item, overlapRatio: 1 });
      }
      return;
    }
    if (candidate.actionType === 'poi') {
      if (item.actionType === 'poi' && Math.abs(item.start - candidate.start) <= 2.0) {
        matches.push({ source, ...item, overlapRatio: 1 });
      }
      return;
    }
    if (item.actionType === 'full' || item.actionType === 'poi' || item.actionType === 'chapter') {
      return;
    }
    if (candidate.actionType === 'chapter') {
      return;
    }
    const overlap = Math.min(candidate.end, item.end) - Math.max(candidate.start, item.start);
    if (overlap <= 0) return;
    const minLen = Math.max(
      0.2,
      Math.min(candidate.end - candidate.start, item.end - item.start),
    );
    const ratio = overlap / minLen;
    if (ratio >= 0.4 || overlap >= 1.5) {
      matches.push({ source, ...item, overlapRatio: Math.min(1, ratio) });
    }
  };

  for (const seg of existingSegments) {
    checkItem('community', {
      start: seg.segment[0],
      end: seg.segment[1],
      category: seg.category,
      actionType: seg.actionType,
    });
  }
  for (const draft of existingDrafts) {
    checkItem('draft', {
      start: draft.start,
      end: draft.end,
      category: draft.category,
      actionType: draft.actionType,
    });
  }

  return matches.sort((a, b) => b.overlapRatio - a.overlapRatio);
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
