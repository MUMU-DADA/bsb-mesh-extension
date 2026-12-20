import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  crc32,
  isZip,
  keyFileName,
  keyFileText,
  readZip,
  seedsInBundle,
  writeZip,
  type BundleFile,
} from '../src/core/key-bundle';

const SEED_A = 'ab'.repeat(32);
const SEED_B = 'cd'.repeat(32);
const enc = new TextEncoder();
const file = (name: string, text: string): BundleFile => ({ name, bytes: enc.encode(text) });
const text = (f: BundleFile | undefined) => new TextDecoder().decode(f?.bytes);

/** A ZIP as another program writes it: compressed ("deflate"), in a folder. */
function deflatedZip(entries: { name: string; text: string }[]): Uint8Array {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const raw = Buffer.from(entry.text, 'utf8');
    const packed = deflateRawSync(raw);
    const crc = crc32(new Uint8Array(raw));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(20, 6);
    head.writeUInt16LE(8, 10);
    head.writeUInt32LE(crc, 16);
    head.writeUInt32LE(packed.length, 20);
    head.writeUInt32LE(raw.length, 24);
    head.writeUInt16LE(name.length, 28);
    head.writeUInt32LE(offset, 42);
    parts.push(local, name, packed);
    central.push(head, name);
    offset += local.length + name.length + packed.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, dir, end]));
}

describe('the bundle of all keys', () => {
  it('holds the key files as the list downloads them, and reads back what it wrote', async () => {
    expect(keyFileName('0123456789abcdef'.repeat(4))).toBe('bsb-mesh-identity-01234567.key');
    expect(keyFileText(SEED_A)).toBe(`${SEED_A}\n`);
    const files = [
      file('README.txt', '说明：每个 .key 文件是一个身份的密钥'),
      file(keyFileName(SEED_A), keyFileText(SEED_A)),
      file(keyFileName(SEED_B), keyFileText(SEED_B)),
    ];
    const zip = writeZip(files, new Date(2026, 11, 20, 0, 31, 7));
    expect(isZip(zip)).toBe(true);
    const back = await readZip(zip);
    expect(back.map((f) => f.name)).toEqual(files.map((f) => f.name));
    expect(text(back[0])).toBe('说明：每个 .key 文件是一个身份的密钥');
    expect(seedsInBundle(back)).toEqual([SEED_A, SEED_B]);
    // Stored as it is, with the time of the export (local time, two-second steps).
    const view = new DataView(zip.buffer);
    expect(view.getUint16(8, true)).toBe(0);
    expect(view.getUint16(10, true)).toBe((0 << 11) | (31 << 5) | 3);
    expect(view.getUint16(12, true)).toBe(((2026 - 1980) << 9) | (12 << 5) | 20);
  });

  it('reads one that another program packed again, in a folder', async () => {
    const zip = deflatedZip([
      { name: 'backup/README.txt', text: 'x'.repeat(500) },
      { name: `backup/${keyFileName(SEED_B)}`, text: `${SEED_B}\r\n` },
      { name: 'backup/', text: '' },
    ]);
    const back = await readZip(zip);
    expect(back.map((f) => f.name)).toEqual(['backup/README.txt', `backup/${keyFileName(SEED_B)}`]);
    expect(seedsInBundle(back)).toEqual([SEED_B]);
  });

  it('takes from it only what is a key, each once', () => {
    expect(
      seedsInBundle([
        file('a.key', `${SEED_A}\n`),
        file('again.KEY', SEED_A),
        file('README.txt', SEED_B),
        file('broken.key', 'not a key'),
        file('upper.key', SEED_B.toUpperCase()),
      ]),
    ).toEqual([SEED_A]);
  });

  it('leaves out what it cannot read, and refuses what is no ZIP', async () => {
    const good = writeZip([file('a.key', keyFileText(SEED_A)), file('b.key', keyFileText(SEED_B))], new Date());
    // A damaged byte in the second file: that file is left out, the first one stays.
    const damaged = good.slice();
    // (The first file takes 30 + 5 + 65 bytes; the second one's text starts after its 30 + 5.)
    damaged[100 + 30 + 5] = 0x65;
    expect(seedsInBundle(await readZip(damaged))).toEqual([SEED_A]);
    // Encrypted (flag bit 0): left out.
    const locked = good.slice();
    const view = new DataView(locked.buffer);
    const dirAt = view.getUint32(locked.length - 6, true);
    view.setUint16(dirAt + 8, view.getUint16(dirAt + 8, true) | 1, true);
    expect(seedsInBundle(await readZip(locked))).toEqual([SEED_B]);
    // Not a ZIP at all.
    expect(isZip(enc.encode(SEED_A))).toBe(false);
    await expect(readZip(enc.encode(SEED_A))).rejects.toThrow();
    await expect(readZip(new Uint8Array(0))).rejects.toThrow();
  });
});
