import { ed25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { ml_dsa44 } from '@noble/post-quantum/ml-dsa.js';
import type { ActionType, SegmentCategory, ServiceName } from './types';

export const SUITE_ED25519_MLDSA44 = 0x01;
export const EVENT_FORMAT_VERSION = 2;
export const DISPLAY_PROFILE_FORMAT_VERSION = 1;
export const DEFAULT_SUBMIT_POW_BITS = 18;
export const DEFAULT_VOTE_POW_BITS = 14;
export const MAX_DISPLAY_PROFILE_POW_BITS = 14;

const encoder = new TextEncoder();

export const DOMAIN_KEY_ED25519_V2 = encoder.encode('bsb-mesh:key:v2:ed25519:');
export const DOMAIN_KEY_MLDSA_V2 = encoder.encode('bsb-mesh:key:v2:ml-dsa:');
export const DOMAIN_KEY_ID_V2 = encoder.encode('bsb-mesh:key-id:v2:');
export const DOMAIN_EVENT_V2 = encoder.encode('bsb-mesh:event:v2:');
export const DOMAIN_DISPLAY_PROFILE_V1 = encoder.encode('bsb-mesh:display-profile:v1:');

const MASTER_SEED_HEX_RE = /^[0-9a-f]{64}$/;

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i]!.toString(16).padStart(2, '0');
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
    throw new Error('Invalid hex string');
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

