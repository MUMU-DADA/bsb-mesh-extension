# bsb-mesh-extension Architecture

## Design Goals

1. **Clean-room & BSD-3-Clause**: Independent TypeScript implementation built specifically for `bsb-mesh`.
2. **Native Post-Quantum Identity First**: Uses `bsb-mesh` Suite-1 (`Ed25519 + ML-DSA-44`, FIPS 204) local keys exclusively — private seeds never leave the browser, and all writes go to `/mesh/v1/events` and `/mesh/v1/profiles` with local RFC 8785 JCS + PoW + hybrid signatures. The browser can hold several identities (`storage/keyring.ts`, at most 12): the user switches between them and downloads any key, and a new or imported one is added without replacing another. The list lives in its own storage entry, only the background worker reads it, and scripts in video pages are shut out of the extension's storage where the browser allows it.
3. **True Mesh Client**: Never lock users to a single static server URL. Take the addresses from `/mesh/v1/nodes`, pin `network_id`, route reads to fast edge-cached nodes, route native writes to healthy non-surging nodes, and compare the nodes' root hashes on request. Nothing is asked on a timer: the list is renewed while the extension is in use, a node is asked about itself right before a write.
   Nor to one network: the main network is the one the extension knows when installed, and the user can join any other bsb-mesh network by the address of one of its nodes and switch between them, one in use at a time (`core/networks.ts`). The identity is the same in every network; its name, introduction and picture follow it to a network the first time it writes there (`core/profile-sync.ts`).
4. **Site-Agnostic Core**: Keep Bilibili, YouTube, and future video sites strictly isolated inside `src/sites/<site>/` adapters.
5. **Minimal Permissions**: Rely on `bsb-mesh` public CORS headers for dynamic HTTPS peer discovery so the extension never asks for `<all_urls>`.

## Directory Layout

