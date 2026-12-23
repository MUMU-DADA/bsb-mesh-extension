import type { AvatarBody } from '../core/avatar';
import { parseRefusal } from './refusal';
import { clientAccept } from '../core/client-mark';
import type { SignedStatementV1 } from '../core/statements';
import type { SignedDisplayProfileV1, SignedEventV2 } from '../core/crypto';
import {
  filterSegmentsByCid,
  hashPrefixLengthFor,
  meshLocksPath,
  meshSegmentsPath,
  meshWholeLabelsPath,
  videoIdHashPrefix,
} from '../core/hash';
import { wholeLabelsOf } from '../core/cover-labels';
import { versionInHeader } from '../core/update';
import type {
  ActionType,
  HashedVideoResult,
  LockCategoryItem,
  MeshNetworkSnapshot,
  MeshNodeListing,
  NodeRootSample,
  SegmentCategory,
  ServiceName,
  SkipSegment,
  UserInfoResponse,
} from '../core/types';

/**
 * Everything the extension asks of a node goes through the interface for clients, `/mesh/v1/*`
 * (bsb-mesh: docs/PROTOCOL.md, section 9). The one exception is `fetchNodeRoots`, which reads a
 * node's fingerprints from `/fed/v1/info` when the user asks to compare the nodes with each other.
 *
 * Every request says who is asking (this extension, its version, browser and system) in its
 * `Accept` header: see `core/client-mark.ts`.
 */

export interface FetchOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface MeshIngestResult {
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
      // Nothing of the user's travels along: no cookies, no page address.
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    });
    const rttMs = performance.now() - start;
    return { response, rttMs };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}

async function failure(response: Response, url: string): Promise<Error> {
  const errText = await response.text().catch(() => '');
  return new Error(
    `HTTP ${response.status} from ${url}${errText ? `: ${errText.slice(0, 140)}` : ''}`,
  );
}

async function fetchJson<T>(
  url: string,
  options: FetchOptions = {},
): Promise<{ data: T; rttMs: number }> {
  const { response, rttMs } = await fetchWithTimeout(
    url,
    { method: 'GET', headers: { Accept: clientAccept() } },
    options,
  );
  if (!response.ok) {
    throw await failure(response, url);
  }
  const data = (await response.json()) as T;
  return { data, rttMs };
}

/**
 * The newest published version, from one of the project's own addresses (`UPDATE_SOURCES`). It is no
 * node, so the request says nothing of who is asking: it is the same for everybody.
 */
export async function fetchNewestVersion(url: string, options?: FetchOptions): Promise<string> {
  const { response } = await fetchWithTimeout(url, { method: 'GET', cache: 'no-store' }, options);
  if (!response.ok) {
    throw await failure(response, url);
  }
  const version = versionInHeader(await response.text());
  if (!version) {
    throw new Error(`No version at ${url}`);
  }
  return version;
}

/**
 * The addresses clients can use, as one node sees them (`GET /mesh/v1/nodes`). The answer is the
 * same for everybody and is served by the edge cache, so asking costs a node next to nothing.
 */
export async function fetchNodeListing(
  baseUrl: string,
  options?: FetchOptions,
): Promise<{ data: MeshNodeListing; rttMs: number }> {
  const res = await fetchJson<MeshNodeListing>(`${baseUrl}/mesh/v1/nodes`, options);
  if (!res.data || !Array.isArray(res.data.nodes)) {
    throw new Error(`Malformed node list from ${baseUrl}`);
  }
  return res;
}

/**
 * What a node says about itself (`GET /mesh/v1/network`): its network, whether it is ready, and how
 * much proof of work it wants right now. A node answers this itself every time (it is not cached),
 * so it is only asked before a write and when the user looks at the node list.
 */
export async function fetchMeshNetwork(
  baseUrl: string,
  options?: FetchOptions,
): Promise<{ data: MeshNetworkSnapshot; rttMs: number }> {
  return fetchJson<MeshNetworkSnapshot>(`${baseUrl}/mesh/v1/network`, options);
}

/**
 * The browser and the edge cache in front of a node keep the answer to a lookup: for up to 75
 * seconds, or longer if the cache is told so. Who has just submitted a segment, or asks to load
 * again, would see the answer from before. An address nobody has used yet gets past both (a node
 * does not look at the number).
 */
const pastCaches = (url: string) => `${url}${url.includes('?') ? '&' : '?'}now=${Date.now()}`;

/** `fresh`: no answer that anybody kept. */
export type LookupOptions = FetchOptions & { fresh?: boolean };

export interface SegmentFilter {
  categories: readonly SegmentCategory[];
  actionTypes: readonly ActionType[];
}

/**
 * Fetches the segments of a video by the first characters of the hash of its ID
 * (`GET /mesh/v1/segments/{service}/{prefix}`), finds the video in the answer, and keeps the
 * categories, action types and (on sites with parts) the part that are wanted. The node learns
 * neither the video nor those choices.
 */
