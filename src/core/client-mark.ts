/**
 * Who is asking a node: this extension, its version, where the copy came from, the browser and
 * the system it runs on.
 *
 * A browser does not let an extension choose its `User-Agent`, a header of our own would cost one
 * more request each time (the browser first asks the node for permission), and a marker in the
 * address would split the edge cache by version. The mark therefore travels as parameters of the
 * `Accept` header, which a browser sends as it is, without asking first, and which is not part of
 * what a cache distinguishes:
 *
 *   Accept: application/json;client=bsb-mesh-extension;v=0.7.1;ch=cws;platform=chrome;os=windows
 *
 * It names nothing about the user or the installation: everybody on the same version, from the
 * same shop, on the same browser and system sends the same line.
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

/**
 * Where a copy of the extension came from. `dev`: built without the release mark (a developer's
 * or a tester's build). The others are release builds: from the Chrome Web Store, from Edge
 * Add-ons, from Firefox Add-ons (or signed by it), unpacked from the GitHub release, or anything
 * else (another shop, an administrator's policy).
 */
export type ClientChannel = 'dev' | 'cws' | 'edge-store' | 'amo' | 'github' | 'other';

/** The extension's ID in the Chrome Web Store. */
export const CHROME_WEB_STORE_ID = 'jaampimpapgpnjllkpgkhiijljjecimd';

export interface ChannelFacts {
  /** The build's mark (`BSB_BUILD_CHANNEL`): only `release` is a release. */
  build: string | undefined;
  /** The browser the build was made for is Firefox. */
  firefox: boolean;
  /** `runtime.id`. */
  id: string;
  /** `update_url` of the manifest as installed: the shops put theirs there. */
  updateUrl: string | undefined;
  /** `management.getSelf().installType`, once it is known. */
  installType: string | undefined;
}

/**
 * Where this copy came from, from what the browser says about it without any permission. Before
 * `installType` is known the likely answer is given: a release build for Firefox is a signed
 * one, a release build for the other browsers that no shop updates was unpacked by hand.
 */
export function channelOf(facts: ChannelFacts): ClientChannel {
  if (facts.build !== 'release') return 'dev';
  const update = facts.updateUrl ?? '';
  if (facts.firefox) {
    return facts.installType === 'development' ? 'github' : 'amo';
  }
  if (update.includes('clients2.google.com') || facts.id === CHROME_WEB_STORE_ID) return 'cws';
  if (update.includes('edge.microsoft.com')) return 'edge-store';
  if (update) return 'other';
  return facts.installType === undefined || facts.installType === 'development' ? 'github' : 'other';
}

/** Only what a browser passes on unasked: letters, digits, dot and dash. */
function safe(value: string, fallback: string): string {
  const cleaned = value.replace(/[^0-9A-Za-z.-]/g, '').slice(0, 24);
  return cleaned || fallback;
}

/** The value of the `Accept` header for a client of this version, channel and platform. */
export function buildClientAccept(
  version: string,
  platform: string,
  os: string,
  channel: string = 'other',
): string {
  return `application/json;client=${CLIENT_NAME};v=${safe(version, '0')};ch=${safe(channel, 'other')};platform=${safe(platform, 'other')};os=${safe(os, 'other')}`;
}

declare const __BSB_BUILD_CHANNEL__: string | undefined;

/** The build's mark, put in by the build (`wxt.config.ts`); a build without it is `dev`. */
export function buildChannelMark(): string {
  return typeof __BSB_BUILD_CHANNEL__ === 'string' ? __BSB_BUILD_CHANNEL__ : 'dev';
}

let cached: string | null = null;
let allowed = true;
let installType: string | undefined;

function builtForFirefox(): boolean {
  return (import.meta as unknown as { env?: { BROWSER?: string } }).env?.BROWSER === 'firefox';
}

/** Where this running copy came from (`channelOf`), as far as it is known by now. */
export function clientChannel(): ClientChannel {
  let id = '';
  let updateUrl: string | undefined;
  try {
    id = browser.runtime.id ?? '';
    updateUrl = (browser.runtime.getManifest() as { update_url?: string }).update_url;
  } catch {
    // Not running as an extension (tests).
  }
  return channelOf({ build: buildChannelMark(), firefox: builtForFirefox(), id, updateUrl, installType });
}

/**
 * Asks the browser how this copy was installed (`management.getSelf`, which needs no
 * permission) and remembers it for the mark. Until it has answered the mark carries the likely
 * channel; a browser without that call leaves it there.
 */
export async function learnInstallType(): Promise<ClientChannel> {
  try {
    const self = await (
      browser as unknown as { management?: { getSelf?: () => Promise<{ installType?: string }> } }
    ).management?.getSelf?.();
    if (self?.installType && self.installType !== installType) {
      installType = self.installType;
      cached = null;
    }
  } catch {
    // The likely channel stays.
  }
  return clientChannel();
}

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
  cached = buildClientAccept(version, platformOf(userAgent, built), osOf(userAgent), clientChannel());
  return cached;
}
