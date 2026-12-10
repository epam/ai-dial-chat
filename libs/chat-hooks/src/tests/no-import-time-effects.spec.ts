import { readdirSync, readFileSync } from 'fs';
import { join, relative, sep } from 'path';
import { describe, expect, it } from 'vitest';

/*
 * No chat-hooks module may change shared state when it is imported: such an
 * effect is invisible to `sideEffects` and to the packed-package audit, and it
 * reaches every other user of the shared instance. A hook call at column 0 is
 * one that runs at module scope (`chat-hooks-package-distribution`).
 */
const SRC_DIR = join(__dirname, '..');
const MODULE_SCOPE_HOOK = /^[A-Za-z_$][\w$.]*\.addHook\(/;

const listSourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'tests' ? [] : listSourceFiles(path);
    }
    return /\.tsx?$/.test(entry.name) && !/\.spec\.tsx?$/.test(entry.name)
      ? [path]
      : [];
  });

describe('chat-hooks import-time effects', () => {
  it('registers no hook at module scope', () => {
    const offenders = listSourceFiles(SRC_DIR).flatMap((file) =>
      readFileSync(file, 'utf-8')
        .split('\n')
        .flatMap((line, index) =>
          MODULE_SCOPE_HOOK.test(line)
            ? [`${relative(SRC_DIR, file).split(sep).join('/')}:${index + 1}`]
            : [],
        ),
    );

    expect(offenders, 'module-scope .addHook( calls').toEqual([]);
  });
});
