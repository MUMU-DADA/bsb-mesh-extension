/**
 * Who is asking a node: this extension, its version, the browser and the system it runs on.
 *
 * A browser does not let an extension choose its `User-Agent`, a header of our own would cost one
 * more request each time (the browser first asks the node for permission), and a marker in the
 * address would split the edge cache by version. The mark therefore travels as parameters of the
 * `Accept` header, which a browser sends as it is, without asking first, and which is not part of
 * what a cache distinguishes:
 *
 *   Accept: application/json;client=bsb-mesh-extension;v=0.7.0;platform=chrome;os=windows
 *
 * It names nothing about the user or the installation: everybody on the same version, browser and
 * system sends the same line.
 */
export const CLIENT_NAME = 'bsb-mesh-extension';

export type ClientPlatform = 'chrome' | 'edge' | 'firefox' | 'safari' | 'opera' | 'other';
export type ClientOs = 'windows' | 'macos' | 'linux' | 'android' | 'ios' | 'chromeos' | 'other';

/** Which browser family a `User-Agent` belongs to; `built` is the browser the build was made for. */
export function platformOf(userAgent: string, built?: string): ClientPlatform {
  if (/\bEdg(e|A|iOS)?\//.test(userAgent)) return 'edge';
  if (/\bOPR\//.test(userAgent)) return 'opera';
  if (/\bFirefox\//.test(userAgent)) return 'firefox';
  // (Also `HeadlessChrome/`, which automated browsers send.)
  if (/Chrom(e|ium)\//.test(userAgent)) return 'chrome';
  if (/\bSafari\//.test(userAgent)) return 'safari';
  return built === 'chrome' || built === 'edge' || built === 'firefox' || built === 'safari'
    ? built
    : 'other';
}

export function osOf(userAgent: string): ClientOs {
  if (/Android/i.test(userAgent)) return 'android';
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios';
  if (/CrOS/.test(userAgent)) return 'chromeos';
  if (/Windows/i.test(userAgent)) return 'windows';
  if (/Mac OS X|Macintosh/i.test(userAgent)) return 'macos';
  if (/Linux|X11/i.test(userAgent)) return 'linux';
  return 'other';
}

/** Only what a browser passes on unasked: letters, digits, dot and dash. */
function safe(value: string, fallback: string): string {
  const cleaned = value.replace(/[^0-9A-Za-z.-]/g, '').slice(0, 24);
  return cleaned || fallback;
}

/** The value of the `Accept` header for a client of this version on this platform. */
export function buildClientAccept(version: string, platform: string, os: string): string {
  return `application/json;client=${CLIENT_NAME};v=${safe(version, '0')};platform=${safe(platform, 'other')};os=${safe(os, 'other')}`;
}

let cached: string | null = null;
let allowed = true;

/**
 * Switches the mark off or on. Firefox asks its users whether an add-on may send technical data;
 * without that consent requests carry a plain `Accept` (see `core/platform.ts`).
 */
export function setClientMarkAllowed(value: boolean): void {
  allowed = value;
}

/** The `Accept` header of this running extension (the same for every request). */
export function clientAccept(): string {
  if (!allowed) return 'application/json';
  if (cached) return cached;
  let version = '0';
  try {
    version = browser.runtime.getManifest().version;
  } catch {
    // Not running as an extension (tests).
  }
  const userAgent = typeof navigator !== 'undefined' ? (navigator.userAgent ?? '') : '';
  const built = (import.meta as unknown as { env?: { BROWSER?: string } }).env?.BROWSER;
  cached = buildClientAccept(version, platformOf(userAgent, built), osOf(userAgent));
  return cached;
}
