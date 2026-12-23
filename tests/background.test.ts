/** The background worker itself, with three made-up nodes: whom it asks, and what about. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashPrefixLengthFor, videoIdHashPrefix } from '../src/core/hash';
import { MAINNET_PROFILE } from '../src/core/networks';
import type { MeshNodeRecord } from '../src/core/types';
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
const [A, B, C] = NODES as [string, string, string];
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
const groupOf = async (videoId: string) =>
  (await videoIdHashPrefix(videoId, hashPrefixLengthFor('Bilibili'))).prefix;
const record = (node: string): MeshNodeRecord =>
  (stored.get(STORAGE_KEYS.MESH_POOL) as MeshPoolState).nodes.find((n) => n.url === node)!;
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

/** Some videos of which this node's groups are. */
async function videosOf(node: string, count: number, tag = 'v'): Promise<string[]> {
  const found: string[] = [];
  for (let i = 0; found.length < count; i += 1) {
    const videoId = `BV-${tag}-${i}`;
    if ((await lookUp(videoId)).nodeUrl === node) found.push(videoId);
  }
  await quiet();
  asked = [];
  return found;
}

describe('after the user submitted a segment', () => {
  it('looks the video up where the segment went, and past every cache', async () => {
    const [mine] = (await videosOf(C, 1)) as [string];
    // The submission goes to the quickest node. The one the video belongs to may not have heard of it.
    quickest(A);
    expect(await submit(mine)).toMatchObject({ ok: true, nodeUrl: A });
    asked = [];
    expect((await lookUp(mine, true)).nodeUrl).toBe(A);
    const again = asked.find((a) => a.what === 'segments')!;
    // The address is one nobody has used: neither the browser nor the edge cache has an answer to it.
    expect(again.query).toMatch(/^\?now=\d+$/);
    // The same for its cover in a list, should it be a label for the whole video.
    const covers = { type: 'FETCH_VIDEO_LABELS' as const, service: 'Bilibili' as const };
    await send({ ...covers, videoIds: [mine, 'BV-other'] });
    const [cover, other] = asked.filter((a) => a.what === 'labels');
    expect(cover!.node).toBe(A);
    expect(cover!.query).toMatch(/^\?actionType=full&now=\d+$/);
    expect(other!.query).toBe('?actionType=full');
    // Every other lookup asks with the same address as everybody.
    later(MINUTE);
    await lookUp('BV-other');
    expect(asked.at(-1)).toMatchObject({ query: '' });
    // Two minutes later all nodes have it.
    later(2 * MINUTE);
    asked = [];
    expect((await lookUp(mine)).nodeUrl).toBe(C);
    expect(asked.map((a) => a.query)).toEqual(['', '']);
  });
});

describe('sharing the lookups out among the nodes', () => {
  it('looks videos up at the nodes of their groups, and notes what each of them did', async () => {
    const before = new Map(NODES.map((node) => [node, record(node).lookups?.length ?? 0]));
    const videos = ['BV-1', 'BV-2', 'BV-3', 'BV-4', 'BV-5', 'BV-6', 'BV-7'];
    await Promise.all(videos.map((videoId) => lookUp(videoId)));
    await quiet();
    for (const videoId of videos) {
      const group = await groupOf(videoId);
      const about = asked.filter((a) => a.group === group);
      // Once for the segments and once for the locked categories, both at the same node.
      expect(about.map((a) => a.what).sort()).toEqual(['locks', 'segments']);
      expect(new Set(about.map((a) => a.node)).size).toBe(1);
    }
    expect(new Set(asked.map((a) => a.node))).toEqual(new Set(NODES));
    // All seven answers came in at the same moment, and none of them is missing in the records.
    for (const node of NODES) {
      const here = asked.filter((a) => a.node === node && a.what === 'segments').length;
      expect(record(node).lookups).toHaveLength(Math.min(5, before.get(node)! + here));
    }
  });

  it('leaves a node out that fails, and takes it back when it answers again, in passing', async () => {
    const videos = await videosOf(B, 4);
    const others = await videosOf(A, 4, 'w');
    down.add(B);
    later(MINUTE * 5);
    // The one who finds out is answered by another node.
    expect((await lookUp(videos[0]!)).ok).toBe(true);
    await quiet();
    expect(record(B).consecutiveFailures).toBe(1);
    asked = [];
    expect((await lookUp(videos[1]!)).nodeUrl).not.toBe(B);
    await quiet();
    expect(asked.some((a) => a.node === B)).toBe(false);

    // Its rest is over, but it is still down: that costs nobody any time.
    later(MINUTE);
    const answered = await lookUp(videos[2]!);
    expect(answered.nodeUrl).not.toBe(B);
    expect(asked[0]!.node).toBe(answered.nodeUrl);
    await quiet();
    expect(asked.filter((a) => a.node === B).map((a) => a.what)).toEqual(['network']);
    expect(record(B).consecutiveFailures).toBe(2);

    // Up again: another video's lookup brings it back.
    down.clear();
    later(MINUTE);
    asked = [];
    expect((await lookUp(others[0]!, true)).nodeUrl).toBe(A);
    await quiet();
    expect(asked.filter((a) => a.node === B).map((a) => a.what)).toEqual(['network', 'segments']);
    expect(record(B)).toMatchObject({ consecutiveFailures: 0, cooldownUntil: 0 });
    expect((await lookUp(videos[3]!, true)).nodeUrl).toBe(B);
  });

  it('asks about the covers of a page at several nodes, each group once', async () => {
    const videoIds = Array.from({ length: 30 }, (_, i) => `BV-cover-${i}`);
    down.add(C);
    const answered = (await send({ type: 'FETCH_VIDEO_LABELS', service: 'Bilibili', videoIds })) as {
      labels: Record<string, unknown>;
    };
    await quiet();
    // One node is down: its covers are answered by the others, and it is not asked for each of them.
    expect(Object.keys(answered.labels)).toHaveLength(30);
    const labels = asked.filter((a) => a.what === 'labels');
    expect(labels.filter((a) => a.node === C).length).toBeLessThanOrEqual(6);
    expect(labels.filter((a) => a.node === A).length).toBeGreaterThan(5);
    expect(labels.filter((a) => a.node === B).length).toBeGreaterThan(5);
    expect(labels.filter((a) => a.node !== C)).toHaveLength(30);
    expect(record(C).consecutiveFailures).toBe(1);
    expect(record(A).consecutiveFailures).toBe(0);
  });

  it('reports a skip to the node that was asked about the video', async () => {
    const [video] = await videosOf(C, 1);
    quickest(A);
    const skip = { type: 'RECORD_LOCAL_SKIP' as const, savedSeconds: 3, uuid: 'u', service: 'Bilibili' as const };
    await send({ ...skip, videoId: video! });
    // (A page that was opened before the extension was updated does not say which video it was.)
    await send(skip);
    await quiet();
    expect(asked).toMatchObject([
      { node: C, what: 'views' },
      { node: A, what: 'views' },
    ]);
  });

  it('knows what to do with a list of nodes stored by an earlier version', async () => {
    const pool = stored.get(STORAGE_KEYS.MESH_POOL) as MeshPoolState;
    delete pool.salt;
    for (const n of pool.nodes) {
      delete n.lookups;
      n.rttMs = n.url === A ? 80 : null;
    }
    const used = new Set<string | undefined>();
    for (let i = 0; i < 12; i += 1) used.add((await lookUp(`BV-old-${i}`)).nodeUrl);
    expect(used).toEqual(new Set(NODES));
  });
});
