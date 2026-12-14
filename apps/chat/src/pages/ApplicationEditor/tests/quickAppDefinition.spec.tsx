import { CatalogCreationType } from '@epam/ai-dial-chat-api-client';
import {
  ResourceSaveOutcome,
  type ResourceSaveResult,
} from '@epam/ai-dial-chat-hooks/catalog';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { forwardRef, useImperativeHandle } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApplicationEditorI18nKeys,
  AppsEditorI18nKeys,
  BasicI18nKeys,
  ButtonsI18nKeys,
  CatalogI18nKeys,
  EditorI18nKeys,
  UnsavedChangesI18nKeys,
  TextRefinementI18nKeys,
} from '../../../constants/translation-keys';
import * as DeploymentsContextModule from '../../../context/DeploymentsContext';
import { useNotification } from '../../../context/NotificationContext';
import {
  resetCatalogCreationState,
  setCatalogCreationState,
} from '../../../context/tests/catalog-creation-state';
import { createNotificationContextValue } from '../../../context/tests/notification-context-mock';
import { renderWithLeaveGuard } from '../../../hooks/unsaved-changes/tests/render-with-leave-guard';
import {
  createApplication,
  updateApplication,
} from '../../../server-api/applications';
import { ApplicationEditorKind } from '../../../types/application-editor';
import type { TriggerSaveGeneralPayload } from '../../../types/apps-editor';
import {
  EntityOperation,
  NotifiableEntity,
} from '../../../types/entity-notification';
import { ROUTES } from '../../../types/routes';
import { UserConfigStatus } from '../../../types/user-config-status';
import ApplicationEditorPage from '../ApplicationEditorPage';

interface IframeStubProps {
  appId: string;
  onSaveSuccess?: (hasChanges: boolean) => void;
  onSaveError?: (error: string) => void;
  onReadyChange?: (isReady: boolean) => void;
  onDirtyChange?: (isDirty: boolean) => void;
}

/* Records every render of the embedded-editor stub, so tests can play the iframe's messages. */
const captureIframeProps = vi.fn<(props: IframeStubProps) => void>();
const getIframeProps = () => captureIframeProps.mock.lastCall?.[0];
const mockTriggerSave = vi.fn<(general?: TriggerSaveGeneralPayload) => void>();

const { refinementConfig, mockGenerateDescription } = vi.hoisted(() => ({
  refinementConfig: {
    aiTextRefinementAvailable: false,
    additionalContentLocales: [] as string[],
  },
  mockGenerateDescription: vi.fn(),
}));
vi.mock('../../../server-api/metadata-generation.api', () => ({
  generateDescription: mockGenerateDescription,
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
      config: refinementConfig,
      ...useCatalogCreationState(),
    }),
  };
});
vi.mock('../setup/AppEditorIframe', () => ({
  default: forwardRef(function AppEditorIframeStub(
    props: IframeStubProps,
    ref,
  ) {
    captureIframeProps(props);
    useImperativeHandle(ref, () => ({ triggerSave: mockTriggerSave }));
    return <div>{`embedded-editor-${props.appId}`}</div>;
  }),
}));
vi.mock('../setup/AppPreviewChat', () => ({
  default: () => <div>preview-chat</div>,
}));
vi.mock('../../../server-api/applications', () => ({
  createApplication: vi.fn(),
  updateApplication: vi.fn(),
  deleteApplication: vi.fn(),
  listApplicationFolders: vi.fn(),
}));
vi.mock(
  '../../../components/ResourceSavePanelContainer/ResourceSavePanelContainer',
  () => ({
    default: (props: {
      isOpen: boolean;
      resourceId: string;
      onSaved: (result: ResourceSaveResult) => void;
    }) => {
      mockSavePanelProps(props);
      /* Only an existing application opens the panel; its save is reported as done. */
      const handleFinish = () =>
        props.onSaved({
          outcome: ResourceSaveOutcome.Saved,
          savedId: props.resourceId,
          isCreated: false,
          isNewVersion: false,
          isPublished: false,
          isWrittenToOrgUnit: false,
        });
      return props.isOpen ? (
        <div role="dialog" aria-label="Save panel">
          <button onClick={handleFinish}>Finish save</button>
        </div>
      ) : null;
    },
  }),
);
vi.mock('../../../context/DeploymentsContext');
vi.mock('../../../context/NotificationContext');
vi.mock('../../../context/auth/UserContext', () => ({
  useUser: () => ({ user: { bucket: 'b' } }),
}));
vi.mock('../../../hooks/useOperationNotification', () => ({
  useOperationNotification: () => ({
    notifyOperationSuccess: mockNotifyOperationSuccess,
  }),
}));
vi.mock(
  '../../../components/DialFileManagerModal/DialFileManagerModal',
  () => ({ default: () => null }),
);

