const CTRL_WRAPPER_ID = 'bsb-mesh-player-controls';

export interface PlayerControlHandlers {
  onTogglePanel: () => void;
  onToggleMark: () => void;
}

const MESH_ICON_SVG =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="7" r="2.5"/><circle cx="18" cy="7" r="2.5"/><circle cx="12" cy="17.5" r="2.5"/><line x1="8.2" y1="8.2" x2="10.8" y2="15.3"/><line x1="15.8" y1="8.2" x2="13.2" y2="15.3"/><line x1="8.5" y1="7" x2="15.5" y2="7"/></svg>';

const MARK_ICON_SVG =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>';

/**
 * Injects compact bsb-mesh panel & quick-mark buttons into the host player's control bar.
 */
export function syncPlayerControlButtons(
  controlsBar: HTMLElement | null,
  segmentCount: number,
  isMarking: boolean,
  enabled: boolean,
  handlers: PlayerControlHandlers,
): void {
  if (!controlsBar) return;
  let wrapper = controlsBar.querySelector<HTMLDivElement>(`#${CTRL_WRAPPER_ID}`);

  if (!enabled) {
    wrapper?.remove();
    return;
  }

  if (!wrapper) {
    wrapper = document.createElement('div');
    wrapper.id = CTRL_WRAPPER_ID;
    wrapper.style.cssText =
      'display:inline-flex;align-items:center;align-self:center;flex-shrink:0;gap:4px;margin:0 6px;vertical-align:middle;height:32px;pointer-events:auto;';

    const markBtn = document.createElement('button');
    markBtn.type = 'button';
    markBtn.dataset.bsbRole = 'mark';
    markBtn.title = 'bsb-mesh: Start / End Segment (;)';
    markBtn.style.cssText =
      'display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;background:transparent;border:none;color:rgba(255,255,255,0.88);cursor:pointer;padding:0;border-radius:6px;line-height:1;';
    markBtn.innerHTML = MARK_ICON_SVG;
    markBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onToggleMark();
    });

    const panelBtn = document.createElement('button');
    panelBtn.type = 'button';
    panelBtn.dataset.bsbRole = 'panel';
    panelBtn.title = "bsb-mesh: Segments & Submit (')";
    panelBtn.style.cssText =
      'position:relative;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;background:transparent;border:none;color:rgba(255,255,255,0.92);cursor:pointer;padding:0;border-radius:6px;line-height:1;';
    panelBtn.innerHTML = `${MESH_ICON_SVG}<span data-bsb-badge style="display:none;position:absolute;top:1px;right:0;min-width:13px;height:13px;padding:0 3px;border-radius:999px;background:#10b981;color:#fff;font-size:9px;font-weight:700;line-height:13px;text-align:center;box-sizing:border-box;"></span>`;
    panelBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onTogglePanel();
    });

    wrapper.appendChild(markBtn);
    wrapper.appendChild(panelBtn);
    controlsBar.prepend(wrapper);
  }

  const markBtn = wrapper.querySelector<HTMLButtonElement>('[data-bsb-role="mark"]');
  if (markBtn) {
    markBtn.style.color = isMarking ? '#fb7185' : 'rgba(255,255,255,0.86)';
    markBtn.style.background = isMarking ? 'rgba(244,63,94,0.22)' : 'transparent';
  }

  const badge = wrapper.querySelector<HTMLSpanElement>('[data-bsb-badge]');
  if (badge) {
    if (segmentCount > 0) {
      badge.textContent = String(segmentCount > 99 ? '99+' : segmentCount);
      badge.style.display = 'inline-block';
    } else {
      badge.style.display = 'none';
    }
  }
}

export function clearPlayerControlButtons(controlsBar: HTMLElement | null): void {
  controlsBar?.querySelector(`#${CTRL_WRAPPER_ID}`)?.remove();
}
