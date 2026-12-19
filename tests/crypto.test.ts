import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildSignedDisplayProfileV1,
  buildSignedEventV2,
  bytesToHex,
  canonicalJson,
  countLeadingZeroBits,
  deriveNativeKeypair,
  formatDefaultDisplayName,
  generateMasterSeedHex,
  hexToBytes,
  mineCanonicalPow,
  parseMasterSeedHex,
  resolveEffectiveDisplayName,
} from '../src/core/crypto';
import { sha256 } from '@noble/hashes/sha2.js';

// Official Suite-1 (Ed25519 + ML-DSA-44) test vector frozen in bsb-mesh/docs/vectors/hybrid_test_vectors.json
const VECTOR_MASTER_SEED = '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f';
const VECTOR_PQ_SEED = '3ca54361115fb17aab074fcfdd87bf157ba0f8770974d99dc997e4dcfe31b0b2';
const VECTOR_KEY_ID = 'c2e7d19d4b5e1f96730ec4dd9c7dd68d050153a78f71f667c0e5fb148a2098a1';
const VECTOR_EVENT_ID = '88c49dc52abf39ea04b223e1bc9ef693087110797007da201dc22c4385b63784';

describe('native Suite-1 (Ed25519 + ML-DSA-44) cryptography', () => {
  it('matches official bsb-mesh Suite-1 test vector byte-for-byte', async () => {
    const v1 = JSON.parse(
      readFileSync(new URL('./fixtures/suite1-vector.json', import.meta.url), 'utf8'),
    ) as {
      suite: number;
      master_seed_hex: string;
      ed_seed_hex: string;
      pq_seed_hex: string;
      key_id: string;
      pubkey_b64: string;
      event_canonical_json: string;
      event: {
        created_at: number;
        event_id: string;
        sig: string;
        pubkey: string;
        payload: {
          video_id: string;
          cid: string;
          start_ms: number;
          end_ms: number;
          video_duration_ms: number;
          category: string;
          action_type: 'skip';
          description: string;
          service: string;
        };
      };
    };

    const kp = deriveNativeKeypair(VECTOR_MASTER_SEED);
    expect(bytesToHex(kp.edSeed)).toBe(v1.ed_seed_hex);
    expect(bytesToHex(kp.pqSeed)).toBe(VECTOR_PQ_SEED);
    expect(kp.wirePublicKey).toHaveLength(1345);
    expect(kp.pubkeyB64).toBe(v1.pubkey_b64);
    expect(kp.keyId).toBe(VECTOR_KEY_ID);

    const signed = await buildSignedEventV2(
      kp,
      'segment.submit',
      v1.event.payload,
      v1.event.created_at,
      0,
    );
    expect(signed.event_id).toBe(VECTOR_EVENT_ID);
    expect(signed.event_id).toBe(v1.event.event_id);
    expect(signed.pubkey).toBe(v1.event.pubkey);
    expect(signed.sig).toBe(v1.event.sig);
  });

  it('mines PoW meeting requested leading zero bits for events and display profiles', async () => {
    const seed = generateMasterSeedHex();
    expect(parseMasterSeedHex(seed)).toBe(seed);
    expect(parseMasterSeedHex(seed.toUpperCase())).toBeNull();

    const kp = deriveNativeKeypair(seed);
    const ev = await buildSignedEventV2(
      kp,
      'segment.vote',
      {
        target_uuid: VECTOR_EVENT_ID,
        rev: 1,
        vote_type: 'up',
        service: 'Bilibili',
      },
      Date.now(),
      10,
    );
    expect(countLeadingZeroBits(hexToBytes(ev.event_id))).toBeGreaterThanOrEqual(10);

    const profile = await buildSignedDisplayProfileV1(kp, 'Mesh Pioneer', 1, Date.now(), 10);
    expect(profile.subject_kind).toBe('pubkey');
    expect(profile.subject_id).toBe(kp.keyId);
    expect(countLeadingZeroBits(hexToBytes(profile.profile_hash))).toBeGreaterThanOrEqual(10);
  });

  it('mines the same nonce and hash as hashing the whole text at every try', async () => {
    // A record of the usual length (a few SHA-256 blocks before the nonce), and one so short
    // that the nonce is in the first block.
    for (const filler of ['x'.repeat(300), '']) {
      const canon = `{"a":"${filler}","pow_nonce":0,"z":"end"}`;
      for (const bits of [0, 1, 8, 12]) {
        const got = await mineCanonicalPow(canon, bits);
        // The slow way: every candidate text hashed from its first byte.
        let nonce = 0;
        let want: Uint8Array;
        for (;;) {
          want = sha256(new TextEncoder().encode(canon.replace('"pow_nonce":0', `"pow_nonce":${nonce}`)));
          let zeros = 0;
          for (const byte of want) {
            if (byte === 0) {
              zeros += 8;
              continue;
            }
            zeros += Math.clz32(byte) - 24;
            break;
          }
          if (zeros >= bits) break;
          nonce += 1;
        }
        expect([filler.length, bits, got.nonce]).toEqual([filler.length, bits, nonce]);
        expect(got.hashHex).toBe(Array.from(want, (b) => b.toString(16).padStart(2, '0')).join(''));
      }
    }
    // Going on from a later nonce gives a nonce that is not below it.
    const later = await mineCanonicalPow('{"pow_nonce":0}', 6, 1000);
    expect(later.nonce).toBeGreaterThanOrEqual(1000);
  });

  it('canonicalizes JSON keys in strict code-unit order', () => {
    expect(canonicalJson({ b: 2, a: 1, c: { z: true, y: null } })).toBe(
      '{"a":1,"b":2,"c":{"y":null,"z":true}}',
    );
  });

  it('formats concise default User(<8-hex>) display name when remote name is raw key_id', () => {
    expect(formatDefaultDisplayName(VECTOR_KEY_ID)).toBe('User(c2e7d19d)');
    expect(resolveEffectiveDisplayName(VECTOR_KEY_ID, VECTOR_KEY_ID, null)).toEqual({
      displayName: 'User(c2e7d19d)',
      isDefault: true,
    });
    expect(resolveEffectiveDisplayName('Alice', VECTOR_KEY_ID, null)).toEqual({
      displayName: 'Alice',
      isDefault: false,
    });
  });
});
