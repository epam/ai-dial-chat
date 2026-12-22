import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import {
  findMissingStoryExcludes,
  REQUIRED_STORY_EXCLUDES,
} from './lib-stories-excluded.mjs';

const libsDir = resolve(import.meta.dirname, '../libs');

describe('findMissingStoryExcludes', () => {
  it('returns nothing when every story exclude is present', () => {
    const text = JSON.stringify({
      exclude: ['src/**/*.spec.ts', ...REQUIRED_STORY_EXCLUDES],
    });

    assert.deepEqual(findMissingStoryExcludes(text), []);
  });

  it('names each missing entry', () => {
    const text = JSON.stringify({
      exclude: ['src/**/*.spec.ts', 'src/stories/**', '**/*.stories.tsx'],
    });

    assert.deepEqual(findMissingStoryExcludes(text), [
      '**/*.stories.ts',
      '**/*.stories.js',
      '**/*.stories.jsx',
    ]);
  });

  it('reports every entry for a tsconfig without an exclude array', () => {
    const text = JSON.stringify({ include: ['src/**/*.ts'] });

    assert.deepEqual(findMissingStoryExcludes(text), REQUIRED_STORY_EXCLUDES);
  });
});

describe('libs/*/tsconfig.lib.json', () => {
  const libDirs = readdirSync(libsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(libsDir, entry.name))
    .filter((dir) => existsSync(join(dir, 'package.json')));
  const libs = libDirs
    .map((dir) => join(dir, 'tsconfig.lib.json'))
    .filter((path) => existsSync(path));

  it('gives every lib a tsconfig.lib.json to check', () => {
    const unchecked = libDirs
      .filter((dir) => !existsSync(join(dir, 'tsconfig.lib.json')))
      .map((dir) => dir.slice(libsDir.length - 4).replaceAll('\\', '/'));

    assert.deepEqual(unchecked, [], `no tsconfig.lib.json: ${unchecked}`);
  });

  it('finds the lib tsconfig files', () => {
    assert.ok(libs.length > 0);
  });

  it('excludes stories from every lib build', () => {
    const failures = libs
      .map((path) => ({
        path,
        missing: findMissingStoryExcludes(readFileSync(path, 'utf8')),
      }))
      .filter(({ missing }) => missing.length > 0)
      .map(
        ({ path, missing }) =>
          `${path.slice(libsDir.length - 4).replaceAll('\\', '/')} lacks ${missing.join(', ')}`,
      );

    assert.deepEqual(failures, [], failures.join('\n'));
  });
});

/*
 * apps/storybook discovers stories by glob but names its libs by hand: Nx edges
 * (`implicitDependencies`) and TypeScript project references. A lib missing
 * from the first is never typechecked by `nx affected` when its stories break,
 * because its tsconfig.lib.json no longer includes them.
 */
describe('apps/storybook lib lists', () => {
  const storybookDir = resolve(import.meta.dirname, '../apps/storybook');
  const manifest = JSON.parse(
    readFileSync(join(storybookDir, 'package.json'), 'utf8'),
  );
  const tsconfig = JSON.parse(
    readFileSync(join(storybookDir, 'tsconfig.storybook.json'), 'utf8'),
  );
  const implicitDependencies = manifest.nx.implicitDependencies;
  const referencedLibs = tsconfig.references.map(({ path }) =>
    path.replace('../../libs/', '').replace('/tsconfig.lib.json', ''),
  );
  /* `preview.ts` imports chat-hooks, which has no component of its own. */
  const LIBS_WITHOUT_COMPONENTS = ['chat-hooks'];

  const hasComponentSource = (dir) =>
    readdirSync(dir, { withFileTypes: true }).some((entry) => {
      if (entry.isDirectory()) {
        return (
          entry.name !== 'node_modules' &&
          hasComponentSource(join(dir, entry.name))
        );
      }
      return (
        entry.name.endsWith('.tsx') &&
        !/\.(spec|test|stories)\.tsx$/.test(entry.name)
      );
    });

  const libs = readdirSync(libsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => existsSync(join(libsDir, name, 'package.json')))
    .map((name) => {
      const pkg = JSON.parse(
        readFileSync(join(libsDir, name, 'package.json'), 'utf8'),
      );
      return {
        dir: name,
        projectName: pkg.nx?.name ?? pkg.name,
        isInScope:
          LIBS_WITHOUT_COMPONENTS.includes(name) ||
          (existsSync(join(libsDir, name, 'src')) &&
            hasComponentSource(join(libsDir, name, 'src'))),
      };
    })
    .filter(({ isInScope }) => isInScope);

  it('lists every lib with components in nx.implicitDependencies', () => {
    const missing = libs
      .filter(({ projectName }) => !implicitDependencies.includes(projectName))
      .map(({ projectName }) => projectName);

    assert.deepEqual(
      missing,
      [],
      `add to apps/storybook/package.json nx.implicitDependencies: ${missing}`,
    );
  });

  it('references every lib with components in tsconfig.storybook.json', () => {
    const missing = libs
      .filter(({ dir }) => !referencedLibs.includes(dir))
      .map(({ dir }) => dir);

    assert.deepEqual(
      missing,
      [],
      `add to apps/storybook/tsconfig.storybook.json references: ${missing}`,
    );
  });

  it('names no lib that is gone', () => {
    const known = libs.map(({ projectName }) => projectName);
    const stale = implicitDependencies.filter((name) => !known.includes(name));

    assert.deepEqual(stale, [], `not a lib with components: ${stale}`);
  });

  /*
   * The ship guard excludes `src/stories/**` from every lib build. The
   * Storybook program must treat exactly that folder as story code, or a
   * fixture under another `stories/` folder is story code to one config and
   * lib source to the other, and its declaration file ships.
   */
  it('includes story fixtures only from the folder the ship guard excludes', () => {
    const nested = tsconfig.include.filter((entry) =>
      /\/src\/\*\*\/(stories|test-utils)\//.test(entry),
    );

    assert.deepEqual(nested, [], `nested fixture include: ${nested}`);
    assert.ok(
      REQUIRED_STORY_EXCLUDES.includes('src/stories/**'),
      'the guard must exclude src/stories/**',
    );
  });
});
