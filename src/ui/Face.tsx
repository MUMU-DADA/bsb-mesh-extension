/** The face of an identity, on the settings page and in the popup. */
import type { AvatarBody } from '../core/avatar';
import { AvatarImage } from './AvatarImage';

/**
 * A small picture worked out from the user ID, so that an identity has a face: five by five
 * squares, mirrored, in a colour of its own. The same ID always gives the same picture.
 */
export function Identicon({ keyId, size = 44, round = false }: { keyId: string; size?: number; round?: boolean }) {
  const bytes = (keyId.match(/[0-9a-f]{2}/gi) ?? []).map((h) => parseInt(h, 16));
  const hue = bytes.length >= 2 ? ((bytes[0]! << 8) | bytes[1]!) % 360 : 210;
  const cells: { x: number; y: number }[] = [];
  for (let y = 0; y < 5; y += 1) {
    for (let x = 0; x < 3; x += 1) {
      if ((bytes[2 + y * 3 + x] ?? 0) % 2 === 0) continue;
      cells.push({ x, y });
      if (x < 2) cells.push({ x: 4 - x, y });
    }
  }
  return (
    <svg class="identicon" width={size} height={size} viewBox="0 0 7 7" aria-hidden="true">
      <rect width="7" height="7" rx={round ? 3.5 : 1.6} fill={`hsl(${hue} 60% 50% / 0.16)`} />
      {cells.map((c) => (
        <rect
          key={`${c.x}-${c.y}`}
          x={c.x + 1}
          y={c.y + 1}
          width="1.02"
          height="1.02"
          fill={`hsl(${hue} 55% 48%)`}
        />
      ))}
    </svg>
  );
}

/** The face of an identity: its picture if it has one, else the pattern of its ID. */
export function Face(props: {
  keyId: string;
  avatar: AvatarBody | null;
  size: number;
  round?: boolean;
  label?: string;
}) {
  return props.avatar ? (
    <AvatarImage avatar={props.avatar} size={props.size} round={props.round} label={props.label} />
  ) : (
    <Identicon keyId={props.keyId} size={props.size} round={props.round} />
  );
}
