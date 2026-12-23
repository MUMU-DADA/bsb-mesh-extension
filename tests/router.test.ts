import { describe, expect, it } from 'vitest';
import { MAINNET_PROFILE } from '../src/core/networks';
import type { MeshNetworkSnapshot, MeshNodeListing, MeshNodeRecord } from '../src/core/types';
import {
  applyNetworkSnapshot,
  createSeedNodeRecord,
  evaluateRootConsensus,
  mergeNodeListing,
  nodesForGroup,
  nodeToTryAgain,
  normalizeNodeUrl,
  rankNodesForRequest,
  recordLookup,
  recordNodeFailure,
  rulesInForce,
  recordNodeSuccess,
} from '../src/mesh/router';

function makeNode(overrides: Partial<MeshNodeRecord>): MeshNodeRecord {
  return {
    url: 'https://node.example.com',
    source: 'listed',
    byAnchor: true,
    networkId: MAINNET_PROFILE.networkId,
    established: true,
    isAnchor: false,
    enabledServices: ['Bilibili', 'YouTube'],
    submitPowBits: 18,
    votePowBits: 14,
    profilePowBits: 14,
    lagEvents: 0,
    rttMs: 50,
    consecutiveFailures: 0,
    lastCheckedAt: 1000,
    probedAt: 1000,
    cooldownUntil: 0,
    ...overrides,
  };
}

const urls = (nodes: readonly MeshNodeRecord[]) => nodes.map((n) => n.url);

