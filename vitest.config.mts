import { defineConfig } from 'vitest/config';

/*
 * The Vitest projects a single root run covers: `npm run test:ci` runs them in
 * one worker pool, and the PR workflow splits that run into shards. Each entry
 * is the config file Nx's `test` target runs for that project.
 *
 * Left out on purpose, because their `test` target depends on a build:
 * `libs/attachment-canvas` (its package-boundary specs read `dist`) and the
 * consumer fixtures under `tools/`. CI runs those through Nx
 * (`node tools/test-partition.mjs`). `tools/test-partition.spec.mjs` fails when
 * a project with a Vitest `test` target is in neither set.
 */
export const VITEST_PROJECTS = [
  '{apps,libs}/*/vite.config.mts',
  '!libs/attachment-canvas/vite.config.mts',
  /* chat-shared's tests run from its vitest.config.mts. */
  '!libs/chat-shared/vite.config.mts',
  'libs/chat-shared/vitest.config.mts',
  'apps/chat-api/vitest.config.ts',
  'apps/mcp-app-sandbox/vitest.config.mts',
];

/*
 * Coverage of one root run (`npm run test:coverage`; in CI the four shards
 * write blob reports that `vitest --merge-reports --coverage` joins). In
 * projects mode only these root options apply, not a project's own
 * `coverage` block. `thresholds` is a floor at the coverage the suite had
 * when it was set: raise it when coverage grows, never lower it to land a
 * change.
 */
export const COVERAGE_THRESHOLDS = {
  statements: 83,
  branches: 75,
  functions: 81,
  lines: 84,
};

export default defineConfig({
  test: {
    projects: VITEST_PROJECTS,
    coverage: {
      provider: 'v8',
      include: ['{apps,libs}/*/src/**/*.{ts,tsx}'],
      exclude: [
        '**/*.{spec,test}.{ts,tsx}',
        '**/tests/**',
        '**/__mocks__/**',
        '**/*.stories.{ts,tsx}',
        '**/*.d.ts',
        '**/test-setup.ts',
        /* Generated from the backend's OpenAPI document. */
        'libs/chat-api-client/**',
      ],
      reporter: ['text-summary', 'json-summary'],
      reportsDirectory: 'coverage',
      thresholds: COVERAGE_THRESHOLDS,
    },
  },
});
