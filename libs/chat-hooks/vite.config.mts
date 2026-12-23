/// <reference types='vitest' />
import { readFileSync } from 'fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';
import * as path from 'path';
import { createIsExternalPeerImport } from '../../tools/vite-external-matcher.mjs';

const ownPackageJson = JSON.parse(
  readFileSync(path.join(import.meta.dirname, 'package.json'), 'utf8'),
) as {
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
};
const EXTERNAL_PEER_NAMES = [
  ...Object.keys(ownPackageJson.dependencies ?? {}),
  ...Object.keys(ownPackageJson.peerDependencies ?? {}),
];
const isExternalPeerImport = createIsExternalPeerImport(EXTERNAL_PEER_NAMES);

export default defineConfig(({ command }) => ({
  // Published libraries must also run with React's production runtime.
  oxc: command === 'build' ? { jsx: { development: false } } : undefined,
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/libs/chat-hooks',
  resolve: {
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
      '@epam/ai-dial-mcp-apps': path.resolve(
        import.meta.dirname,
        '../mcp-apps/src/index.ts',
      ),
    },
  },
  plugins: [
    react(),
    dts({
      entryRoot: 'src',
      tsconfigPath: path.join(import.meta.dirname, 'tsconfig.lib.json'),
      insertTypesEntry: true,
      /*
       * resolve.alias points these packages at sibling sources for the JS
       * build only; published declarations must keep the package names.
       */
      aliasesExclude: [
        '@epam/ai-dial-attachment-canvas',
        '@epam/ai-dial-mcp-apps',
        '@epam/ai-dial-projects',
        '@epam/ai-dial-scheduled-tasks/validation',
      ],
    }),
  ],
  build: {
    outDir: './dist',
    emptyOutDir: true,
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
    lib: {
      entry: {
        index: 'src/index.ts',
        'viewport-layout': 'src/entry-points/viewport-layout.ts',
        'scroll-anchoring': 'src/entry-points/scroll-anchoring.ts',
        conversation: 'src/entry-points/conversation.ts',
        'conversation-overlay': 'src/entry-points/conversation-overlay.ts',
        'conversation-transfer': 'src/entry-points/conversation-transfer.ts',
        'conversation-sources': 'src/entry-points/conversation-sources.ts',
        'file-manager': 'src/entry-points/file-manager.ts',
        'file-manager-canvas': 'src/entry-points/file-manager-canvas.ts',
        'source-content': 'src/entry-points/source-content.ts',
        catalog: 'src/entry-points/catalog.ts',
        'skills-state': 'src/entry-points/skills-state.ts',
        'skill-editor': 'src/entry-points/skill-editor.ts',
        oauth: 'src/entry-points/oauth.ts',
        'external-services': 'src/entry-points/external-services.ts',
        'offline-credentials': 'src/entry-points/offline-credentials.ts',
        'scheduled-tasks': 'src/entry-points/scheduled-tasks.ts',
        project: 'src/entry-points/project.ts',
        sharing: 'src/entry-points/sharing.ts',
        attachments: 'src/entry-points/attachments.ts',
        utils: 'src/entry-points/utils.ts',
        usage: 'src/entry-points/usage.ts',
        preferences: 'src/entry-points/preferences.ts',
        'usage-limits': 'src/entry-points/usage-limits.ts',
        'mcp-apps': 'src/entry-points/mcp-apps.ts',
      },
      name: '@epam/ai-dial-chat-hooks',
      formats: ['es' as const],
    },
    rolldownOptions: {
      external: (id: string) =>
        id === 'react-dom' ||
        id === 'react/jsx-runtime' ||
        isExternalPeerImport(id),
      output: {
        preserveModules: true,
        preserveModulesRoot: path.join(import.meta.dirname, 'src'),
      },
    },
  },
  test: {
    name: '@epam/ai-dial-chat-hooks',
    watch: false,
    globals: true,
    environment: 'jsdom',
    pool: 'threads',
    /*
     * Resolve workspace peers from source for tests only: their published
     * bundles import `.scss` modules that are not emitted to `dist`, which
     * vitest cannot load. Kept out of the shared `resolve.alias` so it never
     * affects this lib's own production build.
     */
    alias: {
      '@epam/ai-dial-scheduled-tasks/validation': path.resolve(
        import.meta.dirname,
        '../scheduled-tasks/src/validation/index.ts',
      ),
      '@epam/ai-dial-chat-api-client': path.resolve(
        import.meta.dirname,
        '../chat-api-client/src/index.ts',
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
    /* Specs format dates in UTC; threads cannot change the zone per spec. */
    globalSetup: ['../../tools/vite/vitest-utc-global-setup.mjs'],
    setupFiles: ['./src/test-setup.ts'],
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
    },
  },
}));
