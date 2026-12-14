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

function makeMeshIconSvg(size: number): string {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" style="display:block;flex-shrink:0;" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="7" r="2.4"/><circle cx="18" cy="7" r="2.4"/><circle cx="12" cy="17.5" r="2.4"/><line x1="8.1" y1="8.3" x2="10.8" y2="15.3"/><line x1="15.9" y1="8.3" x2="13.2" y2="15.3"/><line x1="8.4" y1="7" x2="15.6" y2="7"/></svg>`;
}

function makeMarkIdleSvg(size: number): string {
  const s = Math.max(15, size - 1);
  return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" style="display:block;flex-shrink:0;" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.8" fill="currentColor"/></svg>`;
}

function makeMarkActiveSvg(size: number): string {
  const s = Math.max(15, size - 1);
  return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" style="display:block;flex-shrink:0;" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><rect x="8.5" y="8.5" width="7" height="7" rx="1.4" fill="currentColor"/></svg>`;
}

function makePoiIconSvg(size: number): string {
  const s = Math.max(15, size - 2);
  return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" style="display:block;flex-shrink:0;" fill="currentColor"><path d="M13 2L4.5 13.5h5.8L9 22l9.5-12h-5.8L13 2z"/></svg>`;
}

/**
 * Injects native-feeling bsb-mesh buttons into the host player's control bar:
 * - Highlight jump button (only visible when video has a POI highlight)
 * - Start / End segment mark button (morphs into red stop square while marking)
 * - Segments & Submit drawer toggle button (with green count badge or amber draft indicator)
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
        'position:relative;display:inline-flex;align-items:center;justify-content:center;background:transparent;border:none;color:rgba(255,255,255,0.88);cursor:pointer;padding:0;margin:0;border-radius:6px;line-height:1;box-sizing:border-box;transition:background 0.15s ease,color 0.15s ease,transform 0.12s ease;';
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
            btn.dataset.bsbRole === 'poi' ? '#ff4da6' : 'rgba(255,255,255,0.88)';
        }
      });
    };

    const poiBtn = document.createElement('button');
    poiBtn.type = 'button';
    poiBtn.dataset.bsbRole = 'poi';
    setupBtn(poiBtn);
    poiBtn.style.color = '#ff4da6';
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
      'display:none;position:absolute;min-width:13px;height:13px;padding:0 3px;border-radius:999px;background:#10b981;color:#fff;font-size:9px;font-weight:700;line-height:13px;text-align:center;box-sizing:border-box;box-shadow:0 1px 3px rgba(0,0,0,0.45);pointer-events:none;';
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
    poiBtn.innerHTML = makePoiIconSvg(iconSize);
  }

  const markBtn = wrapper.querySelector<HTMLButtonElement>('[data-bsb-role="mark"]');
  if (markBtn) {
    applyButtonBox(markBtn);
    markBtn.dataset.bsbActive = state.isMarking ? '1' : '0';
    markBtn.title = state.isMarking ? state.tooltips.markEnd : state.tooltips.markStart;
    markBtn.innerHTML = state.isMarking ? makeMarkActiveSvg(iconSize) : makeMarkIdleSvg(iconSize);
    markBtn.style.color = state.isMarking ? '#fb7185' : 'rgba(255,255,255,0.88)';
    markBtn.style.background = state.isMarking ? 'rgba(244,63,94,0.24)' : 'transparent';
  }

  const panelBtn = wrapper.querySelector<HTMLButtonElement>('[data-bsb-role="panel"]');
  if (panelBtn) {
    applyButtonBox(panelBtn);
    panelBtn.title = state.tooltips.panel;
    const panelIcon = panelBtn.querySelector<HTMLSpanElement>('[data-bsb-icon]');
    if (panelIcon) {
      panelIcon.innerHTML = makeMeshIconSvg(iconSize);
    }
  }

  const badge = wrapper.querySelector<HTMLSpanElement>('[data-bsb-badge]');
  if (badge) {
    const compact = buttonHeight <= 24;
    badge.style.top = compact ? '-3px' : '2px';
    badge.style.right = compact ? '-2px' : '1px';
    if (state.draftCount > 0) {
      badge.textContent = `+${state.draftCount}`;
      badge.style.background = '#f59e0b';
      badge.style.display = 'inline-block';
    } else if (state.segmentCount > 0) {
      badge.textContent = String(state.segmentCount > 99 ? '99+' : state.segmentCount);
      badge.style.background = '#10b981';
      badge.style.display = 'inline-block';
    } else {
      badge.style.display = 'none';
    }
  }
}

export function clearPlayerControlButtons(controlsBar: HTMLElement | null): void {
  controlsBar?.querySelector(`#${CTRL_WRAPPER_ID}`)?.remove();
}
