# bsb-mesh-extension

Clean-room, decentralized multi-site browser extension for **[bsb-mesh](https://github.com/MUMU-DADA/bsb-mesh)** — supporting **Bilibili**, **YouTube**, and future video sites via a pluggable `SiteAdapter` architecture.

## Highlights

- **True Decentralized Mesh Client**: Built-in `bsb-mesh-mainnet` profile (`network_id` pinned), automatic peer discovery (`/fed/v1/network` + `/api/capabilities`), site-aware read/write routing (reads use fastest edge-cached healthy nodes; writes prefer `bridge_counts_in_full` anchor bridges), exponential failover, and multi-node root hash (`site_roots_xor` / `global_root_xor`) consensus verification.
- **Privacy & Edge-Cache Friendly**: Canonicalized 4-hex SHA-256 hash-prefix queries (`/api/skipSegments/{prefix}`) with local `cid` filtering for multi-part Bilibili videos.
- **Full Playback & Co-Creation Workflow**:
  - Auto-skip (with adjacent segment chaining), manual skip prompt, auto-mute (with original mute-state restoration), undo skip, rewind re-arming, highlight (POI) jumps, chapters, and full-video / Bilibili AIGC badges.
  - Platform pre-roll ad isolation (pauses skipping & hides segment bar during YouTube ads).
  - Style-isolated Shadow DOM overlays, colored progress bar bands, player control bar buttons, in-player segment inspector, voting (`👍`/`👎`), and multi-segment timestamp editor with 0.1s/0.5s nudging and locked-category detection.
  - Full bilingual (`简体中文` / `English`) Popup & Options pages with `userID` import/export (compatible with SponsorBlock / BilibiliSponsorBlock), custom nodes, node pinning, and configurable shortcuts.
- **Extensible Multi-Site Architecture**: Core engine, router, and Shadow DOM UI have zero site-specific code.
- **Minimal Permissions**: Only `storage` and `alarms` (no `<all_urls>`), targeting Chrome, Edge, and Firefox (MV3).

## Development & Loading

```bash
# Install dependencies
npm install

# Typecheck & offline unit tests
npm run typecheck
npm test

# Optional live protocol E2E tests (read-only mainnet consensus + local testnet write round-trip)
BSB_E2E_MAINNET=1 BSB_E2E_TESTNET_URL=http://127.0.0.1:19876 npm test

# Dev mode with isolated browser profile & hot reload
npm run dev:firefox
npm run dev

# Production builds & packaged archives (Chrome + Firefox MV3)
npm run build:all
npm run zip
npm run zip:firefox
```

### Load in Firefox (`about:debugging`)
1. Run `npm run build:firefox`.
2. Open `about:debugging#/runtime/this-firefox` in Firefox.
3. Click **Load Temporary Add-on...** and select `.output/firefox-mv3/manifest.json`.

### Load in Chrome / Edge
1. Run `npm run build`.
2. Open `chrome://extensions` (or `edge://extensions`), enable **Developer mode**, and click **Load unpacked** → select `.output/chrome-mv3`.

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the layered design, mesh routing rules, and guide for adding new video site adapters.

## License

Released under the [BSD 3-Clause License](LICENSE).
