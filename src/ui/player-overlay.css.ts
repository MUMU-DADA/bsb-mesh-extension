export const PLAYER_OVERLAY_CSS = `
:host {
  all: initial;
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 65;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
  color: #f8fafc;
}

* {
  box-sizing: border-box;
}

.overlay-root {
  position: relative;
  width: 100%;
  height: 100%;
  pointer-events: none;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
  color: #f8fafc;
  -webkit-font-smoothing: antialiased;
}

/* Top-left full video labels & active chapter */
.top-left-stack {
  position: absolute;
  top: 14px;
  left: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 58%;
  pointer-events: none;
}

.label-pill {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 10px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.8);
  border: 1px solid rgba(255, 255, 255, 0.14);
  backdrop-filter: blur(8px);
  font-size: 12px;
  font-weight: 500;
  width: fit-content;
  color: #f8fafc;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  flex-shrink: 0;
}

.pill-vote {
  display: inline-flex;
  gap: 3px;
  margin-left: 2px;
}

.icon-btn {
  border: none;
  background: rgba(255, 255, 255, 0.1);
  color: #f8fafc;
  border-radius: 5px;
  padding: 2px 6px;
  font-size: 11px;
  cursor: pointer;
  line-height: 1.4;
  transition: background 0.15s ease;
}

.icon-btn:hover {
  background: rgba(255, 255, 255, 0.24);
}

.icon-btn.voted-up {
  background: rgba(16, 185, 129, 0.28);
  color: #6ee7b7;
  box-shadow: inset 0 0 0 1px rgba(16, 185, 129, 0.55);
}

.icon-btn.voted-down {
  background: rgba(239, 68, 68, 0.28);
  color: #fca5a5;
  box-shadow: inset 0 0 0 1px rgba(239, 68, 68, 0.55);
}

/* Progress bar hover tooltip floating cleanly above seekbar */
.hover-tooltip {
  position: absolute;
  bottom: 58px;
  transform: translateX(-50%);
  pointer-events: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px 10px;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.92);
  border: 1px solid rgba(148, 163, 184, 0.28);
  backdrop-filter: blur(10px);
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.45);
  font-size: 11.5px;
  white-space: nowrap;
  z-index: 10;
}

.hover-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.hover-time {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10.5px;
  color: #93c5fd;
  margin-left: 4px;
}

/* Bottom-right toast, live marking pill & POI stack (stays clear of bottom-center subtitles) */
.bottom-right-stack {
  position: absolute;
  right: 16px;
  bottom: 66px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  pointer-events: none;
  transition: right 0.18s ease;
}

.bottom-right-stack.shifted {
  right: 396px;
}

.marking-pill {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 11px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.92);
  border: 1px solid rgba(244, 63, 94, 0.65);
  backdrop-filter: blur(10px);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.42);
  font-size: 12px;
}

.rec-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: #fb7185;
  box-shadow: 0 0 8px #f43f5e;
}

.poi-btn {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid rgba(255, 22, 132, 0.55);
  background: rgba(15, 23, 42, 0.88);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  backdrop-filter: blur(8px);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
  transition: background 0.15s ease, transform 0.12s ease;
}

.poi-btn:hover {
  background: rgba(255, 22, 132, 0.3);
  transform: translateY(-1px);
}

.toast {
  pointer-events: auto;
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 9px 12px 11px;
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.92);
  border: 1px solid rgba(255, 255, 255, 0.15);
  backdrop-filter: blur(12px);
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.48);
  font-size: 12.5px;
  max-width: 420px;
  color: #f8fafc;
}

.toast-main {
  display: flex;
  align-items: center;
  gap: 10px;
}

.toast-accent {
  width: 4px;
  align-self: stretch;
  border-radius: 4px;
  flex-shrink: 0;
}

.toast-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.toast-title {
  font-weight: 600;
  line-height: 1.3;
  color: #f8fafc;
}

.toast-sub {
  font-size: 11px;
  color: rgba(226, 232, 240, 0.78);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.toast-actions {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-left: 4px;
}

.toast-recat {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-top: 6px;
  border-top: 1px solid rgba(148, 163, 184, 0.2);
}

.toast-progress-track {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 3px;
  background: rgba(255, 255, 255, 0.08);
}

.toast-progress-fill {
  height: 100%;
  transition: width 0.08s linear;
}

.btn {
  border: none;
  border-radius: 6px;
  padding: 5px 9px;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  background: #2563eb;
  color: #fff;
  white-space: nowrap;
  transition: background 0.14s ease;
}

.btn:hover {
  background: #1d4ed8;
}

.btn.secondary {
  background: rgba(255, 255, 255, 0.14);
  color: #f8fafc;
}

.btn.secondary:hover {
  background: rgba(255, 255, 255, 0.24);
}

.btn.accent {
  background: rgba(16, 185, 129, 0.24);
  color: #6ee7b7;
  border: 1px solid rgba(16, 185, 129, 0.4);
}

.btn.accent:hover {
  background: rgba(16, 185, 129, 0.36);
}

.btn.ghost {
  background: transparent;
  color: rgba(226, 232, 240, 0.8);
  padding: 4px 6px;
}

.btn.ghost:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.12);
}

.btn.danger {
  background: rgba(239, 68, 68, 0.24);
  color: #fecaca;
}

.btn.danger:hover {
  background: rgba(239, 68, 68, 0.38);
}

.btn:disabled {
  opacity: 0.55;
  cursor: default;
}

/* Right-side drawer for segment list & submission editor */
.drawer {
  pointer-events: auto;
  position: absolute;
  top: 14px;
  right: 14px;
  width: 368px;
  max-height: calc(100% - 86px);
  display: flex;
  flex-direction: column;
  background: rgba(15, 23, 42, 0.95);
  border: 1px solid rgba(148, 163, 184, 0.26);
  border-radius: 12px;
  backdrop-filter: blur(14px);
  box-shadow: 0 16px 42px rgba(0, 0, 0, 0.55);
  overflow: hidden;
  font-size: 12.5px;
  color: #f8fafc;
}

.drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.2);
}

.channel-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 12px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.16);
  background: rgba(30, 41, 59, 0.55);
  font-size: 11px;
}

.channel-name {
  color: #e2e8f0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.whitelist-chip {
  flex-shrink: 0;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(15, 23, 42, 0.72);
  color: #cbd5e1;
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 10.5px;
  font-weight: 600;
  cursor: pointer;
}

.whitelist-chip:hover {
  border-color: rgba(245, 158, 11, 0.6);
  color: #fde68a;
}

.whitelist-chip.active {
  background: rgba(245, 158, 11, 0.2);
  border-color: rgba(245, 158, 11, 0.55);
  color: #fde68a;
}

.drawer-brand {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.drawer-brand strong {
  font-size: 13.5px;
  letter-spacing: 0.2px;
  color: #f8fafc;
}

.drawer-meta {
  font-size: 11px;
  color: rgba(148, 163, 184, 0.95);
}

.net-pill {
  display: inline-block;
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.18);
  color: #6ee7b7;
  font-size: 10.5px;
  font-weight: 600;
}

.drawer-tabs {
  display: flex;
  border-bottom: 1px solid rgba(148, 163, 184, 0.18);
}

.tab-btn {
  flex: 1;
  border: none;
  background: transparent;
  color: rgba(203, 213, 225, 0.78);
  padding: 8px 10px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  border-bottom: 2px solid transparent;
}

.tab-btn.active {
  color: #38bdf8;
  border-bottom-color: #38bdf8;
  background: rgba(56, 189, 248, 0.08);
}

.drawer-body {
  padding: 10px 12px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.quick-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.preset-chip {
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(30, 41, 59, 0.8);
  color: #e2e8f0;
  border-radius: 999px;
  padding: 4px 9px;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
}

.preset-chip:hover {
  background: rgba(51, 65, 85, 0.95);
  border-color: rgba(56, 189, 248, 0.5);
}

.seg-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(30, 41, 59, 0.8);
  border: 1px solid rgba(148, 163, 184, 0.16);
}

.seg-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.seg-cat {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  color: #f8fafc;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.seg-time {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 10.5px;
  color: #93c5fd;
  background: rgba(59, 130, 246, 0.16);
  padding: 2px 6px;
  border-radius: 4px;
  border: none;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
}

.seg-time:hover {
  background: rgba(59, 130, 246, 0.3);
}

.seg-desc {
  font-size: 11.5px;
  color: rgba(226, 232, 240, 0.84);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.field label {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11px;
  color: rgba(203, 213, 225, 0.88);
}

.input,
.select {
  width: 100%;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(15, 23, 42, 0.88);
  color: #f8fafc;
  font-size: 12px;
}

.input.time-input {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 12px;
  letter-spacing: 0.2px;
}

.precision-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 5px 8px;
  border-radius: 7px;
  background: rgba(30, 41, 59, 0.85);
  border: 1px solid rgba(56, 189, 248, 0.25);
  font-size: 11px;
}

.precision-now {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.precision-time {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-variant-numeric: tabular-nums;
  font-size: 11.5px;
  font-weight: 600;
  color: #7dd3fc;
}

.precision-fps-group {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.precision-step-hint {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px;
  color: rgba(148, 163, 184, 0.95);
}

.fps-select {
  padding: 2px 5px;
  border-radius: 5px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(15, 23, 42, 0.92);
  color: #e2e8f0;
  font-size: 10.5px;
  cursor: pointer;
}

.time-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.frame-nudge-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  margin-top: 2px;
}

.frame-btn {
  padding: 4px 4px;
  border-radius: 5px;
  border: 1px solid rgba(56, 189, 248, 0.42);
  background: rgba(56, 189, 248, 0.16);
  color: #bae6fd;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;
}

.frame-btn:hover {
  background: rgba(56, 189, 248, 0.3);
  color: #f0f9ff;
}

.nudge-row {
  display: flex;
  gap: 3px;
  margin-top: 2px;
}

.nudge-btn {
  flex: 1;
  padding: 3px 2px;
  border-radius: 4px;
  border: 1px solid rgba(148, 163, 184, 0.25);
  background: rgba(30, 41, 59, 0.85);
  color: #e2e8f0;
  font-size: 10.5px;
  cursor: pointer;
}

.nudge-btn:hover {
  background: rgba(51, 65, 85, 0.95);
}

.action-pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}

.preview-gate {
  padding: 6px 8px;
  border-radius: 6px;
  font-size: 11px;
  line-height: 1.35;
}

.preview-gate.pending {
  background: rgba(245, 158, 11, 0.14);
  color: #fde68a;
  border: 1px solid rgba(245, 158, 11, 0.35);
}

.preview-gate.running {
  background: rgba(56, 189, 248, 0.16);
  color: #bae6fd;
  border: 1px solid rgba(56, 189, 248, 0.42);
}

.preview-gate.verified {
  background: rgba(16, 185, 129, 0.16);
  color: #6ee7b7;
  border: 1px solid rgba(16, 185, 129, 0.38);
}

.preview-gate.muted {
  background: rgba(148, 163, 184, 0.12);
  color: rgba(203, 213, 225, 0.85);
  border: 1px solid rgba(148, 163, 184, 0.22);
}

.overlap-warning {
  padding: 6px 8px;
  border-radius: 6px;
  background: rgba(245, 158, 11, 0.14);
  border: 1px solid rgba(245, 158, 11, 0.4);
  color: #fde68a;
  font-size: 11px;
  line-height: 1.4;
}

.hidden-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 9px;
  border-radius: 7px;
  background: rgba(148, 163, 184, 0.12);
  font-size: 11px;
  color: rgba(203, 213, 225, 0.85);
}

.status-banner {
  padding: 7px 9px;
  border-radius: 6px;
  font-size: 11.5px;
}

.status-banner.ok {
  background: rgba(16, 185, 129, 0.18);
  color: #6ee7b7;
  border: 1px solid rgba(16, 185, 129, 0.35);
}

.status-banner.err {
  background: rgba(239, 68, 68, 0.18);
  color: #fca5a5;
  border: 1px solid rgba(239, 68, 68, 0.35);
}

.empty-state {
  text-align: center;
  padding: 18px 8px;
  color: rgba(148, 163, 184, 0.88);
  font-size: 12px;
}
`;
