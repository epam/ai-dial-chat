import type { CatalogItem } from '@epam/ai-dial-catalog';
import { CatalogCreationType } from '@epam/ai-dial-chat-api-client';
import {
  useCatalogEditNavigation,
  useCatalogToolsetCredentials,
} from '@epam/ai-dial-chat-hooks/catalog';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteApplication } from '../../../server-api/applications';
import { deletePrompt } from '../../../server-api/prompts.api';
import { deleteSkill } from '../../../server-api/skills.api';
import {
  deleteToolset,
  getToolset,
  loginToolset,
  logoutToolset,
  repairToolset,
} from '../../../server-api/toolsets';
import { AppsEditorQuery } from '../../../types/apps-editor';
import { EntityOperation } from '../../../types/entity-notification';
import { ROUTES } from '../../../types/routes';
import { useCatalogCreationPermissions } from '../useCatalogCreationPermissions';
import {
  useCatalogEditController,
  type UseCatalogEditControllerParams,
} from '../useCatalogEditController';

vi.mock('@epam/ai-dial-chat-hooks/catalog', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCatalogEditNavigation: vi.fn(() => ({})),
  useCatalogToolsetCredentials: vi.fn(() => ({})),
}));

vi.mock('../../../server-api/applications', () => ({
  deleteApplication: vi.fn(),
}));
vi.mock('../../../server-api/prompts.api', () => ({ deletePrompt: vi.fn() }));
vi.mock('../../../server-api/skills.api', () => ({ deleteSkill: vi.fn() }));
vi.mock('../../../server-api/toolsets', () => ({
  deleteToolset: vi.fn(),
  getToolset: vi.fn(),
  loginToolset: vi.fn(),
  logoutToolset: vi.fn(),
  repairToolset: vi.fn(),
}));

vi.mock('../useCatalogCreationPermissions', () => ({
  useCatalogCreationPermissions: vi.fn(),
}));

const ITEM = {
  id: 'prompts/u/greeting',
  name: 'Greeting',
  type: CatalogEntityType.Prompt,
} as CatalogItem;

const toggleFavorite = vi.fn();
const notifyOperationSuccess = vi.fn();

const PARAMS: UseCatalogEditControllerParams = {
  isAdmin: false,
  deployments: [],
  toolsets: [],
  schemas: [],
  favoriteIds: new Set<string>(),
  toggleFavorite,
  refetchToolsets: vi.fn(),
  refetchSkills: vi.fn(),
  refetchPrompts: vi.fn(),
  refetchDeployments: vi.fn(),
  isCustomAppsEnabled: true,
  isSchemaAppsEnabled: true,
  isHideCustomAppCreationEnabled: false,
  isToolsetsEnabled: true,
  isPromptsEnabled: true,
  navigate: vi.fn(),
  showNotification: vi.fn(),
  showErrorNotification: vi.fn(),
  notifyOperationSuccess,
  openSkillArchiveDialog: vi.fn(),
};

const renderController = (
  overrides: Partial<UseCatalogEditControllerParams> = {},
) => renderHook(() => useCatalogEditController({ ...PARAMS, ...overrides }));

const editNavigationArgs = () => {
  const args = vi.mocked(useCatalogEditNavigation).mock.lastCall?.[0];
  if (args == null) throw new Error('useCatalogEditNavigation was not called');
  return args;
};

const deleteSuccess = (item: CatalogItem) => {
  const { onDeleteSuccess } = editNavigationArgs();
  if (onDeleteSuccess == null) throw new Error('no onDeleteSuccess');
  onDeleteSuccess(item);
};

describe('useCatalogEditController', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useCatalogCreationPermissions).mockReturnValue({
      canCreateType: (type: CatalogCreationType) =>
        type !== CatalogCreationType.Toolset,
      canCreateSchema: () => true,
    } as never);
  });

  it('passes the server-api wrappers to the two library hooks', () => {
    renderController();

    expect(editNavigationArgs()).toMatchObject({
      deletePrompt,
      deleteToolset,
      deleteSkill,
      deleteApplication,
    });
    const credentialsArgs = vi.mocked(useCatalogToolsetCredentials).mock
      .lastCall?.[0];
    expect(credentialsArgs).toMatchObject({
      loginToolset,
      logoutToolset,
      getToolset,
      callbackPath: ROUTES.ToolsetSignIn,
    });
    expect(credentialsArgs?.repair?.repairToolset).toBe(repairToolset);
  });

  it('removes a deleted starred item from the favourites', () => {
    renderController({ favoriteIds: new Set([ITEM.id]) });

    deleteSuccess(ITEM);

    expect(notifyOperationSuccess).toHaveBeenCalledWith(
      expect.anything(),
      EntityOperation.Deleted,
      expect.objectContaining({ name: ITEM.name }),
    );
    expect(toggleFavorite).toHaveBeenCalledWith(
      ITEM.id,
      false,
      expect.anything(),
    );
  });

  it('leaves the favourites alone for an unstarred item', () => {
    renderController();

    deleteSuccess(ITEM);

    expect(notifyOperationSuccess).toHaveBeenCalled();
    expect(toggleFavorite).not.toHaveBeenCalled();
  });

  it('still reports the delete when the favourite cleanup fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    toggleFavorite.mockRejectedValueOnce(new Error('user-config down'));
    renderController({ favoriteIds: new Set([ITEM.id]) });

    deleteSuccess(ITEM);

    expect(notifyOperationSuccess).toHaveBeenCalled();
    await waitFor(() => expect(warn).toHaveBeenCalled());
    warn.mockRestore();
  });

  it('builds a quick-app edit URL with the schema and the app id', () => {
    renderController();

    const url = new URL(
      editNavigationArgs().urls.buildQuickAppEditUrl('schema-1', 'app-1'),
      'https://chat.example',
    );

    expect(url.pathname).toBe(ROUTES.AppsEditor);
    expect(url.searchParams.get(AppsEditorQuery.Schema)).toBe('schema-1');
    expect(url.searchParams.get(AppsEditorQuery.AppId)).toBe('app-1');
  });

  it('offers only the create types the user may create', () => {
    renderController();

    expect(editNavigationArgs()).toMatchObject({
      canCreateToolset: false,
      canCreatePrompt: true,
      canCreateSkill: true,
      canCreateCustomApp: true,
    });
  });
});
