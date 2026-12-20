import { describe, expect, it } from 'vitest';
import { MAINNET_PROFILE } from '../src/core/networks';
import type { MeshNetworkSnapshot, MeshNodeListing, MeshNodeRecord } from '../src/core/types';
import {
  applyNetworkSnapshot,
  createSeedNodeRecord,
  evaluateRootConsensus,
  mergeNodeListing,
  normalizeNodeUrl,
  rankNodesForRequest,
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
