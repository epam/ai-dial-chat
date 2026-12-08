import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useUnitEntityEditGate } from '../useUnitEntityEditGate';

const PUBLIC_URL = 'prompts/public/Delivery/Teams/summarize';
const OWN_URL = 'prompts/my-bucket/summarize';

const rights = {
  canEdit: vi.fn((_url: string, _type: string) => false),
  isEnabled: false,
  refresh: vi.fn(),
};
vi.mock('../useCanEditUnitEntity', () => ({
  useCanEditUnitEntity: () => rights,
}));

const renderGate = (url: string, isEditMode = true) =>
  renderHook(() =>
    useUnitEntityEditGate(url, CatalogEntityType.Prompt, isEditMode),
  );

describe('useUnitEntityEditGate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rights.isEnabled = false;
    rights.canEdit.mockReturnValue(false);
  });

  it('edits a public entity as a unit entity when the feature is on and the right is held, asking the right for that entity and type', () => {
    rights.isEnabled = true;
    rights.canEdit.mockReturnValue(true);

    const { result } = renderGate(PUBLIC_URL);

    expect(result.current).toEqual({
      isPublic: true,
      isUnitEdit: true,
      isSaveBlocked: false,
    });
    expect(rights.canEdit).toHaveBeenCalledWith(
      PUBLIC_URL,
      CatalogEntityType.Prompt,
    );
  });

  it('blocks Save for a public entity without the right', () => {
    rights.isEnabled = true;

    const { result } = renderGate(PUBLIC_URL);

    expect(result.current).toEqual({
      isPublic: true,
      isUnitEdit: false,
      isSaveBlocked: true,
    });
  });

  it('changes nothing while the feature is off', () => {
    const { result } = renderGate(PUBLIC_URL);

    expect(result.current.isUnitEdit).toBe(false);
    expect(result.current.isSaveBlocked).toBe(false);
    expect(rights.canEdit).not.toHaveBeenCalled();
  });

  it('reads the unit rights again when a public entity opens', () => {
    rights.isEnabled = true;

    renderGate(PUBLIC_URL);

    expect(rights.refresh).toHaveBeenCalled();
  });

  it('does not refresh for an entity outside the public bucket or outside edit mode', () => {
    rights.isEnabled = true;

    renderGate(OWN_URL);
    renderGate(PUBLIC_URL, false);

    expect(rights.refresh).not.toHaveBeenCalled();
  });
});
