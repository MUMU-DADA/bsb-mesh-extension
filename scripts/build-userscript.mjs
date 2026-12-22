/**
 * Builds the script edition: `dist/bsb-mesh.user.js`, one file for a script manager, and
 * `dist/bsb-mesh.meta.js`, its header alone, which managers ask for the newest version.
 *
 *   npm run build:userscript                              a test build
 *   BSB_BUILD_CHANNEL=release npm run build:userscript    what is published
 *
 * The source is the extension's (`src/core/edition.ts` says what is left out). Two things are
 * different from `wxt build`: the browser functions come from `src/userscript/browser.ts`, and
 * everything ends up in one file.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { userscriptHeader } from './userscript-header.mjs';

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const { version } = JSON.parse(readFileSync(at('package.json'), 'utf8'));
const release = process.env.BSB_BUILD_CHANNEL === 'release';

const SOURCE = at('src/');
const ADAPTER = at('src/userscript/browser.ts');
/** The names that WXT provides without an import, and the adapter here. */
const PROVIDED = ['browser', 'defineBackground'];

/** Every file that uses one of them gets it from the adapter. */
const browserFromTheAdapter = {
  name: 'bsb-mesh:browser-from-the-adapter',
  enforce: 'pre',
  transform(code, id) {
    const file = id.split('?')[0];
    if (!file.startsWith(SOURCE) || file.startsWith(at('src/userscript/')) || !/\.tsx?$/.test(file)) {
      return null;
    }
    const used = PROVIDED.filter((name) => new RegExp(`(?<![.\\w])${name}\\b`).test(code));
    if (used.length === 0) return null;
    return { code: `import { ${used.join(', ')} } from ${JSON.stringify(ADAPTER)};\n${code}`, map: null };
  },
};

const built = await build({
  configFile: false,
  root: at(''),
  publicDir: false,
  logLevel: 'warn',
  plugins: [browserFromTheAdapter],
  define: {
    __BSB_EDITION__: JSON.stringify('userscript'),
    __BSB_VERSION__: JSON.stringify(version),
    __BSB_BUILD_CHANNEL__: JSON.stringify(release ? 'release' : 'dev'),
    'import.meta.env.BROWSER': JSON.stringify(''),
  },
  // (Names stay as they are in the source: whoever looks into the script can follow it.)
  esbuild: {
    jsx: 'automatic',
    jsxImportSource: 'preact',
    legalComments: 'none',
    charset: 'utf8',
    minifyIdentifiers: false,
    minifySyntax: true,
    minifyWhitespace: true,
  },
  build: {
    write: false,
    target: ['chrome111', 'firefox115', 'safari16.4'],
    minify: 'esbuild',
    lib: { entry: at('src/userscript/main.tsx'), name: 'bsbMesh', formats: ['iife'] },
  },
});
const result = [built].flat()[0];

const script = result.output.find((file) => file.type === 'chunk');
if (!script || result.output.length !== 1) {
  throw new Error(`expected one file, got ${result.output.map((file) => file.fileName).join(', ')}`);
}

const header = userscriptHeader({ version, release });
const notes = `/*
 * bsb-mesh ${version}, the script edition of the browser extension. Source and licence (BSD 3-Clause):
 * https://github.com/MUMU-DADA/bsb-mesh-extension
 * Built from it with npm run build:userscript; contains preact and @noble/curves, @noble/hashes and
 * @noble/post-quantum (each under the MIT licence).
 */
`;
mkdirSync(at('dist'), { recursive: true });
writeFileSync(at('dist/bsb-mesh.user.js'), `${header}\n${notes}${script.code.trimEnd()}\n`);
writeFileSync(at('dist/bsb-mesh.meta.js'), header);
const kilobytes = Math.round(Buffer.byteLength(script.code) / 1024);
console.log(`dist/bsb-mesh.user.js: ${version}${release ? '' : ' (test build)'}, ${kilobytes} KB`);
