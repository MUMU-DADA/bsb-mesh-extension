import { describe, expect, it } from 'vitest';
import {
  AVATAR_PIXELS,
  AVATAR_SIDE,
  avatarFromCode,
  avatarFromColours,
  avatarToCode,
  blankAvatar,
  colourFromHex6,
  colourToHex6,
  decodeAvatar,
  encodeAvatar,
  isNoAvatar,
  NO_AVATAR,
  paintFill,
  paintLine,
  START_PALETTE,
} from '../src/core/avatar';
import { canonicalJson, deriveNativeKeypair, signHybridDomain } from '../src/core/crypto';
import {
  buildSignedStatementV1,
  checkBio,
  DOMAIN_STATEMENT_V1,
  tidyBio,
} from '../src/core/statements';
import { freshIdentity, readStoredIdentity } from '../src/storage/schema';

describe('a picture as the network keeps it', () => {
  it('is 48 hex digits of colours and 683 characters of pixels', () => {
    const body = encodeAvatar(blankAvatar());
    expect(body.palette).toBe(START_PALETTE.join(''));
    expect(body.palette).toMatch(/^[0-9a-f]{48}$/);
    // 512 bytes in base64url without padding, as the node's strict decoder wants it.
    expect(body.pixels).toMatch(/^[A-Za-z0-9_-]{683}$/);
  });

  it('puts the left pixel into the high bits, row by row', () => {
    const avatar = blankAvatar();
    avatar.pixels[0] = 0xa;
    avatar.pixels[1] = 0x5;
    avatar.pixels[AVATAR_SIDE] = 0xf;
    const raw = atob(`${encodeAvatar(avatar).pixels.replace(/-/g, '+').replace(/_/g, '/')}=`);
    expect(raw.charCodeAt(0)).toBe(0xa5);
    expect(raw.charCodeAt(AVATAR_SIDE / 2)).toBe(0xf0);
  });

  it('comes back as it went', () => {
    const avatar = blankAvatar();
    for (let i = 0; i < AVATAR_PIXELS; i += 1) avatar.pixels[i] = (i * 7 + (i >> 5)) & 15;
    avatar.palette[3] = 'abc';
    const back = decodeAvatar(encodeAvatar(avatar));
    expect(back?.palette).toEqual(avatar.palette);
    expect(Array.from(back!.pixels)).toEqual(Array.from(avatar.pixels));
    expect(avatarFromCode(avatarToCode(avatar))?.palette).toEqual(avatar.palette);
  });

  it('reads the code the node software and its avatar page write', () => {
    // 16 colours, a dot, 683 characters: here a picture of colour 0 only.
    const code = `${START_PALETTE.join('')}.${'A'.repeat(683)}`;
    expect(Array.from(avatarFromCode(code)!.pixels).every((p) => p === 0)).toBe(true);
    expect(avatarFromCode('not a code')).toBeNull();
    expect(avatarFromCode(`${START_PALETTE.join('').toUpperCase()}.${'A'.repeat(683)}`)).toBeNull();
  });

  it('knows "no picture" from a broken one', () => {
    expect(isNoAvatar(NO_AVATAR)).toBe(true);
    expect(isNoAvatar(null)).toBe(true);
    expect(decodeAvatar(NO_AVATAR)).toBeNull();
    expect(decodeAvatar({ palette: 'fff', pixels: 'AAAA' })).toBeNull();
    expect(isNoAvatar(encodeAvatar(blankAvatar()))).toBe(false);
  });

  it('cuts the colour field\'s colours down to three digits and back', () => {
    expect(colourFromHex6('#ffffff')).toBe('fff');
    expect(colourFromHex6('#3A8DEE')).toBe('38e');
    expect(colourToHex6('38e')).toBe('#3388ee');
    expect(colourFromHex6('nonsense')).toBe('000');
  });
});

describe('drawing', () => {
  it('draws a line without gaps and stays inside the picture', () => {
    const pixels = new Uint8Array(AVATAR_PIXELS);
    paintLine(pixels, [0, 0], [31, 31], 4);
    for (let i = 0; i < AVATAR_SIDE; i += 1) expect(pixels[i * AVATAR_SIDE + i]).toBe(4);
    paintLine(pixels, [30, 2], [40, 2], 5);
    expect(pixels[2 * AVATAR_SIDE + 31]).toBe(5);
    expect(pixels.filter((p) => p === 5).length).toBe(2);
  });

  it('fills an area up to its border and no further', () => {
    const pixels = new Uint8Array(AVATAR_PIXELS);
    paintLine(pixels, [16, 0], [16, 31], 1);
    paintFill(pixels, 3, 3, 7);
    expect(pixels[5 * AVATAR_SIDE + 15]).toBe(7);
    expect(pixels[5 * AVATAR_SIDE + 16]).toBe(1);
    expect(pixels[5 * AVATAR_SIDE + 17]).toBe(0);
    expect(pixels.filter((p) => p === 7).length).toBe(16 * 32);
  });

  it('makes a picture of 16 colours from any colours', () => {
    const points: Array<[number, number, number]> = [];
    for (let i = 0; i < AVATAR_PIXELS; i += 1) {
      points.push(i % 2 === 0 ? [250, 10, 10] : [10, 10, 250]);
    }
    const avatar = avatarFromColours(points);
    expect(avatar.palette).toHaveLength(16);
    expect(avatar.palette.every((c) => /^[0-9a-f]{3}$/.test(c))).toBe(true);
    expect(avatar.palette[avatar.pixels[0]!]).toBe('f11');
    expect(avatar.palette[avatar.pixels[1]!]).toBe('11f');
    expect(decodeAvatar(encodeAvatar(avatar))).not.toBeNull();
  });
});