describe('mesh node router & consensus verification', () => {
  it('normalizes HTTPS URLs and blocks insecure remote HTTP', () => {
    expect(normalizeNodeUrl('https://bsb-mesh01.mumudada.xyz/')).toBe(
      'https://bsb-mesh01.mumudada.xyz',
    );
    expect(normalizeNodeUrl('http://evil.example.com')).toBeNull();
    expect(normalizeNodeUrl('http://127.0.0.1:8080/', false)).toBeNull();
    expect(normalizeNodeUrl('http://127.0.0.1:8080/', true)).toBe('http://127.0.0.1:8080');
  });

  it('filters by service, network_id, cooldown and prefers non-surging nodes for native writes', () => {
    const fastBiliOnly = makeNode({
      url: 'https://fast-bili.example.com',
      rttMs: 12,
      submitPowBits: 22, // under surge uplift
      enabledServices: ['Bilibili'],
    });
    const calmSlow = makeNode({ url: 'https://slow.example.com', rttMs: 80 });
    const calmFast = makeNode({ url: 'https://quick.example.com', rttMs: 25 });
    const wrongNetwork = makeNode({ url: 'https://wrong.example.com', rttMs: 5, networkId: '0000' });
    const resting = makeNode({ url: 'https://resting.example.com', rttMs: 1, cooldownUntil: 9000 });
    const nodes = [fastBiliOnly, calmSlow, calmFast, wrongNetwork, resting];
    const ask = { expectedNetworkId: MAINNET_PROFILE.networkId, now: 2000 };

    // Read on Bilibili picks fastest healthy node regardless of surge PoW
    expect(urls(rankNodesForRequest(nodes, { service: 'Bilibili', intent: 'read', ...ask }))).toEqual([
      'https://fast-bili.example.com',
      'https://quick.example.com',
      'https://slow.example.com',
    ]);
    // Read on YouTube skips Bilibili-only node
    expect(urls(rankNodesForRequest(nodes, { service: 'YouTube', intent: 'read', ...ask }))).toEqual([
      'https://quick.example.com',
      'https://slow.example.com',
    ]);
    // Native write prefers nodes without surge PoW uplift, then lowest RTT
    expect(urls(rankNodesForRequest(nodes, { service: 'Bilibili', intent: 'write', ...ask }))).toEqual([
      'https://quick.example.com',
      'https://slow.example.com',
      'https://fast-bili.example.com',
    ]);
    // Without a site, any node of the network will do (asking for the list of addresses).
    expect(rankNodesForRequest(nodes, { intent: 'read', ...ask })).toHaveLength(3);
  });

  it('takes nobody to an address that only community nodes vouch for, unless the user chose so', () => {
    const anchorSlow = makeNode({ url: 'https://anchor.example.com', rttMs: 900 });
    const communityFast = makeNode({ url: 'https://community.example.com', rttMs: 10, byAnchor: false });
    const own = { ...createSeedNodeRecord('http://127.0.0.1:9876', 'custom'), rttMs: 500 };
    const nodes = [anchorSlow, communityFast, own];
    const ask = { service: 'Bilibili', intent: 'read' as const, now: 2000 };

    // However fast it is.
    expect(urls(rankNodesForRequest(nodes, ask))).toEqual([
      'http://127.0.0.1:9876',
      'https://anchor.example.com',
    ]);
    expect(urls(rankNodesForRequest(nodes, { ...ask, allowCommunity: true }))[0]).toBe(
      'https://community.example.com',
    );
    // A node the browser may not be sent to is never used, not even when it is pinned.
    const shut = { ...anchorSlow, url: 'https://shut.example.com', rttMs: 1, noAccess: true };
    expect(urls(rankNodesForRequest([shut, anchorSlow], ask))).toEqual(['https://anchor.example.com']);
    expect(rankNodesForRequest([shut], { ...ask, pinnedNodeUrl: shut.url })).toEqual([]);
    // Pinning it is the user's choice as well, and then nothing else is used.
    expect(
      urls(rankNodesForRequest(nodes, { ...ask, pinnedNodeUrl: 'https://community.example.com' })),
    ).toEqual(['https://community.example.com']);
  });

  it('takes over a list of addresses and keeps what is built in or the user\'s own', () => {
    const seed = createSeedNodeRecord('https://bsb-mesh01.mumudada.xyz', 'seed');
    const own = createSeedNodeRecord('http://127.0.0.1:9876', 'custom');
    const listing: MeshNodeListing = {
      network_id: MAINNET_PROFILE.networkId,
      nodes: [
        {
          url: 'https://bsb-mesh01.mumudada.xyz/',
          by_anchor: true,
          sites: ['Bilibili', 'YouTube'],
          version: '0.1.7',
          nodes: [{ name: 'bsb-mesh01', node_pubkey: 'aa', is_anchor: true }],
        },
        {
          url: 'https://bsb-mesh03.mumudada.xyz',
          by_anchor: false,
          sites: ['Bilibili'],
          nodes: [{ name: 'bsb-mesh03', node_pubkey: 'cc', is_anchor: false }],
        },
        { url: 'http://insecure.example.com', by_anchor: true },
        { url: 'not a url', by_anchor: true },
      ],
    };
    const merged = mergeNodeListing([seed, own], listing, 5000);
    expect(urls(merged)).toEqual([
      'https://bsb-mesh01.mumudada.xyz',
      'http://127.0.0.1:9876',
      'https://bsb-mesh03.mumudada.xyz',
    ]);
    const [first, , third] = merged;
    expect(first).toMatchObject({ source: 'seed', nodeName: 'bsb-mesh01', isAnchor: true, version: '0.1.7' });
    expect(third).toMatchObject({ source: 'listed', byAnchor: false, enabledServices: ['Bilibili'] });

    // What a node has shown about itself survives the next list; an address that left the list goes.
    const timed = merged.map((n) => (n.url === third!.url ? recordNodeSuccess(n, 120, 6000) : n));
    const again = mergeNodeListing(timed, listing, 7000);
    expect(again.find((n) => n.url === third!.url)?.rttMs).toBe(120);
    const shorter = mergeNodeListing(again, { ...listing, nodes: listing.nodes.slice(0, 1) }, 8000);
    expect(urls(shorter)).toEqual(['https://bsb-mesh01.mumudada.xyz', 'http://127.0.0.1:9876']);
  });

  it('takes over what a node says about itself and refuses a node of another network', () => {
    const snapshot: MeshNetworkSnapshot = {
      protocol: 'bsb-mesh/v1',
      version: '0.1.7',
      network_id: MAINNET_PROFILE.networkId,
      genesis_hash: MAINNET_PROFILE.genesisHash,
      node_pubkey: 'aa',
      node_name: 'bsb-mesh01',
      established: true,
      enabled_services: ['Bilibili'],
      pow: { effective_submit_pow_bits: 22, effective_vote_pow_bits: 18, profile_pow_bits: 14 },
    };
    const node = createSeedNodeRecord('https://bsb-mesh01.mumudada.xyz');
    const updated = applyNetworkSnapshot(node, snapshot, MAINNET_PROFILE.networkId, 4000);
    expect(updated).toMatchObject({
      submitPowBits: 22,
      votePowBits: 18,
      enabledServices: ['Bilibili'],
      established: true,
      probedAt: 4000,
    });
    expect(applyNetworkSnapshot(node, snapshot, 'another-network')).toBeNull();
    expect(
      applyNetworkSnapshot(node, { ...snapshot, established: false }, MAINNET_PROFILE.networkId)
        ?.established,
    ).toBe(false);
    // Whether it is an anchor node: as it says itself, if it says.
    expect(updated?.isAnchor).toBe(true);
    const withAnchors = { ...snapshot, anchors: ['bb', 'cc'] };
    expect(applyNetworkSnapshot(node, withAnchors, MAINNET_PROFILE.networkId)?.isAnchor).toBe(false);
    expect(
      applyNetworkSnapshot(node, { ...withAnchors, node_pubkey: 'cc' }, MAINNET_PROFILE.networkId)
        ?.isAnchor,
    ).toBe(true);
  });

  it('takes over how long the node itself works, if it says so', () => {
    const node = createSeedNodeRecord('https://bsb-mesh01.mumudada.xyz');
    const said = (recent_lookups?: unknown) =>
      applyNetworkSnapshot(node, {
        network_id: 'n',
        established: true,
        recent_lookups,
      } as MeshNetworkSnapshot)!.work;
    expect(said({ minutes: 5, count: 2712, avg_ms: 3.3, avg_queue_ms: 0.1 })).toEqual({
      avgMs: 3.3,
      queueMs: 0.1,
    });
    // Nothing was looked up there lately; an older program; nonsense.
    expect(said({ minutes: 5, count: 0, avg_ms: 0, avg_queue_ms: 0 })).toBeUndefined();
    expect(said(undefined)).toBeUndefined();
    expect(said({ count: 3, avg_ms: 'fast', avg_queue_ms: -1 })).toBeUndefined();
  });

  it('rests a failing node longer each time and remembers response times of real requests', () => {
    const base = makeNode({ url: 'https://flaky.example.com', rttMs: null });
    const f1 = recordNodeFailure(base, 10_000);
    expect(f1.consecutiveFailures).toBe(1);
    expect(f1.cooldownUntil).toBe(25_000);

    const f2 = recordNodeFailure(f1, 30_000);
    expect(f2.consecutiveFailures).toBe(2);
    expect(f2.cooldownUntil).toBe(60_000);

    const ok = recordNodeSuccess(f2, 200, 70_000);
    expect(ok).toMatchObject({ consecutiveFailures: 0, cooldownUntil: 0, rttMs: 200 });
    // One slow answer does not throw a node far back.
    expect(recordNodeSuccess(ok, 1200, 71_000).rttMs).toBe(500);

    // A node that has not answered anything yet gets its turn before a slow one.
    const fresh = makeNode({ url: 'https://new.example.com', rttMs: null });
    const slow = makeNode({ url: 'https://slow.example.com', rttMs: 900 });
    expect(urls(rankNodesForRequest([slow, fresh], { service: 'Bilibili', intent: 'read' }))[0]).toBe(
      'https://new.example.com',
    );
  });

  it('detects matching and mismatched cross-node root hashes', () => {
    const n1 = makeNode({
      url: 'https://bsb-mesh01.mumudada.xyz',
      nodeName: 'bsb-mesh01',
      globalRootXor: 'aaaa',
      siteRootsXor: { Bilibili: '1111', YouTube: '2222' },
    });
    const n2 = makeNode({
      url: 'https://bsb-mesh02.mumudada.xyz',
      nodeName: 'bsb-mesh02',
      globalRootXor: 'aaaa',
      siteRootsXor: { Bilibili: '1111', YouTube: '2222' },
    });
    const okRes = evaluateRootConsensus([n1, n2]);
    expect(okRes.consistent).toBe(true);
    expect(okRes.comparedNodes).toBe(2);

    const rogue = makeNode({
      url: 'https://rogue.example.com',
      nodeName: 'rogue',
      globalRootXor: 'aaaa',
      siteRootsXor: { Bilibili: 'deadbeef', YouTube: '2222' },
    });
    const badRes = evaluateRootConsensus([n1, rogue]);
    expect(badRes.consistent).toBe(false);
    expect(badRes.mismatches.length).toBeGreaterThan(0);
  });
});

