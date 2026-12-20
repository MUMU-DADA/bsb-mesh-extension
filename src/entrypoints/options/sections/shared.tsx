/** What every section of the settings page gets, and the parts they are built from. */
import type { ComponentChildren } from 'preact';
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

/** A titled group of rows on one card. */
export function Group(props: { title?: string; hint?: string; children: ComponentChildren }) {
  return (
    <section class="group">
      {props.title && <h2 class="group-title">{props.title}</h2>}
      {props.hint && <p class="group-hint">{props.hint}</p>}
      <div class="card">{props.children}</div>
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
}) {
  return (
    <div class={`row${props.stacked ? ' stacked' : ''}`}>
      <div class="row-text">
        <div class="row-label">{props.label}</div>
        {props.hint && <div class="row-hint">{props.hint}</div>}
      </div>
      {props.children && <div class="row-control">{props.children}</div>}
    </div>
  );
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
