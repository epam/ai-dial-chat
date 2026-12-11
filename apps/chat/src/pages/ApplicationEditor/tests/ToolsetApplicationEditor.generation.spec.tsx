import type { DialToolsetDto } from '@epam/ai-dial-chat-api-client';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ButtonsI18nKeys,
  EditorI18nKeys,
  TextRefinementI18nKeys,
  UnsavedChangesI18nKeys,
} from '../../../constants/translation-keys';
import { useNotification } from '../../../context/NotificationContext';
import { resetCatalogCreationState } from '../../../context/tests/catalog-creation-state';
import { createNotificationContextValue } from '../../../context/tests/notification-context-mock';
import { renderWithLeaveGuard } from '../../../hooks/unsaved-changes/tests/render-with-leave-guard';
import { toolsetsApi as toolsetsApiClient } from '../../../server-api/api-client';
import * as toolsetsApi from '../../../server-api/toolsets';
import { ROUTES } from '../../../types/routes';
import ToolsetApplicationEditor from '../toolset/ToolsetApplicationEditor';

const {
  mockGenerateDescription,
  mockGenerateIcon,
  mockRefineText,
  mockAppConfig,
} = vi.hoisted(() => ({
  mockGenerateDescription: vi.fn(),
  mockGenerateIcon: vi.fn(),
  mockRefineText: vi.fn(),
  mockAppConfig: {
    dialCoreExternalUrl: 'https://dial-core.example.com',
    aiTextRefinementAvailable: true,
    iconGenerationAvailable: true,
    additionalContentLocales: [] as string[],
  },
}));

vi.mock('../../../server-api/metadata-generation.api', () => ({
  generateDescription: mockGenerateDescription,
  generateIcon: mockGenerateIcon,
}));
vi.mock('../../../server-api/text-refinement.api', () => ({
  refineText: mockRefineText,
}));
vi.mock('../../../server-api/toolsets', () => ({
  getToolset: vi.fn(),
  listToolsetFolders: vi.fn(),
  listToolsets: vi.fn(),
  loginToolset: vi.fn(),
  logoutToolset: vi.fn(),
  updateToolset: vi.fn(),
}));
vi.mock('../../../server-api/mcp-apps', () => ({
  mcpAppsApiClient: { listToolNames: vi.fn().mockResolvedValue([]) },
}));
vi.mock('../../../server-api/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../server-api/api-client')>()),
  toolsetsApi: { createToolset: vi.fn() },
}));
vi.mock('../../../context/NotificationContext');
vi.mock('../../../context/DeploymentsContext', () => ({
  useDeployments: () => ({ refetchToolsets: vi.fn() }),
}));
vi.mock('../../../context/auth/UserContext', () => ({
  useUser: () => ({ user: { bucket: 'b' } }),
}));
vi.mock('../../../hooks/useCanEditUnitEntity', () => {
  const rights = {
    canEdit: () => false,
    isEnabled: false,
    refresh: () => undefined,
  };
  return { useCanEditUnitEntity: () => rights };
});
vi.mock('../../../context/AppConfigContext', async () => {
  const { useCatalogCreationState } =
    await import('../../../context/tests/catalog-creation-state');
  return {
    useAppConfig: () => ({
      status: 'ready',
      config: mockAppConfig,
      ...useCatalogCreationState(),
    }),
  };
});
vi.mock('../../../hooks/useOperationNotification', () => ({
  useOperationNotification: () => ({ notifyOperationSuccess: vi.fn() }),
}));
vi.mock('../../../components/RouteFallback/RouteFallback', () => ({
  default: () => <div>Loading</div>,
}));
vi.mock(
  '../../../components/DialFileManagerModal/DialFileManagerModal',
  () => ({ default: () => null }),
);

const EDIT_ID = 'toolsets/b/my__1.0.0';
const editDto = (): DialToolsetDto => ({
  id: EDIT_ID,
  toolset: EDIT_ID,
  displayName: 'My toolset',
  displayVersion: '1.2.3',
  description: 'Existing description',
  endpoint: 'https://my-toolset.example.com/mcp',
  authSettings: { authenticationType: 'NONE' },
});

const renderPage = (entry: string = ROUTES.ToolsetEditor) =>
  renderWithLeaveGuard(
    <Routes>
      <Route
        path={ROUTES.ToolsetEditor}
        element={<ToolsetApplicationEditor />}
      />
      <Route path={ROUTES.Catalog} element={<div>Catalog</div>} />
    </Routes>,
    [entry],
  );

const getNameInput = () =>
  screen.getByLabelText<HTMLInputElement>(EditorI18nKeys.NameLabel, {
    exact: false,
  });
const getDescription = () =>
  screen.getByRole<HTMLTextAreaElement>('textbox', {
    name: new RegExp(EditorI18nKeys.DescriptionLabel),
  });
