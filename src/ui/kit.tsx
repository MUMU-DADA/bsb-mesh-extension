/**
 * The few parts every surface of the extension shares: the mark, icons, a switch. Their looks are
 * in `pages.css` for the extension's own pages and in `player-overlay.css.ts` inside the player.
 */
/**
 * The mark of bsb-mesh: three nodes holding one in their middle. Same drawing as the icon.
 * `flat` leaves the gradient out: inside a video page nothing may depend on an element ID.
 */
export function Mark({ size = 26, flat = false }: { size?: number; flat?: boolean }) {
  return (
    <svg class="mark" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      {!flat && (
        <defs>
          <linearGradient id="bsb-mark-tile" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#3a8dee" />
            <stop offset="1" stop-color="#1f6fd3" />
          </linearGradient>
        </defs>
      )}
      <rect width="48" height="48" rx="11" fill={flat ? '#2f82e6' : 'url(#bsb-mark-tile)'} />
      <g transform="translate(24 24) scale(1.45) translate(-13 -11.9)">
        <path
          d="M13 4.5 5 18.5h16zM13 4.5v9.3M5 18.5l8-4.7 8 4.7"
          fill="none"
          stroke="#fff"
          stroke-width="1.7"
          stroke-linejoin="round"
          opacity=".62"
        />
        <circle cx="13" cy="4.5" r="2.7" fill="#fff" />
        <circle cx="5" cy="18.5" r="2.7" fill="#fff" />
        <circle cx="21" cy="18.5" r="2.7" fill="#fff" />
        <circle cx="13" cy="13.8" r="2.2" fill="#2a7ce0" stroke="#fff" stroke-width="1.7" />
      </g>
    </svg>
  );
}