describe('when the network moves to a newer rule set (8 -> 9)', () => {
  // What a node answers at `GET /mesh/v1/network`: the rules its program was built for, the rules
  // in force on the network, and whether the program can follow them.
  const says = (over: Record<string, unknown>) =>
    ({
      protocol: 'bsb-mesh/v1',
      version: '0.1.8',
      network_id: MAINNET_PROFILE.networkId,
      genesis_hash: 'g',
      node_pubkey: 'k',
      node_name: 'n',
      established: true,
      enabled_services: ['Bilibili', 'YouTube'],
      rules_version: 8,
      active_rules_version: 8,
      rules_supported: true,
      ...over,
    }) as unknown as MeshNetworkSnapshot;

  it('a node is used the same under rule set 8 and under rule set 9: the number is not looked at', () => {
    const before = applyNetworkSnapshot(makeNode({}), says({}), MAINNET_PROFILE.networkId);
    const after = applyNetworkSnapshot(
      makeNode({}),
      says({ active_rules_version: 9 }),
      MAINNET_PROFILE.networkId,
    );
    expect(before?.established).toBe(true);
    expect(after?.established).toBe(true);
    // The network is still the same one: its ID does not change with its rules.
    expect(after?.networkId).toBe(MAINNET_PROFILE.networkId);
  });

  it('a node whose program is too old for the rules in force comes after every other node', () => {
    const old = applyNetworkSnapshot(
      makeNode({ url: 'https://old.example.com', rttMs: 5 }),
      says({ version: '0.1.7', active_rules_version: 9, rules_supported: false }),
      MAINNET_PROFILE.networkId,
    )!;
    const current = applyNetworkSnapshot(
      makeNode({ url: 'https://current.example.com', rttMs: 400 }),
      says({ active_rules_version: 9 }),
      MAINNET_PROFILE.networkId,
    )!;
    expect(old.established).toBe(false);
    for (const intent of ['read', 'write'] as const) {
      expect(
        urls(
          rankNodesForRequest([old, current], {
            service: 'Bilibili',
            intent,
            expectedNetworkId: MAINNET_PROFILE.networkId,
          }),
        ),
      ).toEqual(['https://current.example.com', 'https://old.example.com']);
    }
  });

  it('the settings page shows the rule set the nodes report, not a number built into the extension', () => {
    const id = MAINNET_PROFILE.networkId;
    const node = (over: Record<string, unknown>, url: string) =>
      applyNetworkSnapshot(makeNode({ url }), says(over), id)!;
    // Nobody asked yet: what the extension was built with.
    expect(rulesInForce([makeNode({})], id, 8)).toBe(8);
    expect(rulesInForce([node({}, 'https://a.example.com')], id, 8)).toBe(8);
    // The network has moved on: the nodes say 9, and so does the page.
    expect(
      rulesInForce(
        [
          node({ active_rules_version: 9 }, 'https://a.example.com'),
          node({ active_rules_version: 9 }, 'https://b.example.com'),
        ],
        id,
        8,
      ),
    ).toBe(9);
    // A node of another network, or one too old to follow the rules, does not count.
    const other = { ...node({ active_rules_version: 12 }, 'https://c.example.com'), networkId: 'x' };
    const old = node({ active_rules_version: 11, rules_supported: false }, 'https://d.example.com');
    expect(rulesInForce([other, old, node({ active_rules_version: 9 }, 'https://a.example.com')], id, 8)).toBe(9);
  });
});

