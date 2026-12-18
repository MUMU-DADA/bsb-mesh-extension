/**
 * The drawing board for the user's picture: 32 x 32 squares, 16 colours of the user's choice.
 * Draw by hand, or let an image be turned into such a picture and touch it up. What is saved is
 * the picture as numbers (`core/avatar.ts`); no image file ever leaves the browser.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  AVATAR_SIDE,
  avatarFromCode,
  avatarFromColours,
  avatarToCode,
  blankAvatar,
  cloneAvatar,
  colourFromHex6,
  colourToHex6,
  decodeAvatar,
  encodeAvatar,
  isLightColour,
  paintFill,
  paintLine,
  type Avatar,
  type AvatarBody,
} from '../../../core/avatar';
import type { MessageCatalog } from '../../../i18n';
import { AvatarImage } from '../../../ui/AvatarImage';
import { Icon, type IconName } from '../../../ui/kit';

type Tool = 'pen' | 'fill' | 'pick';
type Cell = readonly [number, number];

const N = AVATAR_SIDE;
const UNDO_STEPS = 60;
/** The image is first drawn this many times larger than the picture, then averaged per square. */
const SAMPLE = 8;

/** Turns an image into 1024 colours, one per square, and those into a picture of 16 colours. */
function pictureFromImage(image: HTMLImageElement, zoom: number, across: number, down: number): Avatar {
  const side = Math.min(image.naturalWidth, image.naturalHeight) / zoom;
  const big = document.createElement('canvas');
  big.width = N * SAMPLE;
  big.height = N * SAMPLE;
  const context = big.getContext('2d', { willReadFrequently: true })!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, big.width, big.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    image,
    (image.naturalWidth - side) * across,
    (image.naturalHeight - side) * down,
    side,
    side,
    0,
    0,
    big.width,
    big.height,
  );
  const data = context.getImageData(0, 0, big.width, big.height).data;
  const points: Array<[number, number, number]> = [];
  for (let y = 0; y < N; y += 1) {
    for (let x = 0; x < N; x += 1) {
      const sum = [0, 0, 0];
      for (let j = 0; j < SAMPLE; j += 1) {
        for (let i = 0; i < SAMPLE; i += 1) {
          const at = 4 * ((y * SAMPLE + j) * big.width + x * SAMPLE + i);
          sum[0]! += data[at]!;
          sum[1]! += data[at + 1]!;
          sum[2]! += data[at + 2]!;
        }
      }
      points.push(sum.map((value) => value / (SAMPLE * SAMPLE)) as [number, number, number]);
    }
  }
  return avatarFromColours(points);
}

