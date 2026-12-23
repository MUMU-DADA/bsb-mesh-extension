**English | [简体中文](README.zh-CN.md)**

# bsb-mesh-extension

Clean-room, native post-quantum multi-site browser extension for **[bsb-mesh](https://github.com/MUMU-DADA/bsb-mesh)** — supporting **Bilibili**, **YouTube**, and future video sites via a pluggable `SiteAdapter` architecture.

## Install

| Browser | Where |
| --- | --- |
| Chrome, Brave, Vivaldi and other Chromium browsers | [Chrome Web Store](https://chromewebstore.google.com/detail/jaampimpapgpnjllkpgkhiijljjecimd) |
| Microsoft Edge | [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/gfeiafbediognkedginhpicgibbkaegf) |
| Firefox 140+ | [Firefox Add-ons (AMO)](https://addons.mozilla.org/firefox/addon/bsb-mesh/) |
| Safari | [Userscript](https://mumu-dada.github.io/bsb-mesh-extension/#script), for the free script manager [Userscripts](https://github.com/quoid/userscripts) (skips like the extension; no marking and voting) |

The [install page](https://mumu-dada.github.io/bsb-mesh-extension/) (中文 / English) picks the right store for your browser and shows step by step how to install by hand from the [latest release](https://github.com/MUMU-DADA/bsb-mesh-extension/releases/latest) (unpacked `.zip` for Chromium, Mozilla-signed `.xpi` for Firefox).

## Highlights

- **Native Suite-1 Post-Quantum Identity (`Ed25519 + ML-DSA-44`)**:
  - Local 32-byte master seed (`64-hex`, compatible with `bsb-mesh keygen` secret key format) **never leaves the browser**.
  - All segment submissions (`segment.submit`), votes (`segment.vote`), and display names (`SignedDisplayProfile v=1`) are JCS-canonicalized, PoW-mined, and hybrid-signed locally, then handed to a node through the client interface (`POST /mesh/v1/events`, `POST /mesh/v1/profiles`) — zero dependency on legacy unsigned bridges.
  - The seed is stored apart from the settings; scripts in video pages cannot read it, and it is not part of a settings export.
  - Byte-for-byte verified against `bsb-mesh/docs/vectors/hybrid_test_vectors.json`.
- **Decentralized Mesh Routing**:
  - Built-in `bsb-mesh-mainnet` profile (`network_id` pinned), node addresses from `GET /mesh/v1/nodes` (answered by the edge cache; fetched only while the extension is in use, at most every six hours — an idle browser asks the network nothing), site-aware routing, surge-PoW awareness, exponential failover, and on request a comparison of the nodes' root hashes (`global_root_xor` / `site_roots_xor`).
  - Only addresses that anchor nodes vouch for are used, unless the user allows community nodes or pins one.
  - Lookups are shared out among the nodes by hash prefix, however many there are, the quicker ones getting more. Every group of videos has one node, so the edge caches keep their hits; a node that joins, fails or comes back only changes its own part (`docs/ARCHITECTURE.md`).
  - Not tied to one network: besides the main network, the user can join any other bsb-mesh network by the address of one of its nodes (Options → Network), after seeing what the node says about it, and switch back at any time. One network is in use at a time; what the user chose about each network's nodes stays with that network. The identity is the same everywhere: its name, introduction and picture follow it to a network the first time it writes there. Retiring it is a matter of one network: in the others it goes on.
  - Every request names the extension, its version, browser and system in its `Accept` header (`src/core/client-mark.ts`), so that nodes can count their clients without identifying anybody.
- **Privacy & Edge-Cache Friendly**: SHA-256 hash-prefix queries (`/mesh/v1/segments/{service}/{prefix}`; 4 characters on Bilibili, 5 on YouTube) without any query string, so everybody asks with the same address; categories and the `cid` of multi-part Bilibili videos are filtered locally. The lookup for covers in lists adds the fixed `?actionType=full`, again the same for everybody. The one read that names a video (why a category is locked) only happens when the user opens the panel. See [PRIVACY.md](PRIVACY.md).
- **Full Playback & Co-Creation Workflow**:
  - Auto-skip (with adjacent chaining), manual prompt, auto-mute (with mute-state restoration), undo skip, rewind re-arming, POI highlights, chapters, and full-video / Bilibili AIGC badges.
  - The label for the whole video sits next to the title, outside the picture (in full screen it shows in a corner and steps aside by itself); videos that carry one are marked on their covers in lists (home page, search, recommendations), looked up by hash prefix for the covers on the screen only, with a switch in Options.
  - Platform pre-roll ad isolation (pauses skipping & hides progress bar bands during YouTube ads).
  - Style-isolated Shadow DOM overlays, colored progress bar bands, player control bar buttons, in-player segment list, native signed voting, and timestamp submission drawer.
  - The popup shows who you are on the network in use and what your segments have saved everybody. The figures are kept in the browser and asked for again at most once an hour, and only for an identity that has contributed; somebody who only watches sends nothing for it.
- **Updates**: Stores and Firefox update their copies by themselves. The two copies nobody looks after, the unpacked package and the userscript, look for a newer version at most once a day while in use (only a version number is fetched, from `dl.mumudada.xyz` or this project's site) and lead through the update in Options → About; see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#updates).
- **Extensible Multi-Site Architecture & Minimal Permissions**: Only `storage` (no `<all_urls>`, no timer), targeting Chrome, Edge, and Firefox (MV3).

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

# The userscript: dist/bsb-mesh.user.js (a test build; BSB_BUILD_CHANNEL=release for a published one)
npm run build:userscript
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
