import type { ActionType, SegmentCategory, ServiceName } from './types';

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
  cid?: string;
}

/**
 * Builds a canonicalized query string with sorted parameters so identical
 * requests maximize Cloudflare edge cache hit ratios on bsb-mesh nodes.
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
  if (params.cid) {
    search.set('cid', params.cid);
  }

  return `/api/skipSegments/${encodeURIComponent(prefix.toLowerCase())}?${search.toString()}`;
}
