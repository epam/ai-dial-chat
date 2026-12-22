import { defaultClientConditions } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/apps/storybook',
  /* Workspace packages resolve from source, as in Storybook itself. */
  resolve: { conditions: ['@epam/source', ...defaultClientConditions] },
  test: {
    watch: false,
    globals: true,
    environment: 'jsdom',
    include: ['.storybook/tests/**/*.{test,spec}.{ts,tsx}'],
    reporters: ['default'],
  },
});
