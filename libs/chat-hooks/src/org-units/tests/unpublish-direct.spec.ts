import { describe, expect, it, vi } from 'vitest';
import { OrgUnitsStatus } from '../types';
import {
  canUnpublishDirectly,
  type UnpublishDirectOrgUnits,
} from '../unpublish-direct';

const orgUnits = (
  overrides: Partial<UnpublishDirectOrgUnits> = {},
): UnpublishDirectOrgUnits => ({
  status: OrgUnitsStatus.Ready,
  hasAdminAccess: false,
  canApprovePublicationsAt: (path) => path.startsWith('Delivery'),
  ...overrides,
});

const check = (
  overrides: Partial<Parameters<typeof canUnpublishDirectly>[0]> = {},
) =>
  canUnpublishDirectly({
    isAdmin: false,
    isOrgUnitsEnabled: true,
    orgUnits: orgUnits(),
    folderPaths: ['Delivery/Teams'],
    ...overrides,
  });

describe('canUnpublishDirectly', () => {
  it('is true for an administrator without reading the rights', () => {
    const canApprovePublicationsAt = vi.fn(() => false);

    expect(
      check({
        isAdmin: true,
        isOrgUnitsEnabled: false,
        orgUnits: orgUnits({
          status: OrgUnitsStatus.Idle,
          canApprovePublicationsAt,
        }),
      }),
    ).toBe(true);
    expect(canApprovePublicationsAt).not.toHaveBeenCalled();
  });

  it('is false for a non-administrator while the flag is off', () => {
    expect(check({ isOrgUnitsEnabled: false })).toBe(false);
  });

  it.each([
    OrgUnitsStatus.Idle,
    OrgUnitsStatus.Loading,
    OrgUnitsStatus.Disabled,
    OrgUnitsStatus.Error,
  ])('is false while the rights are %s', (status) => {
    expect(check({ orgUnits: orgUnits({ status }) })).toBe(false);
  });

  it('is true when every folder is approved', () => {
    expect(check({ folderPaths: ['Delivery/A', 'Delivery/B'] })).toBe(true);
  });

  it('is false when one folder is not approved', () => {
    expect(check({ folderPaths: ['Delivery/A', 'Finance/B'] })).toBe(false);
  });

  it('is true for DIAL admin access in every folder', () => {
    expect(
      check({
        orgUnits: orgUnits({
          hasAdminAccess: true,
          canApprovePublicationsAt: () => false,
        }),
        folderPaths: ['Finance/B'],
      }),
    ).toBe(true);
  });

  it('is false for a non-administrator with no folders', () => {
    expect(check({ folderPaths: [] })).toBe(false);
  });
});
