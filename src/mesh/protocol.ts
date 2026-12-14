import {
  buildCanonicalSkipSegmentsPath,
  videoIdHashPrefix,
  type SkipSegmentsQueryParams,
} from '../core/hash';
import type {
  FedNetworkSnapshot,
  HashedVideoResult,
  NodeCapabilities,
  SkipSegment,
} from '../core/types';

export interface FetchOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

async function fetchJson<T>(url: string, options: FetchOptions = {}): Promise<{ data: T; rttMs: number }> {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 6_000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = performance.now();

  const onExternalAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const rttMs = performance.now() - start;
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} from ${url}`);
    }
    const data = (await response.json()) as T;
    return { data, rttMs };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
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
 * Fetches skip segments using privacy-preserving hash-prefix lookup and
 * filters locally for the exact target video ID.
 */
export async function fetchSkipSegmentsByHash(
  baseUrl: string,
  videoId: string,
  params: SkipSegmentsQueryParams,
  options?: FetchOptions,
): Promise<{ segments: SkipSegment[]; rttMs: number }> {
  const { prefix } = await videoIdHashPrefix(videoId);
  const path = buildCanonicalSkipSegmentsPath(prefix, params);
  const controller = new AbortController();
  const timeoutMs = options?.timeoutMs ?? 6_000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = performance.now();

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const rttMs = performance.now() - start;
    if (response.status === 404) {
      return { segments: [], rttMs };
    }
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} from ${baseUrl}${path}`);
    }
    const payload = (await response.json()) as HashedVideoResult[];
    const match = payload.find((entry) => entry.videoID === videoId);
    return { segments: match?.segments ?? [], rttMs };
  } finally {
    clearTimeout(timer);
  }
}
