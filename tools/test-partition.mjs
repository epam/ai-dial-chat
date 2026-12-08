/*
 * Splits the workspace's `test` targets between the two CI test jobs.
 *
 * - A `test` target with no `dependsOn` runs Vitest on sources alone. Those
 *   projects are listed in the root `vitest.config.mts` and run in one sharded
 *   Vitest run (`npm run test:ci`).
 * - A `test` target that depends on another task (a build, a pack, a fixture's
 *   `verify`) has to run through Nx so that task runs first.
 *
 * Run: node tools/test-partition.mjs [--run]
 * Prints the projects of the second kind, comma-separated; with `--run` it runs
 * `nx run-many -t test` for them instead (`npm run test:ci:nx`).
 * `tools/test-partition.spec.mjs` checks the root Vitest config against the
 * first kind.
 */

import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

import { createProjectGraphAsync } from '@nx/devkit';

const byName = (left, right) => left.name.localeCompare(right.name);

/**
 * Partitions the projects that declare a `test` target.
 * @param {import('@nx/devkit').ProjectGraph} graph The Nx project graph.
 * @returns {{ vitest: { name: string, root: string }[], nx: { name: string, root: string }[] }}
 */
export const partitionTestProjects = (graph) => {
  const vitest = [];
  const nx = [];
  for (const node of Object.values(graph.nodes)) {
    const test = node.data.targets?.test;
    if (!test) continue;
    const project = { name: node.name, root: node.data.root };
    if (test.dependsOn?.length) {
      nx.push(project);
    } else {
      vitest.push(project);
    }
  }
  return { vitest: vitest.sort(byName), nx: nx.sort(byName) };
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const graph = await createProjectGraphAsync({ exitOnError: true });
  const projects = partitionTestProjects(graph)
    .nx.map(({ name }) => name)
    .join(',');
  if (!process.argv.includes('--run')) {
    process.stdout.write(projects);
  } else if (projects) {
    const { status } = spawnSync(
      'npx',
      ['nx', 'run-many', '-t', 'test', '-p', projects, '--output-style=static'],
      { stdio: 'inherit', shell: process.platform === 'win32' },
    );
    process.exitCode = status ?? 1;
  }
}
