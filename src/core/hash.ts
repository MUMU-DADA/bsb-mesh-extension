import type { ActionType, SegmentCategory, ServiceName, SkipSegment } from './types';

export const DEFAULT_HASH_PREFIX_LENGTH = 4;

/**
 * Computes lowercase hex SHA-256 digest using standard Web Crypto API
 * (available in MV3 Service Workers, content scripts, Firefox, and Node 20+).
 */
export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const view = new Uint8Array(digest);
  let hex = '';
  for (const byte of view) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Returns the privacy-preserving hash prefix of a video ID for
 * `GET /api/skipSegments/{prefix}`.
 */
export async function videoIdHashPrefix(
  videoId: string,
  prefixLength: number = DEFAULT_HASH_PREFIX_LENGTH,
): Promise<{ hash: string; prefix: string }> {
  const clamped = Math.min(32, Math.max(4, Math.trunc(prefixLength)));
  const hash = await sha256Hex(videoId);
  return { hash, prefix: hash.slice(0, clamped) };
}

export interface SkipSegmentsQueryParams {
  service: ServiceName;
  categories: readonly SegmentCategory[];
  actionTypes: readonly ActionType[];
}

/**
 * Builds a canonicalized query string with sorted parameters so identical
 * requests maximize Cloudflare edge cache hit ratios on bsb-mesh nodes.
 *
 * Note: `cid` is intentionally omitted from hash-prefix URLs because bsb-mesh
 * returns per-segment `cid` metadata inside the cached prefix response, and
 * the client filters locally via `filterSegmentsByCid`.
 */
export function buildCanonicalSkipSegmentsPath(
  prefix: string,
  params: SkipSegmentsQueryParams,
): string {
  const search = new URLSearchParams();
  const sortedCategories = [...new Set(params.categories)].sort();
  const sortedActions = [...new Set(params.actionTypes)].sort();

  for (const cat of sortedCategories) {
    search.append('category', cat);
  }
  for (const action of sortedActions) {
    search.append('actionType', action);
  }
  search.set('service', params.service);

  return `/api/skipSegments/${encodeURIComponent(prefix.toLowerCase())}?${search.toString()}`;
}

/**
 * Filters segments for multi-part sites (`usesCid=true`, such as Bilibili).
 * Segments with an empty `cid` (legacy single-part or full-video labels) are kept.
 */
export function filterSegmentsByCid(
  segments: readonly SkipSegment[],
  cid: string | undefined,
  usesCid: boolean,
): SkipSegment[] {
  if (!usesCid || !cid) {
    return [...segments];
  }
  return segments.filter((seg) => !seg.cid || seg.cid === cid || seg.actionType === 'full');
}

/**
 * Generates a high-entropy 36-character anonymous userID compatible with
 * SponsorBlock / BilibiliSponsorBlock / bsb-mesh (`8..=256` characters).
 */
export function generateUserId(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(36);
  crypto.getRandomValues(bytes);
  let id = '';
  for (const b of bytes) {
    id += alphabet[b % alphabet.length];
  }
  return id;
}
