# bsb-mesh-extension Architecture

## Design Goals

1. **Clean-room & BSD-3-Clause**: Independent TypeScript implementation built specifically for `bsb-mesh`.
2. **Native Post-Quantum Identity First**: Uses `bsb-mesh` Suite-1 (`Ed25519 + ML-DSA-44`, FIPS 204) local keys exclusively — private seeds never leave the browser, and all writes go straight to `/fed/v1/events` and `/fed/v1/profiles` with local RFC 8785 JCS + PoW + hybrid signatures.
3. **True Mesh Client**: Never lock users to a single static server URL. Discover peers dynamically, pin `network_id`, route reads to fast edge-cached nodes, route native writes to healthy non-surging nodes, and cross-check multi-node root hashes (`global_root_xor` / `site_roots_xor`).
4. **Site-Agnostic Core**: Keep Bilibili, YouTube, and future video sites strictly isolated inside `src/sites/<site>/` adapters.
5. **Minimal Permissions**: Rely on `bsb-mesh` public CORS headers for dynamic HTTPS peer discovery so the extension never asks for `<all_urls>`.

## Directory Layout

| Path | Responsibility |
| --- | --- |
| `src/core/` | Suite-1 `Ed25519 + ML-DSA-44` crypto/JCS/PoW (`crypto.ts`), domain types, `bsb-mesh-mainnet` profile, category matrix, SHA-256 hash-prefix builder, playback state machine |
| `src/mesh/` | `/fed/v1/network`, `/api/capabilities`, `/api/skipSegments/{prefix}`, `/fed/v1/events`, `/fed/v1/profiles` clients, node ranking, consensus verification, exponential circuit-breaker |
| `src/sites/` | `SiteAdapter` interface, `SiteRegistry`, site-agnostic `session-controller.tsx`, and isolated `bilibili/` & `youtube/` implementations |
| `src/ui/` | Shadow DOM mount helpers, progress bar segment overlay, control bar trigger buttons, and Preact in-player overlay/drawer |
| `src/storage/` | Typed `browser.storage.local` settings, master seed, vote revisions, and mesh pool schema |
| `src/messaging/` | Typed message protocol between Content Scripts, Popup, Options, and Background Worker |
| `src/i18n/` | `zh-CN` / `en` message catalogs |
| `src/entrypoints/` | WXT entrypoints: `background.ts`, per-site `*.content.ts`, `popup/`, `options/` |

## Adding a New Video Site

1. Add the site specification to `bsb-mesh/src/sites.rs` (or match an existing server `service` name).
2. Create `src/sites/<new-site>/adapter.ts` implementing `SiteAdapter`:
   - `service`, `usesCid`, `defaultCategories`
   - `matchUrl()`, `extractMediaContext()`, optional `resolveMediaContext()`
   - `isAdPlaying()`, `findVideoElement()`, `findProgressBarHost()`, `findPlayerContainer()`, `findControlsBar()`, `observeNavigation()`
3. Register the adapter in `src/sites/index.ts`.
4. Add a dedicated 10-line content script entrypoint `src/entrypoints/<new-site>.content.ts` calling `startSiteSession(new YourAdapter())`.
5. Add URL extraction and adapter unit tests under `tests/`.
