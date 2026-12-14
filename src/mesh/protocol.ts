import type { SignedDisplayProfileV1, SignedEventV2 } from '../core/crypto';
import {
  buildCanonicalSkipSegmentsPath,
  filterSegmentsByCid,
  videoIdHashPrefix,
  type SkipSegmentsQueryParams,
} from '../core/hash';
import type {
  FedNetworkSnapshot,
  HashedVideoResult,
  LockCategoryItem,
  NodeCapabilities,
  SegmentCategory,
  ServiceName,
  SkipSegment,
  UserInfoResponse,
} from '../core/types';

export interface FetchOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface FedIngestResult {
  accepted: number;
  duplicates: number;
  rejected: number;
  errors: string[];
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  options: FetchOptions = {},
): Promise<{ response: Response; rttMs: number }> {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 8_000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = performance.now();

  const onExternalAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    const rttMs = performance.now() - start;
    return { response, rttMs };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}

async function fetchJson<T>(
  url: string,
  options: FetchOptions = {},
): Promise<{ data: T; rttMs: number }> {
  const { response, rttMs } = await fetchWithTimeout(
    url,
    { method: 'GET', headers: { Accept: 'application/json' } },
    options,
  );
  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `HTTP ${response.status} from ${url}${errText ? `: ${errText.slice(0, 140)}` : ''}`,
    );
  }
  const data = (await response.json()) as T;
  return { data, rttMs };
}

export async function fetchNodeCapabilities(
  baseUrl: string,
  options?: FetchOptions,
): Promise<{ data: NodeCapabilities; rttMs: number }> {
  return fetchJson<NodeCapabilities>(`${baseUrl}/api/capabilities`, options);
}

export async function fetchFedNetwork(
  baseUrl: string,
  options?: FetchOptions,
): Promise<{ data: FedNetworkSnapshot; rttMs: number }> {
  return fetchJson<FedNetworkSnapshot>(`${baseUrl}/fed/v1/network`, options);
}

/**
 * Fetches skip segments using privacy-preserving 4-hex hash-prefix lookup,
 * matches the exact `videoID`, and filters locally by `cid` when applicable.
 */
export async function fetchSkipSegmentsByHash(
  baseUrl: string,
  videoId: string,
  params: SkipSegmentsQueryParams,
  cid: string | undefined,
  usesCid: boolean,
  options?: FetchOptions,
): Promise<{ segments: SkipSegment[]; rttMs: number }> {
  const { prefix } = await videoIdHashPrefix(videoId);
  const path = buildCanonicalSkipSegmentsPath(prefix, params);
  const { response, rttMs } = await fetchWithTimeout(
    `${baseUrl}${path}`,
    { method: 'GET', headers: { Accept: 'application/json' } },
    options,
  );
  if (response.status === 404) {
    return { segments: [], rttMs };
  }
  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `HTTP ${response.status} from ${baseUrl}${path}${errText ? `: ${errText.slice(0, 140)}` : ''}`,
    );
  }
  const payload = (await response.json()) as HashedVideoResult[];
  const match = payload.find((entry) => entry.videoID === videoId);
  const segments = filterSegmentsByCid(match?.segments ?? [], cid, usesCid);
  return { segments, rttMs };
}

/** Fetches moderator-locked categories for a video via hash-prefix lookup. */
export async function fetchLockCategoriesByHash(
  baseUrl: string,
  videoId: string,
  service: ServiceName,
  options?: FetchOptions,
): Promise<SegmentCategory[]> {
  const { prefix } = await videoIdHashPrefix(videoId);
  const search = new URLSearchParams({ service });
  const { response } = await fetchWithTimeout(
    `${baseUrl}/api/lockCategories/${encodeURIComponent(prefix)}?${search.toString()}`,
    { method: 'GET', headers: { Accept: 'application/json' } },
    options,
  );
  if (response.status === 404 || !response.ok) {
    return [];
  }
  const items = (await response.json()) as LockCategoryItem[];
  const locked = new Set<SegmentCategory>();
  for (const item of items) {
    if (item.videoID && item.videoID !== videoId) {
      continue;
    }
    for (const cat of item.categories ?? []) {
      locked.add(cat);
    }
  }
  return [...locked];
}

export interface LockReasonApiItem {
  category: SegmentCategory;
  locked: number;
  reason: string;
  userID?: string;
  userName?: string;
}

/**
 * Fetches human-readable moderator lock reasons via `GET /api/lockReason`.
 * Only called when `fetchLockCategoriesByHash` already reported locked categories,
 * preserving privacy-first hash-prefix lookups for all normal videos.
 */
