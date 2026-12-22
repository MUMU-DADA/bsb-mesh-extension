/**
 * bsb-mesh as one script for a script manager: the background worker, the page script and the
 * settings page of the extension, unchanged, in one file (`core/edition.ts` says what is left out).
 *
 * In a video page it does what the extension's page script does. In the settings page
 * (`docs/settings.html`) it draws the settings.
 */
import { render } from 'preact';
import background from '../entrypoints/background';
import { OptionsApp } from '../entrypoints/options/App';
import optionsCss from '../entrypoints/options/style.css?inline';
import { createDefaultSiteRegistry } from '../sites';
import { runPageScript } from '../sites/page-script';
import { mergeSettingsWithDefaults, STORAGE_KEYS } from '../storage/schema';
import pagesCss from '../ui/pages.css?inline';
import { browser, SETTINGS_PAGE, tellPage, workerHasStarted } from './browser';

/** The page belongs to the script: whatever it shows without the script makes way. */
function drawSettings(): void {
  for (const old of document.querySelectorAll('style, link[rel="stylesheet"]')) old.remove();
  const style = document.createElement('style');
  style.textContent = `${pagesCss}\n${optionsCss}`;
  document.head.append(style);
  const root = document.createElement('div');
  root.id = 'app';
  document.body.replaceChildren(root);
  render(<OptionsApp />, root);
}

/**
 * The extension tells every open page when the settings change. A script cannot reach the other
 * pages, so a page looks whether they changed each time it is looked at again: whoever comes back
 * from the settings page finds the video page up to date.
 */
async function followSettings(): Promise<void> {
  const read = async () => (await browser.storage.local.get(STORAGE_KEYS.SETTINGS))[STORAGE_KEYS.SETTINGS];
  let known = JSON.stringify(await read());
  const look = async () => {
    if (document.visibilityState !== 'visible') return;
    const settings = await read();
    const now = JSON.stringify(settings);
    if (now === known) return;
    known = now;
    // (Nobody answers this one, which `tellPage` reports as a failure.)
    await tellPage({
      type: 'SETTINGS_CHANGED',
      settings: mergeSettingsWithDefaults(settings as never),
    }).catch(() => undefined);
  };
  document.addEventListener('visibilitychange', () => void look());
  window.addEventListener('focus', () => void look());
}

function start(): void {
  const here = new URL(window.location.href);
  const settingsPage = here.href.startsWith(SETTINGS_PAGE);
  const adapter = createDefaultSiteRegistry().matchUrl(here);
  // The sites' own pages are full of small frames. In a frame only a player for a video is worth it.
  const framed = window.top !== window.self;
  if (!settingsPage && (!adapter || (framed && !adapter.extractMediaContext(here, document)))) return;

  (background as unknown as { main(): void }).main();
  workerHasStarted();
  if (settingsPage) {
    drawSettings();
  } else if (adapter) {
    runPageScript({ onInvalidated: () => undefined }, adapter);
    void followSettings();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start, { once: true });
} else {
  start();
}
