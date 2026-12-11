/// <reference types='vitest' />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import dts from 'vite-plugin-dts';
import { createLibTailwindUtilities } from '../../tools/vite-lib-tailwind-utilities.mjs';
import * as path from 'path';
import { createIsExternalPeerImport } from '../../tools/vite-external-matcher.mjs';

/* Every chat-hooks subpath stays external, so the lib never bundles a copy of its module state. */
const EXTERNAL_PEER_NAMES = [
  'react',
  'react-dom',
  '@epam/ai-dial-ui-kit',
  '@epam/ai-dial-builder-form',
  '@epam/ai-dial-chat-hooks',
  '@epam/ai-dial-chat-shared',
  '@tabler/icons-react',
];
const isExternalPeerImport = createIsExternalPeerImport(EXTERNAL_PEER_NAMES);

export default defineConfig(() => ({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/libs/toolset-editor',
  plugins: [
    createLibTailwindUtilities({ root: import.meta.dirname }),
    react(),
    dts({
      entryRoot: 'src',
      tsconfigPath: path.join(import.meta.dirname, 'tsconfig.lib.json'),
    }),
  ],
  resolve: {
    /*
     * Resolve workspace peers from source: their published bundles import
     * `.scss` modules that are not emitted to `dist`, which vitest cannot
     * load. The editor imports only the `/oauth` and `/utils` entries of
     * `@epam/ai-dial-chat-hooks`, never its root barrel, so only those two
     * entries and the workspace deps their source reaches need an alias.
     */
    alias: {
      /* A string alias also matches every subpath: subpaths go first. */
      '@epam/ai-dial-builder-form/styles.css': path.resolve(
        import.meta.dirname,
        '../builder-form/src/styles.css',
      ),
      '@epam/ai-dial-builder-form': path.resolve(
        import.meta.dirname,
        '../builder-form/src/index.ts',
      ),
      '@epam/ai-dial-chat-api-client': path.resolve(
        import.meta.dirname,
        '../chat-api-client/src/index.ts',
      ),
      '@epam/ai-dial-chat-hooks/oauth': path.resolve(
        import.meta.dirname,
        '../chat-hooks/src/entry-points/oauth.ts',
      ),
      '@epam/ai-dial-chat-hooks/utils': path.resolve(
        import.meta.dirname,
        '../chat-hooks/src/entry-points/utils.ts',
      ),
      '@epam/ai-dial-chat-shared': path.resolve(
        import.meta.dirname,
        '../chat-shared/src/index.ts',
      ),
    },
  },
  build: {
    outDir: './dist',
    emptyOutDir: true,
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
    lib: {
      entry: 'src/index.ts',
      name: '@epam/ai-dial-toolset-editor',
      fileName: 'index',
      formats: ['es' as const],
    },
    rolldownOptions: {
      external: isExternalPeerImport,
    },
  },
  test: {
    name: '@epam/ai-dial-toolset-editor',
    watch: false,
    globals: true,
    environment: 'jsdom',
    pool: 'threads',
    setupFiles: ['./src/test-setup.ts'],
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
    },
  },
}));
