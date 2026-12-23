import type { ServiceName, SkipSegment } from './types';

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
 * `GET /mesh/v1/segments/{service}/{prefix}`.
 */
export async function videoIdHashPrefix(
  videoId: string,
  prefixLength: number = DEFAULT_HASH_PREFIX_LENGTH,
): Promise<{ hash: string; prefix: string }> {
  const clamped = Math.min(32, Math.max(4, Math.trunc(prefixLength)));
  const hash = await sha256Hex(videoId);
  return { hash, prefix: hash.slice(0, clamped) };
}

/**
 * How many characters of a video's hash a lookup sends. Four make 65,536 groups, which is enough
 * for Bilibili. YouTube holds so many videos that a group of four is hundreds of videos large, so
 * five are used there, as the YouTube clients of SponsorBlock do.
 */
export function hashPrefixLengthFor(service: ServiceName): number {
  return service === 'YouTube' ? 5 : DEFAULT_HASH_PREFIX_LENGTH;
}

/**
 * Path of `GET /mesh/v1/segments/{service}/{prefix}`.
 *
 * It carries no query: the node then answers with every category and action type, and the
 * extension keeps what the user wants. That way everybody asks with the same address, which the
 * edge cache in front of a node answers, and the address says nothing about a user's settings.
 * `cid` is not part of it either: the answer names the part of each segment, see
 * `filterSegmentsByCid`. (Only a lookup that must not come from a cache adds a number: `fresh` in
 * `mesh/protocol.ts`.)
 */
export function meshSegmentsPath(service: ServiceName, prefix: string): string {
  return `/mesh/v1/segments/${encodeURIComponent(service)}/${encodeURIComponent(prefix.toLowerCase())}`;
}

/**
 * Path of the lookup for covers in lists: only the labels for whole videos of a group. This one
 * does carry a query, the same for everybody; a node answers it from memory for the many groups
 * that have no such label (`core/cover-labels.ts`).
 */
export function meshWholeLabelsPath(service: ServiceName, prefix: string): string {
  return `${meshSegmentsPath(service, prefix)}?actionType=full`;
}

/** Path of `GET /mesh/v1/locks/{service}/{prefix}`. */
export function meshLocksPath(service: ServiceName, prefix: string): string {
  return `/mesh/v1/locks/${encodeURIComponent(service)}/${encodeURIComponent(prefix.toLowerCase())}`;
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
