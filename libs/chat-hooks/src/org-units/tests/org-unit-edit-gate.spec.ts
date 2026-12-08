import { describe, expect, it, vi } from 'vitest';
import { resolveUnitEditGate } from '../org-unit-edit';

const PUBLIC_URL = 'prompts/public/Delivery/Teams/summarize';
const OWN_URL = 'prompts/my-bucket/summarize';

const gate = (
  overrides: Partial<Parameters<typeof resolveUnitEditGate>[0]> = {},
) =>
  resolveUnitEditGate({
    isEnabled: true,
    isEditMode: true,
    entityUrl: PUBLIC_URL,
    canEdit: () => true,
    ...overrides,
  });

describe('resolveUnitEditGate', () => {
  it('edits a public entity as a unit entity while the right is held', () => {
    expect(gate()).toEqual({
      isPublic: true,
      isUnitEdit: true,
      isSaveBlocked: false,
    });
  });

  it('blocks Save for a public entity without the right', () => {
    expect(gate({ canEdit: () => false })).toEqual({
      isPublic: true,
      isUnitEdit: false,
      isSaveBlocked: true,
    });
  });

  it('changes nothing while the feature is off, and never asks the right', () => {
    const canEdit = vi.fn(() => true);

    expect(gate({ isEnabled: false, canEdit })).toEqual({
      isPublic: true,
      isUnitEdit: false,
      isSaveBlocked: false,
    });
    expect(canEdit).not.toHaveBeenCalled();
  });

  it('leaves an entity outside the public bucket alone, and never asks the right', () => {
    const canEdit = vi.fn(() => false);

    expect(gate({ entityUrl: OWN_URL, canEdit })).toEqual({
      isPublic: false,
      isUnitEdit: false,
      isSaveBlocked: false,
    });
    expect(canEdit).not.toHaveBeenCalled();
  });

  it('ignores the URL outside edit mode', () => {
    expect(gate({ isEditMode: false, canEdit: () => false })).toEqual({
      isPublic: false,
      isUnitEdit: false,
      isSaveBlocked: false,
    });
  });
});
