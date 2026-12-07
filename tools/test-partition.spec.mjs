/*
 * Guards the split between the sharded root Vitest run and the Nx-run tests.
 * CI runs every project whose `test` target has no `dependsOn` from the root
 * `vitest.config.mts`, and nothing else. A project left out of that config
 * would silently stop running in CI, and a build-dependent project put in it
 * would fail for want of its build. This test reads the Nx project graph and
 * fails, naming the project, when the root config and the graph disagree.
 * Run: node --test tools/test-partition.spec.mjs
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { globSync } from 'node:fs';
import { dirname, matchesGlob } from 'node:path';

import { createProjectGraphAsync } from '@nx/devkit';

import { VITEST_PROJECTS } from '../vitest.config.mts';
import { partitionTestProjects } from './test-partition.mjs';

const toPosix = (file) => file.replaceAll('\\', '/');

/* Expands the config's globs the way Vitest does: positives, then `!` exclusions. */
const resolveRootConfigFiles = () => {
  const excluded = VITEST_PROJECTS.filter((entry) => entry.startsWith('!')).map(
    (entry) => entry.slice(1),
  );
  return VITEST_PROJECTS.filter((entry) => !entry.startsWith('!'))
    .flatMap((pattern) => globSync(pattern).map(toPosix))
    .filter((file) => !excluded.some((pattern) => matchesGlob(file, pattern)))
    .sort();
};

test('the root Vitest config covers exactly the projects whose test needs no build', async () => {
  const graph = await createProjectGraphAsync({ exitOnError: false });
  const { vitest, nx } = partitionTestProjects(graph);
  assert.ok(vitest.length > 0, 'no project declares a test target');

  const configFiles = resolveRootConfigFiles();
  const configRoots = configFiles.map((file) => dirname(file));

  const duplicated = configRoots.filter(
    (root, index) => configRoots.indexOf(root) !== index,
  );
  assert.deepEqual(
    duplicated,
    [],
    `vitest.config.mts lists two configs for: ${duplicated.join(', ')}`,
  );

  const missing = vitest
    .filter(({ root }) => !configRoots.includes(root))
    .map(({ name, root }) => `${name} (${root})`);
  assert.deepEqual(
    missing,
    [],
    `Add these projects' Vitest config to VITEST_PROJECTS in vitest.config.mts, or CI never runs their tests: ${missing.join(', ')}`,
  );

  const knownRoots = new Set(vitest.map(({ root }) => root));
  const buildDependent = new Set(nx.map(({ root }) => root));
  const unexpected = configFiles.filter((file) => {
    const root = dirname(file);
    return buildDependent.has(root) || !knownRoots.has(root);
  });
  assert.deepEqual(
    unexpected,
    [],
    `Remove from VITEST_PROJECTS in vitest.config.mts (no test target, or the target depends on a build and runs through Nx): ${unexpected.join(', ')}`,
  );
});
