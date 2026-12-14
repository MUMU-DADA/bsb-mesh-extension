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
  const existing = parent.querySelector<HTMLElement>(`#${CSS.escape(hostId)}`);
  if (existing?.shadowRoot) {
    const mountPoint =
      existing.shadowRoot.querySelector<HTMLDivElement>('[data-bsb-mesh-root]') ??
      existing.shadowRoot.appendChild(document.createElement('div'));
    return { host: existing, shadow: existing.shadowRoot, mountPoint };
  }

  const host = document.createElement('div');
  host.id = hostId;
  host.style.all = 'initial';
  const shadow = host.attachShadow({ mode: 'open' });

  const styleEl = document.createElement('style');
  styleEl.textContent = stylesCss;
  shadow.appendChild(styleEl);

  const mountPoint = document.createElement('div');
  mountPoint.setAttribute('data-bsb-mesh-root', 'true');
  shadow.appendChild(mountPoint);

  parent.appendChild(host);
  return { host, shadow, mountPoint };
}
