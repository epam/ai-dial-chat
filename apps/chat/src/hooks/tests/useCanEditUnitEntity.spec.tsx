import { OrgUnitsStatus } from '@epam/ai-dial-chat-hooks/utils';
import { CatalogEntityType, type OrgUnit } from '@epam/ai-dial-chat-shared';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { FC, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useFeatureFlag } from '../../context/AppConfigContext';
import { OrgUnitsProvider } from '../../context/OrgUnitsContext';
import { listOrgUnits } from '../../server-api/org-units.api';
import { useCanEditUnitEntity } from '../useCanEditUnitEntity';

vi.mock('../../server-api/org-units.api', () => ({
  listOrgUnits: vi.fn(),
}));

vi.mock('../../context/AppConfigContext', () => ({
  useFeatureFlag: vi.fn(),
}));

const PROMPT_URL = 'prompts/public/Delivery/Teams/summarize';
const TOOLSET_URL = 'toolsets/public/Delivery/Teams/search__1.0.0';
const OUTSIDE_URL = 'prompts/public/Shared/summarize';
const OWN_URL = 'prompts/bucket1/Delivery/Teams/summarize';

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

const EDITOR_RIGHTS = {
  prompts: ['read', 'write'],
  toolsets: ['read', 'write'],
  applications: ['read', 'write'],
  skills: ['read', 'write'],
};

const Wrapper: FC<{ children: ReactNode }> = ({ children }) => (
  <OrgUnitsProvider>{children}</OrgUnitsProvider>
);

const setFlags = ({
  isEditPublishedEnabled = true,
  isOrgUnitsEnabled = true,
}: {
  isEditPublishedEnabled?: boolean;
  isOrgUnitsEnabled?: boolean;
} = {}) => {
  vi.mocked(useFeatureFlag).mockImplementation(
    (key) =>
      (key === 'orgUnitEditPublishedEnabled' && isEditPublishedEnabled) ||
      (key === 'orgUnitsEnabled' && isOrgUnitsEnabled),
  );
};

const mockUnits = (units: OrgUnit[], hasAdminAccess = false) =>
  vi.mocked(listOrgUnits).mockResolvedValue({
    enabled: true,
    hasAdminAccess,
    units,
  });

const renderReady = async () => {
  const view = renderHook(() => useCanEditUnitEntity(), {
    wrapper: Wrapper,
  });
  await waitFor(() => expect(listOrgUnits).toHaveBeenCalled());
  await act(async () => {
    await Promise.resolve();
  });
  return view;
};

