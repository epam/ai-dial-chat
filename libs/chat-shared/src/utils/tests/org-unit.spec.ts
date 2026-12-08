import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  OrgUnitNamespace,
  type OrgUnit,
  type OrgUnitAccess,
} from '../../models/org-unit';
import {
  canApprovePublicationsAt,
  canReadAt,
  canSaveToFolderAt,
  canWriteIntoOrgUnitAt,
  canRequestPublicationAt,
  canWriteAt,
  findOwningOrgUnit,
  isOrgUnitTreeFolder,
  normalizeOrgUnitFolder,
} from '../org-unit';

const unit = (
  folder: string,
  permissions: Record<string, string[]> = {},
): OrgUnit => ({
  id: folder,
  name: folder,
  displayName: folder,
  path: folder,
  folder,
  permissions,
});

const PERMISSIONS_RW = { applications: ['read', 'write'] };

const access = (units: OrgUnit[], hasAdminAccess = false): OrgUnitAccess => ({
  hasAdminAccess,
  units,
});

describe('findOwningOrgUnit', () => {
  const acme = unit('public/Acme/', PERMISSIONS_RW);
  const risk = unit('public/Acme/US%20Risk/', { applications: ['read'] });
  const units = [acme, risk, unit('public/Risk/')];

  it('matches an encoded Core folder against a decoded path', () => {
    expect(findOwningOrgUnit(units, 'Acme/US Risk/Plans')).toBe(risk);
  });

  it('does not guess missing parents: a unit reached only by path owns its own folders', () => {
    const lone = unit('public/Acme/US%20Risk/', PERMISSIONS_RW);
    expect(findOwningOrgUnit([lone], 'Acme/US Risk/Plans')).toBe(lone);
    expect(findOwningOrgUnit([lone], 'Acme/Other')).toBeUndefined();
  });
});

describe('canWriteAt and canReadAt', () => {
  const acme = unit('public/Acme/', PERMISSIONS_RW);
  const risk = unit('public/Acme/US%20Risk/', { applications: ['read'] });

  it('answers from the nearest unit: read without write', () => {
    const data = access([acme, risk]);
    const path = 'Acme/US Risk/Reports';

    expect(canReadAt(data, path, OrgUnitNamespace.Applications)).toBe(true);
    expect(canWriteAt(data, path, OrgUnitNamespace.Applications)).toBe(false);
  });

  it('returns false for an empty action list or absent permissions', () => {
    const empty = unit('public/Acme/', { applications: [] });
    const absent = { ...unit('public/Beta/'), permissions: undefined } as never;

    expect(
      canReadAt(access([empty]), 'Acme', OrgUnitNamespace.Applications),
    ).toBe(false);
    expect(
      canReadAt(access([absent]), 'Beta', OrgUnitNamespace.Applications),
    ).toBe(false);
  });

  it('does not imply read from write', () => {
    const data = access([unit('public/Acme/', { skills: ['write'] })]);

    expect(canWriteAt(data, 'Acme', OrgUnitNamespace.Skills)).toBe(true);
    expect(canReadAt(data, 'Acme', OrgUnitNamespace.Skills)).toBe(false);
  });

  it('denies a non-admin outside every unit', () => {
    const data = access([acme]);

    expect(
      canWriteAt(data, 'Plain/Folder', OrgUnitNamespace.Applications),
    ).toBe(false);
    expect(canReadAt(data, 'Plain/Folder', OrgUnitNamespace.Applications)).toBe(
      false,
    );
  });
});

describe('canRequestPublicationAt', () => {
  it('does not block a non-admin outside every unit', () => {
    expect(
      canRequestPublicationAt(
        access([unit('public/Acme/', PERMISSIONS_RW)]),
        'Plain/Folder',
        OrgUnitNamespace.Applications,
      ),
    ).toBe(true);
  });

  it('needs read on the owner inside a unit', () => {
    const noRead = access([unit('public/Acme/', { prompts: ['read'] })]);
    const withRead = access([unit('public/Acme/', { applications: ['read'] })]);

    expect(
      canRequestPublicationAt(noRead, 'Acme/X', OrgUnitNamespace.Applications),
    ).toBe(false);
    expect(
      canRequestPublicationAt(
        withRead,
        'Acme/X',
        OrgUnitNamespace.Applications,
      ),
    ).toBe(true);
  });

  it('lets a DIAL admin request anywhere', () => {
    expect(
      canRequestPublicationAt(
        access([unit('public/Acme/')], true),
        'Acme/X',
        OrgUnitNamespace.Applications,
      ),
    ).toBe(true);
  });
});

