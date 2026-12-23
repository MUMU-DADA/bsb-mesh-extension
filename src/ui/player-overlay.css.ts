/**
 * The looks of everything the extension draws inside a video player (in a shadow root, so the
 * site's styles and ours never meet). Same palette as the extension's own pages (`pages.css`),
 * always the dark one: what lies behind is a video.
 *
 * Only features every supported browser has had for years: no nesting, no `:has()`, no
 * `color-mix()`.
 */
export const PLAYER_OVERLAY_CSS = `
:host {
  all: initial;
}

* {
  box-sizing: border-box;
}

.bsb {
  --card: rgba(22, 23, 26, 0.94);
  --card2: rgba(255, 255, 255, 0.06);
  --card3: rgba(255, 255, 255, 0.11);
  --ink: #eceef1;
  --ink2: #a9aeb7;
  --ink3: #7f858f;
  --line: rgba(255, 255, 255, 0.1);
  --line2: rgba(255, 255, 255, 0.2);
  --accent: #338ced;
  --accent-ink: #84b9f3;
  --accent-wash: rgba(51, 140, 237, 0.2);
  --good: #3ecf5a;
  --warn: #fbb315;
  --bad: #f0585a;
  --r: 12px;
  --r-s: 8px;
  --shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
  position: relative;
  width: 100%;
  height: 100%;
  pointer-events: none;
  color: var(--ink);
  font: 13px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei",
    "Noto Sans CJK SC", sans-serif;
  -webkit-font-smoothing: antialiased;
  text-align: left;
}

.ico {
  width: 15px;
  height: 15px;
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.mark {
  flex: none;
  display: block;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
}

.num {
  font-variant-numeric: tabular-nums;
}

/* No backdrop-filter here: blurring over a <video> demotes it out of the browser's hardware video
 * overlay (CoreAnimation / DirectComposition), causing a visible color/gamma shift whenever a
 * panel or toast appears. '--card' is already 94% opaque, so a solid translucent fill looks the
 * same without disturbing video color management. */
.glass {
  pointer-events: auto;
  background: var(--card);
  border: 1px solid var(--line);
  box-shadow: var(--shadow);
}

/* ---------- buttons ---------- */

button {
  font: inherit;
  color: inherit;
}

.b {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 11px;
  border: 0;
  border-radius: var(--r-s);
  background: var(--card3);
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 550;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.12s ease, color 0.12s ease;
}

.b:hover {
  background: rgba(255, 255, 255, 0.18);
}

.b.pri {
  background: var(--accent);
  color: #fff;
}

.b.pri:hover {
  background: #4a9cf2;
}

.b.quiet {
  background: transparent;
  color: var(--ink2);
}

.b.quiet:hover {
  background: var(--card2);
  color: var(--ink);
}

.b.wide {
  width: 100%;
  height: 32px;
}

.b:disabled {
  opacity: 0.45;
  cursor: default;
}

.b:focus-visible,
.ib:focus-visible,
.in:focus-visible,
.sel:focus-visible,
.chip:focus-visible,
.time:focus-visible,
.jump .go:focus-visible {
  outline: 2px solid var(--accent-ink);
  outline-offset: 1px;
}

.ib {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 28px;
  height: 28px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--r-s);
  background: transparent;
  color: var(--ink2);
  font-size: 12px;
  cursor: pointer;
  transition: background 0.12s ease, color 0.12s ease;
}

.ib:hover {
  background: var(--card3);
  color: var(--ink);
}

.ib.up {
  color: var(--good);
  background: rgba(62, 207, 90, 0.14);
}

.ib.down {
  color: var(--bad);
  background: rgba(240, 88, 90, 0.14);
}

.ib.danger:hover {
  color: var(--bad);
}

/* ---------- top left: what the whole video is, the chapter ---------- */

.tl {
  position: absolute;
  top: 12px;
  left: 12px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  max-width: 60%;
}

.pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  max-width: 100%;
  min-height: 30px;
  padding: 1px 4px 1px 11px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 550;
}

.pill.plain {
  padding-right: 12px;
}

/* The labels at the top left (the whole video, the chapter) step aside by themselves (and stay
   while they have the keyboard). */
.tl .pill {
  transition: opacity 0.35s ease;
}

.tl .pill.quiet:not(:focus-within) {
  opacity: 0;
  pointer-events: none;
}

.pill .ib {
  min-width: 26px;
  height: 26px;
  border-radius: 999px;
}

.pill-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pill-sep {
  flex: none;
  width: 1px;
  height: 14px;
  background: var(--line2);
  margin: 0 1px 0 3px;
}

/* ---------- above the progress bar ---------- */

.tip {
  position: absolute;
  bottom: 58px;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 7px 10px;
  border-radius: var(--r-s);
  pointer-events: none;
  font-size: 12px;
  white-space: nowrap;
}

.tip-row {
  display: flex;
  align-items: center;
  gap: 7px;
}

.tip-row strong {
  font-weight: 600;
}

.tip-time {
  color: var(--ink2);
}

/* ---------- bottom right: notes ---------- */

.br {
  position: absolute;
  right: 14px;
  bottom: 64px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  transition: right 0.18s ease;
}

.br.shifted {
  right: 366px;
}

.note {
  position: relative;
  overflow: hidden;
  min-width: 250px;
  max-width: 430px;
  border-radius: var(--r);
}

.note-main {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 8px 9px 0;
}

.note-bar {
  align-self: stretch;
  width: 4px;
  margin: -9px 0;
  flex: none;
}

.note-text {
  flex: 1;
  min-width: 0;
}

.note-title {
  font-size: 13px;
  font-weight: 600;
}

.note-sub {
  margin-top: 1px;
  color: var(--ink2);
  font-size: 11.5px;
}

.note-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: none;
}

.note-actions .b {
  margin-right: 4px;
}

.note-extra {
  display: flex;
  gap: 6px;
  padding: 0 10px 10px 14px;
}

.note-left {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  background: transparent;
}

.note-left span {
  display: block;
  height: 100%;
  opacity: 0.85;
  transition: width 0.1s linear;
}

.marking {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 6px 6px 6px 13px;
  border-radius: 999px;
  border-color: rgba(240, 88, 90, 0.55);
  font-size: 12.5px;
}

.marking strong {
  font-weight: 600;
}

.marking .num {
  color: var(--ink2);
}

.marking .b {
  height: 26px;
  border-radius: 999px;
}

.rec {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--bad);
  animation: bsb-pulse 1.2s ease-in-out infinite;
}

@keyframes bsb-pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.35;
  }
}

/* The prompt to jump to the highlight: the jump itself, and a button that closes it. */
.jump {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 32px;
  padding: 0 3px 0 0;
  border-radius: 999px;
}

.jump:hover {
  border-color: var(--line2);
}

.jump .go {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 100%;
  padding: 0 4px 0 10px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 550;
  cursor: pointer;
}

.jump .go .ico {
  color: var(--warn);
  fill: currentColor;
  stroke: none;
}

.jump .ib {
  min-width: 26px;
  height: 26px;
  border-radius: 999px;
}

.jump .num {
  color: var(--ink2);
}

/* ---------- the panel ---------- */

.panel {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 340px;
  max-width: calc(100% - 24px);
  max-height: calc(100% - 80px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: var(--r);
}

.panel-head {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px 8px 10px 12px;
}

.panel-title {
  flex: 1;
  min-width: 0;
}

.panel-title strong {
  display: block;
  font-size: 13.5px;
  font-weight: 650;
  letter-spacing: 0.01em;
}

.panel-title span {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ink3);
  font-size: 11.5px;
}

.creator {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 12px 10px;
  padding: 7px 10px;
  border-radius: var(--r-s);
  background: var(--card2);
  font-size: 12.5px;
}

.creator .ico {
  color: var(--ink3);
}

.creator-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.creator-label {
  color: var(--ink2);
  font-size: 11.5px;
  white-space: nowrap;
}

.tabs {
  flex: none;
  display: flex;
  gap: 2px;
  margin: 0 12px;
  padding: 3px;
  border-radius: var(--r-s);
  background: var(--card2);
}

.tab {
  flex: 1;
  height: 28px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--ink2);
  font-size: 12.5px;
  font-weight: 550;
  cursor: pointer;
}

.tab:hover {
  color: var(--ink);
}

.tab.on {
  background: var(--card3);
  color: var(--ink);
}

.tab .count {
  margin-left: 5px;
  color: var(--ink3);
  font-weight: 500;
}

.tab.on .count {
  color: var(--accent-ink);
}

.panel-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px 12px;
  scrollbar-width: thin;
  scrollbar-color: var(--line2) transparent;
}

.panel-body > * {
  flex: none;
}

.panel-body::-webkit-scrollbar {
  width: 8px;
}

.panel-body::-webkit-scrollbar-thumb {
  background: var(--line2);
  border-radius: 4px;
  border: 2px solid transparent;
  background-clip: padding-box;
}

.newer {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-bottom: 10px;
  padding: 7px 8px 7px 12px;
  border-bottom: 1px solid var(--line);
  background: rgba(62, 207, 90, 0.13);
  color: #8be39b;
  font-size: 12px;
}

.newer span {
  flex: 1;
  min-width: 0;
}

.newer .b {
  text-decoration: none;
}

.banner {
  display: flex;
  gap: 7px;
  align-items: flex-start;
  padding: 7px 10px;
  border-radius: var(--r-s);
  font-size: 12px;
  line-height: 1.4;
}

.banner .ico {
  margin-top: 1px;
}

.banner.ok {
  background: rgba(62, 207, 90, 0.13);
  color: #8be39b;
}

.banner.err {
  background: rgba(240, 88, 90, 0.14);
  color: #f79a9b;
}

.banner.warn {
  background: rgba(251, 179, 21, 0.13);
  color: #f6cf73;
}

.banner.info {
  background: var(--card2);
  color: var(--ink2);
}

.banner.run {
  background: var(--accent-wash);
  color: var(--accent-ink);
}

.empty {
  padding: 22px 12px;
  text-align: center;
}

.empty strong {
  display: block;
  font-size: 13px;
  font-weight: 600;
}

.empty span {
  display: block;
  margin-top: 4px;
  color: var(--ink2);
  font-size: 12px;
}

/* a segment, found or waiting to be submitted */

.seg {
  border: 1px solid var(--line);
  border-radius: var(--r-s);
  background: var(--card2);
  padding: 8px 6px 6px 10px;
}

.seg-top {
  display: flex;
  align-items: center;
  gap: 7px;
}

.seg-name {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}

.seg-gap {
  flex: 1;
}

.kind {
  flex: none;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--card3);
  color: var(--ink2);
  font-size: 11px;
  font-weight: 500;
}

.time {
  flex: none;
  padding: 2px 6px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--accent-ink);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

.time:hover {
  background: var(--accent-wash);
}

.seg-desc {
  margin: 3px 6px 0 15px;
  color: var(--ink2);
  font-size: 12px;
  word-break: break-word;
}

.seg-foot {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-top: 2px;
  padding-left: 15px;
}

.seg-meta {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--ink3);
  font-size: 11.5px;
}

.seg-meta .ico {
  width: 12px;
  height: 12px;
}

.seg-extra {
  display: flex;
  gap: 6px;
  margin: 6px 4px 2px 15px;
}

.hidden-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 4px 4px 10px;
  border-radius: var(--r-s);
  background: var(--card2);
  color: var(--ink2);
  font-size: 12px;
}

.hidden-bar span {
  flex: 1;
}

/* ---------- the submit form ---------- */

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 10px;
  border: 1px solid var(--line2);
  border-radius: 999px;
  background: transparent;
  color: var(--ink2);
  font-size: 12px;
  cursor: pointer;
}

.chip:hover {
  color: var(--ink);
  border-color: var(--accent-ink);
}

.pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.pair.one {
  grid-template-columns: 1fr;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.field-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 18px;
  color: var(--ink2);
  font-size: 11.5px;
  font-weight: 550;
}

.field-label .ib {
  min-width: 20px;
  height: 20px;
  padding: 0 2px;
}

.in,
.sel {
  width: 100%;
  height: 30px;
  padding: 0 9px;
  border: 1px solid var(--line2);
  border-radius: var(--r-s);
  background: rgba(0, 0, 0, 0.28);
  color: var(--ink);
  font: inherit;
  font-size: 12.5px;
}

.in::placeholder {
  color: var(--ink3);
}

.in:focus,
.sel:focus {
  border-color: var(--accent);
  outline: none;
}

.in.mono {
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.01em;
}

.sel {
  padding-right: 4px;
  cursor: pointer;
}

.sel option {
  background: #1e2024;
  color: #eceef1;
}

.now {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 6px 6px 10px;
  border-radius: var(--r-s);
  background: var(--card2);
  font-size: 12px;
}

.now-label {
  flex: none;
  color: var(--ink2);
  white-space: nowrap;
}

.now-time {
  flex: 1;
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.now .sel {
  width: auto;
  height: 24px;
  font-size: 11.5px;
}

.steps {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 4px;
}

.steps.four {
  grid-template-columns: repeat(4, 1fr);
}

.step {
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: var(--card2);
  color: var(--ink2);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

.step:hover {
  background: var(--card3);
  color: var(--ink);
}

.field .b {
  height: 26px;
  font-size: 12px;
}

.actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.actions.one {
  grid-template-columns: 1fr;
}

.list-title {
  margin-top: 4px;
  color: var(--ink2);
  font-size: 11.5px;
  font-weight: 600;
}

/* ---------- a switch, as in the settings page ---------- */

.switch {
  position: relative;
  display: inline-flex;
  flex: none;
  width: 30px;
  height: 18px;
  cursor: pointer;
}

.switch input {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}

.switch span {
  width: 100%;
  height: 100%;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.22);
  transition: background 0.15s ease;
}

.switch span::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
  transition: transform 0.15s ease;
}

.switch input:checked + span {
  background: var(--accent);
}

.switch input:checked + span::after {
  transform: translateX(12px);
}

.switch input:focus-visible + span {
  outline: 2px solid var(--accent-ink);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .rec {
    animation: none;
  }
  .br,
  .b,
  .ib,
  .note-left span,
  .switch span,
  .switch span::after {
    transition: none;
  }
}
`;
