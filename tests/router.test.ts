import { describe, expect, it } from 'vitest';
import { MAINNET_PROFILE } from '../src/core/networks';
import type { MeshNodeRecord } from '../src/core/types';
import {
  evaluateRootConsensus,
  normalizeNodeUrl,
  rankNodesForRequest,
  recordNodeFailure,
} from '../src/mesh/router';

function makeNode(overrides: Partial<MeshNodeRecord>): MeshNodeRecord {
  return {
    url: 'https://node.example.com',
    source: 'discovered',
    networkId: MAINNET_PROFILE.networkId,
    established: true,
    isAnchor: false,
    readOnly: false,
    bridgeCountsInFull: false,
    enabledServices: ['Bilibili', 'YouTube'],
    lagEvents: 0,
    rttMs: 50,
    consecutiveFailures: 0,
    lastCheckedAt: 1000,
    cooldownUntil: 0,
    ...overrides,
  };
}

describe('mesh node router & consensus verification', () => {
  it('normalizes HTTPS URLs and blocks insecure remote HTTP', () => {
    expect(normalizeNodeUrl('https://bsb-mesh01.mumudada.xyz/')).toBe(
      'https://bsb-mesh01.mumudada.xyz',
    );
    expect(normalizeNodeUrl('http://evil.example.com')).toBeNull();
    expect(normalizeNodeUrl('http://127.0.0.1:8080/', false)).toBeNull();
    expect(normalizeNodeUrl('http://127.0.0.1:8080/', true)).toBe('http://127.0.0.1:8080');
  });

  it('filters by service, network_id, cooldown and splits read/write routing', () => {
    const fastReadOnlyCommunity = makeNode({
      url: 'https://fast-ro.example.com',
      rttMs: 12,
      readOnly: true,
      enabledServices: ['Bilibili'],
    });
    const slowAnchor = makeNode({
      url: 'https://anchor.example.com',
      rttMs: 80,
      isAnchor: true,
      bridgeCountsInFull: true,
      enabledServices: ['Bilibili', 'YouTube'],
    });
    const communityWritable = makeNode({
      url: 'https://comm-rw.example.com',
      rttMs: 25,
      isAnchor: false,
      bridgeCountsInFull: false,
      enabledServices: ['Bilibili', 'YouTube'],
    });
    const wrongNetwork = makeNode({
      url: 'https://wrong.example.com',
      rttMs: 5,
      networkId: '0000',
    });

    const nodes = [fastReadOnlyCommunity, slowAnchor, communityWritable, wrongNetwork];

    const biliReads = rankNodesForRequest(nodes, {
      service: 'Bilibili',
      intent: 'read',
      expectedNetworkId: MAINNET_PROFILE.networkId,
      now: 2000,
    });
    expect(biliReads.map((n) => n.url)).toEqual([
      'https://fast-ro.example.com',
      'https://comm-rw.example.com',
      'https://anchor.example.com',
    ]);

    const ytReads = rankNodesForRequest(nodes, {
      service: 'YouTube',
      intent: 'read',
      expectedNetworkId: MAINNET_PROFILE.networkId,
      now: 2000,
    });
    expect(ytReads.map((n) => n.url)).toEqual([
      'https://comm-rw.example.com',
      'https://anchor.example.com',
    ]);

    const writes = rankNodesForRequest(nodes, {
      service: 'Bilibili',
      intent: 'write',
      expectedNetworkId: MAINNET_PROFILE.networkId,
      now: 2000,
    });
    expect(writes.map((n) => n.url)).toEqual([
      'https://anchor.example.com',
      'https://comm-rw.example.com',
    ]);
  });

  it('applies exponential circuit-breaker cooldown on failures', () => {
    const base = makeNode({ url: 'https://flaky.example.com' });
    const f1 = recordNodeFailure(base, 10_000);
    expect(f1.consecutiveFailures).toBe(1);
    expect(f1.cooldownUntil).toBe(25_000);

    const f2 = recordNodeFailure(f1, 30_000);
    expect(f2.consecutiveFailures).toBe(2);
    expect(f2.cooldownUntil).toBe(60_000);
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