describe('canSaveToFolderAt', () => {
  const acme = unit('public/Acme/', PERMISSIONS_RW);
  const reports = unit('public/Reports/', { applications: ['read'] });
  const data = access([acme, reports]);

  it('does not block a non-admin on a folder outside every unit', () => {
    expect(
      canSaveToFolderAt(data, 'Plain/Folder', OrgUnitNamespace.Applications),
    ).toBe(true);
  });

  it('blocks a unit that grants no write', () => {
    expect(
      canSaveToFolderAt(data, 'Reports/Q1', OrgUnitNamespace.Applications),
    ).toBe(false);
  });

  it('allows a unit that grants write', () => {
    expect(
      canSaveToFolderAt(data, 'Acme/Plans', OrgUnitNamespace.Applications),
    ).toBe(true);
  });

  it('blocks a unit with write on another namespace only', () => {
    expect(canSaveToFolderAt(data, 'Acme/Plans', OrgUnitNamespace.Skills)).toBe(
      false,
    );
  });

  it('lets a DIAL admin save anywhere', () => {
    expect(
      canSaveToFolderAt(
        access([reports], true),
        'Reports/Q1',
        OrgUnitNamespace.Applications,
      ),
    ).toBe(true);
  });
});

describe('canApprovePublicationsAt', () => {
  const both = unit('public/Acme/', { publications: ['read', 'write'] });
  const readOnly = unit('public/RO/', { publications: ['read'] });
  const writeOnly = unit('public/WO/', { publications: ['write'] });
  const child = unit('public/Acme/Child/', { applications: ['write'] });
  const data = access([both, readOnly, writeOnly, child]);

  it('allows a unit granting read and write on publications', () => {
    expect(canApprovePublicationsAt(data, 'Acme/Teams')).toBe(true);
  });

  it('allows a DIAL admin anywhere', () => {
    expect(canApprovePublicationsAt(access([], true), 'Plain/Folder')).toBe(
      true,
    );
  });

  it.each([
    ['refuses read only', { folder: 'RO/Teams' }],
    ['refuses write only', { folder: 'WO/Teams' }],
    ['refuses a path under no unit', { folder: 'Plain/Folder' }],
    [
      'does not match a sibling folder sharing leading characters',
      { folder: 'Acme2/Teams' },
    ],
    [
      'lets the child unit decide, not its parent',
      { folder: 'Acme/Child/Teams' },
    ],
  ])('%s', (_name, { folder }) => {
    expect(canApprovePublicationsAt(data, folder)).toBe(false);
  });
});

describe('findOwningOrgUnit caching', () => {
  it('decodes the unit folders once per units array, not once per call', () => {
    const units = [
      unit('public/Acme/US%20Risk/'),
      unit('public/Delivery/Teams/'),
    ];
    const decode = vi.spyOn(globalThis, 'decodeURIComponent');

    for (let call = 0; call < 50; call++) {
      findOwningOrgUnit(units, 'Acme/US Risk/Reports');
    }
    const decodedAfterMany = decode.mock.calls.length;
    findOwningOrgUnit(units, 'Delivery/Teams/Q1');

    expect(decodedAfterMany).toBe(4);
    expect(decode.mock.calls.length).toBe(decodedAfterMany);
    decode.mockRestore();
  });

  it('answers the same after the units array is replaced', () => {
    const first = [unit('public/Acme/')];
    const second = [unit('public/Beta/')];

    expect(findOwningOrgUnit(first, 'Acme/x')).toBeDefined();
    expect(findOwningOrgUnit(second, 'Acme/x')).toBeUndefined();
    expect(findOwningOrgUnit(second, 'Beta/x')).toBeDefined();
  });
});

