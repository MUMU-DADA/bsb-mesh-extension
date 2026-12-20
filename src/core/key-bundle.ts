/**
 * The keys of all identities in one file: a ZIP holding the key files the list of identities
 * downloads one by one (`bsb-mesh-identity-<first 8 characters of the ID>.key`, the node
 * software's key file: the seed as 64 hex characters on the first line), and a text that says
 * which file is which identity.
 *
 * Written without compression: the files are tiny, and a reader needs nothing but this. Read back
 * with or without compression ("deflate", by the browser's own `DecompressionStream`), since the
 * user may have unpacked the file and packed it again with another program. What the reader does
 * not know (encryption, ZIP64, other methods) is left out, never guessed at.
 */
import { parseMasterSeedHex } from './crypto';

export interface BundleFile {
  name: string;
  bytes: Uint8Array;
}

/** More than a bundle of twelve keys and a text ever holds; enough to refuse a stranger's archive. */
const MAX_FILES = 64;
const MAX_FILE_BYTES = 64 * 1024;
export const MAX_BUNDLE_BYTES = 1024 * 1024;

export function keyFileName(keyId: string): string {
  return `bsb-mesh-identity-${keyId.slice(0, 8)}.key`;
}

/** The content of a key file: what the list downloads, and what `bsb-mesh keygen` writes. */
export function keyFileText(seed: string): string {
  return `${seed}\n`;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** The time and date as ZIP keeps them (MS-DOS format, local time, two-second steps). */
function dosTime(when: Date): { time: number; date: number } {
  const year = Math.min(Math.max(when.getFullYear(), 1980), 2107);
  return {
    time: (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1),
    date: ((year - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate(),
  };
}

/** UTF-8 names: flag bit 11 says so. */
const FLAG_UTF8 = 0x0800;

export function writeZip(files: readonly BundleFile[], when: Date): Uint8Array {
  const encoder = new TextEncoder();
  const { time, date } = dosTime(when);
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const crc = crc32(file.bytes);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, FLAG_UTF8, true);
    lv.setUint16(8, 0, true); // stored
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, file.bytes.length, true);
    lv.setUint32(22, file.bytes.length, true);
    lv.setUint16(26, name.length, true);
    lv.setUint16(28, 0, true);
    local.set(name, 30);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, FLAG_UTF8, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, file.bytes.length, true);
    cv.setUint32(24, file.bytes.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    locals.push(local, file.bytes);
    centrals.push(central);
    offset += local.length + file.bytes.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + end.length);
  let at = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** Does the file start like a ZIP? */
export function isZip(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
}

async function inflateRaw(data: Uint8Array, limit: number): Promise<Uint8Array | null> {
  try {
    const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const reader = stream.getReader();
    const parts: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        await reader.cancel();
        return null;
      }
      parts.push(value);
    }
    const out = new Uint8Array(size);
    let at = 0;
    for (const part of parts) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * The files of a ZIP that can be read. Throws if this is no ZIP at all; leaves out a file it
 * cannot read (another method, damaged, too big).
 */
export async function readZip(bytes: Uint8Array): Promise<BundleFile[]> {
  if (bytes.length > MAX_BUNDLE_BYTES) throw new Error('too big');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The end record: within the last 22 bytes and a comment of at most 65535.
  let end = -1;
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 22 - 0xffff); at -= 1) {
    if (view.getUint32(at, true) === 0x06054b50) {
      end = at;
      break;
    }
  }
  if (end < 0) throw new Error('not a zip');
  const count = view.getUint16(end + 10, true);
  const centralSize = view.getUint32(end + 12, true);
  const centralAt = view.getUint32(end + 16, true);
  if (count > MAX_FILES || centralAt + centralSize > end) throw new Error('not a zip');
  const decoder = new TextDecoder();
  const out: BundleFile[] = [];
  let at = centralAt;
  for (let n = 0; n < count; n += 1) {
    if (at + 46 > end || view.getUint32(at, true) !== 0x02014b50) throw new Error('not a zip');
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const packed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const localAt = view.getUint32(at + 42, true);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + extraLength + commentLength;
    // (Bit 0: encrypted. A directory has no content.)
    if (flags & 1 || name.endsWith('/') || size > MAX_FILE_BYTES) continue;
    if (localAt + 30 > end || view.getUint32(localAt, true) !== 0x04034b50) continue;
    const dataAt =
      localAt + 30 + view.getUint16(localAt + 26, true) + view.getUint16(localAt + 28, true);
    if (dataAt + packed > end) continue;
    const data = bytes.subarray(dataAt, dataAt + packed);
    const content =
      method === 0 ? data : method === 8 ? await inflateRaw(data, MAX_FILE_BYTES) : null;
    if (!content || content.length !== size || crc32(content) !== crc) continue;
    out.push({ name, bytes: content.slice() });
  }
  return out;
}

/** The keys in the key files of a bundle (wherever in it they are), each once, in its order. */
export function seedsInBundle(files: readonly BundleFile[]): string[] {
  const decoder = new TextDecoder();
  const seeds: string[] = [];
  for (const file of files) {
    if (!/\.key$/i.test(file.name)) continue;
    const seed = parseMasterSeedHex(decoder.decode(file.bytes));
    if (seed && !seeds.includes(seed)) seeds.push(seed);
  }
  return seeds;
}
