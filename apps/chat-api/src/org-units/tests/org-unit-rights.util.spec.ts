import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { OrgUnitDto } from '../dto/org-unit.dto';
import {
  canWriteAt,
  canWriteIntoOrgUnitAt,
  findOwningOrgUnit,
  normalizeOrgUnitFolder,
} from '../org-unit-rights.util';

/** A unit as the shared table writes it: `permissions: null` means absent. */
interface UnitRow {
  folder: string;
  permissions?: Record<string, string[]> | null;
  roles?: string[];
}

interface RightsRow {
  name: string;
  units: UnitRow[];
  isAdmin: boolean;
  path: string;
  namespace: string;
  expected: boolean;
}

interface OrgUnitRightsCases {
  normalizeOrgUnitFolder: { name: string; folder: string; expected: string }[];
  findOwningOrgUnit: {
    name: string;
    units: UnitRow[];
    path: string;
    owner: string | null;
  }[];
  canWriteAt: RightsRow[];
  canWriteIntoOrgUnitAt: RightsRow[];
}

/*
 * The rights rule is implemented twice, here and in
 * `libs/chat-shared/src/utils/org-unit.ts`, because chat-api does not import
 * that browser-facing lib. Both specs run the lib's case table, read from its
 * source so the comparison does not depend on a lib build
 * (`chat-api-code-conventions`).
 */
const CASES: OrgUnitRightsCases = JSON.parse(
  readFileSync(
    join(
      __dirname,
      '../../../../../libs/chat-shared/src/utils/tests/org-unit-rights.cases.json',
    ),
    'utf-8',
  ),
);

const toUnit = ({ folder, permissions, roles }: UnitRow): OrgUnitDto =>
  ({
    id: folder,
    name: folder,
    displayName: folder,
    path: folder,
    folder,
    permissions: permissions === null ? undefined : (permissions ?? {}),
    ...(roles ? { roles } : {}),
  }) as OrgUnitDto;

const toAccess = ({ units, isAdmin }: RightsRow) => ({
  hasAdminAccess: isAdmin,
  units: units.map(toUnit),
});

/* Full, unquoted test titles: `$name` would quote and truncate them. */
const byName = <T extends { name: string }>(rows: T[]): [string, T][] =>
  rows.map((row) => [row.name, row]);

describe('shared org-unit rights cases', () => {
  describe('normalizeOrgUnitFolder', () => {
    it.each(byName(CASES.normalizeOrgUnitFolder))(
      '%s',
      (_name, { folder, expected }) => {
        expect(normalizeOrgUnitFolder(folder)).toBe(expected);
      },
    );
  });

  describe('findOwningOrgUnit', () => {
    it.each(byName(CASES.findOwningOrgUnit))(
      '%s',
      (_name, { units, path, owner }) => {
        expect(findOwningOrgUnit(units.map(toUnit), path)?.folder ?? null).toBe(
          owner,
        );
      },
    );
  });

  describe('canWriteAt', () => {
    it.each(byName(CASES.canWriteAt))('%s', (_name, row) => {
      expect(canWriteAt(toAccess(row), row.path, row.namespace)).toBe(
        row.expected,
      );
    });
  });

  describe('canWriteIntoOrgUnitAt', () => {
    it.each(byName(CASES.canWriteIntoOrgUnitAt))('%s', (_name, row) => {
      expect(
        canWriteIntoOrgUnitAt(toAccess(row), row.path, row.namespace),
      ).toBe(row.expected);
    });
  });
});