describe('useCanEditUnitEntity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setFlags();
    mockUnits([makeUnit('Delivery', EDITOR_RIGHTS)]);
  });

  it('offers Edit to an editor of the owning unit', async () => {
    const { result } = await renderReady();

    await waitFor(() =>
      expect(result.current.canEdit(PROMPT_URL, CatalogEntityType.Prompt)).toBe(
        true,
      ),
    );
    expect(result.current.canEdit(TOOLSET_URL, CatalogEntityType.Toolset)).toBe(
      true,
    );
  });

  it('offers no Edit to a viewer of the owning unit', async () => {
    mockUnits([makeUnit('Delivery', { prompts: ['read'] })]);
    const { result } = await renderReady();

    expect(result.current.canEdit(PROMPT_URL, CatalogEntityType.Prompt)).toBe(
      false,
    );
  });

  it('offers no Edit when the role is held only in another unit', async () => {
    mockUnits([makeUnit('Sales', EDITOR_RIGHTS), makeUnit('Delivery', {})]);
    const { result } = await renderReady();

    expect(result.current.canEdit(PROMPT_URL, CatalogEntityType.Prompt)).toBe(
      false,
    );
  });

  it('offers no Edit while the new flag is off and reads no units', async () => {
    setFlags({ isEditPublishedEnabled: false });
    const { result } = renderHook(() => useCanEditUnitEntity(), {
      wrapper: Wrapper,
    });

    expect(result.current.canEdit(PROMPT_URL, CatalogEntityType.Prompt)).toBe(
      false,
    );
    expect(listOrgUnits).not.toHaveBeenCalled();
  });

  it('offers no Edit while orgUnitsEnabled is off', async () => {
    setFlags({ isOrgUnitsEnabled: false });
    const { result } = renderHook(() => useCanEditUnitEntity(), {
      wrapper: Wrapper,
    });

    expect(result.current.canEdit(PROMPT_URL, CatalogEntityType.Prompt)).toBe(
      false,
    );
    expect(listOrgUnits).not.toHaveBeenCalled();
  });

  it('offers no Edit until the rights are Ready', () => {
    vi.mocked(listOrgUnits).mockReturnValue(new Promise(() => undefined));
    const { result } = renderHook(() => useCanEditUnitEntity(), {
      wrapper: Wrapper,
    });

    expect(result.current.canEdit(PROMPT_URL, CatalogEntityType.Prompt)).toBe(
      false,
    );
  });

  it('offers no Edit when the units read fails', async () => {
    vi.mocked(listOrgUnits).mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useCanEditUnitEntity(), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(listOrgUnits).toHaveBeenCalled());

    expect(result.current.canEdit(PROMPT_URL, CatalogEntityType.Prompt)).toBe(
      false,
    );
  });

  it('offers no Edit outside every unit, a DIAL admin included', async () => {
    mockUnits([makeUnit('Delivery', EDITOR_RIGHTS)], true);
    const { result } = await renderReady();

    expect(result.current.canEdit(OUTSIDE_URL, CatalogEntityType.Prompt)).toBe(
      false,
    );
  });

  it('offers no Edit for an entity outside the public bucket', async () => {
    const { result } = await renderReady();

    expect(result.current.canEdit(OWN_URL, CatalogEntityType.Prompt)).toBe(
      false,
    );
  });

  it('offers a DIAL admin Edit inside a unit', async () => {
    mockUnits([makeUnit('Delivery', {})], true);
    const { result } = await renderReady();

    await waitFor(() =>
      expect(result.current.canEdit(PROMPT_URL, CatalogEntityType.Prompt)).toBe(
        true,
      ),
    );
  });

  it('offers a toolset Edit to a non-admin editor and to a DIAL admin, and none to a viewer', async () => {
    mockUnits([makeUnit('Delivery', EDITOR_RIGHTS)]);
    const { result: editor } = await renderReady();
    await waitFor(() =>
      expect(
        editor.current.canEdit(TOOLSET_URL, CatalogEntityType.Toolset),
      ).toBe(true),
    );

    vi.clearAllMocks();
    mockUnits([makeUnit('Delivery', { toolsets: ['read'] })]);
    const { result: viewer } = await renderReady();
    expect(viewer.current.canEdit(TOOLSET_URL, CatalogEntityType.Toolset)).toBe(
      false,
    );

    vi.clearAllMocks();
    mockUnits([makeUnit('Delivery', {})], true);
    const { result: admin } = await renderReady();
    await waitFor(() =>
      expect(
        admin.current.canEdit(TOOLSET_URL, CatalogEntityType.Toolset),
      ).toBe(true),
    );
  });

  it('maps a skill to the skills namespace', async () => {
    const skillUrl = 'skills/public/Delivery/Teams/analysis';
    mockUnits([makeUnit('Delivery', { skills: ['read', 'write'] })]);
    const { result } = await renderReady();

    await waitFor(() =>
      expect(result.current.canEdit(skillUrl, CatalogEntityType.Skill)).toBe(
        true,
      ),
    );
    expect(result.current.canEdit(PROMPT_URL, CatalogEntityType.Prompt)).toBe(
      false,
    );
  });

  it('offers no Edit for a model', async () => {
    const { result } = await renderReady();

    expect(
      result.current.canEdit(
        'models/public/Delivery/gpt',
        CatalogEntityType.Model,
      ),
    ).toBe(false);
  });

  it('reads the units again when asked to refresh', async () => {
    const { result } = await renderReady();
    await waitFor(() =>
      expect(result.current.canEdit(PROMPT_URL, CatalogEntityType.Prompt)).toBe(
        true,
      ),
    );
    mockUnits([makeUnit('Delivery', { prompts: ['read'] })]);

    act(() => result.current.refresh());

    await waitFor(() =>
      expect(result.current.canEdit(PROMPT_URL, CatalogEntityType.Prompt)).toBe(
        false,
      ),
    );
    expect(listOrgUnits).toHaveBeenCalledTimes(2);
  });

  it('reports whether the edit feature applies, from both flags', () => {
    const { result: enabled } = renderHook(() => useCanEditUnitEntity(), {
      wrapper: Wrapper,
    });
    expect(enabled.current.isEnabled).toBe(true);

    setFlags({ isEditPublishedEnabled: false });
    const { result: noEdit } = renderHook(() => useCanEditUnitEntity(), {
      wrapper: Wrapper,
    });
    expect(noEdit.current.isEnabled).toBe(false);

    setFlags({ isOrgUnitsEnabled: false });
    const { result: noUnits } = renderHook(() => useCanEditUnitEntity(), {
      wrapper: Wrapper,
    });
    expect(noUnits.current.isEnabled).toBe(false);
  });

  it('reports the units load status', async () => {
    vi.mocked(listOrgUnits).mockReturnValue(new Promise(() => undefined));
    const { result: loading } = renderHook(() => useCanEditUnitEntity(), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(listOrgUnits).toHaveBeenCalled());
    expect(loading.current.status).toBe(OrgUnitsStatus.Loading);

    mockUnits([makeUnit('Delivery', EDITOR_RIGHTS)]);
    const { result: ready } = await renderReady();
    await waitFor(() =>
      expect(ready.current.status).toBe(OrgUnitsStatus.Ready),
    );
  });

  it('starts one units read on mount', async () => {
    await renderReady();

    expect(listOrgUnits).toHaveBeenCalledOnce();
  });
});
