/** What every section of the settings page gets, and the parts they are built from. */
import type { ComponentChildren, RefObject } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { MessageCatalog } from '../../../i18n';
import type { MeshStatusResponse } from '../../../messaging/protocol';
import type { ExtensionSettings } from '../../../storage/schema';

export interface SectionProps {
  t: MessageCatalog;
  settings: ExtensionSettings;
  meshStatus: MeshStatusResponse | null;
  /** Saves a change of settings and says so; `silent` for changes made many times a second. */
  save: (patch: Partial<ExtensionSettings>, silent?: boolean) => Promise<ExtensionSettings>;
  /** Reads settings and nodes again from the background worker. */
  reload: () => Promise<void>;
  notify: (text: string, ok?: boolean) => void;
  setSettings: (settings: ExtensionSettings) => void;
}

/**
 * The stage a page opens with: dark, like the player it stands for (and like the pages of the
 * network's console), with the one picture of that page on it. A page without a picture has none:
 * it opens with a plain `PageHead`.
 */
export function Stage(props: {
  title: string;
  lead?: ComponentChildren;
  /** What stands at the right of the title. */
  aside?: ComponentChildren;
  /** The right half, from the title down: a picture, figures. (Under the rest on a narrow window.) */
  side?: ComponentChildren;
  class?: string;
  box?: RefObject<HTMLElement | null>;
  children?: ComponentChildren;
}) {
  const halves = props.side !== undefined;
  return (
    <section
      class={`stage${halves ? ' halves' : ''}${props.class ? ` ${props.class}` : ''}`}
      ref={props.box as never}
    >
      <div class="stage-head">
        <div>
          <h1 class="page-title">{props.title}</h1>
          {props.lead && <p class="lead">{props.lead}</p>}
        </div>
        {props.aside}
      </div>
      {halves ? <div class="stage-main">{props.children}</div> : props.children}
      {halves && <div class="stage-side">{props.side}</div>}
    </section>
  );
}

/**
 * Lets a stage scroll away except for its lower end, from the element `part` down: that stays under
 * the bar at the top, so that a change made further down the page is still seen in it. Says whether
 * only that end is left. (The page's style reads `--kept-top` and `--under-kept`.)
 */
export function useKeptEnd(box: RefObject<HTMLElement | null>, part: string): boolean {
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const stage = box.current;
    const end = stage?.querySelector<HTMLElement>(part);
    const bar = document.querySelector<HTMLElement>('.top');
    if (!stage || !end || !bar) return;
    let top = 0;
    const look = () => setStuck(stage.getBoundingClientRect().top <= top + 1);
    const measure = () => {
      top = bar.offsetHeight - end.offsetTop;
      const page = stage.parentElement!;
      page.style.setProperty('--kept-top', `${top}px`);
      page.style.setProperty('--under-kept', `${top + stage.offsetHeight}px`);
      look();
    };
    const watch = new ResizeObserver(measure);
    watch.observe(stage);
    watch.observe(bar);
    window.addEventListener('scroll', look, { passive: true });
    return () => {
      watch.disconnect();
      window.removeEventListener('scroll', look);
    };
  }, []);
  return stuck;
}

export function PageHead(props: { title: string; lead?: ComponentChildren }) {
  return (
    <header class="page-head">
      <h1 class="page-title">{props.title}</h1>
      {props.lead && <p class="lead">{props.lead}</p>}
    </header>
  );
}

/** A page of a few rows and nothing else: its title stands where a group has its own. */
export function QuietPage(props: {
  title: string;
  lead?: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <section class="group quiet-page">
      <PageHead title={props.title} lead={props.lead} />
      <div class="rows">{props.children}</div>
    </section>
  );
}

/** Rows that belong together: what they are about at the left, the rows at the right. */
export function Group(props: {
  title?: string;
  hint?: ComponentChildren;
  /** Something that goes with the title: a state, a button. */
  aside?: ComponentChildren;
  class?: string;
  children: ComponentChildren;
}) {
  return (
    <section class={`group${props.class ? ` ${props.class}` : ''}`}>
      <div class="group-about">
        {props.title && <h2 class="group-title">{props.title}</h2>}
        {props.hint && <p class="group-hint">{props.hint}</p>}
        {props.aside}
      </div>
      <div class="rows">{props.children}</div>
    </section>
  );
}

/** One setting: what it is on the left, its control on the right. */
export function Row(props: {
  label: ComponentChildren;
  hint?: ComponentChildren;
  children?: ComponentChildren;
  /** The control goes below the text instead of beside it. */
  stacked?: boolean;
  /** Told when the pointer comes to the row and leaves it: the picture above shows what it is about. */
  onPoint?: (here: boolean) => void;
}) {
  const { onPoint } = props;
  return (
    <div
      class={`row${props.stacked ? ' stacked' : ''}`}
      onMouseEnter={onPoint && (() => onPoint(true))}
      onMouseLeave={onPoint && (() => onPoint(false))}
      onFocusCapture={onPoint && (() => onPoint(true))}
      onBlurCapture={onPoint && (() => onPoint(false))}
    >
      <div class="row-text">
        <div class="row-label">{props.label}</div>
        {props.hint && <div class="row-hint">{props.hint}</div>}
      </div>
      {props.children && <div class="row-control">{props.children}</div>}
    </div>
  );
}

/** Whether the window is at least this wide, now and whenever that changes. */
export function useWide(px: number): boolean {
  const query = `(min-width: ${px}px)`;
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const changed = () => setWide(list.matches);
    changed();
    list.addEventListener('change', changed);
    return () => list.removeEventListener('change', changed);
  }, [query]);
  return wide;
}

/** Saves text as a file the browser downloads. */
export function downloadText(name: string, text: string, type = 'text/plain'): void {
  downloadBlob(name, new Blob([text], { type: `${type};charset=utf-8` }));
}

/** Saves what is in `blob` as a file the browser downloads. */
export function downloadBlob(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
