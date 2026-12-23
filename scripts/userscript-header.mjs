/**
 * The header of the script (`dist/bsb-mesh.user.js`): what a script manager reads to install it, to
 * run it in the right pages and to find newer versions.
 *
 * The name stays as it is: some managers keep a script's settings under it. (Name and namespace
 * together tell a manager that a script installed from another address is the same one, newer.)
 */
import { readFileSync } from 'node:fs';

/** The project's site (`docs/`, GitHub Pages). It also serves the newest script. */
export const SITE = 'https://mumu-dada.github.io/bsb-mesh-extension/';
const REPOSITORY = 'https://github.com/MUMU-DADA/bsb-mesh-extension';
/**
 * Where script managers look for a newer script and fetch it: the project's copy of what is released
 * on GitHub (a header has room for one address, and GitHub's own sites are often out of reach in
 * China). `latest` is always the newest release. Should it fail, the script still finds out about a
 * newer version from the project's site (`src/core/update.ts`).
 */
export const NEWEST = 'https://dl.mumudada.xyz/bsb-mesh-extension/latest/';

/** The pages the script runs in: those of the content scripts, and the settings page. */
export const MATCHES = [
  '*://*.bilibili.com/*',
  '*://*.youtube.com/*',
  '*://*.youtube-nocookie.com/*',
  `${SITE}settings.html*`,
];

const storeText = (locale, key) =>
  JSON.parse(readFileSync(new URL(`../public/_locales/${locale}/messages.json`, import.meta.url), 'utf8'))[key]
    .message;

/** `release`: a build that is published. Any other says so in its name. */
export function userscriptHeader({ version, release }) {
  const lines = [
    ['name', release ? 'bsb-mesh' : 'bsb-mesh (Dev)'],
    ['namespace', REPOSITORY],
    ['version', version],
    ['description', storeText('en', 'extDescription')],
    ['description:zh-CN', storeText('zh_CN', 'extDescription')],
    ['author', 'MUMU-DADA'],
    ['license', 'BSD-3-Clause'],
    ['icon', `${SITE}assets/icon-128.png`],
    ['homepageURL', SITE],
    ['supportURL', `${REPOSITORY}/issues`],
    // (A test build must not be replaced by the published script.)
    ...(release
      ? [
          ['updateURL', `${NEWEST}bsb-mesh.meta.js`],
          ['downloadURL', `${NEWEST}bsb-mesh.user.js`],
        ]
      : []),
    ...MATCHES.map((match) => ['match', match]),
    ['grant', 'GM.getValue'],
    ['grant', 'GM.setValue'],
    ['grant', 'GM.deleteValue'],
    // A world of its own, where the page's scripts cannot reach it.
    ['inject-into', 'content'],
    ['run-at', 'document-end'],
  ];
  const width = Math.max(...lines.map(([key]) => key.length)) + 2;
  return [
    '// ==UserScript==',
    ...lines.map(([key, value]) => `// @${key.padEnd(width)}${value}`),
    '// ==/UserScript==',
    '',
  ].join('\n');
}
