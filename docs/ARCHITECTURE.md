# bsb-mesh-extension Architecture

## Design Goals

1. **Clean-room & BSD-3-Clause**: Independent TypeScript implementation inspired by proven SponsorBlock / BilibiliSponsorBlock workflows without copying upstream code.
2. **True Mesh Client**: Never lock users to a single static server URL. Discover peers dynamically, pin `network_id`, route reads to fast edge-cached nodes, and route writes to full-weight anchor bridges (`readOnly=false`, `bridge_counts_in_full=true`).
3. **Site-Agnostic Core**: Keep Bilibili, YouTube, and future video sites strictly isolated inside `src/sites/<site>/` adapters.
4. **Minimal Permissions**: Rely on `bsb-mesh` public CORS headers for dynamic HTTPS peer discovery so the extension never asks for `<all_urls>`.

## Directory Layout

| Path | Responsibility |
| --- | --- |
| `src/core/` | Site-agnostic domain types, built-in `bsb-mesh-mainnet` profile, SHA-256 hash-prefix builder, playback decision engine |
| `src/mesh/` | `/fed/v1/network` & `/api/capabilities` client, node ranking, read/write separation, exponential circuit-breaker |
| `src/sites/` | `SiteAdapter` interface, `SiteRegistry`, and isolated `bilibili/` & `youtube/` implementations |
| `src/ui/` | Shadow DOM mount helpers and shared site-independent player UI components |
| `src/storage/` | Typed `browser.storage.local` settings and mesh pool schema (MV3 Service Worker hibernation safe) |
| `src/messaging/` | Typed message protocol between Content Scripts, Popup, Options, and Background Worker |
| `src/i18n/` | `zh-CN` / `en` message catalogs |
| `src/entrypoints/` | WXT entrypoints: `background.ts`, per-site `*.content.ts`, `popup/`, `options/` |

## Adding a New Video Site

1. Add the site specification to `bsb-mesh/src/sites.rs` (or match an existing server `service` name).
2. Create `src/sites/<new-site>/adapter.ts` implementing `SiteAdapter`:
   - `service`, `usesCid`, `defaultCategories`
   - `matchUrl()`, `extractMediaContext()`
   - `isAdPlaying()`, `findVideoElement()`, `findProgressBarHost()`, `observeNavigation()`
3. Register the adapter in `src/sites/index.ts`.
4. Add a dedicated content script entrypoint `src/entrypoints/<new-site>.content.ts` with minimal host match patterns (or wire optional host permissions).
5. Add URL extraction and adapter unit tests under `tests/`.