export async function fetchLockReasons(
  baseUrl: string,
  videoId: string,
  service: ServiceName,
  categories: readonly SegmentCategory[],
  options?: FetchOptions,
): Promise<Partial<Record<SegmentCategory, string>>> {
  if (categories.length === 0) return {};
  const search = new URLSearchParams({
    videoID: videoId,
    service,
    categories: JSON.stringify(categories),
  });
  const { response } = await fetchWithTimeout(
    `${baseUrl}/api/lockReason?${search.toString()}`,
    { method: 'GET', headers: { Accept: 'application/json' } },
    options,
  );
  if (!response.ok) return {};
  const items = (await response.json()) as LockReasonApiItem[];
  const map: Partial<Record<SegmentCategory, string>> = {};
  for (const item of items) {
    if (!item || !item.category) continue;
    const reason = (item.reason ?? '').trim();
    if (reason) {
      map[item.category] = item.userName ? `${reason} (${item.userName})` : reason;
    }
  }
  return map;
}

/**
 * Broadcasts locally signed post-quantum `SignedEvent`s (`v = 2`, `origin = "native"`)
 * directly to `POST /fed/v1/events`. Works on any healthy node without legacy bridges.
 */
export async function postFedEvents(
  baseUrl: string,
  events: readonly SignedEventV2[],
  options?: FetchOptions,
): Promise<{ result: FedIngestResult; rttMs: number }> {
  const { response, rttMs } = await fetchWithTimeout(
    `${baseUrl}/fed/v1/events`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ events }),
    },
    { timeoutMs: 12_000, ...options },
  );

  const text = await response.text().catch(() => '');
  let parsed: FedIngestResult | null = null;
  try {
    parsed = JSON.parse(text) as FedIngestResult;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const detail = parsed?.errors?.join('; ') || text || `HTTP ${response.status}`;
    throw new Error(detail);
  }
  if (!parsed) {
    throw new Error('Malformed JSON response from /fed/v1/events');
  }
  return { result: parsed, rttMs };
}

/**
 * Broadcasts a locally self-signed `SignedDisplayProfile` (`v = 1`, `subject_kind = "pubkey"`)
 * directly to `POST /fed/v1/profiles`.
 */
export async function postFedProfiles(
  baseUrl: string,
  profiles: readonly SignedDisplayProfileV1[],
  options?: FetchOptions,
): Promise<{ result: FedIngestResult; rttMs: number }> {
  const { response, rttMs } = await fetchWithTimeout(
    `${baseUrl}/fed/v1/profiles`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ profiles }),
    },
    { timeoutMs: 12_000, ...options },
  );

  const text = await response.text().catch(() => '');
  let parsed: FedIngestResult | null = null;
  try {
    parsed = JSON.parse(text) as FedIngestResult;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const detail = parsed?.errors?.join('; ') || text || `HTTP ${response.status}`;
    throw new Error(detail);
  }
  if (!parsed) {
    throw new Error('Malformed JSON response from /fed/v1/profiles');
  }
  return { result: parsed, rttMs };
}

/** Anonymously reports that a segment was skipped (`POST /api/viewedVideoSponsorTime`). */
export async function reportViewedSegment(
  baseUrl: string,
  uuid: string,
  options?: FetchOptions,
): Promise<void> {
  const search = new URLSearchParams({ UUID: uuid });
  await fetchWithTimeout(
    `${baseUrl}/api/viewedVideoSponsorTime?${search.toString()}`,
    { method: 'POST' },
    { timeoutMs: 5_000, ...options },
  );
}

/** Queries public contribution statistics using the public 64-hex `key_id` (zero secrets sent). */
export async function fetchUserInfoByKeyId(
  baseUrl: string,
  keyId: string,
  options?: FetchOptions,
): Promise<UserInfoResponse> {
  const search = new URLSearchParams({ publicUserID: keyId });
  const { data } = await fetchJson<UserInfoResponse>(
    `${baseUrl}/api/userInfo?${search.toString()}`,
    options,
  );
  return data;
}

/**
 * Looks up the latest on-chain `SignedDisplayProfile` revision for a native `key_id`
 * so imported identities can safely bump `rev` without colliding with prior updates.
 */
export async function fetchRemoteProfileState(
  baseUrl: string,
  keyId: string,
  options?: FetchOptions,
): Promise<{ displayName: string | null; maxRev: number }> {
  let sinceSeq = 0;
  let maxRev = 0;
  let displayName: string | null = null;

  for (let page = 0; page < 5; page += 1) {
    const { data } = await fetchJson<{
      profiles?: Array<{
        subject_kind?: string;
        subject_id?: string;
        display_name?: string;
        rev?: number;
      }>;
      last_seq?: number;
      has_more?: boolean;
    }>(`${baseUrl}/fed/v1/profiles?since_seq=${sinceSeq}&limit=500`, options);

    for (const p of data.profiles ?? []) {
      if (p.subject_kind === 'pubkey' && p.subject_id === keyId && typeof p.rev === 'number') {
        if (p.rev > maxRev) {
          maxRev = p.rev;
          displayName = p.display_name ?? null;
        }
      }
    }
    if (!data.has_more || !data.last_seq || data.last_seq <= sinceSeq) {
      break;
    }
    sinceSeq = data.last_seq;
  }

  return { displayName, maxRev };
}
