import { describe, expect, it } from 'vitest';
import {
  buildSignedDisplayProfileV1,
  buildSignedEventV2,
  deriveNativeKeypair,
  generateMasterSeedHex,
} from '../src/core/crypto';
import { MAINNET_PROFILE } from '../src/core/networks';
import {
  fetchFedNetwork,
  fetchNodeCapabilities,
  fetchSkipSegmentsByHash,
  fetchUserInfoByKeyId,
  postFedEvents,
  postFedProfiles,
  reportViewedSegment,
} from '../src/mesh/protocol';
import {
  applyProbeSnapshot,
  createSeedNodeRecord,
  evaluateRootConsensus,
} from '../src/mesh/router';

const LIVE_MAINNET = process.env.BSB_E2E_MAINNET === '1';
const TESTNET_URL = process.env.BSB_E2E_TESTNET_URL;

describe('optional live native protocol integration tests', () => {
  it.skipIf(!LIVE_MAINNET)(
    'probes mainnet bootstrap seeds in parallel and verifies multi-node root consensus',
    async () => {
      const probeAll = async () =>
        Promise.all(
          MAINNET_PROFILE.bootstrapPeers.map(async (url) => {
            const [{ data: snap, rttMs }, { data: cap }] = await Promise.all([
              fetchFedNetwork(url, { timeoutMs: 8_000 }),
              fetchNodeCapabilities(url, { timeoutMs: 8_000 }),
            ]);
            const rec = applyProbeSnapshot(
              createSeedNodeRecord(url),
              snap,
              cap,
              rttMs,
              MAINNET_PROFILE.networkId,
            );
            expect(rec).not.toBeNull();
            return rec!;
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

      const ingest = await postFedEvents(url, [evBiliSponsor, evBiliAigc, evYtHook]);
      expect(ingest.result.accepted).toBe(3);
      expect(ingest.result.rejected).toBe(0);

      // 2. Read back Bilibili segments via hash-prefix and verify cid filtering
      const readBack = await fetchSkipSegmentsByHash(
        url,
        'BV1NativePQExt1',
        { service: 'Bilibili', categories: ['sponsor', 'aigc_voiceover'], actionTypes: ['skip', 'full'] },
        '998877',
        true,
      );
      expect(readBack.segments).toHaveLength(2);
      expect(readBack.segments.map((s) => s.UUID)).toContain(evBiliSponsor.event_id);

      const otherPart = await fetchSkipSegmentsByHash(
        url,
        'BV1NativePQExt1',
        { service: 'Bilibili', categories: ['sponsor', 'aigc_voiceover'], actionTypes: ['skip', 'full'] },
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
      const voteIngest = await postFedEvents(url, [voteEv]);
      expect(voteIngest.result.accepted).toBe(1);

      // 4. Report view count + self-sign display profile (`POST /fed/v1/profiles`)
      await reportViewedSegment(url, evBiliSponsor.event_id);
      const profile = await buildSignedDisplayProfileV1(kp, 'PQ Native Pioneer', 1, Date.now(), 14);
      const profIngest = await postFedProfiles(url, [profile]);
      expect(profIngest.result.accepted).toBe(1);

      // 5. Verify publicUserID = key_id lookup reflects self-signed display name & submissions
      const info = await fetchUserInfoByKeyId(url, kp.keyId);
      expect(info.userName).toBe('PQ Native Pioneer');
      expect(info.segmentCount).toBeGreaterThanOrEqual(3);
    },
    45_000,
  );
});