/** Strict RFC 4648 base64url encoder without `=` padding (works in browser SW, Firefox, and Node). */
export function encodeBase64UrlNoPad(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, i + CHUNK);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** RFC 8785 JSON Canonicalization Scheme (JCS) serializer for bsb-mesh wire records. */
export function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('Non-finite numbers are forbidden in JCS');
    }
    return Object.is(value, -0) ? '0' : String(value);
  }
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const entries = keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`);
    return `{${entries.join(',')}}`;
  }
  throw new Error(`Unsupported JCS value type: ${typeof value}`);
}

export function countLeadingZeroBits(hash: Uint8Array): number {
  let bits = 0;
  for (let i = 0; i < hash.length; i += 1) {
    const byte = hash[i]!;
    if (byte === 0) {
      bits += 8;
    } else {
      bits += Math.clz32(byte) - 24;
      break;
    }
  }
  return bits;
}

/** Generates a fresh 32-byte master seed encoded as 64 lowercase hex characters. */
export function generateMasterSeedHex(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

/**
 * Validates and extracts a Suite-1 master seed (64 lowercase hex characters).
 * Also accepts a `bsb-mesh keygen` secret key file's first line.
 */
export function parseMasterSeedHex(raw: string): string | null {
  const firstLine = raw.trim().split(/\r?\n/)[0]?.trim() ?? '';
  if (!MASTER_SEED_HEX_RE.test(firstLine)) {
    return null;
  }
  return firstLine;
}

/** Concise default display name derived from the first 8 hex chars of `key_id`. */
/**
 * The revision of a display name. The network keeps the name with the highest revision, and a
 * browser that just received an identity (imported key, new installation) does not know how high
 * the last one was. Revisions therefore follow the clock: one per hour since the main network
 * began, or one more than this browser's last, whichever is higher. That is always above what the
 * same key published earlier, without asking anybody.
 */
const PROFILE_REV_EPOCH_MS = Date.UTC(2026, 11, 1);
const MAX_PROFILE_REV = 1_000_000;

export function nextProfileRev(lastOwnRev: number, now: number = Date.now()): number {
  const byClock = Math.floor(Math.max(0, now - PROFILE_REV_EPOCH_MS) / 3_600_000) + 1;
  return Math.min(MAX_PROFILE_REV, Math.max(lastOwnRev + 1, byClock));
}

export function formatDefaultDisplayName(keyId: string): string {
  return `User(${keyId.slice(0, 8)})`;
}

/**
 * Resolves the user-facing display name: uses a real non-raw-keyId remote profile name if set,
 * otherwise falls back to cached local name or the concise `User(<8-hex>)` default.
 */
export function resolveEffectiveDisplayName(
  remoteUserName: string | undefined,
  keyId: string,
  localDisplayName?: string | null,
): { displayName: string; isDefault: boolean } {
  const trimmedRemote = remoteUserName?.trim() ?? '';
  if (trimmedRemote && trimmedRemote.toLowerCase() !== keyId.toLowerCase()) {
    return { displayName: trimmedRemote, isDefault: false };
  }
  const trimmedLocal = localDisplayName?.trim() ?? '';
  if (trimmedLocal && trimmedLocal.toLowerCase() !== keyId.toLowerCase()) {
    return { displayName: trimmedLocal, isDefault: false };
  }
  return { displayName: formatDefaultDisplayName(keyId), isDefault: true };
}

export interface NativeHybridKeypair {
  suite: typeof SUITE_ED25519_MLDSA44;
  masterSeedHex: string;
  edSeed: Uint8Array;
  pqSeed: Uint8Array;
  edPublicKey: Uint8Array;
  pqPublicKey: Uint8Array;
  pqSecretKey: Uint8Array;
  wirePublicKey: Uint8Array;
  pubkeyB64: string;
  keyId: string;
}

/**
 * Deterministically derives a Suite-1 (`Ed25519 + ML-DSA-44`) hybrid identity
 * matching `bsb-mesh/docs/SIGNATURES.md` §2 byte-for-byte.
 */
export function deriveNativeKeypair(masterSeedHex: string): NativeHybridKeypair {
  const cleanSeed = parseMasterSeedHex(masterSeedHex);
  if (!cleanSeed) {
    throw new Error('masterSeedHex must be 64 lowercase hex characters');
  }
  const masterBytes = hexToBytes(cleanSeed);
  const suiteByte = new Uint8Array([SUITE_ED25519_MLDSA44]);

  const edSeed = sha256(concatBytes(DOMAIN_KEY_ED25519_V2, suiteByte, masterBytes));
  const pqSeed = sha256(concatBytes(DOMAIN_KEY_MLDSA_V2, suiteByte, masterBytes));

  const edPublicKey = ed25519.getPublicKey(edSeed);
  const { publicKey: pqPublicKey, secretKey: pqSecretKey } = ml_dsa44.keygen(pqSeed);

  const wirePublicKey = concatBytes(suiteByte, edPublicKey, pqPublicKey);
  const pubkeyB64 = encodeBase64UrlNoPad(wirePublicKey);
  const keyId = bytesToHex(sha256(concatBytes(DOMAIN_KEY_ID_V2, wirePublicKey)));

  return {
    suite: SUITE_ED25519_MLDSA44,
    masterSeedHex: cleanSeed,
    edSeed,
    pqSeed,
    edPublicKey,
    pqPublicKey,
    pqSecretKey,
    wirePublicKey,
    pubkeyB64,
    keyId,
  };
}

/** Signs `domain || hash32` with both Ed25519 and deterministic FIPS 204 ML-DSA-44. */
export function signHybridDomain(
  kp: NativeHybridKeypair,
  domain: Uint8Array,
  hash32: Uint8Array,
): string {
  if (hash32.length !== 32) {
    throw new Error('hash32 must be exactly 32 bytes');
  }
  const msg = concatBytes(domain, hash32);
  const edSig = ed25519.sign(msg, kp.edSeed);
  const pqSig = ml_dsa44.sign(msg, kp.pqSecretKey, { extraEntropy: false });
  return encodeBase64UrlNoPad(concatBytes(edSig, pqSig));
}

export function verifyHybridDomain(
  wirePublicKey: Uint8Array,
  domain: Uint8Array,
  hash32: Uint8Array,
  edSig: Uint8Array,
  pqSig: Uint8Array,
): boolean {
  if (wirePublicKey.length !== 1 + 32 + 1312 || wirePublicKey[0] !== SUITE_ED25519_MLDSA44) {
    return false;
  }
  const edPk = wirePublicKey.subarray(1, 33);
  const pqPk = wirePublicKey.subarray(33);
  const msg = concatBytes(domain, hash32);
  if (!ed25519.verify(edSig, msg, edPk, { zip215: false })) {
    return false;
  }
  return ml_dsa44.verify(pqSig, msg, pqPk);
}

/**
 * Mines a proof-of-work nonce for a JCS template containing `"pow_nonce":0`.
 *
 * What stands before the nonce (all of the record but its last few bytes) never changes, so it
 * is hashed once and every try goes on from that state: the same hashes as hashing the whole
 * text each time, for a fraction of the work (a record is about six SHA-256 blocks, of which
 * only the last holds the nonce). Yields to the event loop now and then.
 */
export async function mineCanonicalPow(
  canonicalWithZeroNonce: string,
  minPowBits: number,
  initialNonce = 0,
): Promise<{ nonce: number; hash32: Uint8Array; hashHex: string }> {
  const marker = '"pow_nonce":0';
  const idx = canonicalWithZeroNonce.lastIndexOf(marker);
  if (idx < 0) {
    throw new Error('Canonical JSON missing "pow_nonce":0 marker');
  }
  const prefix = encoder.encode(canonicalWithZeroNonce.slice(0, idx + '"pow_nonce":'.length));
  const suffix = encoder.encode(canonicalWithZeroNonce.slice(idx + marker.length));

  if (minPowBits <= 0) {
    const nonceBytes = encoder.encode(String(initialNonce));
    const hash32 = sha256(concatBytes(prefix, nonceBytes, suffix));
    return { nonce: initialNonce, hash32, hashHex: bytesToHex(hash32) };
  }

  // The state after the part that never changes, and a buffer for the part that does.
  const fixed = sha256.create().update(prefix);
  const tail = new Uint8Array(20 + suffix.length);

  let nonce = initialNonce;
  const yieldEvery = 8_192;

  for (;;) {
    const nonceStr = String(nonce);
    const nLen = nonceStr.length;
    for (let i = 0; i < nLen; i += 1) {
      tail[i] = nonceStr.charCodeAt(i);
    }
    tail.set(suffix, nLen);

    const hash32 = fixed
      .clone()
      .update(tail.subarray(0, nLen + suffix.length))
      .digest();
    if (countLeadingZeroBits(hash32) >= minPowBits) {
      return { nonce, hash32, hashHex: bytesToHex(hash32) };
    }

    nonce += 1;
    if ((nonce & (yieldEvery - 1)) === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
}

export interface NativeSegmentSubmitPayload {
  video_id: string;
  cid: string;
  start_ms: number;
  end_ms: number;
  video_duration_ms: number;
  category: SegmentCategory;
  action_type: ActionType;
  description: string;
  service: ServiceName;
}

export type NativeVoteType = 'up' | 'down' | 'undo' | 'category';

export interface NativeSegmentVotePayload {
  target_uuid: string;
  rev: number;
  vote_type: NativeVoteType;
  category?: SegmentCategory;
  service: ServiceName;
}

export type NativeEventKind = 'segment.submit' | 'segment.vote';

export interface SignedEventV2 {
  v: 2;
  kind: NativeEventKind;
  origin: 'native';
  author: string;
  created_at: number;
  payload: NativeSegmentSubmitPayload | NativeSegmentVotePayload;
  pow_nonce: number;
  event_id: string;
  sig: string;
  pubkey: string;
}

export interface SignedDisplayProfileV1 {
  v: 1;
  subject_kind: 'pubkey';
  subject_id: string;
  display_name: string;
  rev: number;
  updated_at: number;
  signer_pubkey: string;
  pow_nonce: number;
  profile_hash: string;
  sig: string;
  pubkey: string;
}

/**
 * Builds, mines PoW, and signs a native `SignedEvent` (`v = 2`, `origin = "native"`).
 */
export async function buildSignedEventV2(
  kp: NativeHybridKeypair,
  kind: NativeEventKind,
  payload: NativeSegmentSubmitPayload | NativeSegmentVotePayload,
  createdAtMs: number,
  minPowBits: number,
): Promise<SignedEventV2> {
  const unsignedZero = {
    v: EVENT_FORMAT_VERSION,
    kind,
    origin: 'native' as const,
    author: kp.keyId,
    created_at: createdAtMs,
    payload,
    pow_nonce: 0,
  };
  const canonZero = canonicalJson(unsignedZero);
  if (encoder.encode(canonZero).length > 4096) {
    throw new Error('Event canonical JSON exceeds 4096-byte protocol limit');
  }
  const { nonce, hash32, hashHex } = await mineCanonicalPow(canonZero, minPowBits);
  const sig = signHybridDomain(kp, DOMAIN_EVENT_V2, hash32);

  return {
    v: EVENT_FORMAT_VERSION,
    kind,
    origin: 'native',
    author: kp.keyId,
    created_at: createdAtMs,
    payload,
    pow_nonce: nonce,
    event_id: hashHex,
    sig,
    pubkey: kp.pubkeyB64,
  };
}

/**
 * Builds, mines PoW, and self-signs a `SignedDisplayProfile` (`v = 1`, `subject_kind = "pubkey"`).
 * Note: `lamport_proof: ""` is included in JCS canonical hash to match `bsb-mesh/src/protocol.rs`.
 */
export async function buildSignedDisplayProfileV1(
  kp: NativeHybridKeypair,
  rawDisplayName: string,
  rev: number,
  updatedAtMs: number,
  minPowBits: number = MAX_DISPLAY_PROFILE_POW_BITS,
): Promise<SignedDisplayProfileV1> {
  const displayName = rawDisplayName.trim();
  if (!displayName || [...displayName].length > 64 || encoder.encode(displayName).length > 128) {
    throw new Error('Display name must be 1..=64 chars and <= 128 UTF-8 bytes');
  }
  if (!Number.isInteger(rev) || rev < 1 || rev > 1_000_000) {
    throw new Error('Display profile revision must be 1..=1000000');
  }
  const cappedPow = Math.min(MAX_DISPLAY_PROFILE_POW_BITS, Math.max(0, minPowBits));
  const unsignedZero = {
    v: DISPLAY_PROFILE_FORMAT_VERSION,
    subject_kind: 'pubkey' as const,
    subject_id: kp.keyId,
    display_name: displayName,
    rev,
    updated_at: updatedAtMs,
    signer_pubkey: kp.keyId,
    lamport_proof: '',
    pow_nonce: 0,
  };
  const canonZero = canonicalJson(unsignedZero);
  const { nonce, hash32, hashHex } = await mineCanonicalPow(canonZero, cappedPow);
  const sig = signHybridDomain(kp, DOMAIN_DISPLAY_PROFILE_V1, hash32);

  return {
    v: DISPLAY_PROFILE_FORMAT_VERSION,
    subject_kind: 'pubkey',
    subject_id: kp.keyId,
    display_name: displayName,
    rev,
    updated_at: updatedAtMs,
    signer_pubkey: kp.keyId,
    pow_nonce: nonce,
    profile_hash: hashHex,
    sig,
    pubkey: kp.pubkeyB64,
  };
}
