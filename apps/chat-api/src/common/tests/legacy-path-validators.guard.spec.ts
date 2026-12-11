import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC_ROOT = resolve(__dirname, '..', '..');
const VALIDATORS_DIR = join('common', 'validators');

const LEGACY_USAGE = /\bIsValidFilePath\(|\bDEPLOYMENT_ID_PATTERN\b/;

/*
 * Scope: this guard finds `IsValidFilePath` and `DEPLOYMENT_ID_PATTERN` only.
 * A strict `@Matches` pattern written for one field (a model name, a configured
 * service id) is not detected, so review a new field that references an
 * existing resource against `existing-reference-fields.spec.ts` and add it
 * there with the values it must accept and refuse.
 *
 * Every DTO that still validates with a strict, files-API style rule, and why.
 * A reference to a resource that already exists in DIAL Core is validated with
 * `IsDialCorePath` or `IsDialResourceId`; the entries below are names this
 * application writes, or an identifier that is not a Core resource.
 */
const WRITE_OF_FILES =
  'file write: the path mixes an existing folder with a new name (known limitation)';

const ALLOWED: Record<string, string> = {
  'files/dto/copy-files.dto.ts': WRITE_OF_FILES,
  'files/dto/create-folder.dto.ts': WRITE_OF_FILES,
  'files/dto/file-params.dto.ts': WRITE_OF_FILES,
  'files/dto/move-files.dto.ts': WRITE_OF_FILES,
  'files/dto/rename-files.dto.ts': WRITE_OF_FILES,
  'files/dto/upload-archive.dto.ts': WRITE_OF_FILES,
  'skills/dto/skill-mutation.dto.ts':
    'a grouping folder is created with this path: a new name (so creating one inside an existing folder with `&` is refused, like the file writes)',
  'external-services/dto/get-external-service.dto.ts':
    'serviceId is a configured name, not a DIAL Core resource id',
};

const stripComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const listSources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return listSources(full);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')
      ? [full]
      : [];
  });

const findLegacyUsers = (): string[] =>
  listSources(SRC_ROOT)
    .map((file) => relative(SRC_ROOT, file).split(sep).join('/'))
    .filter((file) => !file.startsWith(VALIDATORS_DIR.split(sep).join('/')))
    .filter((file) => file !== 'files/dto/file-path.validator.ts')
    .filter((file) =>
      LEGACY_USAGE.test(
        stripComments(readFileSync(join(SRC_ROOT, file), 'utf8')),
      ),
    )
    .sort();

describe('legacy path and id validators', () => {
  const users = findLegacyUsers();

  it('are used only by the DTOs on the allowlist', () => {
    const unexpected = users.filter((file) => !(file in ALLOWED));
    expect(
      unexpected,
      'A reference to an existing DIAL Core resource must use IsDialCorePath or ' +
        'IsDialResourceId. Add the file to ALLOWED only for a name this ' +
        'application writes, and give the reason.',
    ).toEqual([]);
  });

  it('are still used by every allowlisted DTO', () => {
    const stale = Object.keys(ALLOWED).filter((file) => !users.includes(file));
    expect(
      stale,
      'These DTOs no longer use a legacy validator: remove them from ALLOWED.',
    ).toEqual([]);
  });
});
