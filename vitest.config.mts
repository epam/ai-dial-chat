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
  'apps/storybook/vitest.config.mts',
];

export default defineConfig({
  test: {
    projects: VITEST_PROJECTS,
  },
});
