import { describe, expect, it } from 'vitest';
import { OrgUnitsStatus } from '../types';
import {
  canUnpublishDirectly,
  type UnpublishDirectOrgUnits,
} from '../unpublish-direct';

const orgUnits = (
  overrides: Partial<UnpublishDirectOrgUnits> = {},
): UnpublishDirectOrgUnits => ({
  status: OrgUnitsStatus.Ready,
  canApprovePublicationsAt: (path) => path.startsWith('Delivery'),
  isInsideOrgUnit: (path) => path.startsWith('Delivery'),
  ...overrides,
});

const check = (
  overrides: Partial<Parameters<typeof canUnpublishDirectly>[0]> = {},
) =>
  canUnpublishDirectly({
    isOrgUnitsEnabled: true,
    orgUnits: orgUnits(),
    folderPaths: ['Delivery/Teams'],
    ...overrides,
  });

describe('canUnpublishDirectly', () => {
  it('is false for a plain public folder even when the user may approve there', () => {
    expect(
      check({
        orgUnits: orgUnits({
          canApprovePublicationsAt: () => true,
          isInsideOrgUnit: () => false,
        }),
        folderPaths: ['Plain/Folder'],
      }),
    ).toBe(false);
  });

  it('is false for the user while the flag is off', () => {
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

  it('is false with no folders', () => {
    expect(check({ folderPaths: [] })).toBe(false);
  });
});

/*
 * The same table runs against the server rule (`unpublish-approval.service.spec.ts`)
 * and the client rule (`unpublish-direct.spec.ts`), so the two halves of the
 * direct-unpublish decision cannot drift apart. Keep both copies identical.
 */
const DIRECT_UNPUBLISH_CASES: [
  string,
  {
    isFlagOn: boolean;
    isInsideUnit: boolean;
    hasApproverRights: boolean;
    isChatAdmin: boolean;
  },
  boolean,
][] = [
  [
    'an approver inside an org unit',
    {
      isFlagOn: true,
      isInsideUnit: true,
      hasApproverRights: true,
      isChatAdmin: false,
    },
    true,
  ],
  [
    'a chat admin with approver rights inside an org unit',
    {
      isFlagOn: true,
      isInsideUnit: true,
      hasApproverRights: true,
      isChatAdmin: true,
    },
    true,
  ],
  [
    'a chat admin without approver rights inside an org unit',
    {
      isFlagOn: true,
      isInsideUnit: true,
      hasApproverRights: false,
      isChatAdmin: true,
    },
    false,
  ],
  [
    'an approver on a plain public folder',
    {
      isFlagOn: true,
      isInsideUnit: false,
      hasApproverRights: true,
      isChatAdmin: false,
    },
    false,
  ],
  [
    'a chat admin on a plain public folder',
    {
      isFlagOn: true,
      isInsideUnit: false,
      hasApproverRights: true,
      isChatAdmin: true,
    },
    false,
  ],
  [
    'a chat admin with the flag off, inside a unit Core lists',
    {
      isFlagOn: false,
      isInsideUnit: true,
      hasApproverRights: true,
      isChatAdmin: true,
    },
    false,
  ],
  [
    'a non-approver inside an org unit',
    {
      isFlagOn: true,
      isInsideUnit: true,
      hasApproverRights: false,
      isChatAdmin: false,
    },
    false,
  ],
];

describe('canUnpublishDirectly parity table', () => {
  it.each(DIRECT_UNPUBLISH_CASES)(
    'for %s the answer is direct: %s',
    (_name, inputs, isDirect) => {
      expect(
        canUnpublishDirectly({
          isOrgUnitsEnabled: inputs.isFlagOn,
          orgUnits: orgUnits({
            isInsideOrgUnit: () => inputs.isInsideUnit,
            canApprovePublicationsAt: () => inputs.hasApproverRights,
          }),
          folderPaths: ['Delivery/Teams'],
        }),
      ).toBe(isDirect);
    },
  );
});
