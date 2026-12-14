import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  outDir: 'dist',
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    name: 'bsb-mesh',
    short_name: 'bsb-mesh',
    description:
      'Decentralized sponsor & segment skipper powered by bsb-mesh (Bilibili, YouTube, and extensible video sites).',
    permissions: ['storage', 'alarms'],
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'bsb-mesh@mumudada.xyz',
              strict_min_version: '128.0',
              data_collection_permissions: {
                required: ['none'],
              },
            },
          },
        }
      : {}),
  }),
  vite: () => ({
    esbuild: {
      jsx: 'automatic',
      jsxImportSource: 'preact',
    },
  }),
});
