# bsb-mesh-extension

Clean-room, native post-quantum multi-site browser extension for **[bsb-mesh](https://github.com/MUMU-DADA/bsb-mesh)** — supporting **Bilibili**, **YouTube**, and future video sites via a pluggable `SiteAdapter` architecture.

## Highlights

- **Native Suite-1 Post-Quantum Identity (`Ed25519 + ML-DSA-44`)**:
  - Local 32-byte master seed (`64-hex`, compatible with `bsb-mesh keygen` secret key format) **never leaves the browser**.
  - All segment submissions (`segment.submit`), votes (`segment.vote`), and display names (`SignedDisplayProfile v=1`) are JCS-canonicalized, PoW-mined, and hybrid-signed locally, then broadcast directly to `/fed/v1/events` and `/fed/v1/profiles` — zero dependency on legacy unsigned bridges.
  - Byte-for-byte verified against `bsb-mesh/docs/vectors/hybrid_test_vectors.json`.
- **Decentralized Mesh Routing**:
  - Built-in `bsb-mesh-mainnet` profile (`network_id` pinned), automatic peer discovery (`/fed/v1/network` + `/api/capabilities`), site-aware routing, surge-PoW awareness, exponential failover, and multi-node root hash (`global_root_xor` / `site_roots_xor`) consensus verification.
- **Privacy & Edge-Cache Friendly**: Canonicalized 4-hex SHA-256 hash-prefix queries (`/api/skipSegments/{prefix}`) with local `cid` filtering for multi-part Bilibili videos.
- **Full Playback & Co-Creation Workflow**:
  - Auto-skip (with adjacent chaining), manual prompt, auto-mute (with mute-state restoration), undo skip, rewind re-arming, POI highlights, chapters, and full-video / Bilibili AIGC badges.
  - Platform pre-roll ad isolation (pauses skipping & hides progress bar bands during YouTube ads).
  - Style-isolated Shadow DOM overlays, colored progress bar bands, player control bar buttons, in-player segment list, native signed voting, and timestamp submission drawer.
- **Extensible Multi-Site Architecture & Minimal Permissions**: Only `storage` and `alarms` (no `<all_urls>`), targeting Chrome, Edge, and Firefox (MV3).

## Development & Loading

```bash
# Install dependencies
npm install

# Typecheck & offline unit tests (includes Suite-1 official vector check)
npm run typecheck
npm test

# Optional live protocol E2E tests (mainnet consensus + native PQ write round-trip)
BSB_E2E_MAINNET=1 BSB_E2E_TESTNET_URL=http://127.0.0.1:19877 npm test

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
3. Click **Load Temporary Add-on...** and select `dist/firefox-mv3/manifest.json`.

### Load in Chrome / Edge
1. Run `npm run build`.
2. Open `chrome://extensions` (or `edge://extensions`), enable **Developer mode**, and click **Load unpacked** → select `dist/chrome-mv3`.

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the layered design, native PQ signing flow, and guide for adding new video site adapters.

## License

Released under the [BSD 3-Clause License](LICENSE).
