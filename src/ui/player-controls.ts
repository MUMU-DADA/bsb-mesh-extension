const CTRL_WRAPPER_ID = 'bsb-mesh-player-controls';

export interface PlayerControlHandlers {
  onTogglePanel: () => void;
  onToggleMark: () => void;
  onJumpPoi: () => void;
}

export interface PlayerControlState {
  segmentCount: number;
  draftCount: number;
  isMarking: boolean;
  hasPoi: boolean;
  buttonWidth: number;
  buttonHeight: number;
  alignSelf: 'flex-start' | 'center';
  iconSize: number;
  margin: string;
  enabled: boolean;
  tooltips: {
    markStart: string;
    markEnd: string;
    panel: string;
    poi: string;
  };
}

const SVG_NS = 'http://www.w3.org/2000/svg';

type SvgAttrs = Record<string, string | number>;

function svgEl(name: string, attrs: SvgAttrs): SVGElement {
  const el = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, String(value));
  }
  return el;
}

/** An icon drawn with strokes in the button's own colour. Built node by node, never from text. */
function strokedIcon(size: number, viewBox: string, shapes: readonly [string, SvgAttrs][]): SVGElement {
  const svg = svgEl('svg', {
    viewBox,
    width: size,
    height: size,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.8,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
  svg.style.display = 'block';
  svg.style.flexShrink = '0';
  for (const [name, attrs] of shapes) {
    svg.appendChild(svgEl(name, attrs));
  }
  return svg;
}

const SOLID: SvgAttrs = { fill: 'currentColor', stroke: 'none' };

/** The mark of bsb-mesh in one colour: three nodes holding one in their middle. */
function makeMeshIcon(size: number): SVGElement {
  return strokedIcon(size, '1 -0.5 24 24', [
    ['path', { d: 'M13 4.5 5 18.5h16zM13 4.5v9.3M5 18.5l8-4.7 8 4.7', 'stroke-width': 1.5, opacity: 0.6 }],
    ['circle', { cx: 13, cy: 4.5, r: 2.3, ...SOLID }],
    ['circle', { cx: 5, cy: 18.5, r: 2.3, ...SOLID }],
    ['circle', { cx: 21, cy: 18.5, r: 2.3, ...SOLID }],
    ['circle', { cx: 13, cy: 13.8, r: 2, ...SOLID }],
  ]);
}

/** "Start a mark": a ring with a dot. */
function makeMarkIdleIcon(size: number): SVGElement {
  return strokedIcon(Math.max(15, size - 1), '0 0 24 24', [
    ['circle', { cx: 12, cy: 12, r: 8 }],
    ['circle', { cx: 12, cy: 12, r: 2.8, ...SOLID }],
  ]);
}

/** "End the mark": a ring with a square. */
function makeMarkActiveIcon(size: number): SVGElement {
  return strokedIcon(Math.max(15, size - 1), '0 0 24 24', [
    ['circle', { cx: 12, cy: 12, r: 8 }],
    ['rect', { x: 8.7, y: 8.7, width: 6.6, height: 6.6, rx: 1.4, ...SOLID }],
  ]);
}

/** "Jump to the highlight": a bolt. */
function makePoiIcon(size: number): SVGElement {
  const s = Math.max(15, size - 2);
  const svg = svgEl('svg', { viewBox: '0 0 24 24', width: s, height: s, fill: 'currentColor' });
  svg.style.display = 'block';
  svg.style.flexShrink = '0';
  svg.appendChild(svgEl('path', { d: 'M13 2 4.5 13.5h5.8L9 22l9.5-12h-5.8z' }));
  return svg;
}

/**
 * Puts an icon into its place, unless the same one is there already (the buttons are brought up
 * to date often; the icon changes only with its kind or its size).
 */
function showIcon(host: HTMLElement, key: string, make: () => SVGElement): void {
  if (host.dataset.bsbIconKey === key && host.firstElementChild) {
    return;
  }
  host.replaceChildren(make());
  host.dataset.bsbIconKey = key;
}

const IDLE_COLOR = 'rgba(255,255,255,0.88)';
const HIGHLIGHT_COLOR = '#fbb315';
const MARKING_COLOR = '#f0585a';
const COUNT_COLOR = '#338ced';
const DRAFT_COLOR = '#fbb315';

/**
 * Puts three buttons into the site player's own control bar, sized like the site's:
 * - jump to the highlight (only when the video has one),
 * - start / end a mark (red, with a square, while marking),
 * - open the panel (with the number of segments, or of segments waiting to be submitted).
 */
export function syncPlayerControlButtons(
  controlsBar: HTMLElement | null,
  state: PlayerControlState,
  handlers: PlayerControlHandlers,
): void {
  if (!controlsBar) return;
  let wrapper = controlsBar.querySelector<HTMLDivElement>(`#${CTRL_WRAPPER_ID}`);

  if (!state.enabled) {
    wrapper?.remove();
    return;
  }

  const { buttonWidth, buttonHeight, alignSelf, iconSize, margin } = state;

  if (!wrapper) {
    wrapper = document.createElement('div');
    wrapper.id = CTRL_WRAPPER_ID;

    const setupBtn = (btn: HTMLButtonElement) => {
      btn.style.cssText =
        'position:relative;display:inline-flex;align-items:center;justify-content:center;background:transparent;border:none;color:rgba(255,255,255,0.88);cursor:pointer;outline-offset:-2px;padding:0;margin:0;border-radius:6px;line-height:1;box-sizing:border-box;transition:background 0.15s ease,color 0.15s ease,transform 0.12s ease;';
      btn.addEventListener('mouseenter', () => {
        if (btn.dataset.bsbActive !== '1') {
          btn.style.background = 'rgba(255,255,255,0.14)';
          btn.style.color = '#ffffff';
        }
      });
      btn.addEventListener('mouseleave', () => {
        if (btn.dataset.bsbActive !== '1') {
          btn.style.background = 'transparent';
          btn.style.color =
            btn.dataset.bsbRole === 'poi' ? HIGHLIGHT_COLOR : IDLE_COLOR;
        }
      });
    };

    const poiBtn = document.createElement('button');
    poiBtn.type = 'button';
    poiBtn.dataset.bsbRole = 'poi';
    setupBtn(poiBtn);
    poiBtn.style.color = HIGHLIGHT_COLOR;
    poiBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onJumpPoi();
    });

    const markBtn = document.createElement('button');
    markBtn.type = 'button';
    markBtn.dataset.bsbRole = 'mark';
    setupBtn(markBtn);
    markBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onToggleMark();
    });

    const panelBtn = document.createElement('button');
    panelBtn.type = 'button';
    panelBtn.dataset.bsbRole = 'panel';
    setupBtn(panelBtn);
    const panelIcon = document.createElement('span');
    panelIcon.dataset.bsbIcon = '1';
    panelIcon.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;';
    const badge = document.createElement('span');
    badge.dataset.bsbBadge = '1';
    badge.style.cssText =
      'display:none;position:absolute;min-width:13px;height:13px;padding:0 3px;border-radius:999px;background:#338ced;color:#fff;font-size:9px;font-weight:700;font-family:system-ui,-apple-system,sans-serif;line-height:13px;text-align:center;box-sizing:border-box;box-shadow:0 1px 3px rgba(0,0,0,0.45);pointer-events:none;';
    panelBtn.appendChild(panelIcon);
    panelBtn.appendChild(badge);
    panelBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onTogglePanel();
    });

    wrapper.appendChild(poiBtn);
    wrapper.appendChild(markBtn);
    wrapper.appendChild(panelBtn);
    controlsBar.prepend(wrapper);
  }

  wrapper.style.cssText = `display:inline-flex;align-items:center;align-self:${alignSelf};flex-shrink:0;gap:2px;margin:${margin};vertical-align:middle;height:${buttonHeight}px;line-height:${buttonHeight}px;pointer-events:auto;`;

  const applyButtonBox = (btn: HTMLButtonElement) => {
    btn.style.width = `${buttonWidth}px`;
    btn.style.height = `${buttonHeight}px`;
  };

  const poiBtn = wrapper.querySelector<HTMLButtonElement>('[data-bsb-role="poi"]');
  if (poiBtn) {
    applyButtonBox(poiBtn);
    poiBtn.style.display = state.hasPoi ? 'inline-flex' : 'none';
    poiBtn.title = state.tooltips.poi;
    showIcon(poiBtn, `poi-${iconSize}`, () => makePoiIcon(iconSize));
  }

  const markBtn = wrapper.querySelector<HTMLButtonElement>('[data-bsb-role="mark"]');
  if (markBtn) {
    applyButtonBox(markBtn);
    markBtn.dataset.bsbActive = state.isMarking ? '1' : '0';
    markBtn.title = state.isMarking ? state.tooltips.markEnd : state.tooltips.markStart;
    showIcon(markBtn, `${state.isMarking ? 'end' : 'start'}-${iconSize}`, () =>
      state.isMarking ? makeMarkActiveIcon(iconSize) : makeMarkIdleIcon(iconSize),
    );
    markBtn.style.color = state.isMarking ? MARKING_COLOR : IDLE_COLOR;
    markBtn.style.background = state.isMarking ? 'rgba(240,88,90,0.22)' : 'transparent';
  }

  const panelBtn = wrapper.querySelector<HTMLButtonElement>('[data-bsb-role="panel"]');
  if (panelBtn) {
    applyButtonBox(panelBtn);
    panelBtn.title = state.tooltips.panel;
    const panelIcon = panelBtn.querySelector<HTMLSpanElement>('[data-bsb-icon]');
    if (panelIcon) {
      showIcon(panelIcon, `mesh-${iconSize}`, () => makeMeshIcon(iconSize));
    }
  }

  const badge = wrapper.querySelector<HTMLSpanElement>('[data-bsb-badge]');
  if (badge) {
    const compact = buttonHeight <= 24;
    badge.style.top = compact ? '-3px' : '2px';
    badge.style.right = compact ? '-2px' : '1px';
    if (state.draftCount > 0) {
      badge.textContent = `+${state.draftCount}`;
      badge.style.background = DRAFT_COLOR;
      badge.style.color = '#1c1400';
      badge.style.display = 'inline-block';
    } else if (state.segmentCount > 0) {
      badge.textContent = String(state.segmentCount > 99 ? '99+' : state.segmentCount);
      badge.style.background = COUNT_COLOR;
      badge.style.color = '#fff';
      badge.style.display = 'inline-block';
    } else {
      badge.style.display = 'none';
    }
  }
}

/** Are the buttons (still) in this control bar? A player may rebuild its bar and drop them. */
export function hasPlayerControlButtons(controlsBar: HTMLElement | null): boolean {
  return Boolean(controlsBar?.querySelector(`#${CTRL_WRAPPER_ID}`));
}

export function clearPlayerControlButtons(controlsBar: HTMLElement | null): void {
  controlsBar?.querySelector(`#${CTRL_WRAPPER_ID}`)?.remove();
}
