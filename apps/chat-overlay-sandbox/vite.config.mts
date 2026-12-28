/// <reference types='vitest' />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import {
  CSP_NONCE_PLACEHOLDER,
  trustedStyleNoncePlugin,
} from '../../tools/vite/csp-nonce.mjs';
import { precompressAssetsPlugin } from '../../tools/vite/precompress-assets.mjs';
import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';

const OVERLAY_SANDBOX_BASE_PATH = '/overlay-sandbox/';

export default defineConfig(({ command }) => ({
  root: import.meta.dirname,
  html: { cspNonce: CSP_NONCE_PLACEHOLDER },
  base: command === 'serve' ? '/' : OVERLAY_SANDBOX_BASE_PATH,
  cacheDir: '../../node_modules/.vite/apps/chat-overlay-sandbox',
  server: {
    port: 4300,
    host: 'localhost',
  },
  preview: {
    port: 4300,
    host: 'localhost',
  },
  plugins: [
    trustedStyleNoncePlugin(),
    precompressAssetsPlugin(),
    tailwindcss(),
    react(),
    nxReadySignal(),
  ],
  resolve: {
    alias: {
      '@epam/ai-dial-chat-overlay': path.resolve(
        import.meta.dirname,
        '../../libs/chat-overlay/src/index.ts',
      ),
    },
  },
  /*
   * Uncomment this if you are using workers.
   * worker: {
   *  plugins: [],
   * },
   */
  build: {
    outDir: './dist',
    emptyOutDir: true,
    reportCompressedSize: true,
    commonjsOptions: {
      transformMixedEsModules: true,
    },
  },
  test: {
    name: 'chat-overlay-sandbox',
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
