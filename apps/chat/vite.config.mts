/// <reference types='vitest' />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import svgr from 'vite-plugin-svgr';
import {
  CSP_NONCE_PLACEHOLDER,
  trustedStyleNoncePlugin,
} from '../../tools/vite/csp-nonce.mjs';
import { inlinePublicScriptPlugin } from '../../tools/vite/inline-public-script.mjs';
import { precompressAssetsPlugin } from '../../tools/vite/precompress-assets.mjs';
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';

export default defineConfig(() => ({
  root: import.meta.dirname,
  html: { cspNonce: CSP_NONCE_PLACEHOLDER },
  cacheDir: '../../node_modules/.vite/apps/chat',
  server: {
    port: Number(process.env.CHAT_PORT ?? 4207),
    host: 'localhost',
    proxy: {
      '/api': {
        target: process.env.CHAT_API_PORT
          ? `http://localhost:${process.env.CHAT_API_PORT}`
          : 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
  preview: {
    port: Number(process.env.CHAT_PORT ?? 4207),
    host: 'localhost',
  },
  plugins: [
    trustedStyleNoncePlugin(),
    // Inlines the synchronous theme-paint script into the `index.html` head; see the plugin's doc.
    inlinePublicScriptPlugin('theme-init.js'),
    inlinePublicScriptPlugin('boot-prefetch.js'),
    // Writes `.br`/`.gz` copies of the built assets for chat-api to serve.
    precompressAssetsPlugin(),
    tailwindcss(),
    react(),
    svgr(),
    nxReadySignal(),
  ],
  resolve: {
    alias: {
      /* remark-math resolves math delimiters through micromark-extension-math, which only
       * recognizes `$...$`/`$$...$$`. This fork additionally recognizes the `\(...\)`/`\[...\]`
       * delimiters that LLMs commonly emit. */
      'micromark-extension-math': 'micromark-extension-llm-math',
      '@epam/ai-dial-chat-shared/file-manager': path.resolve(
        import.meta.dirname,
        '../../libs/chat-shared/src/entry-points/file-manager.ts',
      ),
      '@epam/ai-dial-chat-shared': path.resolve(
        import.meta.dirname,
        '../../libs/chat-shared/src/index.ts',
      ),
      /* `@epam/ai-dial-chat-hooks` ships one root barrel plus 24 dependency-scoped
       * subpaths (see `libs/chat-hooks/package.json#exports`). Vite's alias matcher
       * treats a plain string `find` as a prefix match (`importee === find ||
       * importee.startsWith(find + '/')`), so a bare `@epam/ai-dial-chat-hooks`
       * entry would also swallow every subpath import and rewrite it onto
       * `src/index.ts/<subpath>` — a path that does not exist. Listing each
       * subpath's own explicit alias before the general one (object key order is
       * preserved and checked in order) makes the more specific match win. */
      '@epam/ai-dial-chat-hooks/viewport-layout': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/viewport-layout.ts',
      ),
      '@epam/ai-dial-chat-hooks/scroll-anchoring': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/scroll-anchoring.ts',
      ),
      '@epam/ai-dial-chat-hooks/conversation': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/conversation.ts',
      ),
      '@epam/ai-dial-chat-hooks/conversation-overlay': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/conversation-overlay.ts',
      ),
      '@epam/ai-dial-chat-hooks/conversation-transfer': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/conversation-transfer.ts',
      ),
      '@epam/ai-dial-chat-hooks/conversation-sources': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/conversation-sources.ts',
      ),
      '@epam/ai-dial-chat-hooks/file-manager-canvas': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/file-manager-canvas.ts',
      ),
      '@epam/ai-dial-chat-hooks/file-manager': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/file-manager.ts',
      ),
      '@epam/ai-dial-chat-hooks/catalog': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/catalog.ts',
      ),
      '@epam/ai-dial-chat-hooks/skills-state': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/skills-state.ts',
      ),
      '@epam/ai-dial-chat-hooks/skill-editor': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/skill-editor.ts',
      ),
      '@epam/ai-dial-chat-hooks/oauth': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/oauth.ts',
      ),
      '@epam/ai-dial-chat-hooks/scheduled-tasks': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/scheduled-tasks.ts',
      ),
      '@epam/ai-dial-chat-hooks/project': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/project.ts',
      ),
      '@epam/ai-dial-chat-hooks/sharing': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/sharing.ts',
      ),
      '@epam/ai-dial-chat-hooks/attachments': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/attachments.ts',
      ),
      '@epam/ai-dial-chat-hooks/utils': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/utils.ts',
      ),
      '@epam/ai-dial-chat-hooks/usage': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/usage.ts',
      ),
      '@epam/ai-dial-chat-hooks/mcp-apps': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/mcp-apps.ts',
      ),
      '@epam/ai-dial-chat-hooks/source-content': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/source-content.ts',
      ),
      '@epam/ai-dial-chat-hooks/external-services': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/external-services.ts',
      ),
      '@epam/ai-dial-chat-hooks/offline-credentials': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/offline-credentials.ts',
      ),
      '@epam/ai-dial-chat-hooks/preferences': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/preferences.ts',
      ),
      '@epam/ai-dial-chat-hooks/usage-limits': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/entry-points/usage-limits.ts',
      ),
      '@epam/ai-dial-chat-hooks': path.resolve(
        import.meta.dirname,
        '../../libs/chat-hooks/src/index.ts',
      ),
      '@epam/ai-dial-chat-overlay': path.resolve(
        import.meta.dirname,
        '../../libs/chat-overlay/src/index.ts',
      ),
      '@epam/ai-dial-conversation-input': path.resolve(
        import.meta.dirname,
        '../../libs/conversation-input/src/index.ts',
      ),
      '@epam/ai-dial-conversation-messages': path.resolve(
        import.meta.dirname,
        '../../libs/conversation-messages/src/index.ts',
      ),
      '@epam/ai-dial-conversation-stages': path.resolve(
        import.meta.dirname,
        '../../libs/conversation-stages/src/index.ts',
      ),
      '@epam/ai-dial-chat-api-client': path.resolve(
        import.meta.dirname,
        '../../libs/chat-api-client/src/index.ts',
      ),
      '@epam/ai-dial-conversation-panel': path.resolve(
        import.meta.dirname,
        '../../libs/conversation-panel/src/index.ts',
      ),
      '@epam/ai-dial-sidebar': path.resolve(
        import.meta.dirname,
        '../../libs/sidebar/src/index.ts',
      ),
      '@epam/ai-dial-navigation-panel': path.resolve(
        import.meta.dirname,
        '../../libs/navigation-panel/src/index.ts',
      ),
      /* Subpaths first: a bare alias would also swallow `/halloween`. */
      '@epam/ai-dial-celebrations/halloween': path.resolve(
        import.meta.dirname,
        '../../libs/celebrations/src/halloween/index.ts',
      ),
      '@epam/ai-dial-celebrations/new-year': path.resolve(
        import.meta.dirname,
        '../../libs/celebrations/src/new-year/index.ts',
      ),
      '@epam/ai-dial-celebrations/packs': path.resolve(
        import.meta.dirname,
        '../../libs/celebrations/src/packs/index.ts',
      ),
      '@epam/ai-dial-celebrations': path.resolve(
        import.meta.dirname,
        '../../libs/celebrations/src/index.ts',
      ),
      '@epam/ai-dial-onboarding-tour': path.resolve(
        import.meta.dirname,
        '../../libs/onboarding-tour/src/index.ts',
      ),
      '@epam/ai-dial-starter-buttons': path.resolve(
        import.meta.dirname,
        '../../libs/starter-buttons/src/index.ts',
      ),
      '@epam/ai-dial-catalog': path.resolve(
        import.meta.dirname,
        '../../libs/catalog/src/index.ts',
      ),
      // Source components import their CSS Modules; do not prefix-match the public CSS subpath.
      '@epam/ai-dial-publish-panel/styles.css': path.resolve(
        import.meta.dirname,
        '../../libs/publish-panel/src/styles.css',
      ),
      '@epam/ai-dial-publish-panel': path.resolve(
        import.meta.dirname,
        '../../libs/publish-panel/src/index.ts',
      ),
      '@epam/ai-dial-source-panel': path.resolve(
        import.meta.dirname,
        '../../libs/source-panel/src/index.ts',
      ),
      '@epam/ai-dial-visualizer-connector': path.resolve(
        import.meta.dirname,
        '../../libs/visualizer-connector/src/index.ts',
      ),
      /* Before the root alias: a string alias also matches every subpath. */
      '@epam/ai-dial-attachment-canvas/mcp-app-renderer': path.resolve(
        import.meta.dirname,
        '../../libs/attachment-canvas/src/mcp-app-renderer.ts',
      ),
      '@epam/ai-dial-attachment-canvas': path.resolve(
        import.meta.dirname,
        '../../libs/attachment-canvas/src/index.ts',
      ),
      '@epam/ai-dial-attachment-input': path.resolve(
        import.meta.dirname,
        '../../libs/attachment-input/src/index.ts',
      ),
      '@epam/ai-dial-mcp-apps': path.resolve(
        import.meta.dirname,
        '../../libs/mcp-apps/src/index.ts',
      ),
      '@epam/ai-dial-share': path.resolve(
        import.meta.dirname,
        '../../libs/share/src/index.ts',
      ),
      '@epam/ai-dial-scheduled-tasks/validation': path.resolve(
        import.meta.dirname,
        '../../libs/scheduled-tasks/src/validation/index.ts',
      ),
      '@epam/ai-dial-scheduled-tasks': path.resolve(
        import.meta.dirname,
        '../../libs/scheduled-tasks/src/index.ts',
      ),
      '@epam/ai-dial-projects': path.resolve(
        import.meta.dirname,
        '../../libs/projects/src/index.ts',
      ),
      '@epam/ai-dial-quotations': path.resolve(
        import.meta.dirname,
        '../../libs/quotations/src/index.ts',
      ),
      // Source components import their CSS Modules; do not prefix-match the public CSS subpath.
      '@epam/ai-dial-builder-form/styles.css': path.resolve(
        import.meta.dirname,
        '../../libs/builder-form/src/styles.css',
      ),
      '@epam/ai-dial-builder-form': path.resolve(
        import.meta.dirname,
        '../../libs/builder-form/src/index.ts',
      ),
      '@epam/ai-dial-skill-editor': path.resolve(
        import.meta.dirname,
        '../../libs/skill-editor/src/index.ts',
      ),
      '@epam/ai-dial-toolset-editor': path.resolve(
        import.meta.dirname,
        '../../libs/toolset-editor/src/index.ts',
      ),
      '@epam/ai-dial-prompt-editor': path.resolve(
        import.meta.dirname,
        '../../libs/prompt-editor/src/index.ts',
      ),
      '@epam/ai-dial-prompts': path.resolve(
        import.meta.dirname,
        '../../libs/prompts/src/index.ts',
      ),
      '@epam/ai-dial-skills': path.resolve(
        import.meta.dirname,
        '../../libs/skills/src/index.ts',
      ),
      '@epam/ai-dial-settings-panel': path.resolve(
        import.meta.dirname,
        '../../libs/settings-panel/src/index.ts',
      ),
      '@epam/ai-dial-usage-dashboard': path.resolve(
        import.meta.dirname,
        '../../libs/usage-dashboard/src/index.ts',
      ),
      // Source components import their CSS Modules; do not prefix-match the public CSS subpath.
      '@epam/ai-dial-schema-form/styles.css': path.resolve(
        import.meta.dirname,
        '../../libs/schema-form/src/styles.css',
      ),
      '@epam/ai-dial-schema-form': path.resolve(
        import.meta.dirname,
        '../../libs/schema-form/src/index.ts',
      ),
      '@epam/ai-dial-react-pdf-highlighter/styles.css': path.resolve(
        import.meta.dirname,
        '../../node_modules/@epam/ai-dial-react-pdf-highlighter/dist/index.css',
      ),
      '@epam/pdf-highlighter-kit/dist/pdf-highlight-viewer.css': path.resolve(
        import.meta.dirname,
        '../../node_modules/@epam/pdf-highlighter-kit/dist/pdf-highlight-viewer.css',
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
    rolldownOptions: {
      output: {
        codeSplitting: {
          /*
           * Heavy packages that only lazy routes and modals use get chunks of
           * their own. Without a group, rolldown co-locates small shared
           * modules (a Tabler icon, a kit chip group) with the file manager,
           * so the entry imports that chunk and executes the whole file
           * manager plus ag-grid (~1.4 MB) on every first paint.
           * `includeDependenciesRecursively: false` keeps each group to the
           * package itself: by default a group also captures its dependencies
           * (kit components, icons), which the entry needs, and the entry
           * then imports the group again. Neither package imports app code,
           * so the split cannot form a chunk cycle. Tests match JS only: the
           * file manager's global stylesheet is imported by `main.tsx`, and a
           * captured CSS module would leave the entry a side-effect import of
           * the group chunk.
           */
          groups: [
            {
              name: 'ag-grid',
              test: /[\\/]node_modules[\\/](?:.+[\\/])?ag-grid-(?:community|react)[\\/].*\.m?js$/,
              includeDependenciesRecursively: false,
            },
            {
              name: 'file-manager',
              test: /[\\/]node_modules[\\/]@epam[\\/]ai-dial-react-file-manager[\\/].*\.m?js$/,
              includeDependenciesRecursively: false,
            },
            /*
             * Everything the entry imports statically goes into two chunks
             * instead of ~150. Left to automatic splitting, every module that
             * a lazy chunk shares with the entry becomes a chunk of its own,
             * so a cold load fetched ~157 module-preloads and 11 render-blocking
             * CSS files of 84 B–2.8 KB each. `$initial` keeps lazy-only code
             * out. Third-party code changes rarely, so it stays cacheable
             * across deploys on its own. `priority` wins over the groups above
             * for initial modules: ag-grid in its own chunk imported React from
             * `vendor` while `vendor` imported it, and crashed on load with
             * "n is not a function".
             */
            {
              name: 'vendor',
              priority: 1,
              tags: ['$initial'],
              test: /[\\/]node_modules[\\/].*\.m?js$/,
            },
            /*
             * App and lib modules plus every stylesheet the entry imports.
             * They ship as one stylesheet in module execution order — Inter,
             * kit, file manager, CSS Modules, Tailwind, `styles.scss` — the
             * order the dev server applies. Split per chunk, CSS Modules of
             * shared chunks were linked before the kit's stylesheet and those
             * of the entry chunk after it.
             */
            {
              name: 'app-shell',
              priority: 1,
              tags: ['$initial'],
              test: (id) =>
                !/[\\/]src[\\/]main\.tsx$/.test(id) &&
                (/\.s?css(?:\?.*)?$/.test(id) ||
                  (!/[\\/]node_modules[\\/]/.test(id) &&
                    /\.[mc]?[jt]sx?(?:\?.*)?$/.test(id))),
            },
          ],
        },
      },
    },
  },
  test: {
    name: '@epam/chat',
    watch: false,
    globals: true,
    environment: 'jsdom',
    pool: 'threads',
    /* Specs format dates in UTC; threads cannot change the zone per spec. */
    globalSetup: ['../../tools/vite/vitest-utc-global-setup.mjs'],
    setupFiles: ['./src/test-setup.ts'],
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: './test-output/vitest/coverage',
      provider: 'v8' as const,
    },
    server: {
      deps: {
        inline: [
          '@epam/pdf-highlighter-kit',
          '@epam/ai-dial-react-pdf-highlighter',
        ],
      },
    },
  },
}));
