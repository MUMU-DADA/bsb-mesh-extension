import { defineConfig } from 'wxt';

// Where the build is headed: `release` for what the release workflow (or whoever packs for a shop)
// builds with BSB_BUILD_CHANNEL=release, `dev` for everything else. A `dev` build says so in its
// name, so that it can sit next to the shop's copy in one browser, and in the mark its requests
// carry (src/core/client-mark.ts).
const BUILD_CHANNEL = process.env.BSB_BUILD_CHANNEL === 'release' ? 'release' : 'dev';

export default defineConfig({
  srcDir: 'src',
  outDir: 'dist',
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    // Name and description come in the browser's language: public/_locales/<language>/messages.json.
    // (Inside the extension it is simply called bsb-mesh.)
    name: BUILD_CHANNEL === 'release' ? '__MSG_extName__' : '__MSG_extName__ (Dev)',
    short_name: '__MSG_extShortName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    // (No timer: the extension asks the network nothing unless a video needs it.)
    permissions: ['storage'],
    ...(browser === 'firefox'
      ? {
          // Firefox puts an address that is the installation's own on requests to sites the
          // add-on has no permission for (src/core/platform.ts). With the permission for a node's
          // site it leaves it out of reads, so the project's nodes are named here and others are
          // asked for when the user adds them.
          host_permissions: ['https://*.mumudada.xyz/*'],
          optional_host_permissions: ['https://*/*', 'http://127.0.0.1/*', 'http://localhost/*'],
          browser_specific_settings: {
            gecko: {
              id: 'bsb-mesh@mumudada.xyz',
              // (The first version with built-in consent for what an add-on sends.)
              strict_min_version: '140.0',
              data_collection_permissions: {
                // Looking a video up sends the first characters of the hash of its ID; submitting
                // sends the ID, times and length of the video. Both are the add-on's purpose.
                required: ['browsingActivity', 'websiteContent'],
                // Version, browser and system on each request, and skip counts: only if the user
                // agrees. Firefox does not allow this one to be required.
                optional: ['technicalAndInteraction'],
              },
            },
          },
        }
      : {}),
  }),
  vite: () => ({
    define: {
      __BSB_BUILD_CHANNEL__: JSON.stringify(BUILD_CHANNEL),
    },
    esbuild: {
      jsx: 'automatic',
      jsxImportSource: 'preact',
    },
  }),
  zip: {
    excludeSources: ['LOCAL_*.md', 'store-assets/**'],
  },
});
