/**
 * The browser functions the source uses (`browser.*`), for a script with no extension around it.
 * `scripts/build-userscript.mjs` puts them in the place of the real ones.
 *
 * - The background worker runs in the page itself, next to the page script (`main.tsx`): a message
 *   to it is a call. What it holds in memory lasts as long as the page.
 * - What it stores goes to the script manager (`GM.setValue`), which hands it to every page the
 *   script runs in. Only the asynchronous `GM.*` functions are used: every manager has those.
 * - There is no toolbar button and nothing to ask permission for.
 */
import type { TabContentRequest } from '../messaging/protocol';

/**
 * The settings page: an almost empty page of the project's site (`docs/settings.html`), which the
 * script fills. Its address also decides who may change more than a page script may (`isOwnPage`
 * in the background worker).
 */
export const SETTINGS_PAGE = 'https://mumu-dada.github.io/bsb-mesh-extension/settings.html';

/** What a script manager offers a script that asked for it (`@grant`, `userscript-header.mjs`). */
interface ScriptManager {
  getValue(key: string): Promise<unknown>;
  setValue(key: string, value: unknown): Promise<void>;
  deleteValue(key: string): Promise<void>;
  info?: { scriptHandler?: string };
}
declare const GM: ScriptManager;
declare const __BSB_VERSION__: string;

type SendResponse = (answer?: unknown) => void;
type Listener = (message: unknown, sender: { url?: string }, sendResponse: SendResponse) => unknown;

const worker: Listener[] = [];
const page: Listener[] = [];
let registering = worker;

/** Who listens from here on is the page script. (Before: the background worker.) */
export function workerHasStarted(): void {
  registering = page;
}

/**
 * Hands a message to whoever answers it, and the answer back. Both are copies, as between the parts
 * of an extension: neither side can change what the other holds.
 */
function deliver(message: unknown, to: Listener[]): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const sent = structuredClone(message);
    const answer: SendResponse = (value) => resolve(structuredClone(value));
    for (const listener of [...to]) {
      if (listener(sent, { url: window.location.href }, answer) === true) return;
    }
    reject(new Error('Nobody answers this message'));
  });
}

/** Tells the page script something, as the background worker does. */
export function tellPage(message: TabContentRequest): Promise<unknown> {
  return deliver(message, page);
}

const local = {
  async get(keys: string | string[]): Promise<Record<string, unknown>> {
    const found: Record<string, unknown> = {};
    for (const key of [keys].flat()) {
      const value = await GM.getValue(key);
      if (value !== undefined && value !== null) found[key] = value;
    }
    return found;
  },
  async set(items: Record<string, unknown>): Promise<void> {
    for (const [key, value] of Object.entries(items)) await GM.setValue(key, value);
  },
  async remove(keys: string | string[]): Promise<void> {
    for (const key of [keys].flat()) await GM.deleteValue(key);
  },
};

const nobody = { addListener() {}, removeListener() {} };

export const browser = {
  runtime: {
    id: 'userscript',
    getURL: () => SETTINGS_PAGE,
    // (`script_manager` is ours: `core/client-mark.ts` reads it.)
    getManifest: () => ({ version: __BSB_VERSION__, script_manager: GM.info?.scriptHandler }),
    sendMessage: (message: unknown) => deliver(message, worker),
    onMessage: {
      addListener(listener: Listener) {
        registering.push(listener);
      },
      removeListener(listener: Listener) {
        for (const list of [worker, page]) {
          const at = list.indexOf(listener);
          if (at >= 0) list.splice(at, 1);
        }
      },
    },
    onInstalled: nobody,
  },
  tabs: {
    // (The script knows of no other page. They look for new settings themselves, `main.tsx`.)
    query: async () => [{ id: 0 }],
    sendMessage: (_tab: number, message: TabContentRequest) => tellPage(message),
  },
  storage: { local, onChanged: nobody },
  permissions: {
    contains: async () => true,
    request: async () => true,
    remove: async () => true,
  },
  action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
  i18n: { getUILanguage: () => navigator.language },
};

/** In the place of WXT's: the background worker is started by `main.tsx`. */
export const defineBackground = (main: () => void) => ({ main });