| Path | Responsibility |
| --- | --- |
| `src/core/` | Suite-1 `Ed25519 + ML-DSA-44` crypto/JCS/PoW (`crypto.ts`), what a key says about itself (`statements.ts`: introduction, picture, and retiring the key for the whole network, as signed statements; `avatar.ts`: the picture's format, 32 x 32 pixels in 16 colours, and the drawing operations), the anchor nodes' announcements (`announcements.ts`: what is accepted from a node, which links may be shown, what the user closed), domain types, the networks (`networks.ts`: the built-in `bsb-mesh-mainnet` profile, the list of networks the user joined, what they chose about each network's nodes, and what a node says about its network before joining), which of an identity's name, introduction and picture each network was given (`profile-sync.ts`), category matrix, SHA-256 hash-prefix builder, playback state machine; `client-mark.ts`: what every request says about the extension (version, where the copy came from, browser, system); `cover-labels.ts`: which whole-video label of a video is shown on its cover in a list |
| `src/mesh/` | Clients for the node interface `/mesh/v1/*` (`nodes`, `network`, `segments`, `locks`, `lock-reasons`, `events`, `profiles`, `statements`, `announcements`, `views`, `users`), node ranking, consensus verification, exponential circuit-breaker; `refusal.ts`: a node's "no" (too fast, the day's allowance used up, busy, too much proof of work asked) turned into what to tell the user and whether to try another node |
| `src/sites/` | `SiteAdapter` interface, `SiteRegistry`, site-agnostic `session-controller.tsx`, and isolated `bilibili/` & `youtube/` implementations. An adapter may name a second, thin progress bar (`findMiniProgressBarHost`: Bilibili shows one while its controls are hidden); the segments are drawn into both. `bilibili/ids.ts` turns the other ways Bilibili names a video (`av` numbers, episodes and seasons of series) into the BV number the network files segments under. `page-script.ts` starts one copy of the page script in a page and makes it leave when the extension behind it is gone or a newer copy has taken the page over. `cover-labels.ts` marks the covers in lists of videos (home page, search, recommendations) and the lines of text-only lists (a collection next to the player, `findListRows`): it looks the page through on a slow clock, asks only about covers on the screen, and never adds a node before the site is ready for it (`pageCanBeTouched`: Bilibili's video page builds itself again if a node is put into its server-made HTML too early) |
| `src/ui/` | Shadow DOM mount helpers, progress bar segment overlay, control bar trigger buttons (icons built with DOM calls, no `innerHTML`), `whole-video-note.tsx` (the label for the whole video next to the title, in the page's own colours; inside the picture only in full screen), `cover-badge.ts` (the mark on a cover in a list), `list-mark.ts` (the short one in a line of a text-only list), `own.ts` (which nodes in the page this running copy of the script made: it never works with one it did not make, and takes out what earlier copies left behind), and the Preact in-player UI: `PlayerOverlay.tsx` with its parts in `player/` (note, segments tab, submit tab and the form's state) and its looks in `player-overlay.css.ts` (always dark, only CSS that old browsers know); every text from `t.player`; `AvatarImage.tsx` draws a user's picture; for the extension's own pages: `Dialog.tsx` (the extension's own questions, instead of the browser's boxes), `Announcements.tsx` (the banner in popup and settings), `pages.css` (colours and shared parts, same palette as the network's dashboard, light and dark), `kit.tsx` (mark, icons, switch), `node-state.ts` (how a node's state is worded) |
| `src/storage/` | Typed `browser.storage.local` settings, vote revisions, and mesh pool schema. `keyring.ts`: the list of identities as plain functions over plain data (add, switch, remove, mark as retired; a retired identity stays in the list with its key but cannot be put in use). `identity-store.ts` keeps the list out of reach of page scripts: in `storage.local` where the browser can close it to them (Chrome and Edge from 140), in the extension's IndexedDB elsewhere (Firefox, older Chrome and Edge). It looks in both places and moves the list home, so that a browser update does not cost the user their identities. The background worker reads and changes the list one step at a time (`changeKeyring`), and saves what a node said about an identity under that identity's key ID, because another one may be in use by the time the answer arrives |
| `src/messaging/` | Typed message protocol between Content Scripts, Popup, Options, and Background Worker. `channel.ts` is the only place that sends or answers a message (`ask`, `askTab`, `answerWith`): Chrome and Edge before 148 drop an answer that a listener returns as a Promise, so listeners answer through `sendResponse` (`tests/channel.test.ts` keeps it that way) |
| `src/i18n/` | One catalog per language (`zh-CN.ts`, `en.ts`) of the type in `catalog.ts`; `index.ts` picks the language: the user's choice, else the browser's (`auto`) |
| `src/entrypoints/` | WXT entrypoints: `background.ts`, per-site `*.content.ts`, `popup/`, `options/` (one file per section in `options/sections/`) |

## Adding a Language

1. Copy `src/i18n/en.ts` to `src/i18n/<code>.ts` and translate it. The type `MessageCatalog` makes the compiler name every text that is missing.
2. Add the code to `LocaleCode` in `src/storage/schema.ts` and one line to `LOCALES` in `src/i18n/index.ts` (with the language's own name, as the settings page lists it).
3. Add `public/_locales/<code with _>/messages.json` with the description the browser and the stores show.
4. `npm test`: `tests/i18n.test.ts` checks that every language says the same things and has its description.

No text of the interface is written outside the catalogs, the background worker's error messages included.

## Adding a New Video Site

1. Add the site specification to `bsb-mesh/src/sites.rs` (or match an existing server `service` name).
2. Create `src/sites/<new-site>/adapter.ts` implementing `SiteAdapter`:
   - `service`, `usesCid`, `defaultCategories`
   - `matchUrl()`, `extractMediaContext()`, optional `resolveMediaContext()`
   - `isAdPlaying()`, `findVideoElement()`, `findProgressBarHost()`, `findPlayerContainer()`, `findControlsBar()`, `observeNavigation()`
3. Register the adapter in `src/sites/index.ts`.
4. Add a dedicated 10-line content script entrypoint `src/entrypoints/<new-site>.content.ts` calling `startSiteSession(new YourAdapter())`.
5. Add URL extraction and adapter unit tests under `tests/`.