const mockShowNotification = vi.fn();
const mockSavePanelProps = vi.fn();
const mockRefetchDeployments = vi.fn();
const mockNotifyOperationSuccess = vi.fn();

const SCHEMA = {
  id: 'https://example.com/schemas/quickapps2',
  displayName: 'QuickApp',
  editorUrl: 'https://editor.example.com',
};
const APP_ID = 'applications/bucket/my-app';

const LocationProbe = () => {
  const location = useLocation();
  return <output>{`location:${location.search}`}</output>;
};

/* A factory, so a test can re-render the identical tree after changing a mock's return value. */
const buildRoutes = () => (
  <Routes>
    <Route
      path={ROUTES.AppsEditor}
      element={
        <>
          <ApplicationEditorPage kind={ApplicationEditorKind.QuickApp} />
          <LocationProbe />
        </>
      }
    />
    <Route path={ROUTES.Catalog} element={<div>Catalog</div>} />
    <Route path={ROUTES.FileManager} element={<div>Files</div>} />
  </Routes>
);

const renderPage = (search: string) =>
  renderWithLeaveGuard(buildRoutes, [`${ROUTES.AppsEditor}?${search}`]);

/* The layout renders its actions in the header and again in the mobile bar; take the header copy. */
const getAction = (name: string) =>
  screen.getAllByRole('button', { name })[0] as HTMLButtonElement;
const queryAction = (name: string) =>
  screen.queryAllByRole('button', { name })[0];
const getNameInput = () =>
  screen.getByLabelText(EditorI18nKeys.NameLabel, { exact: false });

/* The editor keeps its alert region mounted, so "no alert" means every region is empty. */
const alertText = () =>
  screen
    .queryAllByRole('alert')
    .map((region) => region.textContent)
    .join('');

const createSearch = `schema=${SCHEMA.id}`;
const editSearch = `${createSearch}&appId=${encodeURIComponent(APP_ID)}`;