describe('the introduction', () => {
  it('is one trimmed line', () => {
    expect(tidyBio('  hello \n  world  ')).toBe('hello world');
    expect(checkBio('hello world')).toBeNull();
    expect(checkBio('')).toBeNull();
  });

  it('is 160 characters at most, counted as people count them', () => {
    expect(checkBio('字'.repeat(160))).toBeNull();
    expect(checkBio('字'.repeat(161))).toBe('too_long');
    expect(checkBio('😀'.repeat(160))).toBeNull();
  });

  it('refuses what the node refuses, and nothing more', () => {
    expect(checkBio('a\u0000b')).toBe('bad_characters');
    expect(checkBio('a\tb')).toBe('bad_characters');
    expect(checkBio(`a${String.fromCodePoint(0x202e)}b`)).toBe('bad_characters');
    expect(checkBio(`a${String.fromCodePoint(0x200b)}b`)).toBe('bad_characters');
    // Emoji joined from parts (zero-width joiner, variation selector) are fine for the node.
    const family = [0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467].map((c) => String.fromCodePoint(c)).join('');
    expect(checkBio(family)).toBeNull();
    expect(checkBio(`${String.fromCodePoint(0x2764)}${String.fromCodePoint(0xfe0f)}`)).toBeNull();
  });
});

describe('a signed statement', () => {
  const kp = deriveNativeKeypair('ab'.repeat(32));
  const network = 'cc'.repeat(32);

  it('carries the fields the node hashes, in its canonical form', async () => {
    const st = await buildSignedStatementV1(kp, network, { kind: 'bio', body: { text: 'hi' } }, 3, 1_800_000_000_000, 8);
    expect(Object.keys(st)).toEqual([
      'v', 'kind', 'network', 'signer', 'rev', 'updated_at', 'body', 'pow_nonce', 'hash', 'sig', 'pubkey',
    ]);
    expect(st.signer).toBe(kp.keyId);
    // What is hashed: every field before `hash`, keys sorted, no spaces.
    const canonical = canonicalJson({
      v: 1, kind: 'bio', network, signer: kp.keyId, rev: 3, updated_at: 1_800_000_000_000,
      body: { text: 'hi' }, pow_nonce: st.pow_nonce,
    });
    expect(canonical.startsWith('{"body":{"text":"hi"},"kind":"bio","network":"')).toBe(true);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical)));
    const hex = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
    expect(st.hash).toBe(hex);
    // Proof of work: 8 leading zero bits asked for.
    expect(digest[0]).toBe(0);
    // Signed over the statement's own domain. (That a node accepts it is checked against a real
    // node in the test bench.)
    expect(st.sig).toBe(signHybridDomain(kp, DOMAIN_STATEMENT_V1, digest));
    expect(st.pubkey).toBe(kp.pubkeyB64);
  });

  it('signs a picture the same way', async () => {
    const body = encodeAvatar(blankAvatar());
    const st = await buildSignedStatementV1(kp, network, { kind: 'avatar', body }, 1, 1_800_000_000_000, 4);
    expect(st.kind).toBe('avatar');
    expect(st.body).toEqual(body);
  });

  it('refuses a revision the network would refuse', async () => {
    await expect(
      buildSignedStatementV1(kp, network, { kind: 'bio', body: { text: '' } }, 0, 1, 0),
    ).rejects.toThrow();
    await expect(
      buildSignedStatementV1(kp, network, { kind: 'bio', body: { text: '' } }, 1_000_001, 1, 0),
    ).rejects.toThrow();
  });
});

describe('the identity record', () => {
  it('starts without introduction and picture, and keeps them once set', () => {
    const fresh = freshIdentity('ab'.repeat(32));
    expect(fresh).toMatchObject({ bio: null, avatar: null, bioRev: 0, avatarRev: 0 });
    const body = encodeAvatar(blankAvatar());
    const stored = readStoredIdentity({ ...fresh, bio: 'hi', bioRev: 4, avatar: body, avatarRev: 2 });
    expect(stored).toMatchObject({ bio: 'hi', bioRev: 4, avatar: body, avatarRev: 2 });
  });

  it('reads a record of an earlier version', () => {
    const old = readStoredIdentity({ masterSeedHex: 'ab'.repeat(32), displayName: 'mumu', displayProfileRev: 5 });
    expect(old).toMatchObject({ displayName: 'mumu', displayProfileRev: 5, bio: null, avatar: null });
  });
});
