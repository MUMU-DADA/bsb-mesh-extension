/** The background worker itself, with three made-up nodes: whom it asks, and what about. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAINNET_PROFILE } from '../src/core/networks';
import type {
  ExtensionRequest,
  FetchSegmentsResponse,
  SubmitSegmentsResponse,
} from '../src/messaging/protocol';
import { STORAGE_KEYS, type MeshPoolState } from '../src/storage/schema';

vi.mock('../src/core/crypto', async (original) => ({
  ...(await original<typeof import('../src/core/crypto')>()),
  // (The real one works for a second. Here it only matters where a record goes.)
  buildSignedEventV2: async () => ({ event_id: 'e'.repeat(64) }),
}));

const NODES = [1, 2, 3].map((n) => `https://bsb-mesh0${n}.mumudada.xyz`);
const [A, , C] = NODES as [string, string, string];
const MINUTE = 60_000;
const pause = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/** What was asked, in order: which node, about what, and what the address says after the path. */
let asked: { node: string; what: string; group: string; query: string }[];
/** Everything that was done so far: requests, and what was read from the storage and written to it. */
let steps = 0;
let down: Set<string>;
let stored: Map<string, unknown>;
let send: (message: ExtensionRequest) => Promise<unknown>;

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

async function answer(input: unknown): Promise<Response> {
  const url = new URL(String(input));
  const [, , , what = '', , group = ''] = url.pathname.split('/');
  const labels = url.search.includes('actionType');
  const { origin: node, search: query } = url;
  steps += 1;
  asked.push({ node, what: labels ? 'labels' : what, group, query });
  await pause(1);
  if (down.has(url.origin)) throw new TypeError('Failed to fetch');
  if (what === 'nodes') {
    return json({
      network_id: MAINNET_PROFILE.networkId,
      nodes: NODES.map((node) => ({ url: node, by_anchor: true, sites: ['Bilibili'], nodes: [{ is_anchor: true }] })),
    });
  }
  if (what === 'network') {
    return json({ network_id: MAINNET_PROFILE.networkId, established: true, enabled_services: ['Bilibili'] });
  }
  if (what === 'events') return json({ accepted: 1, duplicates: 0, rejected: 0, errors: [] });
  if (what === 'segments' || what === 'locks') return json([]);
  return new Response('', { status: 404 });
}

beforeEach(async () => {
  asked = [];
  down = new Set();
  stored = new Map();
  vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2027, 0, 1) });
  vi.stubGlobal('fetch', answer);
  vi.stubGlobal('defineBackground', (main: () => void) => ({ main }));
  let listener: (message: unknown, sender: unknown, reply: (answer: unknown) => void) => unknown;
  const event = { addListener: () => undefined };
  vi.stubGlobal('browser', {
    runtime: {
      id: 'test',
      getURL: (path: string) => `chrome-extension://test${path}`,
      getManifest: () => ({ version: '0.0.0' }),
      onInstalled: event,
      onMessage: { addListener: (added: typeof listener) => (listener = added) },
    },
    storage: {
      local: {
        // (Reading and writing take a moment, as in the browser: what is done at the same time mixes.)
        get: async (key: string) => {
          steps += 1;
          await pause();
          return stored.has(key) ? { [key]: structuredClone(stored.get(key)) } : {};
        },
        set: async (items: Record<string, unknown>) => {
          steps += 1;
          await pause();
          for (const [key, value] of Object.entries(items)) stored.set(key, structuredClone(value));
        },
        remove: async (key: string) => void stored.delete(key),
        setAccessLevel: async () => undefined,
      },
    },
    permissions: { contains: async () => true },
    action: { setBadgeText: async () => undefined, setBadgeBackgroundColor: async () => undefined },
    tabs: { query: async () => [] },
    i18n: { getUILanguage: () => 'en' },
  });
  vi.resetModules();
  const { default: worker } = await import('../src/entrypoints/background');
  (worker as unknown as { main: () => void }).main();
  send = (message) =>
    new Promise((resolve) => listener(message, { url: 'https://www.bilibili.com/' }, resolve));
  // The list of nodes comes along with the first question.
  await lookUp('BV-first');
  await quiet();
  asked = [];
});

afterEach(async () => {
  await quiet();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Until nothing more happens (what is asked and noted in passing is not waited for by anybody). */
async function quiet(): Promise<void> {
  for (let before = -1; before !== steps; ) {
    before = steps;
    await pause(60);
  }
}

const lookUp = (videoId: string, forceRefresh = false) =>
  send({
    type: 'FETCH_SEGMENTS',
    service: 'Bilibili',
    videoId,
    usesCid: false,
    categories: [],
    actionTypes: [],
    forceRefresh,
  }) as Promise<FetchSegmentsResponse>;
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);
/** From now on this node is the quickest by far. */
const quickest = (node: string) => {
  for (const n of (stored.get(STORAGE_KEYS.MESH_POOL) as MeshPoolState).nodes) n.rttMs = n.url === node ? 10 : 900;
};
const submit = (videoId: string) =>
  send({
    type: 'SUBMIT_SEGMENTS',
    service: 'Bilibili',
    videoId,
    usesCid: false,
    videoDuration: 100,
    segments: [{ segment: [1, 2], category: 'sponsor', actionType: 'skip' }],
  }) as Promise<SubmitSegmentsResponse>;

describe('after the user submitted a segment', () => {
  it('looks the video up where the segment went, and past every cache', async () => {
    quickest(A);
    await lookUp('BV-mine');
    expect(await submit('BV-mine')).toMatchObject({ ok: true, nodeUrl: A });
    // Another node has become quicker, but it may not have heard of the segment yet.
    quickest(C);
    asked = [];
    expect((await lookUp('BV-mine', true)).nodeUrl).toBe(A);
    const again = asked.find((a) => a.what === 'segments')!;
    // The address is one nobody has used: neither the browser nor the edge cache has an answer to it.
    expect(again.query).toMatch(/^\?now=\d+$/);
    // The same for its cover in a list, should it be a label for the whole video.
    const covers = { type: 'FETCH_VIDEO_LABELS' as const, service: 'Bilibili' as const };
    await send({ ...covers, videoIds: ['BV-mine', 'BV-other'] });
    const [cover, other] = asked.filter((a) => a.what === 'labels').map((a) => a.query);
    expect(cover).toMatch(/^\?actionType=full&now=\d+$/);
    expect(other).toBe('?actionType=full');
    // Every other lookup asks with the same address as everybody.
    later(MINUTE);
    await lookUp('BV-other');
    expect(asked.at(-1)).toMatchObject({ query: '' });
    // Two minutes later all nodes have it.
    later(2 * MINUTE);
    quickest(C);
    asked = [];
    expect((await lookUp('BV-mine')).nodeUrl).toBe(C);
    expect(asked.map((a) => a.query)).toEqual(['', '']);
  });
});
