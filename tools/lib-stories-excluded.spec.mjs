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
