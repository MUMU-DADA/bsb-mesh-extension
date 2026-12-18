import { describe, expect, it } from 'vitest';
import {
  buildSignedDisplayProfileV1,
  buildSignedEventV2,
  deriveNativeKeypair,
  generateMasterSeedHex,
} from '../src/core/crypto';
import { MAINNET_PROFILE } from '../src/core/networks';
import {
  fetchMeshNetwork,
  fetchNodeListing,
  fetchNodeRoots,
  fetchSegmentsByHash,
  fetchUserInfoByKeyId,
  postMeshEvents,
  postMeshProfiles,
  reportSkippedSegment,
} from '../src/mesh/protocol';
import {
  applyNetworkSnapshot,
  createSeedNodeRecord,
  evaluateRootConsensus,
  mergeNodeListing,
  rankNodesForRequest,
} from '../src/mesh/router';

const LIVE_MAINNET = process.env.BSB_E2E_MAINNET === '1';
const TESTNET_URL = process.env.BSB_E2E_TESTNET_URL;

describe('optional live native protocol integration tests', () => {
  it.skipIf(!LIVE_MAINNET)(
    'takes the list of addresses from a built-in node and finds the nodes in agreement',
    async () => {
      const seeds = MAINNET_PROFILE.bootstrapPeers.map((url) => createSeedNodeRecord(url));
      const { data: listing } = await fetchNodeListing(seeds[0]!.url, { timeoutMs: 8_000 });
      expect(listing.network_id).toBe(MAINNET_PROFILE.networkId);
      const known = mergeNodeListing(seeds, listing);
      // (Read-only: only the addresses anchors vouch for are asked.)
      const inUse = rankNodesForRequest(known, { intent: 'read' });
      expect(inUse.length).toBeGreaterThanOrEqual(2);

      const probeAll = async () =>
        Promise.all(
          inUse.map(async (node) => {
            const [{ data: snap }, { data: roots }] = await Promise.all([
              fetchMeshNetwork(node.url, { timeoutMs: 8_000 }),
              fetchNodeRoots(node.url, { timeoutMs: 8_000 }),
            ]);
            const rec = applyNetworkSnapshot(node, snap, MAINNET_PROFILE.networkId);
            expect(rec).not.toBeNull();
            return {
              ...rec!,
              globalRootXor: roots.global_root_xor,
              siteRootsXor: roots.site_roots_xor,
            };
          }),
        );

      let consensus = evaluateRootConsensus(await probeAll());
      if (!consensus.consistent) {
        await new Promise((r) => setTimeout(r, 2_500));
        consensus = evaluateRootConsensus(await probeAll());
      }
      expect(consensus.comparedNodes).toBeGreaterThanOrEqual(2);
      expect(consensus.consistent).toBe(true);
      expect(consensus.mismatches).toEqual([]);
    },
    25_000,
  );

  it.skipIf(!TESTNET_URL)(
    'round-trips native PQ Ed25519+ML-DSA-44 submit, vote, self-signed display profile, and readback',
    async () => {
      const url = TESTNET_URL!;
      const kp = deriveNativeKeypair(generateMasterSeedHex());
      const now = Date.now();

      // 1. Locally mine 18-bit PoW + hybrid-sign Bilibili sponsor + full-video AIGC + YouTube hook
      const evBiliSponsor = await buildSignedEventV2(
        kp,
        'segment.submit',
        {
          video_id: 'BV1NativePQExt1',
          cid: '998877',
          start_ms: 12500,
          end_ms: 28000,
          video_duration_ms: 300000,
          category: 'sponsor',
          action_type: 'skip',
          description: 'native PQ ad',
          service: 'Bilibili',
        },
        now,
        18,
      );
      const evBiliAigc = await buildSignedEventV2(
        kp,
        'segment.submit',
        {
          video_id: 'BV1NativePQExt1',
          cid: '998877',
          start_ms: 0,
          end_ms: 0,
          video_duration_ms: 300000,
          category: 'aigc_voiceover',
          action_type: 'full',
          description: '',
          service: 'Bilibili',
        },
        now + 1,
        18,
      );
      const evYtHook = await buildSignedEventV2(
        kp,
        'segment.submit',
        {
          video_id: 'dQw4w9WgXcQ',
          cid: '',
          start_ms: 5000,
          end_ms: 18500,
          video_duration_ms: 212000,
          category: 'hook',
          action_type: 'skip',
          description: '',
          service: 'YouTube',
        },
        now + 2,
        18,
      );

      const ingest = await postMeshEvents(url, [evBiliSponsor, evBiliAigc, evYtHook]);
      expect(ingest.result.accepted).toBe(3);
      expect(ingest.result.rejected).toBe(0);

      // 2. Read back Bilibili segments via hash-prefix and verify cid filtering
      const readBack = await fetchSegmentsByHash(
        url,
        'Bilibili',
        'BV1NativePQExt1',
        { categories: ['sponsor', 'aigc_voiceover'], actionTypes: ['skip', 'full'] },
        '998877',
        true,
      );
      expect(readBack.segments).toHaveLength(2);
      expect(readBack.segments.map((s) => s.UUID)).toContain(evBiliSponsor.event_id);

      const otherPart = await fetchSegmentsByHash(
        url,
        'Bilibili',
        'BV1NativePQExt1',
        { categories: ['sponsor', 'aigc_voiceover'], actionTypes: ['skip', 'full'] },
        '111111',
        true,
      );
      expect(otherPart.segments.map((s) => s.category)).toEqual(['aigc_voiceover']);

      // 3. Locally sign a native segment.vote (14-bit PoW) by a second native keypair
      const voterKp = deriveNativeKeypair(generateMasterSeedHex());
      const voteEv = await buildSignedEventV2(
        voterKp,
        'segment.vote',
        {
          target_uuid: evBiliSponsor.event_id,
          rev: 1,
          vote_type: 'up',
          service: 'Bilibili',
        },
        Date.now(),
        14,
      );
      const voteIngest = await postMeshEvents(url, [voteEv]);
      expect(voteIngest.result.accepted).toBe(1);

      // 4. Report view count + self-sign display profile (`POST /mesh/v1/profiles`)
      await reportSkippedSegment(url, evBiliSponsor.event_id);
      const profile = await buildSignedDisplayProfileV1(kp, 'PQ Native Pioneer', 1, Date.now(), 14);
      const profIngest = await postMeshProfiles(url, [profile]);
      expect(profIngest.result.accepted).toBe(1);

      // 5. Verify the key's public statistics reflect self-signed display name & submissions
      const info = await fetchUserInfoByKeyId(url, kp.keyId);
      expect(info.userName).toBe('PQ Native Pioneer');
      expect(info.segmentCount).toBeGreaterThanOrEqual(3);
    },
    45_000,
  );
});
