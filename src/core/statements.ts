/**
 * What a key says about itself to the network: a one-line introduction (`bio`) and a picture
 * (`avatar`). The network calls these signed statements; they are for showing only and never
 * enter votes or segments (bsb-mesh `docs/PROTOCOL.md`, "Signed statements").
 *
 * Record: `{v, kind, network, signer, rev, updated_at, body, pow_nonce, hash, sig, pubkey}`.
 * `hash` is the SHA-256 of the canonical JSON of the fields before it, found with as much
 * proof-of-work as a submission needs; `sig` signs `"bsb-mesh:statement:v1:" + hash`.
 */
import type { AvatarBody } from './avatar';
import {
  canonicalJson,
  mineCanonicalPow,
  signHybridDomain,
  type NativeHybridKeypair,
} from './crypto';

export const STATEMENT_FORMAT_VERSION = 1;
export const MAX_BIO_CHARS = 160;
export const MAX_STATEMENT_REV = 1_000_000;
export const DOMAIN_STATEMENT_V1 = new TextEncoder().encode('bsb-mesh:statement:v1:');

export type StatementBody =
  | { kind: 'bio'; body: { text: string } }
  | { kind: 'avatar'; body: AvatarBody }
  /** `deactivated: true` retires the key in the network the statement is made for. */
  | { kind: 'account'; body: { deactivated: boolean } };

export interface SignedStatementV1 {
  v: 1;
  kind: 'bio' | 'avatar' | 'account';
  network: string;
  signer: string;
  rev: number;
  updated_at: number;
  body: { text: string } | AvatarBody | { deactivated: boolean };
  pow_nonce: number;
  hash: string;
  sig: string;
  pubkey: string;
}

export type BioProblem = 'too_long' | 'bad_characters';

/**
 * Characters that reorder or hide the text around them. The same set the node refuses
 * (`is_deceptive_char` in bsb-mesh `src/statements.rs`): not more, or emoji that are joined
 * from several parts would be turned away here although the network takes them.
 */
const DECEPTIVE = /[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff\ufff9-\ufffb]/u;
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/u;

/** One line, at most 160 characters, nothing invisible. Returns what is wrong, or `null`. */
export function checkBio(text: string): BioProblem | null {
  // (The second limit is the node's too: it keeps stacks of combining characters within reason.)
  if ([...text].length > MAX_BIO_CHARS || new TextEncoder().encode(text).length > MAX_BIO_CHARS * 4) {
    return 'too_long';
  }
  if (CONTROL.test(text) || DECEPTIVE.test(text)) return 'bad_characters';
  return null;
}

/** What the user typed, as it is sent: line breaks become spaces, the ends are trimmed. */
export function tidyBio(raw: string): string {
  return raw.replace(/\s*[\r\n]+\s*/g, ' ').trim();
}

export async function buildSignedStatementV1(
  kp: NativeHybridKeypair,
  network: string,
  statement: StatementBody,
  rev: number,
  updatedAtMs: number,
  minPowBits: number,
): Promise<SignedStatementV1> {
  if (!Number.isInteger(rev) || rev < 1 || rev > MAX_STATEMENT_REV) {
    throw new Error(`Statement revision must be 1..=${MAX_STATEMENT_REV}`);
  }
  const unsignedZero = {
    v: STATEMENT_FORMAT_VERSION,
    kind: statement.kind,
    network,
    signer: kp.keyId,
    rev,
    updated_at: updatedAtMs,
    body: statement.body,
    pow_nonce: 0,
  };
  const { nonce, hash32, hashHex } = await mineCanonicalPow(
    canonicalJson(unsignedZero),
    Math.max(0, minPowBits),
  );
  return {
    v: STATEMENT_FORMAT_VERSION,
    kind: statement.kind,
    network,
    signer: kp.keyId,
    rev,
    updated_at: updatedAtMs,
    body: statement.body,
    pow_nonce: nonce,
    hash: hashHex,
    sig: signHybridDomain(kp, DOMAIN_STATEMENT_V1, hash32),
    pubkey: kp.pubkeyB64,
  };
}
