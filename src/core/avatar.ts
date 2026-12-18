/**
 * A user's picture as the network keeps it: 32 x 32 pixels in 16 colours of the user's choice.
 * No image file, no link: 16 colours of 3 hex digits each (`rgb`, as in CSS `#rgb`) and 4 bits per
 * pixel, row by row, the left pixel in the high bits (bsb-mesh `docs/PROTOCOL.md`, statements).
 *
 * Everything here is plain arithmetic, so it runs in the settings page, in the background worker
 * and in the tests alike.
 */
import { encodeBase64UrlNoPad } from './crypto';

export const AVATAR_SIDE = 32;
export const AVATAR_PIXELS = AVATAR_SIDE * AVATAR_SIDE;
export const AVATAR_COLOURS = 16;

/** How the picture travels: inside a signed statement of kind `avatar`. */
export interface AvatarBody {
  /** 16 colours x 3 hex digits. Both fields empty: no picture. */
  palette: string;
  /** base64url (no padding) of 512 bytes. */
  pixels: string;
}

/** The picture while it is worked on. */
export interface Avatar {
  /** 16 colours, each 3 lowercase hex digits. */
  palette: string[];
  /** 1024 colour numbers (0..15), row by row. */
  pixels: Uint8Array;
}

/** The colours a new picture starts with (the same as the node's own avatar page). */
export const START_PALETTE: readonly string[] = [
  'fff', '000', '888', 'ccc', 'e33', 'f93', 'fd4', '5b4',
  '196', '3bd', '26d', '63c', 'd5a', 'fcb', 'a63', '421',
];

export const NO_AVATAR: AvatarBody = { palette: '', pixels: '' };

export function blankAvatar(): Avatar {
  return { palette: [...START_PALETTE], pixels: new Uint8Array(AVATAR_PIXELS) };
}

export function cloneAvatar(avatar: Avatar): Avatar {
  return { palette: [...avatar.palette], pixels: avatar.pixels.slice() };
}

export function isNoAvatar(body: AvatarBody | null | undefined): boolean {
  return !body || (body.palette === '' && body.pixels === '');
}

export function encodeAvatar(avatar: Avatar): AvatarBody {
  const bytes = new Uint8Array(AVATAR_PIXELS / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = ((avatar.pixels[2 * i]! & 15) << 4) | (avatar.pixels[2 * i + 1]! & 15);
  }
  return { palette: avatar.palette.join(''), pixels: encodeBase64UrlNoPad(bytes) };
}

/** The picture, or `null` if this is none (empty, or not what the network would accept). */
export function decodeAvatar(body: AvatarBody | null | undefined): Avatar | null {
  if (!body || !/^[0-9a-f]{48}$/.test(body.palette) || !/^[A-Za-z0-9_-]{683}$/.test(body.pixels)) {
    return null;
  }
  let raw: string;
  try {
    raw = atob(`${body.pixels.replace(/-/g, '+').replace(/_/g, '/')}=`);
  } catch {
    return null;
  }
  if (raw.length !== AVATAR_PIXELS / 2) {
    return null;
  }
  const pixels = new Uint8Array(AVATAR_PIXELS);
  for (let i = 0; i < raw.length; i += 1) {
    const byte = raw.charCodeAt(i);
    pixels[2 * i] = byte >> 4;
    pixels[2 * i + 1] = byte & 15;
  }
  return { palette: body.palette.match(/.{3}/g) as string[], pixels };
}

/**
 * The picture as one line of text: `<palette>.<pixels>`. The node's avatar page and
 * `bsb-mesh node set-avatar` use the same form, so a picture can be carried between them.
 */
export function avatarToCode(avatar: Avatar): string {
  const body = encodeAvatar(avatar);
  return `${body.palette}.${body.pixels}`;
}

export function avatarFromCode(code: string): Avatar | null {
  const match = /^([0-9a-f]{48})\.([A-Za-z0-9_-]{683})$/.exec(code.trim());
  return match ? decodeAvatar({ palette: match[1]!, pixels: match[2]! }) : null;
}

/** `rgb` (3 hex digits) as three numbers 0..255. */
export function colourToRgb(colour: string): [number, number, number] {
  return [0, 1, 2].map((i) => parseInt(colour[i]!, 16) * 17) as [number, number, number];
}

/** A colour as the browser's colour field gives it (`#rrggbb`) cut down to 3 hex digits. */
export function colourFromHex6(hex: string): string {
  const match = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!match) return '000';
  return match
    .slice(1)
    .map((pair) => Math.round(parseInt(pair, 16) / 17).toString(16))
    .join('');
}

export function colourToHex6(colour: string): string {
  return `#${[...colour].map((digit) => digit + digit).join('')}`;
}

/** Light enough that dark lines show on it? (For the grid of the drawing board.) */
export function isLightColour(colour: string): boolean {
  const [r, g, b] = colourToRgb(colour);
  return 3 * r + 6 * g + b >= 1150;
}