export function AvatarEditor(props: {
  t: MessageCatalog;
  initial: AvatarBody | null;
  saving: boolean;
  onSave: (avatar: AvatarBody) => void;
  onClose: () => void;
}) {
  const { t } = props;
  const e = t.options.identity.editor;
  const [avatar, setAvatar] = useState<Avatar>(() => decodeAvatar(props.initial) ?? blankAvatar());
  const [past, setPast] = useState<Avatar[]>([]);
  const [selected, setSelected] = useState(1);
  const [tool, setTool] = useState<Tool>('pen');
  const [grid, setGrid] = useState(true);
  const [hover, setHover] = useState<Cell | null>(null);
  const [source, setSource] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState({ zoom: 1, across: 0.5, down: 0.5 });
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState('');
  const board = useRef<HTMLCanvasElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const stroke = useRef<Cell | null>(null);

  /** Remembers the picture as it is, so that the next change can be undone. */
  const remember = () => setPast((steps) => [...steps.slice(-(UNDO_STEPS - 1)), cloneAvatar(avatar)]);

  const change = (make: (next: Avatar) => void) =>
    setAvatar((current) => {
      const next = cloneAvatar(current);
      make(next);
      return next;
    });

  const undo = () => {
    const last = past[past.length - 1];
    if (!last) return;
    setAvatar(last);
    setPast(past.slice(0, -1));
  };

  useEffect(() => {
    dialog.current?.focus();
  }, []);

  // The board: every square, the grid, the square under the pointer, and the circle that shows
  // what is left where pictures are shown round.
  useEffect(() => {
    const canvas = board.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const dpr = window.devicePixelRatio || 1;
    // Whole screen pixels per square, or the lines come out uneven.
    const cell = Math.max(6, Math.round(((canvas.clientWidth || 384) * dpr) / N));
    if (canvas.width !== cell * N) {
      canvas.width = cell * N;
      canvas.height = cell * N;
    }
    for (let y = 0; y < N; y += 1) {
      for (let x = 0; x < N; x += 1) {
        context.fillStyle = `#${avatar.palette[avatar.pixels[y * N + x]!]}`;
        context.fillRect(x * cell, y * cell, cell, cell);
      }
    }
    if (grid) {
      // Dark lines on light squares, light lines on dark ones; a heavier line every 8 squares.
      const light = avatar.palette.map(isLightColour);
      const thin = Math.max(1, Math.round(dpr));
      for (let y = 0; y < N; y += 1) {
        for (let x = 0; x < N; x += 1) {
          const ink = light[avatar.pixels[y * N + x]!] ? '0,0,0,' : '255,255,255,';
          if (x < N - 1) {
            const heavy = x % 8 === 7;
            context.fillStyle = `rgba(${ink}${heavy ? 0.5 : 0.24})`;
            const width = heavy ? 2 * thin : thin;
            context.fillRect((x + 1) * cell - width, y * cell, width, cell);
          }
          if (y < N - 1) {
            const heavy = y % 8 === 7;
            context.fillStyle = `rgba(${ink}${heavy ? 0.5 : 0.24})`;
            const width = heavy ? 2 * thin : thin;
            context.fillRect(x * cell, (y + 1) * cell - width, cell, width);
          }
        }
      }
    }
    if (hover) {
      const [x, y] = hover;
      const width = Math.max(2, Math.round(2 * dpr));
      context.lineWidth = width;
      context.strokeStyle = '#000';
      context.strokeRect(x * cell - width / 2, y * cell - width / 2, cell + width, cell + width);
      context.strokeStyle = '#fff';
      context.strokeRect(x * cell + width / 2, y * cell + width / 2, cell - width, cell - width);
    }
    context.lineWidth = Math.max(1, dpr);
    context.strokeStyle = 'rgba(128,128,128,.85)';
    context.setLineDash([7 * dpr, 7 * dpr]);
    context.beginPath();
    context.arc(canvas.width / 2, canvas.height / 2, canvas.width / 2 - 1, 0, 2 * Math.PI);
    context.stroke();
    context.setLineDash([]);
  }, [avatar, grid, hover]);

  const cellAt = (event: PointerEvent): Cell => {
    const rect = board.current!.getBoundingClientRect();
    const index = (value: number) => Math.max(0, Math.min(N - 1, Math.floor(value * N)));
    return [
      index((event.clientX - rect.left) / rect.width),
      index((event.clientY - rect.top) / rect.height),
    ];
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const at = cellAt(event);
    if (tool === 'pick') {
      setSelected(avatar.pixels[at[1] * N + at[0]]!);
      setTool('pen');
      return;
    }
    remember();
    if (tool === 'fill') {
      change((next) => paintFill(next.pixels, at[0], at[1], selected));
      return;
    }
    board.current?.setPointerCapture(event.pointerId);
    stroke.current = at;
    change((next) => paintLine(next.pixels, at, at, selected));
  };

  const onPointerMove = (event: PointerEvent) => {
    const at = cellAt(event);
    if (!hover || hover[0] !== at[0] || hover[1] !== at[1]) setHover(at);
    const from = stroke.current;
    if (from && (from[0] !== at[0] || from[1] !== at[1])) {
      change((next) => paintLine(next.pixels, from, at, selected));
      stroke.current = at;
    }
  };

  const endStroke = () => {
    stroke.current = null;
  };

  const loadFile = (file: File | undefined) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const start = { zoom: 1, across: 0.5, down: 0.5 };
      remember();
      setSource(image);
      setCrop(start);
      setAvatar(pictureFromImage(image, start.zoom, start.across, start.down));
      setProblem('');
      URL.revokeObjectURL(url);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      setProblem(e.badFile);
    };
    image.src = url;
  };

  const recrop = (next: typeof crop) => {
    setCrop(next);
    if (source) setAvatar(pictureFromImage(source, next.zoom, next.across, next.down));
  };

  const applyCode = () => {
    const made = avatarFromCode(code);
    if (!made) {
      setProblem(e.codeBad);
      return;
    }
    remember();
    setAvatar(made);
    setSource(null);
    setProblem('');
  };

  const toolButton = (name: Tool, icon: IconName, label: string) => (
    <button
      type="button"
      class="tool"
      aria-pressed={tool === name}
      title={label}
      aria-label={label}
      onClick={() => setTool(name)}
    >
      <Icon name={icon} />
    </button>
  );

  const slider = (label: string, key: keyof typeof crop, min: number, max: number) => (
    <label class="slider">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step="0.01"
        value={crop[key]}
        onInput={(event) =>
          recrop({ ...crop, [key]: Number((event.target as HTMLInputElement).value) })
        }
      />
    </label>
  );

  return (
    <div
      class="modal-back"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !props.saving) props.onClose();
      }}
    >
      <div
        class="modal"
        role="dialog"
        aria-modal="true"
        aria-label={e.title}
        tabIndex={-1}
        ref={dialog}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !props.saving) props.onClose();
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
            event.preventDefault();
            undo();
          }
        }}
      >
        <header class="modal-head">
          <strong>{e.title}</strong>
          <button
            type="button"
            class="btn quiet icon-only"
            title={t.common.cancel}
            aria-label={t.common.cancel}
            disabled={props.saving}
            onClick={props.onClose}
          >
            <Icon name="close" />
          </button>
        </header>

        <div class="modal-body editor">
          <canvas
            ref={board}
            class={`board tool-${tool}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endStroke}
            onPointerCancel={endStroke}
            onPointerLeave={() => setHover(null)}
          />

          <div class="editor-side">
            <div class="tools">
              {toolButton('pen', 'edit', e.pen)}
              {toolButton('fill', 'bucket', e.fill)}
              {toolButton('pick', 'dropper', e.pick)}
              <span class="tools-gap" />
              <button
                type="button"
                class="tool"
                title={e.undo}
                aria-label={e.undo}
                disabled={past.length === 0}
                onClick={undo}
              >
                <Icon name="undo" />
              </button>
              <button
                type="button"
                class="tool"
                aria-pressed={grid}
                title={e.grid}
                aria-label={e.grid}
                onClick={() => setGrid(!grid)}
              >
                <Icon name="grid" />
              </button>
              <button
                type="button"
                class="tool"
                title={e.clear}
                aria-label={e.clear}
                onClick={() => {
                  remember();
                  change((next) => next.pixels.fill(selected));
                }}
              >
                <Icon name="trash" />
              </button>
            </div>

            <div>
              <div class="editor-label">
                <span>{e.colours}</span>
                <label class="colour-change" title={e.changeColour}>
                  <span class="swatch-now" style={{ background: `#${avatar.palette[selected]}` }} />
                  {e.changeColour}
                  <input
                    type="color"
                    value={colourToHex6(avatar.palette[selected]!)}
                    onFocus={remember}
                    onInput={(event) => {
                      const colour = colourFromHex6((event.target as HTMLInputElement).value);
                      change((next) => {
                        next.palette[selected] = colour;
                      });
                    }}
                  />
                </label>
              </div>
              <div class="swatches">
                {avatar.palette.map((colour, index) => (
                  <button
                    type="button"
                    key={index}
                    class="swatch"
                    aria-pressed={index === selected}
                    aria-label={`#${colour}`}
                    title={`#${colour}`}
                    style={{ background: `#${colour}` }}
                    onClick={() => setSelected(index)}
                  />
                ))}
              </div>
            </div>

            <div>
              <label class="btn small file-btn">
                <Icon name="upload" />
                {e.fromPicture}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) => {
                    const input = event.target as HTMLInputElement;
                    loadFile(input.files?.[0]);
                    input.value = '';
                  }}
                />
              </label>
              {source && (
                <div class="sliders">
                  {slider(e.zoom, 'zoom', 1, 4)}
                  {slider(e.moveAcross, 'across', 0, 1)}
                  {slider(e.moveDown, 'down', 0, 1)}
                </div>
              )}
            </div>

            <div>
              <div class="editor-label">
                <span>{e.preview}</span>
              </div>
              <div class="previews">
                <AvatarImage avatar={avatar} size={64} round />
                <AvatarImage avatar={avatar} size={40} />
                <AvatarImage avatar={avatar} size={28} round />
                <AvatarImage avatar={avatar} size={20} round />
              </div>
              <p class="editor-hint">
                {e.roundHint} {e.qrHint}
              </p>
            </div>

            <details class="code-box">
              <summary>{e.code}</summary>
              <p class="editor-hint">{e.codeHint}</p>
              <textarea
                class="input mono"
                rows={3}
                spellcheck={false}
                value={code}
                placeholder={avatarToCode(avatar)}
                onInput={(event) => setCode((event.target as HTMLTextAreaElement).value)}
              />
              <div class="inline">
                <button type="button" class="btn small" disabled={!code.trim()} onClick={applyCode}>
                  {e.codeApply}
                </button>
                <button
                  type="button"
                  class="btn small"
                  onClick={() => void navigator.clipboard.writeText(avatarToCode(avatar))}
                >
                  <Icon name="copy" />
                  {t.common.copy}
                </button>
              </div>
            </details>

            {problem && (
              <p class="editor-problem" role="alert">
                {problem}
              </p>
            )}
          </div>
        </div>

        <footer class="modal-foot">
          <button type="button" class="btn" disabled={props.saving} onClick={props.onClose}>
            {t.common.cancel}
          </button>
          <button
            type="button"
            class="btn primary"
            disabled={props.saving}
            onClick={() => props.onSave(encodeAvatar(avatar))}
          >
            {props.saving ? e.saving : e.save}
          </button>
        </footer>
      </div>
    </div>
  );
}