const descriptionAction = (name: string) =>
  screen.queryByRole<HTMLButtonElement>('button', { name });
const iconButton = () =>
  screen.queryByRole<HTMLButtonElement>('button', {
    name: EditorI18nKeys.GenerateIconButtonLabel,
  });

describe('ToolsetApplicationEditor generation', () => {
  const user = userEvent.setup({ delay: null });

  beforeEach(() => {
    vi.clearAllMocks();
    resetCatalogCreationState();
    sessionStorage.clear();
    mockAppConfig.aiTextRefinementAvailable = true;
    mockAppConfig.iconGenerationAvailable = true;
    mockGenerateDescription.mockResolvedValue('Generated description');
    mockGenerateIcon.mockResolvedValue(
      'files/b/uploads/generated-icons/x/icon.svg',
    );
    mockRefineText.mockResolvedValue('Refined description');
    vi.mocked(useNotification).mockReturnValue(
      createNotificationContextValue(vi.fn()),
    );
    vi.mocked(toolsetsApi.getToolset).mockResolvedValue(editDto());
  });

  const openCreateForm = async () => {
    renderPage();
    await screen.findByLabelText(EditorI18nKeys.NameLabel, { exact: false });
  };
  const openEditForm = async () => {
    const view = renderPage(
      `${ROUTES.ToolsetEditor}?id=${encodeURIComponent(EDIT_ID)}`,
    );
    await waitFor(() => expect(getNameInput().value).toBe('My toolset'));
    return view;
  };
  const expectNothingSaved = () => {
    expect(toolsetsApiClient.createToolset).not.toHaveBeenCalled();
    expect(toolsetsApi.updateToolset).not.toHaveBeenCalled();
  };

  describe('Description', () => {
    it('generates into an empty Description on the create form from the typed name and tags', async () => {
      await openCreateForm();
      await user.type(getNameInput(), 'GitHub Tools');

      await user.click(
        descriptionAction(TextRefinementI18nKeys.GenerateAction) as HTMLElement,
      );

      await waitFor(() =>
        expect(getDescription().value).toBe('Generated description'),
      );
      expect(mockGenerateDescription).toHaveBeenCalledWith(
        'toolset',
        'GitHub Tools',
        [],
        'en',
        expect.any(AbortSignal),
      );
      expect(mockRefineText).not.toHaveBeenCalled();
      expectNothingSaved();
    });

    it('refines a filled Description on the edit form with the toolset purpose', async () => {
      await openEditForm();

      await user.click(
        descriptionAction(TextRefinementI18nKeys.Action) as HTMLElement,
      );

      await waitFor(() =>
        expect(getDescription().value).toBe('Refined description'),
      );
      expect(mockRefineText).toHaveBeenCalledWith(
        'toolset-description',
        'Existing description',
        expect.any(AbortSignal),
      );
      expect(mockGenerateDescription).not.toHaveBeenCalled();
      expectNothingSaved();
    });

    it('disables Generate while the Name is blank and keeps Refine enabled', async () => {
      await openCreateForm();

      expect(
        descriptionAction(TextRefinementI18nKeys.GenerateAction)?.disabled,
      ).toBe(true);

      await user.type(getDescription(), 'My draft');
      expect(descriptionAction(TextRefinementI18nKeys.Action)?.disabled).toBe(
        false,
      );
    });

    it('offers no Description action while AI text refinement is unavailable', async () => {
      mockAppConfig.aiTextRefinementAvailable = false;
      await openCreateForm();

      expect(
        descriptionAction(TextRefinementI18nKeys.GenerateAction),
      ).toBeNull();
      expect(descriptionAction(TextRefinementI18nKeys.Action)).toBeNull();
    });
  });

  describe('Icon', () => {
    it('generates from the typed values on the create form and announces success', async () => {
      await openCreateForm();
      await user.type(getNameInput(), 'GitHub Tools');

      await user.click(iconButton() as HTMLElement);

      expect(
        await screen.findByText(EditorI18nKeys.GenerateIconSuccess),
      ).toBeTruthy();
      expect(mockGenerateIcon).toHaveBeenCalledWith(
        'toolset',
        'GitHub Tools',
        '',
        [],
        expect.any(AbortSignal),
      );
      expectNothingSaved();
    });

    it('offers the action on the edit form and sends the current Description', async () => {
      await openEditForm();

      await user.click(iconButton() as HTMLElement);

      await screen.findByText(EditorI18nKeys.GenerateIconSuccess);
      expect(mockGenerateIcon.mock.calls[0][1]).toBe('My toolset');
      expect(mockGenerateIcon.mock.calls[0][2]).toBe('Existing description');
    });

    it('marks the form as changed so leaving asks first, and saves nothing', async () => {
      const { router } = await openEditForm();
      await user.click(iconButton() as HTMLElement);
      await screen.findByText(EditorI18nKeys.GenerateIconSuccess);
      /* The changed flag reaches the leave guard through an effect one render later; flush it before leaving. */
      await act(async () => undefined);

      await user.click(
        screen.getAllByRole('button', { name: ButtonsI18nKeys.Cancel })[0],
      );

      expect(
        screen.getByRole('dialog', { name: UnsavedChangesI18nKeys.Title }),
      ).toBeTruthy();
      expect(router.state.location.pathname).toBe(ROUTES.ToolsetEditor);
      expectNothingSaved();
    });

    it('does not ask before leaving when nothing was generated', async () => {
      await openEditForm();

      await user.click(
        screen.getAllByRole('button', { name: ButtonsI18nKeys.Cancel })[0],
      );

      expect(await screen.findByText('Catalog')).toBeTruthy();
    });

    it('is disabled while the Name is blank', async () => {
      await openCreateForm();

      expect(iconButton()?.disabled).toBe(true);
      await user.type(getNameInput(), 'A');
      expect(iconButton()?.disabled).toBe(false);
    });

    it('is not offered while icon generation is unavailable, and the Description action stays', async () => {
      mockAppConfig.iconGenerationAvailable = false;
      await openCreateForm();

      expect(iconButton()).toBeNull();
      expect(
        descriptionAction(TextRefinementI18nKeys.GenerateAction),
      ).not.toBeNull();
    });

    it('is offered with only icon generation available, and no Description action', async () => {
      mockAppConfig.aiTextRefinementAvailable = false;
      await openCreateForm();

      expect(iconButton()).not.toBeNull();
      expect(
        descriptionAction(TextRefinementI18nKeys.GenerateAction),
      ).toBeNull();
    });

    it('shows an inline error on failure and lets the author retry', async () => {
      mockGenerateIcon.mockRejectedValueOnce(new Error('unavailable'));
      await openCreateForm();
      await user.type(getNameInput(), 'GitHub Tools');

      await user.click(iconButton() as HTMLElement);

      const error = await screen.findByText(EditorI18nKeys.GenerateIconError);
      expect(iconButton()?.getAttribute('aria-describedby')).toBe(error.id);

      await user.click(iconButton() as HTMLElement);

      await screen.findByText(EditorI18nKeys.GenerateIconSuccess);
    });
  });

  describe('independence', () => {
    it('keeps Generate with AI working after the icon fails', async () => {
      mockGenerateIcon.mockRejectedValue(new Error('unavailable'));
      await openCreateForm();
      await user.type(getNameInput(), 'GitHub Tools');
      await user.click(iconButton() as HTMLElement);
      await screen.findByText(EditorI18nKeys.GenerateIconError);

      await user.click(
        descriptionAction(TextRefinementI18nKeys.GenerateAction) as HTMLElement,
      );

      await waitFor(() =>
        expect(getDescription().value).toBe('Generated description'),
      );
    });

    it('keeps Generate icon working after the Description fails', async () => {
      mockGenerateDescription.mockRejectedValue(new Error('unavailable'));
      await openCreateForm();
      await user.type(getNameInput(), 'GitHub Tools');
      await user.click(
        descriptionAction(TextRefinementI18nKeys.GenerateAction) as HTMLElement,
      );
      expect(
        await screen.findByText(TextRefinementI18nKeys.GenerateError),
      ).toBeTruthy();

      await user.click(iconButton() as HTMLElement);

      expect(
        await screen.findByText(EditorI18nKeys.GenerateIconSuccess),
      ).toBeTruthy();
    });

    it('sends the generated Description to the icon request afterwards', async () => {
      await openCreateForm();
      await user.type(getNameInput(), 'GitHub Tools');
      await user.click(
        descriptionAction(TextRefinementI18nKeys.GenerateAction) as HTMLElement,
      );
      await waitFor(() =>
        expect(getDescription().value).toBe('Generated description'),
      );

      await user.click(iconButton() as HTMLElement);

      await screen.findByText(EditorI18nKeys.GenerateIconSuccess);
      expect(mockGenerateIcon.mock.calls[0][2]).toBe('Generated description');
    });
  });

  describe('right-to-left page', () => {
    it('keeps the actions beside the avatar with logical spacing and announces the result', async () => {
      document.documentElement.dir = 'rtl';
      try {
        await openCreateForm();
        await user.type(getNameInput(), 'أدوات');

        // eslint-disable-next-line testing-library/no-node-access -- layout classes have no role
        const row = iconButton()?.parentElement;
        expect(row?.className).toContain('flex-wrap');
        expect(row?.outerHTML).not.toMatch(/\b(?:ml|mr|pl|pr)-\d/);

        await user.click(iconButton() as HTMLElement);
        expect(
          await screen.findByText(EditorI18nKeys.GenerateIconSuccess),
        ).toBeTruthy();
      } finally {
        document.documentElement.removeAttribute('dir');
      }
    });
  });
});