export async function fetchSegmentsByHash(
  baseUrl: string,
  service: ServiceName,
  videoId: string,
  filter: SegmentFilter,
  cid: string | undefined,
  usesCid: boolean,
  options?: LookupOptions,
): Promise<{ segments: SkipSegment[]; rttMs: number }> {
  const { prefix } = await videoIdHashPrefix(videoId, hashPrefixLengthFor(service));
  const path = `${baseUrl}${meshSegmentsPath(service, prefix)}`;
  const url = options?.fresh ? pastCaches(path) : path;
  const { response, rttMs } = await fetchWithTimeout(
    url,
    { method: 'GET', headers: { Accept: clientAccept() } },
    options,
  );
  if (response.status === 404) {
    return { segments: [], rttMs };
  }
  if (!response.ok) {
    throw await failure(response, url);
  }
  const payload = (await response.json()) as HashedVideoResult[];
  const match = Array.isArray(payload) ? payload.find((entry) => entry.videoID === videoId) : null;
  const wanted = (match?.segments ?? []).filter(
    (seg) =>
      (filter.categories.length === 0 || filter.categories.includes(seg.category)) &&
      (filter.actionTypes.length === 0 || filter.actionTypes.includes(seg.actionType)),
  );
  return { segments: filterSegmentsByCid(wanted, cid, usesCid), rttMs };
}

/**
 * The labels for whole videos in one group of videos (`prefix`: the first characters of the hash
 * of a video's ID), for the covers in lists. See `core/cover-labels.ts`.
 */
export async function fetchWholeLabelsByPrefix(
  baseUrl: string,
  service: ServiceName,
  prefix: string,
  options?: LookupOptions,
): Promise<{ labels: Record<string, SegmentCategory[]>; rttMs: number }> {
  const path = `${baseUrl}${meshWholeLabelsPath(service, prefix)}`;
  const url = options?.fresh ? pastCaches(path) : path;
  const { response, rttMs } = await fetchWithTimeout(
    url,
    { method: 'GET', headers: { Accept: clientAccept() } },
    options,
  );
  if (response.status === 404) {
    return { labels: {}, rttMs };
  }
  if (!response.ok) {
    throw await failure(response, url);
  }
  return { labels: wholeLabelsOf(await response.json()), rttMs };
}

/** Fetches moderator-locked categories for a video via hash-prefix lookup. */
export async function fetchLockCategoriesByHash(
  baseUrl: string,
  videoId: string,
  service: ServiceName,
  options?: FetchOptions,
): Promise<SegmentCategory[]> {
  const { prefix } = await videoIdHashPrefix(videoId, hashPrefixLengthFor(service));
  const { response } = await fetchWithTimeout(
    `${baseUrl}${meshLocksPath(service, prefix)}`,
    { method: 'GET', headers: { Accept: clientAccept() } },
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
 * Fetches the moderators' reasons for the locked categories of a video
 * (`GET /mesh/v1/lock-reasons/{service}/{video_id}`).
 *
 * This is the one read that names the video itself instead of a hash prefix. It is therefore not
 * part of loading a page: the background worker only calls it for `FETCH_LOCK_REASONS`, which the
 * pages send when the user opens the panel on a video with locked categories.
 */
export async function fetchLockReasons(
  baseUrl: string,
  videoId: string,
  service: ServiceName,
  categories: readonly SegmentCategory[],
  options?: FetchOptions,
): Promise<Partial<Record<SegmentCategory, string>>> {
  if (categories.length === 0) return {};
  const url = `${baseUrl}/mesh/v1/lock-reasons/${encodeURIComponent(service)}/${encodeURIComponent(videoId)}`;
  const { response } = await fetchWithTimeout(
    url,
    { method: 'GET', headers: { Accept: clientAccept() } },
    options,
  );
  if (response.status === 404) return {};
  if (!response.ok) {
    throw await failure(response, url);
  }
  const items = (await response.json()) as LockReasonApiItem[];
  const map: Partial<Record<SegmentCategory, string>> = {};
  for (const item of items) {
    if (!item || !item.category || !categories.includes(item.category)) continue;
    const reason = (item.reason ?? '').trim();
    if (reason) {
      map[item.category] = item.userName ? `${reason} (${item.userName})` : reason;
    }
  }
  return map;
}

async function postSigned(
  url: string,
  body: unknown,
  options?: FetchOptions,
): Promise<{ result: MeshIngestResult; rttMs: number }> {
  const { response, rttMs } = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: clientAccept(),
      },
      body: JSON.stringify(body),
    },
    { timeoutMs: 12_000, ...options },
  );

  const text = await response.text().catch(() => '');
  let parsed: MeshIngestResult | null = null;
  try {
    parsed = JSON.parse(text) as MeshIngestResult;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    // (`NodeRefusal` keeps what the node said about why and for how long: `mesh/refusal.ts`.)
    throw parseRefusal(response.status, response.headers.get('Retry-After'), text);
  }
  if (!parsed) {
    throw new Error(`Malformed JSON response from ${url}`);
  }
  return { result: parsed, rttMs };
}

