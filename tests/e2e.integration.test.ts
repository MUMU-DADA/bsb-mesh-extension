import { describe, expect, it } from 'vitest';
import { generateUserId } from '../src/core/hash';
import { MAINNET_PROFILE } from '../src/core/networks';
import {
  fetchFedNetwork,
  fetchNodeCapabilities,
  fetchSkipSegmentsByHash,
  fetchUserInfo,
  reportViewedSegment,
  setRemoteUsername,
  submitSkipSegments,
  voteOnSegment,
} from '../src/mesh/protocol';
import {
  applyProbeSnapshot,
  createSeedNodeRecord,
  evaluateRootConsensus,
} from '../src/mesh/router';

const LIVE_MAINNET = process.env.BSB_E2E_MAINNET === '1';
const TESTNET_URL = process.env.BSB_E2E_TESTNET_URL;

describe('optional live protocol integration tests', () => {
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
    'round-trips submit, cid filter, vote, view report, username, and YouTube submit on isolated testnet',
    async () => {
      const url = TESTNET_URL!;
      const userId = generateUserId();

      // 1. Submit Bilibili sponsor + full-video AIGC label
      const submitRes = await submitSkipSegments(url, {
        videoID: 'BV1TestMeshExt1',
        userID: userId,
        service: 'Bilibili',
        cid: '998877',
        videoDuration: 300,
        segments: [
          { segment: [12.5, 28.0], category: 'sponsor', actionType: 'skip', description: 'test ad' },
          { segment: [0, 0], category: 'aigc_voiceover', actionType: 'full', description: '' },
        ],
      });
      expect(submitRes.created).toHaveLength(2);

      // 2. Read back matching cid
      const readBack = await fetchSkipSegmentsByHash(
        url,
        'BV1TestMeshExt1',
        { service: 'Bilibili', categories: ['sponsor', 'aigc_voiceover'], actionTypes: ['skip', 'full'] },
        '998877',
        true,
      );
      expect(readBack.segments).toHaveLength(2);

      // 3. Different cid keeps full-video label but hides other part's skip segment
      const otherPart = await fetchSkipSegmentsByHash(
        url,
        'BV1TestMeshExt1',
        { service: 'Bilibili', categories: ['sponsor', 'aigc_voiceover'], actionTypes: ['skip', 'full'] },
        '111111',
        true,
      );
      expect(otherPart.segments.map((s) => s.category)).toEqual(['aigc_voiceover']);

      // 4. Vote, view report, username update, and userInfo
      const targetUuid = submitRes.created[0]!.UUID;
      await voteOnSegment(url, { UUID: targetUuid, userID: userId, type: 1 });
      await reportViewedSegment(url, targetUuid);
      await setRemoteUsername(url, userId, 'mesh-tester');
      const info = await fetchUserInfo(url, userId);
      expect(info.userName).toBe('mesh-tester');
      expect(info.segmentCount).toBeGreaterThanOrEqual(2);

      // 5. YouTube submission with site-specific `hook` category
      const ytSubmit = await submitSkipSegments(url, {
        videoID: 'dQw4w9WgXcQ',
        userID: userId,
        service: 'YouTube',
        videoDuration: 212,
        segments: [{ segment: [5, 18.5], category: 'hook', actionType: 'skip', description: '' }],
      });
      expect(ytSubmit.created).toHaveLength(1);
    },
    30_000,
  );
});
