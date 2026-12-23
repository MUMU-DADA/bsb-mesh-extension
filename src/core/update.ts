/**
 * Newer versions, for the copies nobody else looks after.
 *
 * A shop brings its copies up to date by itself, and Firefox does the same for the signed package
 * installed by hand. Two kinds of copies are left to their user: the package unpacked into a folder
 * (Chrome, Edge: the browser never replaces it), and the script (its manager looks for a newer one
 * only when its own window is opened, if at all). For these two the extension looks itself, and says
 * so when there is one. It cannot install anything: the user does.
 *
 * Asked for is the header of the newest published script (`bsb-mesh.meta.js`), which the release
 * workflow makes for the script managers anyway: every edition of a version is published together.
 * Only the number of the version is taken from it. Where a newer version is fetched from is written
 * here, so whoever could change that file could announce a version, and nothing more.
 *
 * No timer: it is looked for while the extension is in use, once a day at most.
 *
 * Plain functions only, shared by the background worker, the pages and the tests.
 */
import type { ClientChannel } from './client-mark';

/** The project's own copy of what is released on GitHub, which is also in reach in China. */
const MIRROR = 'https://dl.mumudada.xyz/bsb-mesh-extension/';
/** The project's site (GitHub Pages). */
const SITE = 'https://mumu-dada.github.io/bsb-mesh-extension/';
const RELEASES = 'https://github.com/MUMU-DADA/bsb-mesh-extension/releases/';

/** Where the newest version is asked for; the next one only if the one before does not answer. */
export const UPDATE_SOURCES: readonly string[] = [
  `${MIRROR}latest/bsb-mesh.meta.js`,
  `${SITE}bsb-mesh.meta.js`,
];

/** How to install by hand, step by step. */
export const INSTALL_BY_HAND = `${SITE}#manual`;

/**
 * Who brings a copy up to date: the shop it is from; Firefox; its user; nobody, a developer's build;
 * whoever installed it (another shop, an administrator).
 */
export type UpdateKeeper = 'shop' | 'firefox' | 'user' | 'developer' | 'unknown';

const KEEPERS: Record<ClientChannel, UpdateKeeper> = {
  cws: 'shop',
  'edge-store': 'shop',
  amo: 'firefox',
  github: 'user',
  userscript: 'user',
  dev: 'developer',
  other: 'unknown',
};

export function updateKeeper(channel: ClientChannel, firefox = false): UpdateKeeper {
  // (Firefox keeps an unpacked extension only until it is closed: that is for trying things out.)
  return firefox && channel === 'github' ? 'developer' : KEEPERS[channel];
}

/**
 * Whether the user can have it looked for. Not for a copy from a shop: a new version is published
 * days before the shop has looked it over, and until then there is nothing the user could do.
 */
export function canLookForUpdate(channel: ClientChannel): boolean {
  const keeper = updateKeeper(channel);
  return keeper === 'user' || keeper === 'firefox' || keeper === 'developer';
}

/** What the extension keeps. */
export interface UpdateState {
  /** When it was last looked for, and when that was last answered. */
  triedAt: number;
  checkedAt: number;
  /** The newest version there was then. */
  latest: string | null;
  /** The version the user does not want to be told about. */
  hidden: string | null;
  /** The version that was running when the user had the new files loaded (`RELOAD_FOR_UPDATE`). */
  reloadedFrom: string | null;
}

const DAY_MS = 24 * 3_600_000;
/** Nobody answered: not again for a while. */
const RETRY_MS = 4 * 3_600_000;

/** A version as it is published: two to four numbers. It becomes part of an address. */
const VERSION = /^\d{1,5}(?:\.\d{1,5}){1,3}$/;

export function isVersion(value: unknown): value is string {
  return typeof value === 'string' && VERSION.test(value);
}

export function readUpdateState(raw: unknown): UpdateState {
  const stored = (raw ?? {}) as Partial<Record<keyof UpdateState, unknown>>;
  const time = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
  const version = (value: unknown) => (isVersion(value) ? value : null);
  return {
    triedAt: time(stored.triedAt),
    checkedAt: time(stored.checkedAt),
    latest: version(stored.latest),
    hidden: version(stored.hidden),
    reloadedFrom: version(stored.reloadedFrom),
  };
}

/** Whether it is time to look again by itself. (A time in the future: the clock was changed.) */
export function isUpdateDue(state: UpdateState, now: number): boolean {
  const answered = state.checkedAt >= state.triedAt;
  return state.triedAt > now || now - state.triedAt >= (answered ? DAY_MS : RETRY_MS);
}

/** The version a script's header names; `null` when this is not the header of a script. */
export function versionInHeader(text: string): string | null {
  const head = text.slice(0, 8_192);
  const from = head.indexOf('// ==UserScript==');
  const to = head.indexOf('// ==/UserScript==');
  if (from < 0 || to < from) return null;
  const found = /^\/\/ @version[ \t]+(\S+)[ \t]*$/m.exec(head.slice(from, to))?.[1];
  return isVersion(found) ? found : null;
}

/** Whether `version` is newer than `than`, number by number (0.10.0 is newer than 0.9.1). */
export function isNewerVersion(version: string, than: string): boolean {
  const parts = (text: string) => text.split('.').map(Number);
  const a = parts(version);
  const b = parts(than);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

/** The newer version there is for a copy, whether or not the user wants to be told. */
export function newerVersion(state: UpdateState, current: string): string | null {
  return state.latest !== null && isVersion(current) && isNewerVersion(state.latest, current)
    ? state.latest
    : null;
}

/** Where the files of a version are: the project's own copy, and GitHub. */
export function packageLinks(version: string): { mirror: string; github: string } {
  const file = `bsb-mesh-extension-${version}-chrome.zip`;
  return {
    mirror: `${MIRROR}v${version}/${file}`,
    github: `${RELEASES}download/v${version}/${file}`,
  };
}

/** Where a tab shows the script, for its manager to offer it. (GitHub's site has the newest one.) */
export function scriptLinks(version: string): { mirror: string; github: string } {
  return { mirror: `${MIRROR}v${version}/bsb-mesh.user.js`, github: `${SITE}bsb-mesh.user.js` };
}
