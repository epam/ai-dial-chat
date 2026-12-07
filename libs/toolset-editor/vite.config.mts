/// <reference types='vitest' />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import dts from 'vite-plugin-dts';
import { createLibTailwindUtilities } from '../../tools/vite-lib-tailwind-utilities.mjs';
import * as path from 'path';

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
     * load. The editor only imports the `@epam/ai-dial-chat-hooks` root
     * barrel, never its dependency-scoped subpaths, but that barrel's own
     * source pulls in most of chat-hooks' own workspace deps, so all of
     * them need an alias here too.
     */
    alias: {
      /* Before the root alias: a string alias also matches every subpath. */
      '@epam/ai-dial-attachment-canvas/mcp-app-renderer': path.resolve(
        import.meta.dirname,
        '../attachment-canvas/src/mcp-app-renderer.ts',
      ),
      '@epam/ai-dial-attachment-canvas': path.resolve(
        import.meta.dirname,
        '../attachment-canvas/src/index.ts',
      ),
      '@epam/ai-dial-attachment-input': path.resolve(
        import.meta.dirname,
        '../attachment-input/src/index.ts',
      ),
      '@epam/ai-dial-builder-form/styles.css': path.resolve(
        import.meta.dirname,
        '../builder-form/src/styles.css',
      ),
      '@epam/ai-dial-builder-form': path.resolve(
        import.meta.dirname,
        '../builder-form/src/index.ts',
      ),
      // The catalog source imports its publish-panel dependency's stylesheet; do not prefix-match it.
      '@epam/ai-dial-publish-panel/styles.css': path.resolve(
        import.meta.dirname,
        '../publish-panel/src/styles.css',
      ),
      '@epam/ai-dial-catalog': path.resolve(
        import.meta.dirname,
        '../catalog/src/index.ts',
      ),
      '@epam/ai-dial-chat-api-client': path.resolve(
        import.meta.dirname,
        '../chat-api-client/src/index.ts',
      ),
      '@epam/ai-dial-chat-hooks': path.resolve(
        import.meta.dirname,
        '../chat-hooks/src/index.ts',
      ),
      '@epam/ai-dial-chat-overlay': path.resolve(
        import.meta.dirname,
        '../chat-overlay/src/index.ts',
      ),
      '@epam/ai-dial-chat-shared': path.resolve(
        import.meta.dirname,
        '../chat-shared/src/index.ts',
      ),
      '@epam/ai-dial-conversation-input': path.resolve(
        import.meta.dirname,
        '../conversation-input/src/index.ts',
      ),
      '@epam/ai-dial-mcp-apps': path.resolve(
        import.meta.dirname,
        '../mcp-apps/src/index.ts',
      ),
      '@epam/ai-dial-projects': path.resolve(
        import.meta.dirname,
        '../projects/src/index.ts',
      ),
      '@epam/ai-dial-publish-panel': path.resolve(
        import.meta.dirname,
        '../publish-panel/src/index.ts',
      ),
      '@epam/ai-dial-quotations': path.resolve(
        import.meta.dirname,
        '../quotations/src/index.ts',
      ),
      '@epam/ai-dial-scheduled-tasks/validation': path.resolve(
        import.meta.dirname,
        '../scheduled-tasks/src/validation/index.ts',
      ),
      '@epam/ai-dial-scheduled-tasks': path.resolve(
        import.meta.dirname,
        '../scheduled-tasks/src/index.ts',
      ),
      '@epam/ai-dial-settings-panel': path.resolve(
        import.meta.dirname,
        '../settings-panel/src/index.ts',
      ),
      '@epam/ai-dial-share': path.resolve(
        import.meta.dirname,
        '../share/src/index.ts',
      ),
      '@epam/ai-dial-skill-editor': path.resolve(
        import.meta.dirname,
        '../skill-editor/src/index.ts',
      ),
      '@epam/ai-dial-source-panel': path.resolve(
        import.meta.dirname,
        '../source-panel/src/index.ts',
      ),
      '@epam/ai-dial-sidebar': path.resolve(
        import.meta.dirname,
        '../sidebar/src/index.ts',
      ),
      '@epam/ai-dial-usage-dashboard': path.resolve(
        import.meta.dirname,
        '../usage-dashboard/src/index.ts',
      ),
      '@epam/ai-dial-visualizer-connector': path.resolve(
        import.meta.dirname,
        '../visualizer-connector/src/index.ts',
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
      external: [
        'react',
        'react-dom',
        'react/jsx-runtime',
        '@epam/ai-dial-ui-kit',
        '@epam/ai-dial-builder-form',
        '@epam/ai-dial-chat-hooks',
        '@epam/ai-dial-chat-shared',
        '@tabler/icons-react',
      ],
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