/** The picture as RGBA bytes (32 x 32 x 4), ready for a canvas. */
export function avatarToRgba(avatar: Avatar): Uint8ClampedArray {
  const colours = avatar.palette.map(colourToRgb);
  const out = new Uint8ClampedArray(AVATAR_PIXELS * 4);
  for (let i = 0; i < AVATAR_PIXELS; i += 1) {
    const [r, g, b] = colours[avatar.pixels[i]! & 15]!;
    out[4 * i] = r;
    out[4 * i + 1] = g;
    out[4 * i + 2] = b;
    out[4 * i + 3] = 255;
  }
  return out;
}

const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < AVATAR_SIDE && y < AVATAR_SIDE;

/** Paints a straight line of pixels from one square to another (what the pen does while it moves). */
export function paintLine(
  pixels: Uint8Array,
  from: readonly [number, number],
  to: readonly [number, number],
  colour: number,
): void {
  const steps = Math.max(Math.abs(from[0] - to[0]), Math.abs(from[1] - to[1]), 1);
  for (let i = 0; i <= steps; i += 1) {
    const x = Math.round(from[0] + ((to[0] - from[0]) * i) / steps);
    const y = Math.round(from[1] + ((to[1] - from[1]) * i) / steps);
    if (inside(x, y)) pixels[y * AVATAR_SIDE + x] = colour;
  }
}

/** Fills the area of one colour around a square with another. */
export function paintFill(pixels: Uint8Array, x: number, y: number, colour: number): void {
  if (!inside(x, y)) return;
  const from = pixels[y * AVATAR_SIDE + x]!;
  if (from === colour) return;
  const todo: Array<[number, number]> = [[x, y]];
  while (todo.length > 0) {
    const [u, v] = todo.pop()!;
    if (!inside(u, v) || pixels[v * AVATAR_SIDE + u] !== from) continue;
    pixels[v * AVATAR_SIDE + u] = colour;
    todo.push([u + 1, v], [u - 1, v], [u, v + 1], [u, v - 1]);
  }
}

type Point = [number, number, number];

/**
 * Turns 1024 colours (one per square, each three numbers 0..255) into a picture of 16 colours:
 * the colours are split in half along their longest side until there are 16 groups, then the
 * centres of the groups settle.
 */
export function avatarFromColours(points: readonly Point[]): Avatar {
  let groups: Point[][] = [points.slice() as Point[]];
  while (groups.length < AVATAR_COLOURS) {
    let best = -1;
    let axis = 0;
    let widest = 0;
    groups.forEach((group, index) => {
      for (let a = 0; a < 3; a += 1) {
        let low = 255;
        let high = 0;
        for (const point of group) {
          low = Math.min(low, point[a]!);
          high = Math.max(high, point[a]!);
        }
        const spread = (high - low) * Math.sqrt(group.length);
        if (spread > widest) {
          widest = spread;
          best = index;
          axis = a;
        }
      }
    });
    if (best < 0) break;
    const sorted = groups[best]!.slice().sort((p, q) => p[axis]! - q[axis]!);
    const half = sorted.length >> 1;
    groups.splice(best, 1, sorted.slice(0, half), sorted.slice(half));
  }
  const mean = (group: readonly Point[]): Point =>
    [0, 1, 2].map((a) => group.reduce((sum, p) => sum + p[a]!, 0) / group.length) as Point;
  // Green counts most, blue least: as the eye sees it.
  const distance = (p: Point, c: Point) =>
    3 * (p[0] - c[0]) ** 2 + 6 * (p[1] - c[1]) ** 2 + 2 * (p[2] - c[2]) ** 2;
  const nearest = (p: Point, centres: readonly Point[]) => {
    let at = 0;
    let least = Infinity;
    centres.forEach((centre, index) => {
      const d = distance(p, centre);
      if (d < least) {
        least = d;
        at = index;
      }
    });
    return at;
  };
  let centres = groups.filter((group) => group.length > 0).map(mean);
  for (let round = 0; round < 10; round += 1) {
    const members: Point[][] = centres.map(() => []);
    for (const point of points) members[nearest(point, centres)]!.push(point);
    centres = centres.map((centre, index) => (members[index]!.length ? mean(members[index]!) : centre));
  }
  const digit = (value: number) => Math.max(0, Math.min(15, Math.round(value / 17))).toString(16);
  const palette = [...new Set(centres.map((centre) => centre.map(digit).join('')))];
  while (palette.length < AVATAR_COLOURS) palette.push('000');
  const final = palette.map(colourToRgb) as Point[];
  const pixels = new Uint8Array(AVATAR_PIXELS);
  points.forEach((point, index) => {
    if (index < AVATAR_PIXELS) pixels[index] = nearest(point, final);
  });
  return { palette, pixels };
}
