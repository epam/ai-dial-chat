import {
  canWriteIntoOrgUnitAt,
  CatalogEntityType,
  type OrgUnit,
} from '@epam/ai-dial-chat-shared';
import { describe, expect, it } from 'vitest';
import {
  canEditOrgUnitEntity,
  type CanEditOrgUnitEntityParams,
} from '../org-unit-edit';
import { OrgUnitsStatus } from '../types';

const PROMPT_URL = 'prompts/public/Delivery/Teams/summarize';
const TOOLSET_URL = 'toolsets/public/Delivery/Teams/search__1.0.0';
const APPLICATION_URL = 'applications/public/Delivery/Teams/agent__1.0.0';
const SKILL_URL = 'skills/public/Delivery/Teams/analysis';

const makeUnit = (
  name: string,
  permissions: Record<string, string[]>,
): OrgUnit => ({
  id: name,
  name,
  displayName: name,
  path: `public/${name}`,
  folder: `public/${name}/`,
  permissions,
});

const WRITE_ALL = {
  prompts: ['read', 'write'],
  toolsets: ['read', 'write'],
  applications: ['read', 'write'],
  skills: ['read', 'write'],
};

/** Builds the call with the same `canSaveDirectlyAt` the units hook gives a host. */
const decide = ({
  units = [makeUnit('Delivery', WRITE_ALL)],
  hasAdminAccess = false,
  status = OrgUnitsStatus.Ready,
  entityUrl = PROMPT_URL,
  entityType = CatalogEntityType.Prompt,
}: {
  units?: OrgUnit[];
  hasAdminAccess?: boolean;
  status?: OrgUnitsStatus;
  entityUrl?: string;
  entityType?: CatalogEntityType;
} = {}): boolean => {
  const params: CanEditOrgUnitEntityParams = {
    entityUrl,
    entityType,
    status,
    canSaveDirectlyAt: (publicPath, namespace) =>
      status === OrgUnitsStatus.Ready &&
      canWriteIntoOrgUnitAt({ hasAdminAccess, units }, publicPath, namespace),
  };
  return canEditOrgUnitEntity(params);
};

describe('canEditOrgUnitEntity', () => {
  it('is true for an editor of the owning unit', () => {
    expect(decide()).toBe(true);
  });

  it.each([
    [OrgUnitsStatus.Idle],
    [OrgUnitsStatus.Loading],
    [OrgUnitsStatus.Disabled],
    [OrgUnitsStatus.Error],
  ])('is false while the units status is %s', (status) => {
    expect(decide({ status })).toBe(false);
  });

  it('is false for a role held only in another unit', () => {
    expect(
      decide({
        units: [makeUnit('Sales', WRITE_ALL), makeUnit('Delivery', {})],
      }),
    ).toBe(false);
  });

  it('is false for a viewer of the owning unit', () => {
    expect(
      decide({ units: [makeUnit('Delivery', { prompts: ['read'] })] }),
    ).toBe(false);
  });

  it('is false for an entity outside every unit, a DIAL admin included', () => {
    const outside = 'prompts/public/Shared/summarize';
    expect(decide({ entityUrl: outside })).toBe(false);
    expect(decide({ entityUrl: outside, hasAdminAccess: true })).toBe(false);
  });

  it('is true for a DIAL admin inside a unit', () => {
    expect(
      decide({ units: [makeUnit('Delivery', {})], hasAdminAccess: true }),
    ).toBe(true);
  });

  it('is true for a toolset of the owning unit for a non-admin editor and for a DIAL admin', () => {
    const params = {
      entityUrl: TOOLSET_URL,
      entityType: CatalogEntityType.Toolset,
    };
    expect(decide(params)).toBe(true);
    expect(
      decide({
        ...params,
        units: [makeUnit('Delivery', {})],
        hasAdminAccess: true,
      }),
    ).toBe(true);
  });

  it('is false for a toolset of a unit where a non-admin holds only read', () => {
    expect(
      decide({
        entityUrl: TOOLSET_URL,
        entityType: CatalogEntityType.Toolset,
        units: [makeUnit('Delivery', { toolsets: ['read'] })],
      }),
    ).toBe(false);
  });

  it('is false for an entity outside the public bucket', () => {
    expect(decide({ entityUrl: 'prompts/my-bucket/Delivery/Teams/x' })).toBe(
      false,
    );
  });

  it('is false for a model, which has no org-unit namespace', () => {
    expect(
      decide({
        entityUrl: 'models/public/Delivery/gpt',
        entityType: CatalogEntityType.Model,
      }),
    ).toBe(false);
  });

  it.each([
    [APPLICATION_URL, CatalogEntityType.Agent, 'applications'],
    [TOOLSET_URL, CatalogEntityType.Toolset, 'toolsets'],
    [PROMPT_URL, CatalogEntityType.Prompt, 'prompts'],
    [SKILL_URL, CatalogEntityType.Skill, 'skills'],
  ])(
    'checks the %s write right on the %s namespace',
    (url, type, namespace) => {
      const only = (own: string) =>
        decide({
          entityUrl: url,
          entityType: type,
          units: [makeUnit('Delivery', { [own]: ['read', 'write'] })],
        });

      expect(only(namespace)).toBe(true);
      expect(only(namespace === 'prompts' ? 'skills' : 'prompts')).toBe(false);
    },
  );

  it('decodes the folder of the entity before asking the right', () => {
    expect(
      decide({
        entityUrl: 'prompts/public/Delivery/Team%20A/summarize',
        units: [makeUnit('Delivery/Team A', WRITE_ALL)],
      }),
    ).toBe(true);
  });
});