describe('who is asked about a group of videos', () => {
  const GROUPS = Array.from({ length: 6_000 }, (_, i) => `Bilibili/${i.toString(16).padStart(4, '0')}`);
  /** A node whose last lookups took so long (none: not asked yet). */
  const node = (name: string, wait?: number, more: Partial<MeshNodeRecord> = {}) =>
    makeNode({
      url: `https://${name}.example.com`,
      ...(wait === undefined ? {} : { lookups: [wait, wait, wait] }),
      ...more,
    });
  const several = (count: number, wait?: number, more?: Partial<MeshNodeRecord>) =>
    Array.from({ length: count }, (_, i) => node(`node${i + 1}`, wait, more));
  const owner = (nodes: MeshNodeRecord[], group: string, salt?: string) =>
    nodesForGroup(nodes, group, { salt })[0]!.url;
  /** Which part of all groups each node gets. */
  const parts = (nodes: MeshNodeRecord[], groups = GROUPS, salt?: string) => {
    const got = new Map(nodes.map((n) => [n.url, 0]));
    for (const group of groups) {
      const url = owner(nodes, group, salt);
      got.set(url, got.get(url)! + 1);
    }
    return nodes.map((n) => got.get(n.url)! / groups.length);
  };

  it('shares the groups out evenly, however many nodes there are', () => {
    for (const count of [1, 2, 3, 4, 7]) {
      for (const wait of [undefined, 300]) {
        for (const part of parts(several(count, wait))) expect(part).toBeCloseTo(1 / count, 1.7);
      }
    }
    // Everybody comes to the same result, in whatever order the nodes are known.
    const nodes = several(5, 300);
    const turned = [...nodes].reverse();
    for (const group of GROUPS.slice(0, 200)) expect(owner(turned, group)).toBe(owner(nodes, group));
    // The rest of the list is there in case the first one fails, nobody twice and nobody missing.
    expect(new Set(urls(nodesForGroup(nodes, 'Bilibili/0000')))).toEqual(new Set(urls(nodes)));
    expect(nodesForGroup([], 'Bilibili/0000')).toEqual([]);
  });

  it('a node that joins takes its part, one that leaves or fails gives it to all others', () => {
    const three = several(3, 300);
    const four = [...three, node('new')];
    let moved = 0;
    for (const group of GROUPS) {
      const now = owner(four, group);
      if (now !== owner(three, group)) {
        moved += 1;
        expect(now).toBe('https://new.example.com');
      }
    }
    expect(moved / GROUPS.length).toBeCloseTo(1 / 4, 1.7);

    const failed = four.map((n, i) => (i === 1 ? recordNodeFailure(n, 0) : n));
    const heirs = new Map<string, number>();
    for (const group of GROUPS) {
      const before = owner(four, group);
      const now = owner(failed, group);
      if (before !== four[1]!.url) expect(now).toBe(before);
      else heirs.set(now, (heirs.get(now) ?? 0) + 1);
    }
    expect(heirs.size).toBe(3);
    for (const count of heirs.values()) expect(count / GROUPS.length).toBeCloseTo(1 / 12, 1.7);
    // (It stays in the list, behind the others.)
    expect(nodesForGroup(failed, 'Bilibili/0000').at(-1)!.url).toBe(four[1]!.url);
  });

  it('gives a node half as much for every 200 ms one waits longer, and nothing beyond 600 ms', () => {
    const [first, second, third, slow] = parts([
      node('a', 300),
      node('b', 500),
      node('c', 700),
      node('d', 950),
    ]);
    expect(first! / second!).toBeCloseTo(2, 0.5);
    expect(second! / third!).toBeCloseTo(2, 0.5);
    expect(slow).toBe(0);
    // A few milliseconds more or less make no difference.
    const [near, far] = parts([node('a', 40), node('b', 60)]);
    expect(near! - far!).toBeLessThan(0.08);
  });

  it('judges a node by the middle one of its last lookups, not by one slow answer or the first two', () => {
    const quick = node('quick', 100);
    let other = node('other');
    // The first lookup also opens the connection.
    for (const wait of [2_000, 1_900]) {
      other = recordLookup(other, wait, 5_000);
      expect(parts([quick, other])[1]).toBeCloseTo(1 / 2, 1.7);
    }
    other = recordLookup(other, 1_800, 5_000);
    expect(parts([quick, other])[1]).toBe(0);
    // One or two answers out of the browser's own cache do not make it look quick.
    expect(parts([quick, recordLookup(recordLookup(other, 3, 5_000), 2, 5_000)])[1]).toBe(0);
    // It has become quicker: three of the last five say so.
    for (const wait of [110, 110, 110]) other = recordLookup(other, wait, 6_000);
    expect(other.lookups).toEqual([1_900, 1_800, 110, 110, 110]);
    expect(parts([quick, other])[1]).toBeCloseTo(1 / 2, 1);
    expect(parts([quick, recordLookup(other, 4_000, 7_000)])[1]).toBeCloseTo(1 / 2, 1);
    // A lookup counts as an answer like any other.
    expect(recordLookup(recordNodeFailure(other, 1), 200, 2)).toMatchObject({
      consecutiveFailures: 0,
      cooldownUntil: 0,
      lastCheckedAt: 2,
    });
  });

  it('community nodes get no more than the vouched ones together, however many and quick they are', () => {
    const community = (count: number, wait?: number) =>
      several(count, wait, { byAnchor: false }).map((n) => ({ ...n, url: n.url.replace('node', 'any') }));
    const ofCommunity = (nodes: MeshNodeRecord[]) =>
      parts(nodes, GROUPS.slice(0, 3_000)).reduce((sum, part, i) => sum + (nodes[i]!.byAnchor ? 0 : part), 0);
    // One among three others is one of four.
    expect(ofCommunity([...several(3, 300), ...community(1, 300)])).toBeCloseTo(1 / 4, 1.7);
    // Fifty among three, all next door to the user: half.
    const many = [...several(3, 300), ...community(50, 10)];
    expect(ofCommunity(many)).toBeCloseTo(1 / 2, 1.7);
    const [a, b, c] = parts(many);
    for (const part of [a, b, c]) expect(part).toBeCloseTo(1 / 6, 1.7);
    // If one of them does not answer, a vouched one is next.
    for (const group of GROUPS.slice(0, 300)) {
      expect(nodesForGroup(many, group)[1]!.byAnchor).toBe(true);
    }
    // When nothing else answers they do it all.
    const down = many.map((n) => (n.byAnchor ? recordNodeFailure(n, 0) : n));
    expect(ofCommunity(down)).toBeCloseTo(1, 5);
    // A node the user entered is none of them.
    const own = { ...createSeedNodeRecord('http://127.0.0.1:9876', 'custom'), lookups: [300, 300, 300] };
    expect(parts([...several(1, 300), own])[1]).toBeCloseTo(1 / 2, 1.7);
  });

  it('of very many nodes a browser uses eight, and every node is used by somebody', () => {
    const nodes = several(40, 300);
    const used = (salt: string) =>
      parts(nodes, GROUPS.slice(0, 150), salt).flatMap((part, i) => (part > 0 ? [i] : []));
    expect(used('one')).toHaveLength(8);
    expect(used('one')).toEqual(used('one'));
    const all = new Set(Array.from({ length: 40 }, (_, i) => used(`browser ${i}`)).flat());
    expect(all.size).toBe(40);
    // The others are not needed, which is not the same as left out: they are not asked in passing.
    expect(nodeToTryAgain(nodes, { salt: 'one', now: 10 ** 9 })).toBeUndefined();
  });

  it('asks a node that is left out again now and then', () => {
    const quick = node('quick', 100, { lastCheckedAt: 0 });
    const minute = 60_000;
    // Nobody is left out: nothing to do, however long ago the last question was.
    expect(nodeToTryAgain([quick, node('b', 200)], { now: 10 ** 9 })).toBeUndefined();
    const slow = { ...node('slow', 2_000), lastCheckedAt: 0 };
    expect(nodeToTryAgain([quick, slow], { now: 14 * minute })).toBeUndefined();
    expect(nodeToTryAgain([quick, slow], { now: 15 * minute })?.url).toBe(slow.url);
    const notReady = { ...node('not-ready', 100), established: false, lastCheckedAt: 0 };
    expect(nodeToTryAgain([quick, notReady], { now: 15 * minute })?.url).toBe(notReady.url);
    // One that failed: as soon as its rest is over (until then it is not among the usable ones).
    const failed = recordNodeFailure(node('failed', 100), 0);
    const usable = (now: number) =>
      rankNodesForRequest([quick, failed], { service: 'Bilibili', intent: 'read', now });
    expect(nodeToTryAgain(usable(14_000), { now: 14_000 })).toBeUndefined();
    expect(nodeToTryAgain(usable(15_000), { now: 15_000 })?.url).toBe(failed.url);
    expect(parts(usable(15_000))).toEqual([1, 0]);
    expect(parts([quick, recordLookup(failed, 100, 15_000)])[1]).toBeCloseTo(1 / 2, 1.7);
  });

  it('the node the user pinned is asked about everything, and nobody else', () => {
    const nodes = [node('a', 50), node('pinned', 3_000)];
    const ask = { service: 'Bilibili', intent: 'read' as const, pinnedNodeUrl: nodes[1]!.url };
    for (const group of GROUPS.slice(0, 50)) {
      expect(urls(nodesForGroup(rankNodesForRequest(nodes, ask), group))).toEqual([nodes[1]!.url]);
    }
    const down = nodes.map((n) => recordNodeFailure(n, Date.now()));
    expect(urls(nodesForGroup(rankNodesForRequest(down, ask), 'Bilibili/0000'))).toEqual([nodes[1]!.url]);
  });
});
