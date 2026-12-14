import {
  buildCanonicalSkipSegmentsPath,
  filterSegmentsByCid,
  videoIdHashPrefix,
  type SkipSegmentsQueryParams,
} from '../core/hash';
import type {
  ActionType,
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

export interface SubmitSegmentItem {
  segment: [number, number];
  category: SegmentCategory;
  actionType: ActionType;
  description?: string;
}

export interface SubmitSegmentsRequest {
  videoID: string;
  userID: string;
  service: ServiceName;
  cid?: string;
  videoDuration: number;
  segments: SubmitSegmentItem[];
  userAgent?: string;
}

export interface VoteSegmentRequest {
  UUID: string;
  userID: string;
  /** 1 = upvote, 0 = downvote, 20 = undo vote. Omit when changing category. */
  type?: 0 | 1 | 20;
  /** New category when voting to recategorize a segment. */
  category?: SegmentCategory;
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

async function fetchJson<T>(url: string, options: FetchOptions = {}): Promise<{ data: T; rttMs: number }> {
  const { response, rttMs } = await fetchWithTimeout(
    url,
    { method: 'GET', headers: { Accept: 'application/json' } },
    options,
  );
  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`HTTP ${response.status} from ${url}${errText ? `: ${errText.slice(0, 140)}` : ''}`);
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
    throw new Error(`HTTP ${response.status} from ${baseUrl}${path}${errText ? `: ${errText.slice(0, 140)}` : ''}`);
  }
  const payload = (await response.json()) as HashedVideoResult[];
  const match = payload.find((entry) => entry.videoID === videoId);
  const segments = filterSegmentsByCid(match?.segments ?? [], cid, usesCid);
  return { segments, rttMs };
}

/**
 * Fetches moderator-locked categories for a video via hash-prefix lookup.
 */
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
  if (response.status === 404) {
    return [];
  }
  if (!response.ok) {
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

/**
 * Submits one or more segments via `POST /api/skipSegments` to a writable bridge node.
 * Bridge nodes mine PoW synchronously, so timeout defaults to 30 seconds.
 */
export async function submitSkipSegments(
  baseUrl: string,
  req: SubmitSegmentsRequest,
  options?: FetchOptions,
): Promise<{ created: SkipSegment[]; rttMs: number }> {
  const body: Record<string, unknown> = {
    videoID: req.videoID,
    userID: req.userID,
    service: req.service,
    videoDuration: req.videoDuration,
    segments: req.segments,
    userAgent: req.userAgent ?? 'bsb-mesh-extension/0.2.0',
  };
  if (req.cid) {
    body.cid = req.cid;
  }

  const { response, rttMs } = await fetchWithTimeout(
    `${baseUrl}/api/skipSegments`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    },
    { timeoutMs: 30_000, ...options },
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => `HTTP ${response.status}`);
    throw new Error(errText || `HTTP ${response.status}`);
  }
  const created = (await response.json()) as SkipSegment[];
  return { created, rttMs };
}

/**
 * Casts an upvote (`1`), downvote (`0`), undo (`20`), or recategorization vote.
 */
export async function voteOnSegment(
  baseUrl: string,
  req: VoteSegmentRequest,
  options?: FetchOptions,
): Promise<{ rttMs: number }> {
  const body: Record<string, unknown> = {
    UUID: req.UUID,
    userID: req.userID,
  };
  if (req.category) {
    body.category = req.category;
  } else if (req.type !== undefined) {
    body.type = req.type;
  }

  const { response, rttMs } = await fetchWithTimeout(
    `${baseUrl}/api/voteOnSponsorTime`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    { timeoutMs: 20_000, ...options },
  );
  if (!response.ok) {
    const errText = await response.text().catch(() => `HTTP ${response.status}`);
    throw new Error(errText || `HTTP ${response.status}`);
  }
  return { rttMs };
}

/**
 * Anonymously reports that a segment was skipped (`POST /api/viewedVideoSponsorTime`).
 */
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

export async function fetchUserInfo(
  baseUrl: string,
  userId: string,
  options?: FetchOptions,
): Promise<UserInfoResponse> {
  const search = new URLSearchParams({ userID: userId });
  const { data } = await fetchJson<UserInfoResponse>(
    `${baseUrl}/api/userInfo?${search.toString()}`,
    options,
  );
  return data;
}

export async function setRemoteUsername(
  baseUrl: string,
  userId: string,
  username: string,
  options?: FetchOptions,
): Promise<void> {
  const search = new URLSearchParams({ userID: userId, username });
  const { response } = await fetchWithTimeout(
    `${baseUrl}/api/setUsername?${search.toString()}`,
    { method: 'POST' },
    { timeoutMs: 10_000, ...options },
  );
  if (!response.ok) {
    const errText = await response.text().catch(() => `HTTP ${response.status}`);
    throw new Error(errText || `HTTP ${response.status}`);
  }
}