/**
 * Hands locally signed `SignedEvent`s (`v = 2`, `origin = "native"`: submissions and votes) to a
 * node: `POST /mesh/v1/events`. Any node of the network takes them and passes them on.
 */
export function postMeshEvents(
  baseUrl: string,
  events: readonly SignedEventV2[],
  options?: FetchOptions,
): Promise<{ result: MeshIngestResult; rttMs: number }> {
  return postSigned(`${baseUrl}/mesh/v1/events`, { events }, options);
}

/** Hands a locally signed display name (`SignedDisplayProfile`) to a node: `POST /mesh/v1/profiles`. */
export function postMeshProfiles(
  baseUrl: string,
  profiles: readonly SignedDisplayProfileV1[],
  options?: FetchOptions,
): Promise<{ result: MeshIngestResult; rttMs: number }> {
  return postSigned(`${baseUrl}/mesh/v1/profiles`, { profiles }, options);
}

/**
 * What the anchor nodes announce at the moment (`GET /mesh/v1/announcements`). The same for
 * everybody and served by the edge cache. The answer is not checked here: `parseAnnouncements`
 * (`core/announcements.ts`) decides what of it may be shown.
 */
export function fetchAnnouncements(
  baseUrl: string,
  options?: FetchOptions,
): Promise<{ data: unknown; rttMs: number }> {
  return fetchJson<unknown>(`${baseUrl}/mesh/v1/announcements`, options);
}

/**
 * Hands a locally signed statement (introduction, picture, switching the key off) to a node:
 * `POST /mesh/v1/statements`.
 */
export function postMeshStatements(
  baseUrl: string,
  statements: readonly SignedStatementV1[],
  options?: FetchOptions,
): Promise<{ result: MeshIngestResult; rttMs: number }> {
  return postSigned(`${baseUrl}/mesh/v1/statements`, { statements }, options);
}

/**
 * Tells a node that a segment was skipped (`POST /mesh/v1/views`), for the network's count of time
 * saved. Only the segment's ID is sent, in the address, without a body, so the browser needs no
 * second request to ask for permission first.
 */
export async function reportSkippedSegment(
  baseUrl: string,
  uuid: string,
  options?: FetchOptions & { withoutOrigin?: boolean },
): Promise<void> {
  const search = new URLSearchParams({ uuid });
  await fetchWithTimeout(
    `${baseUrl}/mesh/v1/views?${search.toString()}`,
    {
      method: 'POST',
      headers: { Accept: clientAccept() },
      // Firefox: sent this way the request names no origin at all, instead of the address that is
      // the installation's own (the answer is not needed). Only works with the permission for the
      // node's site, which is the only case in which Firefox uses a node.
      ...(options?.withoutOrigin ? { mode: 'no-cors' as const } : {}),
    },
    { timeoutMs: 5_000, ...options },
  );
}

/** What `GET /mesh/v1/users/{key_id}` answers. */
interface MeshUserStats {
  key_id: string;
  display_name?: string;
  segment_count?: number;
  ignored_segment_count?: number;
  view_count?: number;
  ignored_view_count?: number;
  minutes_saved?: number;
  reputation?: number;
  trusted?: boolean;
  banned?: boolean;
  last_segment_id?: string | null;
  bio?: string;
  avatar?: AvatarBody | null;
  hidden_by?: string[];
  deactivated?: boolean;
}

/**
 * Public statistics of a key (`GET /mesh/v1/users/{key_id}`): only the public key ID is sent.
 * `userName` is empty if the key has not published a name (a node then answers with the ID itself).
 */
export async function fetchUserInfoByKeyId(
  baseUrl: string,
  keyId: string,
  options?: FetchOptions,
): Promise<UserInfoResponse> {
  const { data } = await fetchJson<MeshUserStats>(
    `${baseUrl}/mesh/v1/users/${encodeURIComponent(keyId)}`,
    options,
  );
  const name = (data.display_name ?? '').trim();
  return {
    userID: data.key_id ?? keyId,
    userName: name === keyId ? '' : name,
    minutesSaved: data.minutes_saved ?? 0,
    segmentCount: data.segment_count ?? 0,
    ignoredSegmentCount: data.ignored_segment_count ?? 0,
    viewCount: data.view_count ?? 0,
    ignoredViewCount: data.ignored_view_count ?? 0,
    reputation: data.reputation ?? 0,
    vip: data.trusted === true,
    lastSegmentID: data.last_segment_id ?? null,
    bio: data.bio ?? '',
    avatar: data.avatar ?? null,
    hiddenBy: data.hidden_by ?? [],
    deactivated: data.deactivated === true,
  };
}

/**
 * A node's fingerprints of its data (`GET /fed/v1/info`), to compare nodes with each other. This is
 * the interface nodes use among themselves; it is only read when the user asks for the comparison.
 */
export async function fetchNodeRoots(
  baseUrl: string,
  options?: FetchOptions,
): Promise<{ data: NodeRootSample; rttMs: number }> {
  return fetchJson<NodeRootSample>(`${baseUrl}/fed/v1/info`, options);
}
