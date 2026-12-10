import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Vite matches a string alias as a prefix, so every published chat-hooks
 * subpath needs its own alias listed before the root one; a missing alias is
 * rewritten onto `src/index.ts/<subpath>` and fails to resolve
 * (`chat-hooks-package-distribution`).
 */
const repoRoot = join(import.meta.dirname, '../../..');
const ROOT_KEY = "'@epam/ai-dial-chat-hooks':";

const config = readFileSync(
  join(repoRoot, 'apps/chat/vite.config.mts'),
  'utf-8',
);
const subpaths = Object.keys(
  JSON.parse(
    readFileSync(join(repoRoot, 'libs/chat-hooks/package.json'), 'utf-8'),
  ).exports,
)
  .filter((key) => key !== '.' && key !== './package.json')
  .map((key) => key.slice(2));

describe('apps/chat aliases for @epam/ai-dial-chat-hooks subpaths', () => {
  const rootIndex = config.indexOf(ROOT_KEY);

  it('has the root alias', () => {
    expect(rootIndex).toBeGreaterThan(-1);
  });

  it.each(subpaths)(
    'resolves ./%s to its entry file before the root alias',
    (subpath) => {
      const pattern = new RegExp(
        `'@epam/ai-dial-chat-hooks/${subpath}': path\\.resolve\\(\\s*import\\.meta\\.dirname,\\s*'\\.\\./\\.\\./libs/chat-hooks/src/entry-points/${subpath}\\.ts',`,
      );
      const match = pattern.exec(config);

      expect(match, `no alias for ./${subpath}`).not.toBeNull();
      expect(
        match.index,
        `the ./${subpath} alias follows the root alias`,
      ).toBeLessThan(rootIndex);
    },
  );
});