/** Line icons on a 16-unit grid; `d` may hold several sub-paths. */
const ICONS = {
  sliders: 'M2 4.5h5M11 4.5h3M2 11.5h3M9 11.5h5M9 2.8v3.4M7 9.8v3.4',
  tags: 'M2.5 8.3V3.5a1 1 0 0 1 1-1h4.8l5.2 5.2a1 1 0 0 1 0 1.4l-4.2 4.2a1 1 0 0 1-1.4 0zM5.6 5.6h.01',
  keyboard:
    'M2.5 4h11a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM4.5 6.8h.01M7 6.8h.01M9.5 6.8h.01M12 6.8h.01M5.5 9.5h5',
  heart:
    'M8 13.3S2.5 10 2.5 6.3A2.8 2.8 0 0 1 8 5.2a2.8 2.8 0 0 1 5.5 1.1C13.5 10 8 13.3 8 13.3z',
  nodes:
    'M8 5.2v2.9M6.6 9.4 4.6 11M9.4 9.4l2 1.6M8 2.2a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM3.5 10.8a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM12.5 10.8a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z',
  user: 'M8 8a2.7 2.7 0 1 0 0-5.4A2.7 2.7 0 0 0 8 8zM2.8 13.5c.6-2.3 2.7-3.5 5.2-3.5s4.6 1.2 5.2 3.5',
  shield: 'M8 2 3 4v3.8c0 3 2.1 5.2 5 6.2 2.9-1 5-3.2 5-6.2V4zM5.8 8l1.6 1.6 2.9-3.2',
  archive: 'M2.5 6h11v6.5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1zM1.5 2.8h13V6h-13zM6.5 8.8h3',
  info: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 7.3v3.7M8 5h.01',
  refresh: 'M13.3 8a5.3 5.3 0 1 1-1.6-3.8M13.5 2.3v2.7h-2.7',
  list: 'M6 4h7.5M6 8h7.5M6 12h7.5M2.8 4h.01M2.8 8h.01M2.8 12h.01',
  bracket: 'M5.5 2.8h-2.5v10.4h2.5M10.5 2.8h2.5v10.4h-2.5M8 8h.01',
  chevron: 'm6 3.5 4.5 4.5-4.5 4.5',
  copy: 'M6 6h7v7.5H6zM3 10V2.5h7',
  download: 'M8 2.5v8M4.8 7.5 8 10.7l3.2-3.2M3 13.5h10',
  upload: 'M8 10.7v-8M4.8 5.7 8 2.5l3.2 3.2M3 13.5h10',
  key: 'M5.3 13a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6zM7.3 8.2l5.7-5.7M10.8 4.7l1.7 1.7M9.2 6.3l1.2 1.2',
  check: 'm3.5 8.5 3 3 6-7',
  warn: 'M8 2.5 14.2 13H1.8zM8 6.5v3.2M8 11.3h.01',
  trash: 'M3 4.5h10M6.3 4.5V2.8h3.4v1.7M4.3 4.5l.6 8.7h6.2l.6-8.7',
  pin: 'M8 10v4M5.3 2.5h5.4l-.8 3.8 2.1 3.2H4l2.1-3.2z',
  plus: 'M8 3v10M3 8h10',
  eye: 'M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8zM8 9.8a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z',
  external: 'M6.5 3.5h-3v9h9v-3M9.3 2.5h4.2v4.2M13.5 2.5l-6 6',
  video: 'M2.5 3.5h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1zM6.8 6l3.2 2-3.2 2z',
  pause: 'M5.5 3.5v9M10.5 3.5v9',
  sparkle: 'M8 2.5l1.3 3.2 3.2 1.3-3.2 1.3L8 11.5 6.7 8.3 3.5 7l3.2-1.3z',
  close: 'M4 4l8 8M12 4l-8 8',
  play: 'M5.5 3.3 12.5 8l-7 4.7z',
  undo: 'M5.3 3.3 2.5 6l2.8 2.8M2.5 6h7a3.6 3.6 0 0 1 0 7.2H6',
  thumbUp:
    'M5.5 13.5h-2a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h2zM5.5 7l2.3-4.5a1.6 1.6 0 0 1 1.7 1.9L9.1 7h3.3a1.3 1.3 0 0 1 1.3 1.6l-.9 3.8a1.5 1.5 0 0 1-1.4 1.1H5.5',
  thumbDown:
    'M5.5 2.5h-2a1 1 0 0 0-1 1V8a1 1 0 0 0 1 1h2zM5.5 9l2.3 4.5a1.6 1.6 0 0 0 1.7-1.9L9.1 9h3.3a1.3 1.3 0 0 0 1.3-1.6l-.9-3.8a1.5 1.5 0 0 0-1.4-1.1H5.5',
  edit: 'M3 13l.6-2.8 7.2-7.2a1.2 1.2 0 0 1 1.7 0l.5.5a1.2 1.2 0 0 1 0 1.7L5.8 12.4zM9.8 4l2.2 2.2',
  lock: 'M4.5 7.2h7a1 1 0 0 1 1 1v4.3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1V8.2a1 1 0 0 1 1-1zM5.8 7.2V5.2a2.2 2.2 0 0 1 4.4 0v2',
  bolt: 'M8.8 1.8 3.5 9h4l-.7 5.2L12.5 7h-4z',
  target:
    'M8 13.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM8 9.6a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2z',
  mute: 'M2.5 6.2h2.3L8 3.5v9L4.8 9.8H2.5zM10.5 6l3.5 4M14 6l-3.5 4',
  skipNext: 'M3.5 3.5l6 4.5-6 4.5zM12.5 3.5v9',
  pointer: 'M4 2.6 12.6 7.4 8.9 8.7l-1.4 3.7z',
  ban: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM3.8 3.8l8.4 8.4',
  bucket:
    'M3.5 8.5 8 4l4.5 4.5-4 4a1.4 1.4 0 0 1-2 0L3.5 9.5a.7.7 0 0 1 0-1zM8 4 6.5 2.5M13.5 11.3s-1 1.3-1 2a1 1 0 0 0 2 0c0-.7-1-2-1-2z',
  dropper:
    'M10.5 2.5a1.6 1.6 0 0 1 2.3 0l.7.7a1.6 1.6 0 0 1 0 2.3L11.7 7.3 8.7 4.3zM9.7 5.3 4 11l-.5 2.5 2.5-.5 5.7-5.7',
  grid: 'M2.5 2.5h11v11h-11zM2.5 6.2h11M2.5 9.8h11M6.2 2.5v11M9.8 2.5v11',
  globe:
    'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM2.3 6h11.4M2.3 10h11.4M8 2C6.3 3.7 5.5 5.7 5.5 8s.8 4.3 2.5 6M8 2c1.7 1.7 2.5 3.7 2.5 6s-.8 4.3-2.5 6',
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size }: { name: IconName; size?: number }) {
  return (
    <svg
      class="ico"
      viewBox="0 0 16 16"
      aria-hidden="true"
      style={size ? { width: `${size}px`, height: `${size}px` } : undefined}
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

export function Switch(props: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  small?: boolean;
  disabled?: boolean;
}) {
  return (
    <label class={`switch${props.small ? ' small' : ''}`} title={props.label}>
      <input
        type="checkbox"
        role="switch"
        aria-label={props.label}
        checked={props.checked}
        disabled={props.disabled}
        onChange={(e) => props.onChange((e.target as HTMLInputElement).checked)}
      />
      <span />
    </label>
  );
}