describe('ApplicationEditorPage — quick app', () => {
  const user = userEvent.setup({ delay: null });

  beforeEach(() => {
    vi.clearAllMocks();
    resetCatalogCreationState();
    refinementConfig.aiTextRefinementAvailable = false;
    mockRefetchDeployments.mockResolvedValue(undefined);
    vi.mocked(createApplication).mockResolvedValue({ id: APP_ID } as never);
    vi.mocked(updateApplication).mockResolvedValue({ id: APP_ID } as never);
    vi.mocked(useNotification).mockReturnValue(
      createNotificationContextValue(mockShowNotification),
    );
    vi.mocked(DeploymentsContextModule.useDeployments).mockReturnValue({
      schemas: [SCHEMA],
      items: [],
      isLoading: false,
      refetchDeployments: mockRefetchDeployments,
    } as unknown as ReturnType<typeof DeploymentsContextModule.useDeployments>);
  });

  describe('create mode', () => {
    it('offers no generation while AI text refinement is unavailable', () => {
      renderPage(createSearch);
      expect(
        screen.queryByRole('button', {
          name: TextRefinementI18nKeys.GenerateAction,
        }),
      ).toBeNull();
    });

    it('generates the Description from the typed name', async () => {
      refinementConfig.aiTextRefinementAvailable = true;
      mockGenerateDescription.mockResolvedValue('Generated description');
      renderPage(createSearch);

      await user.type(getNameInput(), 'Quick app');
      await user.click(
        screen.getByRole('button', {
          name: TextRefinementI18nKeys.GenerateAction,
        }),
      );

      expect(mockGenerateDescription).toHaveBeenCalledWith(
        'application',
        'Quick app',
        [],
        'en',
        expect.any(AbortSignal),
      );
    });

    it('shows the Metadata fields and a pending Setup, with no Preview', () => {
      renderPage(createSearch);

      expect(
        screen.getByRole('heading', {
          level: 1,
          name: AppsEditorI18nKeys.CreateTitle,
        }),
      ).toBeTruthy();
      expect(getNameInput()).toBeTruthy();
      expect(
        screen.getByText(ApplicationEditorI18nKeys.SetupPendingCreate),
      ).toBeTruthy();
      expect(screen.queryByText(/embedded-editor-/)).toBeNull();
      expect(queryAction(BasicI18nKeys.Preview)).toBeUndefined();
      expect(getAction(ButtonsI18nKeys.Create).disabled).toBe(false);
    });

    it('opens with version 1.0.0 and an empty name', () => {
      renderPage(createSearch);

      expect(
        (screen.getByLabelText(EditorI18nKeys.VersionLabel) as HTMLInputElement)
          .value,
      ).toBe('1.0.0');
      expect((getNameInput() as HTMLInputElement).value).toBe('');
    });

    it('blocks the request and shows the required error for an empty name', async () => {
      renderPage(createSearch);

      await user.click(getAction(ButtonsI18nKeys.Create));

      expect(screen.getByText(EditorI18nKeys.NameRequired)).toBeTruthy();
      expect(createApplication).not.toHaveBeenCalled();
    });

    it('blocks the request for a name with forbidden characters and an invalid version', async () => {
      renderPage(createSearch);

      await user.type(getNameInput(), 'Bad/name');
      await user.clear(screen.getByLabelText(EditorI18nKeys.VersionLabel));
      await user.type(
        screen.getByLabelText(EditorI18nKeys.VersionLabel),
        '1.0.',
      );
      await user.click(getAction(ButtonsI18nKeys.Create));

      expect(
        screen.getByText(AppsEditorI18nKeys.GeneralFormNameInvalid),
      ).toBeTruthy();
      expect(
        screen.getByText(AppsEditorI18nKeys.GeneralFormVersionInvalid),
      ).toBeTruthy();
      expect(createApplication).not.toHaveBeenCalled();
    });

    it('creates the app with seeded properties without the Save panel and switches to edit mode in place', async () => {
      const { rerenderRoutes } = renderPage(createSearch);

      await user.type(getNameInput(), 'My App');
      await user.click(getAction(ButtonsI18nKeys.Create));

      await screen.findByText(`embedded-editor-${APP_ID}`);
      expect(screen.queryByRole('dialog', { name: 'Save panel' })).toBeNull();
      expect(mockSavePanelProps).not.toHaveBeenCalled();
      expect(createApplication).toHaveBeenCalledOnce();
      expect(createApplication).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'My App',
          type: SCHEMA.id,
          version: '1.0.0',
          applicationProperties: {
            orchestrator: {
              system_prompt: { type: 'custom', variables: {}, content: '' },
            },
            contexts: [],
            tool_sets: [],
          },
        }),
      );
      /* Created in the Personal root: no folder is chosen before the editor opens. */
      expect(
        vi.mocked(createApplication).mock.lastCall?.[0],
      ).not.toHaveProperty('folderPath');
      expect(mockNotifyOperationSuccess).toHaveBeenCalledOnce();
      expect(mockNotifyOperationSuccess).toHaveBeenCalledWith(
        NotifiableEntity.QuickApp,
        EntityOperation.Created,
        expect.objectContaining({ name: 'My App' }),
      );
      expect(
        screen.getByText(new RegExp(`appId=${encodeURIComponent(APP_ID)}`)),
      ).toBeTruthy();
      expect(
        screen.getByRole('heading', {
          level: 1,
          name: AppsEditorI18nKeys.EditTitle,
        }),
      ).toBeTruthy();
      expect(getAction(ButtonsI18nKeys.Save)).toBeTruthy();
      /*
       * Regression guard for #9169: the create->edit switch itself must never
       * blank the Name field, even though the deployments list has not yet
       * caught up with the newly created app at this point (`items` below is
       * still the empty array from `beforeEach`).
       */
      expect((getNameInput() as HTMLInputElement).value).toBe('My App');

      /*
       * The deployments list later catches up with the newly created app —
       * with a *different* displayName, standing in for an edit the user
       * could have typed during the fire-and-forget refetch's race window
       * (switchToCreatedApp's refetch does not gate the form as busy). The
       * Metadata form must never reseed from it: once a metadata-first
       * create has switched this session into edit mode, the already-
       * submitted values are authoritative for the rest of the session.
       */
      vi.mocked(DeploymentsContextModule.useDeployments).mockReturnValue({
        schemas: [SCHEMA],
        items: [{ id: APP_ID, displayName: 'My App (server)' }],
        isLoading: false,
        refetchDeployments: mockRefetchDeployments,
      } as unknown as ReturnType<
        typeof DeploymentsContextModule.useDeployments
      >);
      rerenderRoutes();

      expect((getNameInput() as HTMLInputElement).value).toBe('My App');
    });

    it('stays in create mode and shows an error notification when create fails', async () => {
      vi.mocked(createApplication).mockRejectedValue(new Error(''));
      renderPage(createSearch);

      await user.type(getNameInput(), 'My App');
      await user.click(getAction(ButtonsI18nKeys.Create));

      await waitFor(() => expect(mockShowNotification).toHaveBeenCalledOnce());
      expect(screen.queryByRole('dialog', { name: 'Save panel' })).toBeNull();
      expect(screen.queryByText(/embedded-editor-/)).toBeNull();
      expect(screen.getByText(`location:?${createSearch}`)).toBeTruthy();
      expect(mockNotifyOperationSuccess).not.toHaveBeenCalled();
      expect((getNameInput() as HTMLInputElement).value).toBe('My App');
      expect(getAction(ButtonsI18nKeys.Create).disabled).toBe(false);
    });

    it('shows a 409 create conflict inline on Name and stays in create mode', async () => {
      /* Shape thrown by the generated client: a ResponseError carrying `response`. */
      vi.mocked(createApplication).mockRejectedValue({
        response: {
          status: 409,
          json: () =>
            Promise.resolve({ message: 'Application name already taken' }),
        },
      });
      renderPage(createSearch);

      await user.type(getNameInput(), 'My App');
      await user.click(getAction(ButtonsI18nKeys.Create));

      expect(
        await screen.findByText(AppsEditorI18nKeys.ErrorNameConflict),
      ).toBeTruthy();
      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          message: AppsEditorI18nKeys.ErrorNameConflict,
        }),
      );
      expect(screen.queryByText(/embedded-editor-/)).toBeNull();
      expect(
        screen.getByRole('heading', {
          level: 1,
          name: AppsEditorI18nKeys.CreateTitle,
        }),
      ).toBeTruthy();
    });
  });

  describe('creation permissions', () => {
    const ALL_TYPES = Object.values(CatalogCreationType);
    const denySchema = () =>
      setCatalogCreationState({
        allowedTypes: ALL_TYPES,
        restrictedSchemaIds: [SCHEMA.id],
      });

    it('shows the denied state for a restricted schema and sends no create request', () => {
      denySchema();
      renderPage(createSearch);

      expect(
        screen.getByRole('heading', {
          level: 1,
          name: CatalogI18nKeys.CreationDenied,
        }),
      ).toBeTruthy();
      expect(screen.queryByLabelText(EditorI18nKeys.NameLabel)).toBeNull();
      expect(createApplication).not.toHaveBeenCalled();
    });

    it('shows the denied state when the schema-app type is denied', () => {
      setCatalogCreationState({
        allowedTypes: [CatalogCreationType.CustomApp],
        restrictedSchemaIds: [],
      });
      renderPage(createSearch);

      expect(
        screen.getByRole('heading', {
          level: 1,
          name: CatalogI18nKeys.CreationDenied,
        }),
      ).toBeTruthy();
    });

    it('shows the pending state while permissions load', () => {
      setCatalogCreationState(null, UserConfigStatus.Loading);
      renderPage(createSearch);

      expect(
        screen.getByRole('img', { name: CatalogI18nKeys.CreationLoading }),
      ).toBeTruthy();
      expect(screen.queryByLabelText(EditorI18nKeys.NameLabel)).toBeNull();
    });

    it.each([
      ['no schema parameter', ''],
      ['an unknown schema id', 'schema=https%3A%2F%2Fexample.com%2Funknown'],
      ['the custom-app schema id', 'schema=custom_app'],
    ])('shows the unavailable state for %s', (_label, search) => {
      renderPage(search);

      expect(
        screen.getByRole('heading', {
          level: 1,
          name: CatalogI18nKeys.CreationUnavailable,
        }),
      ).toBeTruthy();
      expect(createApplication).not.toHaveBeenCalled();
    });

    it('does not resolve the schema by its display name', () => {
      renderPage(`schema=${SCHEMA.displayName}`);

      expect(
        screen.getByRole('heading', {
          level: 1,
          name: CatalogI18nKeys.CreationUnavailable,
        }),
      ).toBeTruthy();
    });

    it('blocks the create request when permission is lost while the form is open', async () => {
      renderPage(createSearch);
      await user.type(getNameInput(), 'My App');

      act(() => denySchema());
      await user.click(getAction(ButtonsI18nKeys.Create));

      expect(createApplication).not.toHaveBeenCalled();
      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({ message: CatalogI18nKeys.CreationDenied }),
      );
      expect((getNameInput() as HTMLInputElement).value).toBe('My App');
    });

    it('continues in edit mode after a metadata-first create even if creation is then denied', async () => {
      renderPage(createSearch);
      await user.type(getNameInput(), 'My App');
      await user.click(getAction(ButtonsI18nKeys.Create));
      await screen.findByText(`embedded-editor-${APP_ID}`);

      act(() => denySchema());

      expect(alertText()).toBe('');
      expect(getAction(ButtonsI18nKeys.Save)).toBeTruthy();
      expect(createApplication).toHaveBeenCalledOnce();
    });

    it('opens an existing app of a restricted schema for editing', () => {
      denySchema();
      renderPage(editSearch);

      expect(alertText()).toBe('');
      expect(getAction(ButtonsI18nKeys.Save)).toBeTruthy();
      expect(screen.getByText(`embedded-editor-${APP_ID}`)).toBeTruthy();
    });
  });

  describe('edit mode', () => {
    const typeName = async () => {
      await user.type(getNameInput(), 'My App');
    };

    it('reseeds the Name field once the resolved deployment arrives (e.g. a reload right after creation)', async () => {
      /*
       * Regression guard for #9169: opening directly in edit mode (a fresh
       * mount, distinct from the metadata-first create->edit switch covered
       * above) must recover the persisted name once the deployments list
       * resolves — this is the one case where a reseed is desired.
       */
      const { rerenderRoutes } = renderPage(editSearch);

      expect((getNameInput() as HTMLInputElement).value).toBe('');

      vi.mocked(DeploymentsContextModule.useDeployments).mockReturnValue({
        schemas: [SCHEMA],
        items: [{ id: APP_ID, displayName: 'My App' }],
        isLoading: false,
        refetchDeployments: mockRefetchDeployments,
      } as unknown as ReturnType<
        typeof DeploymentsContextModule.useDeployments
      >);
      rerenderRoutes();

      expect((getNameInput() as HTMLInputElement).value).toBe('My App');
    });

    it('keeps Save and Preview disabled until the embedded editor is ready to save', async () => {
      renderPage(editSearch);

      expect(getAction(ButtonsI18nKeys.Save).disabled).toBe(true);
      expect(getAction(BasicI18nKeys.Preview).disabled).toBe(true);

      act(() => getIframeProps()?.onReadyChange?.(true));

      await waitFor(() =>
        expect(getAction(ButtonsI18nKeys.Save).disabled).toBe(false),
      );
      expect(getAction(BasicI18nKeys.Preview).disabled).toBe(false);
    });

    it('forwards the Metadata to the embedded editor on Save, confirms and exits', async () => {
      renderPage(editSearch);
      await typeName();
      act(() => getIframeProps()?.onReadyChange?.(true));

      await user.click(getAction(ButtonsI18nKeys.Save));

      await waitFor(() => expect(mockTriggerSave).toHaveBeenCalledOnce());
      const general = mockTriggerSave.mock.calls[0][0];
      expect(general).toEqual(
        expect.objectContaining({ name: 'My App', display_version: '1.0.0' }),
      );
      expect(general).not.toHaveProperty('version');

      act(() => getIframeProps()?.onSaveSuccess?.(false));

      await screen.findByText('Catalog');
      expect(updateApplication).not.toHaveBeenCalled();
      expect(mockRefetchDeployments).toHaveBeenCalled();
      expect(mockNotifyOperationSuccess).toHaveBeenCalledWith(
        NotifiableEntity.QuickApp,
        EntityOperation.Edited,
        { name: 'My App' },
      );
    });

    it('renders the Version read-only while editing', () => {
      renderPage(editSearch);
      expect(
        (screen.getByLabelText(EditorI18nKeys.VersionLabel) as HTMLInputElement)
          .readOnly,
      ).toBe(true);
    });

    it('keeps the Version editable on create', () => {
      renderPage(createSearch);
      expect(
        (screen.getByLabelText(EditorI18nKeys.VersionLabel) as HTMLInputElement)
          .readOnly,
      ).toBe(false);
    });

    describe('Save panel for an own application', () => {
      beforeEach(() => {
        vi.mocked(DeploymentsContextModule.useDeployments).mockReturnValue({
          schemas: [SCHEMA],
          items: [{ id: APP_ID, displayName: 'My App', isMy: true }],
          isLoading: false,
          refetchDeployments: mockRefetchDeployments,
        } as unknown as ReturnType<
          typeof DeploymentsContextModule.useDeployments
        >);
      });

      it('opens the Save panel instead of saving', async () => {
        renderPage(editSearch);
        act(() => getIframeProps()?.onReadyChange?.(true));

        await user.click(getAction(ButtonsI18nKeys.Save));

        expect(
          await screen.findByRole('dialog', { name: 'Save panel' }),
        ).toBeTruthy();
        expect(mockSavePanelProps).toHaveBeenLastCalledWith(
          expect.objectContaining({
            isOpen: true,
            resourceId: APP_ID,
            currentFolderPath: [],
            typeLabel: SCHEMA.displayName,
            isFormStateEmbedded: true,
          }),
        );
        expect(mockTriggerSave).not.toHaveBeenCalled();
      });

      it('leaves for the Catalog once the panel has saved', async () => {
        renderPage(editSearch);
        act(() => getIframeProps()?.onReadyChange?.(true));
        await user.click(getAction(ButtonsI18nKeys.Save));
        await screen.findByRole('dialog', { name: 'Save panel' });

        await user.click(screen.getByRole('button', { name: 'Finish save' }));

        await screen.findByText('Catalog');
        expect(mockRefetchDeployments).toHaveBeenCalled();
      });
    });

    it('shows the embedded editor’s save error inline and stays on the page', async () => {
      renderPage(editSearch);
      await typeName();
      act(() => getIframeProps()?.onReadyChange?.(true));

      await user.click(getAction(ButtonsI18nKeys.Save));
      await waitFor(() => expect(mockTriggerSave).toHaveBeenCalledOnce());
      act(() => getIframeProps()?.onSaveError?.('Upstream rejected'));

      expect(await screen.findByText('Upstream rejected')).toBeTruthy();
      expect(screen.queryByText('Catalog')).toBeNull();
      expect(mockNotifyOperationSuccess).not.toHaveBeenCalled();
    });

    const enterPreview = async () => {
      await user.click(getAction(BasicI18nKeys.Preview));
      await waitFor(() => expect(mockTriggerSave).toHaveBeenCalledOnce());
      act(() => getIframeProps()?.onSaveSuccess?.(true));
      return screen.findByRole('button', {
        name: AppsEditorI18nKeys.PreviewBackToSetup,
      });
    };

    it('hides Preview for an external application that only has an embedded editor', () => {
      const externalSchema = {
        id: 'https://example.com/schemas/external-app',
        displayName: 'External app',
        editorUrl: 'https://external.example.com',
      };
      vi.mocked(DeploymentsContextModule.useDeployments).mockReturnValue({
        schemas: [SCHEMA, externalSchema],
        items: [],
        isLoading: false,
        refetchDeployments: mockRefetchDeployments,
      } as unknown as ReturnType<
        typeof DeploymentsContextModule.useDeployments
      >);

      renderPage(
        `schema=${externalSchema.id}&appId=${encodeURIComponent(APP_ID)}`,
      );

      expect(screen.getByText(`embedded-editor-${APP_ID}`)).toBeTruthy();
      expect(getAction(ButtonsI18nKeys.Save)).toBeTruthy();
      expect(queryAction(BasicI18nKeys.Preview)).toBeUndefined();
      expect(screen.queryByText('preview-chat')).toBeNull();
    });

    it('renders the Preview button as a plain action, not a toggle', () => {
      renderPage(editSearch);

      expect(
        getAction(BasicI18nKeys.Preview).hasAttribute('aria-pressed'),
      ).toBe(false);
    });

    it('opens a full-page preview after a save with Metadata and hides the editor', async () => {
      renderPage(editSearch);
      await typeName();
      act(() => getIframeProps()?.onReadyChange?.(true));

      const backToSetup = await enterPreview();

      expect(mockTriggerSave).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'My App' }),
      );
      expect(updateApplication).not.toHaveBeenCalled();
      expect(mockRefetchDeployments).toHaveBeenCalled();
      expect(mockNotifyOperationSuccess).not.toHaveBeenCalled();
      expect(screen.getByText('preview-chat')).toBeTruthy();
      expect(queryAction(BasicI18nKeys.Preview)).toBeUndefined();
      expect(queryAction(ButtonsI18nKeys.Save)).toBeUndefined();
      expect(queryAction(ButtonsI18nKeys.Cancel)).toBeUndefined();
      expect(
        screen.queryByRole('heading', {
          level: 1,
          name: AppsEditorI18nKeys.EditTitle,
        }),
      ).toBeNull();
      /*
       * The preview opens after the save promise settles outside `act`, so the
       * passive focus effect can run after `findByRole` has already resolved.
       */
      await waitFor(() => expect(backToSetup.matches(':focus')).toBe(true));
    });

    it('returns to the same embedded editor on Back to setup and focuses Preview', async () => {
      renderPage(editSearch);
      await typeName();
      act(() => getIframeProps()?.onReadyChange?.(true));
      const editorBefore = screen.getByText(`embedded-editor-${APP_ID}`);

      await user.click(await enterPreview());

      expect(getAction(ButtonsI18nKeys.Save)).toBeTruthy();
      expect(screen.getByText(`embedded-editor-${APP_ID}`)).toBe(editorBefore);
      expect(mockTriggerSave).toHaveBeenCalledOnce();
      expect(
        screen
          .getAllByRole('button', { name: BasicI18nKeys.Preview })
          .some((button) => button.matches(':focus')),
      ).toBe(true);
      expect(
        screen.queryByRole('button', {
          name: AppsEditorI18nKeys.PreviewBackToSetup,
        }),
      ).toBeNull();
    });

    it('opens a legacy Settings-step link in edit mode', () => {
      renderPage(`step=settings&${editSearch}`);

      expect(
        screen.getByRole('heading', {
          level: 1,
          name: AppsEditorI18nKeys.EditTitle,
        }),
      ).toBeTruthy();
      expect(screen.getByText(`embedded-editor-${APP_ID}`)).toBeTruthy();
    });
  });

  describe('leave guard', () => {
    it('asks before leaving while the embedded editor reports unsaved edits', async () => {
      const user = userEvent.setup({ delay: null });
      const { router } = renderPage(editSearch);
      act(() => getIframeProps()?.onDirtyChange?.(true));

      await act(() => router.navigate(ROUTES.FileManager));

      expect(
        screen.getByRole('dialog', { name: UnsavedChangesI18nKeys.Title }),
      ).toBeTruthy();
      expect(router.state.location.pathname).toBe(ROUTES.AppsEditor);

      await user.click(
        screen.getByRole('button', {
          name: UnsavedChangesI18nKeys.ConfirmLabel,
        }),
      );

      expect(await screen.findByText('Files')).toBeTruthy();
      expect(updateApplication).not.toHaveBeenCalled();
      expect(mockTriggerSave).not.toHaveBeenCalled();
    });

    it('leaves without the dialog once the embedded editor reports clean again', async () => {
      const { router } = renderPage(editSearch);
      act(() => getIframeProps()?.onDirtyChange?.(true));
      act(() => getIframeProps()?.onDirtyChange?.(false));

      await act(() => router.navigate(ROUTES.FileManager));

      expect(await screen.findByText('Files')).toBeTruthy();
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});
