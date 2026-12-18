/**
 * What differs between browsers, in one place.
 *
 * Firefox gives each installation a random address of its own (`moz-extension://<random>`) and puts
 * it on requests an extension sends to other sites, as their `Origin`. A node could tell one
 * Firefox user's requests apart from everybody else's by it. Firefox leaves it out of reads once
 * the extension holds the permission for the node's site, so on Firefox a node is only used with
 * that permission. Chrome and Edge send the same address for every user and need nothing.
 *
 * Firefox also asks users whether an add-on may send technical data (version, browser, system,
 * how it is used). Without that consent the mark of the client and the skip counts stay at home.
 */

/** Runs as a Firefox add-on (or in a browser built on it)? */
export function isFirefoxFamily(): boolean {
  try {
    return browser.runtime.getURL('').startsWith('moz-extension://');
  } catch {
    return false;
  }
}

/** The permission pattern for a node's site: `https://node.example.com/*`. */
export function hostPattern(nodeUrl: string): string | null {
  try {
    const parsed = new URL(nodeUrl);
    // (A permission is for a host, whatever the port.)
    return `${parsed.protocol}//${parsed.hostname}/*`;
  } catch {
    return null;
  }
}

/**
 * May requests go to this node without carrying something that tells users apart? Always on Chrome
 * and Edge; on Firefox only with the permission for the node's site.
 */
export async function hasHostAccess(nodeUrl: string): Promise<boolean> {
  if (!isFirefoxFamily()) return true;
  const pattern = hostPattern(nodeUrl);
  if (!pattern) return false;
  try {
    return await browser.permissions.contains({ origins: [pattern] });
  } catch {
    return false;
  }
}

/** The name of Firefox's consent for technical data. */
export const TECHNICAL_DATA = 'technicalAndInteraction';

/**
 * May technical data leave the browser (the mark of the client, skip counts)? Always on Chrome and
 * Edge, where the user is told in the privacy policy and can switch skip counts off; on Firefox
 * only if the user agreed when installing or in the add-on's settings.
 */
export async function maySendTechnicalData(): Promise<boolean> {
  if (!isFirefoxFamily()) return true;
  try {
    return await browser.permissions.contains({
      data_collection: [TECHNICAL_DATA],
    } as unknown as Parameters<typeof browser.permissions.contains>[0]);
  } catch {
    return false;
  }
}
