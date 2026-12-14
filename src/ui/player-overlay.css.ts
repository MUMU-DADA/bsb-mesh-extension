export const PLAYER_OVERLAY_CSS = `
:host {
  all: initial;
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 60;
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
  max-width: 60%;
  pointer-events: none;
}

.label-pill {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 10px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.78);
  border: 1px solid rgba(255, 255, 255, 0.14);
  backdrop-filter: blur(8px);
  font-size: 12px;
  font-weight: 500;
  width: fit-content;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.28);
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
  margin-left: 4px;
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
  background: rgba(255, 255, 255, 0.22);
}

/* Bottom-right toast & POI stack (stays clear of bottom-center subtitles) */
.bottom-right-stack {
  position: absolute;
  right: 16px;
  bottom: 64px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  pointer-events: none;
}

.poi-btn {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 12px;
  border-radius: 999px;
  border: 1px solid rgba(255, 22, 132, 0.55);
  background: rgba(15, 23, 42, 0.86);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  backdrop-filter: blur(8px);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
}

.poi-btn:hover {
  background: rgba(255, 22, 132, 0.28);
}

.toast {
  pointer-events: auto;
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.14);
  backdrop-filter: blur(10px);
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.42);
  font-size: 12.5px;
  max-width: 390px;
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
}

.toast-sub {
  font-size: 11px;
  color: rgba(226, 232, 240, 0.78);
}

.toast-actions {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-left: 4px;
}

.btn {
  border: none;
  border-radius: 6px;
  padding: 5px 9px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  background: #2563eb;
  color: #fff;
  white-space: nowrap;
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

.btn.ghost {
  background: transparent;
  color: rgba(226, 232, 240, 0.8);
  padding: 4px 6px;
}

.btn.ghost:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.1);
}

.btn.danger {
  background: rgba(239, 68, 68, 0.25);
  color: #fecaca;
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
  width: 348px;
  max-height: calc(100% - 82px);
  display: flex;
  flex-direction: column;
  background: rgba(15, 23, 42, 0.94);
  border: 1px solid rgba(148, 163, 184, 0.25);
  border-radius: 12px;
  backdrop-filter: blur(12px);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.52);
  overflow: hidden;
  font-size: 12.5px;
}

.drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.2);
}

.drawer-brand {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.drawer-brand strong {
  font-size: 13.5px;
  letter-spacing: 0.2px;
}

.drawer-meta {
  font-size: 11px;
  color: rgba(148, 163, 184, 0.95);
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

.seg-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(30, 41, 59, 0.78);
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
}

.seg-time {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px;
  color: #93c5fd;
  background: rgba(59, 130, 246, 0.16);
  padding: 2px 6px;
  border-radius: 4px;
  border: none;
  cursor: pointer;
}

.seg-desc {
  font-size: 11.5px;
  color: rgba(226, 232, 240, 0.82);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.field label {
  font-size: 11px;
  color: rgba(203, 213, 225, 0.85);
}

.input,
.select {
  width: 100%;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(15, 23, 42, 0.85);
  color: #f8fafc;
  font-size: 12px;
}

.time-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.nudge-row {
  display: flex;
  gap: 4px;
  margin-top: 2px;
}

.nudge-btn {
  flex: 1;
  padding: 3px 2px;
  border-radius: 4px;
  border: 1px solid rgba(148, 163, 184, 0.25);
  background: rgba(30, 41, 59, 0.8);
  color: #e2e8f0;
  font-size: 10.5px;
  cursor: pointer;
}

.nudge-btn:hover {
  background: rgba(51, 65, 85, 0.95);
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
  color: rgba(148, 163, 184, 0.85);
  font-size: 12px;
}
`;