describe('isOrgUnitTreeFolder', () => {
  const units = [unit('public/Acme/Risk/'), unit('public/Beta/US%20Risk/')];

  it('keeps the public root', () => {
    expect(isOrgUnitTreeFolder(units, '')).toBe(true);
    expect(isOrgUnitTreeFolder([], '/')).toBe(true);
  });

  it('keeps a unit folder and a folder inside it', () => {
    expect(isOrgUnitTreeFolder(units, 'Acme/Risk')).toBe(true);
    expect(isOrgUnitTreeFolder(units, 'Acme/Risk/Reports/')).toBe(true);
  });

  it('keeps an ancestor of a unit folder', () => {
    expect(isOrgUnitTreeFolder(units, 'Acme')).toBe(true);
    expect(isOrgUnitTreeFolder(units, 'Beta/')).toBe(true);
  });

  it('matches a decoded path against an encoded unit folder', () => {
    expect(isOrgUnitTreeFolder(units, 'Beta/US Risk/Q1')).toBe(true);
  });

  it('hides a plain sibling folder and its subtree', () => {
    expect(isOrgUnitTreeFolder(units, 'Shared')).toBe(false);
    expect(isOrgUnitTreeFolder(units, 'Acme/Other')).toBe(false);
    expect(isOrgUnitTreeFolder(units, 'Shared/Acme/Risk')).toBe(false);
  });

  it('respects segment boundaries', () => {
    expect(isOrgUnitTreeFolder(units, 'Ac')).toBe(false);
    expect(isOrgUnitTreeFolder(units, 'Acme2')).toBe(false);
    expect(isOrgUnitTreeFolder(units, 'Acme/Risk2')).toBe(false);
  });

  it('hides every folder when there are no units', () => {
    expect(isOrgUnitTreeFolder([], 'Acme')).toBe(false);
  });
});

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
  namespace: OrgUnitNamespace;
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
 * chat-api implements these four rules again in
 * `apps/chat-api/src/org-units/org-unit-rights.util.ts`, and its spec runs
 * this same table, so the two implementations cannot drift apart unnoticed.
 */
const SHARED_CASES: OrgUnitRightsCases = JSON.parse(
  readFileSync(join(__dirname, 'org-unit-rights.cases.json'), 'utf-8'),
);

const toUnit = ({ folder, permissions, roles }: UnitRow): OrgUnit =>
  ({
    ...unit(folder, permissions ?? {}),
    ...(permissions === null ? { permissions: undefined } : {}),
    ...(roles ? { roles } : {}),
  }) as OrgUnit;

const toAccess = ({ units, isAdmin }: RightsRow): OrgUnitAccess =>
  access(units.map(toUnit), isAdmin);

/* Full, unquoted test titles: `$name` would quote and truncate them. */
const byName = <T extends { name: string }>(rows: T[]): [string, T][] =>
  rows.map((row) => [row.name, row]);

describe('shared org-unit rights cases', () => {
  describe('normalizeOrgUnitFolder', () => {
    it.each(byName(SHARED_CASES.normalizeOrgUnitFolder))(
      '%s',
      (_name, { folder, expected }) => {
        expect(normalizeOrgUnitFolder(folder)).toBe(expected);
      },
    );
  });

  describe('findOwningOrgUnit', () => {
    it.each(byName(SHARED_CASES.findOwningOrgUnit))(
      '%s',
      (_name, { units, path, owner }) => {
        expect(findOwningOrgUnit(units.map(toUnit), path)?.folder ?? null).toBe(
          owner,
        );
      },
    );
  });

  describe('canWriteAt', () => {
    it.each(byName(SHARED_CASES.canWriteAt))('%s', (_name, row) => {
      expect(canWriteAt(toAccess(row), row.path, row.namespace)).toBe(
        row.expected,
      );
    });
  });

  describe('canWriteIntoOrgUnitAt', () => {
    it.each(byName(SHARED_CASES.canWriteIntoOrgUnitAt))('%s', (_name, row) => {
      expect(
        canWriteIntoOrgUnitAt(toAccess(row), row.path, row.namespace),
      ).toBe(row.expected);
    });
  });
});
