import { mineOrGone, own } from './own';

/**
 * Creates a style-isolated Shadow DOM container for injecting extension UI
 * (skip notices, segment submission bar, full-video badges) without leaking
 * or inheriting host-site CSS on Bilibili, YouTube, or future sites.
 */
export function mountShadowHost(
  parent: HTMLElement,
  hostId: string,
  stylesCss: string,
): { host: HTMLElement; shadow: ShadowRoot; mountPoint: HTMLDivElement } {
  // (A host that an earlier copy of the script left behind carries that copy's styles and
  // listeners: it is taken out, see `own.ts`.)
  const existing = mineOrGone(parent.querySelector<HTMLElement>(`#${CSS.escape(hostId)}`));
  if (existing?.shadowRoot) {
    const mountPoint =
      existing.shadowRoot.querySelector<HTMLDivElement>('[data-bsb-mesh-root]') ??
      existing.shadowRoot.appendChild(document.createElement('div'));
    return { host: existing, shadow: existing.shadowRoot, mountPoint };
  }

  const host = own(document.createElement('div'));
  host.id = hostId;
  // Inline layout rules MUST follow `all: initial` because inline styles outrank `:host`.
  host.style.cssText =
    'all:initial;position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;z-index:95;';
  const shadow = host.attachShadow({ mode: 'open' });

  const styleEl = document.createElement('style');
  styleEl.textContent = stylesCss;
  shadow.appendChild(styleEl);

  const mountPoint = document.createElement('div');
  mountPoint.setAttribute('data-bsb-mesh-root', 'true');
  mountPoint.style.cssText = 'position:relative;width:100%;height:100%;pointer-events:none;';
  shadow.appendChild(mountPoint);

  parent.appendChild(host);
  return { host, shadow, mountPoint };
}
