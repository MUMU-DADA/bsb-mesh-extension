/**
 * The nodes in use around this browser: the farther out, the longer they take to answer. The same
 * drawing as the console's page of a node (`src/api/dashboard.html` in the server's repository).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { MeshNodeRecord } from '../../../core/types';
import type { NodeState } from '../../../ui/node-state';
import { Identicon } from '../../../ui/Face';
import { Icon, Mark } from '../../../ui/kit';

export interface MapNode {
  node: MeshNodeRecord;
  state: NodeState;
  name: string;
  /** What is written under the name: the time it takes, or what is the matter with it. */
  says: string;
}

type Side = 'l' | 'r' | 't' | 'b' | 'tl' | 'tr' | 'bl' | 'br';

const STEPS = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
/** Where the scale begins, as a share of the way to the edge: nobody sits on the middle. */
const INNER = 0.42;
const PIC = 40;

const inMs = (ms: number) => (ms >= 1000 ? `${ms / 1000} s` : `${ms} ms`);

export function NodeMap({ nodes }: { nodes: MapNode[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const [sides, setSides] = useState<Record<string, Side | ''>>({});

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setSize([el.clientWidth, el.clientHeight]);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const [W, H] = size;
  const list = nodes.slice(0, 12);
  const n = list.length;
  const most = Math.max(10, ...list.map((x) => x.node.rttMs ?? 0));
  /** Without a time there is nothing to read off a scale. */
  const timed = list.some((x) => x.state === 'ok' && x.node.rttMs !== null);
  const step = STEPS.find((s) => s * 3 >= most) ?? Math.ceil(most / 3000) * 1000;
  const cx = W / 2;
  const cy = H / 2;
  const rx = Math.max(60, W / 2 - (W < 420 ? 60 : 104));
  const ry = Math.max(60, H / 2 - 46);
  const far = (ms: number) => INNER + (1 - INNER) * Math.min(1, ms / (step * 3));
  // Straight down stays free, whatever the number of nodes: the scale is written there.
  const start = -Math.PI / 2 + (n % 2 ? 0 : Math.PI / Math.max(1, n));
  const placed = list.map((x, i) => {
    const angle = start + (i * 2 * Math.PI) / Math.max(1, n);
    const reach = x.node.rttMs === null || x.state === 'fail' ? 1 : far(x.node.rttMs);
    const dx = reach * rx * Math.cos(angle);
    const dy = reach * ry * Math.sin(angle);
    return { ...x, dx, dy, x: cx + dx, y: cy + dy };
  });

  // A name goes to the side away from the middle; where there is no room, to the next free side.
  const key = [W, H, ...placed.map((p) => [p.name, p.says, Math.round(p.x), Math.round(p.y)].join())].join('|');
  useLayoutEffect(() => {
    if (!box.current || !W) return;
    const h = PIC / 2;
    const taken: [number, number, number, number][] = [
      [cx - 38, cy - 38, cx + 38, cy + 38],
      ...placed.map((p): [number, number, number, number] => [p.x - h - 4, p.y - h - 4, p.x + h + 4, p.y + h + 4]),
      ...(timed ? [1, 2, 3] : []).map((k): [number, number, number, number] => {
        const y = cy + far(step * k) * ry;
        return [cx - 28, y - 10, cx + 28, y + 10];
      }),
    ];
    const next: Record<string, Side | ''> = {};
    const names = [...box.current.querySelectorAll<HTMLElement>('.nm-name')];
    placed.forEach((p, i) => {
      const w = names[i]?.offsetWidth ?? 0;
      const k = names[i]?.offsetHeight ?? 0;
      const out = p.dx < 0 ? 'l' : 'r';
      const up = p.dy < 0 ? 't' : 'b';
      const down = up === 't' ? 'b' : 't';
      const over = p.y - h - 6 - k;
      const under = p.y + h + 6;
      const at: Record<Side, [number, number]> = {
        l: [p.x - h - 10 - w, p.y - k / 2],
        r: [p.x + h + 10, p.y - k / 2],
        t: [p.x - w / 2, over],
        b: [p.x - w / 2, under],
        tl: [p.x + h - w, over],
        tr: [p.x - h, over],
        bl: [p.x + h - w, under],
        br: [p.x - h, under],
      };
      const order: Side[] =
        Math.abs(p.dx) > rx * 0.16
          ? [out, up, `${up}${out}` as Side, down, `${down}${out}` as Side, out === 'l' ? 'r' : 'l']
          : [up, 'r', 'l', down];
      const side = order.find((s) => {
        const [a, b] = at[s];
        return (
          a >= 2 &&
          a + w <= W - 2 &&
          b >= 0 &&
          b + k <= H &&
          !taken.some((q) => a < q[2] && a + w > q[0] && b < q[3] && b + k > q[1])
        );
      });
      next[p.node.url] = side ?? '';
      if (side) taken.push([at[side][0], at[side][1], at[side][0] + w, at[side][1] + k]);
    });
    setSides(next);
  }, [key]);

  return (
    <div class="nm" ref={box} aria-hidden="true">
      {W > 0 &&
        [3, 2, 1].map((k) => (
          <i
            key={k}
            class={`nm-ring${k !== 2 ? ' on' : ''}`}
            style={{
              left: `${cx}px`,
              top: `${cy}px`,
              width: `${2 * far(step * k) * rx}px`,
              height: `${2 * far(step * k) * ry}px`,
            }}
          />
        ))}
      {placed.map((p, i) => (
        <i
          key={p.node.url}
          class={`nm-line ${p.state}`}
          style={{
            left: `${cx}px`,
            top: `${cy}px`,
            width: `${Math.hypot(p.dx, p.dy).toFixed(1)}px`,
            transform: `rotate(${Math.atan2(p.dy, p.dx).toFixed(4)}rad)`,
          }}
        >
          {p.state === 'ok' && <b style={{ animationDelay: `${(-(i * 1.7) % 5).toFixed(1)}s` }} />}
        </i>
      ))}
      {W > 0 &&
        timed &&
        [1, 2, 3].map((k) => (
          <span key={k} class="nm-scale" style={{ left: `${cx}px`, top: `${cy + far(step * k) * ry}px` }}>
            {inMs(step * k)}
          </span>
        ))}
      {W > 0 && (
        <span class="nm-me" style={{ left: `${cx}px`, top: `${cy}px` }}>
          <Mark size={52} />
        </span>
      )}
      {placed.map((p) => (
        <span
          key={p.node.url}
          class={`nm-node ${p.state}`}
          data-side={sides[p.node.url] ?? ''}
          style={{ left: `${p.x.toFixed(1)}px`, top: `${p.y.toFixed(1)}px` }}
        >
          {p.node.nodePubkey ? (
            <Identicon keyId={p.node.nodePubkey} size={PIC} />
          ) : (
            // Not asked yet: its key, and with it its face, is not known.
            <span class="identicon nm-new">
              <Icon name="globe" />
            </span>
          )}
          <span class="nm-name">
            <b>{p.name}</b>
            <small>{p.says}</small>
          </span>
        </span>
      ))}
    </div>
  );
}
