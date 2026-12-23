import { CatalogCreationType } from '@epam/ai-dial-chat-api-client';
import {
  isResourceCreateAdapter,
  type ResourceSaveAdapter,
  ResourceSaveOutcome,
  type ResourceSaveResult,
} from '@epam/ai-dial-chat-hooks/catalog';
import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useState } from 'react';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AppsEditorI18nKeys,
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
import { getApplicationSchema } from '../../../server-api/application-schemas';
import {
  createApplication,
  updateApplication,
} from '../../../server-api/applications';
import { getDeploymentDetails } from '../../../server-api/deployments';
import { ApplicationEditorKind } from '../../../types/application-editor';
import {
  EntityOperation,
  NotifiableEntity,
} from '../../../types/entity-notification';
import { ROUTES } from '../../../types/routes';
import ApplicationEditorPage from '../ApplicationEditorPage';

const { mockNotifyOperationSuccess } = vi.hoisted(() => ({
  mockNotifyOperationSuccess: vi.fn(),
}));

/*
 * The shared mock drops the params, so the page title would read the same key
 * for every kind; this one appends the `type` it is given. A stable `t`, as in
 * `test-setup.ts`.
 */
const { mockTranslation } = vi.hoisted(() => {
  const t = (key: string, params?: Record<string, unknown>) =>
    typeof params?.type === 'string' ? `${key}:${params.type}` : key;
  return {
    mockTranslation: {
      t,
      i18n: { language: 'en', changeLanguage: () => undefined },
    },
  };
});
vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => mockTranslation,
}));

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
vi.mock('../../../server-api/applications', () => ({
  createApplication: vi.fn(),
  updateApplication: vi.fn(),
  listApplicationFolders: vi.fn(),
}));
vi.mock('../../../server-api/application-schemas', () => ({
  getApplicationSchema: vi.fn(),
}));
vi.mock('../../../server-api/deployments', () => ({
  getDeploymentDetails: vi.fn(),
}));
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
vi.mock(
  '../../../components/ResourceSavePanelContainer/ResourceSavePanelContainer',
  () => ({
    default: (props: {
      isOpen: boolean;
      adapter: ResourceSaveAdapter;
      onSaved: (result: ResourceSaveResult) => void;
    }) => {
      const [createError, setCreateError] = useState('');
      /* A create adapter runs the real create into the root folder, the way the panel does. */
      const handleFinish = async () => {
        if (!isResourceCreateAdapter(props.adapter)) return;
        try {
          const { id } = await props.adapter.createIn([]);
          props.onSaved({
            outcome: ResourceSaveOutcome.Saved,
            savedId: id,
            isCreated: true,
            isNewVersion: false,
            isPublished: false,
            isWrittenToOrgUnit: false,
          });
        } catch {
          setCreateError('Create failed');
        }
      };
      return props.isOpen ? (
        <div role="dialog" aria-label="Save panel">
          <button onClick={handleFinish}>Finish save</button>
          <p>{createError}</p>
        </div>
      ) : null;
    },
  }),
);

const SCHEMA_ID = 'https://example.com/schemas/text-classification';
const SUMMARY = {
  id: SCHEMA_ID,
  displayName: 'Text classification',
  properties: { prompt: { type: 'string' } },
};
const FULL_SCHEMA = {
  $id: SCHEMA_ID,
  type: 'object',
  properties: { labels: { type: 'string', title: 'Labels' } },
  required: ['labels'],
};
const APP_ID = 'applications/bucket/classifier';
/* The kit renderer's own required-field message. */
const LABELS_REQUIRED = '"Labels" is required';

/* A factory, so `rerenderRoutes` re-renders the page after a mock's return value changed. */
const renderPage = (search: string, { isStrict = false } = {}) =>
  renderWithLeaveGuard(() => {
    const routes = (
      <Routes>
        <Route
          path={ROUTES.AppsEditor}
          element={
            <ApplicationEditorPage kind={ApplicationEditorKind.QuickApp} />
          }
        />
        <Route path={ROUTES.Catalog} element={<div>Catalog</div>} />
        <Route path={ROUTES.FileManager} element={<div>Files</div>} />
      </Routes>
    );
    /* `main.tsx` renders the app in StrictMode, which runs every effect twice in development. */
    return isStrict ? <StrictMode>{routes}</StrictMode> : routes;
  }, [`${ROUTES.AppsEditor}?${search}`]);

/* The layout renders its actions in the header and again in the mobile bar; take the header copy. */
const getAction = (name: string) =>
  screen.getAllByRole('button', { name })[0] as HTMLButtonElement;
/* The kit's schema renderer labels each field's input, so the input is found by that name. */
const findLabelsInput = async () =>
  (await screen.findByRole('textbox', {
    name: /^Labels/,
  })) as HTMLInputElement;
const getNameInput = () =>
  screen.getByLabelText(EditorI18nKeys.NameLabel, { exact: false });
const getVersionInput = () =>
  screen.getByLabelText(EditorI18nKeys.VersionLabel, {
    exact: false,
  }) as HTMLInputElement;

/* The editor keeps its alert region mounted, so "no alert" means every region is empty. */
const alertText = () =>
  screen
    .queryAllByRole('alert')
    .map((region) => region.textContent)
    .join('');

/* Create opens the Save panel; the stub's Finish save runs the create adapter. */
const createThroughPanel = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(getAction(ButtonsI18nKeys.Create));
  await screen.findByRole('dialog', { name: 'Save panel' });
  await user.click(screen.getByRole('button', { name: 'Finish save' }));
};

const createSearch = `schema=${SCHEMA_ID}`;
const editSearch = `${createSearch}&appId=${encodeURIComponent(APP_ID)}`;

describe('ApplicationEditorPage — schema app', () => {
  const user = userEvent.setup({ delay: null });

  beforeEach(() => {
    vi.clearAllMocks();
    resetCatalogCreationState();
    refinementConfig.aiTextRefinementAvailable = false;
    vi.mocked(getApplicationSchema).mockResolvedValue(FULL_SCHEMA);
    vi.mocked(createApplication).mockResolvedValue({ id: APP_ID } as never);
    vi.mocked(updateApplication).mockResolvedValue({ id: APP_ID } as never);
    vi.mocked(useNotification).mockReturnValue(
      createNotificationContextValue(vi.fn()),
    );
    vi.mocked(DeploymentsContextModule.useDeployments).mockReturnValue({
      schemas: [SUMMARY],
      items: [],
      isLoading: false,
      refetchDeployments: vi.fn().mockResolvedValue(undefined),
    } as unknown as ReturnType<typeof DeploymentsContextModule.useDeployments>);
  });

  it('offers no generation while AI text refinement is unavailable', async () => {
    renderPage(createSearch);

    await screen.findAllByLabelText(EditorI18nKeys.NameLabel, { exact: false });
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

    await user.type(
      await screen.findByLabelText(EditorI18nKeys.NameLabel, { exact: false }),
      'Schema app',
    );
    await user.click(
      screen.getByRole('button', {
        name: TextRefinementI18nKeys.GenerateAction,
      }),
    );

    expect(mockGenerateDescription).toHaveBeenCalledWith(
      'application',
      'Schema app',
      [],
      'en',
      expect.any(AbortSignal),
    );
  });

  it('renders the form built from the schema instead of an embedded editor', async () => {
    renderPage(createSearch);

    expect(await findLabelsInput()).toBeTruthy();
    expect(getApplicationSchema).toHaveBeenCalledWith(SCHEMA_ID);
  });

  it('blocks creation while a required schema property is empty and marks that untouched field', async () => {
    renderPage(createSearch);
    await findLabelsInput();
    expect(screen.queryByText(LABELS_REQUIRED)).toBeNull();

    await user.type(getNameInput(), 'Classifier');
    await user.click(getAction(ButtonsI18nKeys.Create));

    expect(
      await screen.findByText(AppsEditorI18nKeys.SchemaFormRequiredMissing),
    ).toBeTruthy();
    expect(await screen.findByText(LABELS_REQUIRED)).toBeTruthy();
    expect(createApplication).not.toHaveBeenCalled();
  });

  it('keeps Create disabled until the schema has loaded', async () => {
    let resolveSchema: (schema: typeof FULL_SCHEMA) => void = () => undefined;
    vi.mocked(getApplicationSchema).mockReturnValue(
      new Promise((resolve) => {
        resolveSchema = resolve;
      }),
    );
    renderPage(createSearch);

    expect(
      screen.queryByRole('img', {
        name: AppsEditorI18nKeys.SettingsStepLoadingLabel,
      }),
    ).toBeNull();
    expect(getAction(ButtonsI18nKeys.Create).disabled).toBe(true);

    resolveSchema(FULL_SCHEMA);
    await findLabelsInput();
    await waitFor(() =>
      expect(getAction(ButtonsI18nKeys.Create).disabled).toBe(false),
    );
  });

  describe('while the schema list is still loading', () => {
    beforeEach(() => {
      vi.mocked(DeploymentsContextModule.useDeployments).mockReturnValue({
        schemas: [],
        items: [],
        isLoading: true,
        refetchDeployments: vi.fn().mockResolvedValue(undefined),
      } as unknown as ReturnType<
        typeof DeploymentsContextModule.useDeployments
      >);
    });

    it('waits behind the creation check in create mode, loading no schema', () => {
      renderPage(createSearch);

      expect(
        screen.getByRole('img', { name: CatalogI18nKeys.CreationLoading }),
      ).toBeTruthy();
      expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
      expect(getApplicationSchema).not.toHaveBeenCalled();
    });

    it('shows the editor header over form skeletons in edit mode', async () => {
      renderPage(editSearch);

      /* Kind-neutral: the provisional kind must not title a schema form "quick app". */
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
        `${AppsEditorI18nKeys.EditTitle}:${AppsEditorI18nKeys.PendingTypeName}`,
      );
      /* The kit shimmer marks each loading region `aria-busy`; it has no role or text of its own. */
      // eslint-disable-next-line testing-library/no-node-access -- see above
      expect(document.querySelectorAll('[aria-busy="true"]')).toHaveLength(2);
      expect(screen.queryByLabelText(EditorI18nKeys.NameLabel)).toBeNull();
      expect(getApplicationSchema).not.toHaveBeenCalled();

      await user.click(getAction(ButtonsI18nKeys.Cancel));

      expect(await screen.findByText('Catalog')).toBeTruthy();
    });

    describe('when the list arrives', () => {
      /* The kit shimmer marks each loading region `aria-busy`; it has no role or text of its own. */
      const getBusyRegions = () =>
        // eslint-disable-next-line testing-library/no-node-access -- see above
        document.querySelectorAll('[aria-busy="true"]');
      const getBackButton = () =>
        screen.getByRole('button', { name: EditorI18nKeys.BackAriaLabel });

      beforeEach(() => {
        vi.useFakeTimers();
      });

      /* Restored here rather than in a `finally`: a test that times out never reaches its own cleanup. */
      afterEach(() => {
        vi.useRealTimers();
      });

      it('keeps one editor, header and skeleton until the edited app has loaded', async () => {
        let resolveDetails: (dto: unknown) => void = () => undefined;
        vi.mocked(getDeploymentDetails).mockReturnValue(
          new Promise((resolve) => {
            resolveDetails = resolve;
          }) as never,
        );
        const { rerenderRoutes } = renderPage(editSearch);
        const backButton = getBackButton();
        const heading = screen.getByRole('heading', { level: 1 });
        const regions = screen.getAllByRole('status');

        act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
        const announcement = screen.getByText(
          AppsEditorI18nKeys.SettingsStepLoadingLabel,
        );
        expect(regions).toContain(announcement);

        vi.mocked(DeploymentsContextModule.useDeployments).mockReturnValue({
          schemas: [SUMMARY],
          items: [{ id: APP_ID, applicationTypeSchemaId: SCHEMA_ID }],
          isLoading: false,
          refetchDeployments: vi.fn().mockResolvedValue(undefined),
        } as unknown as ReturnType<
          typeof DeploymentsContextModule.useDeployments
        >);
        rerenderRoutes();

        /* The same editor carries on: no remount, no blank gap, the same announcement. */
        expect(getBackButton()).toBe(backButton);
        expect(screen.getByRole('heading', { level: 1 })).toBe(heading);
        expect(heading.textContent).toBe(
          `${AppsEditorI18nKeys.EditTitle}:${SUMMARY.displayName}`,
        );
        expect(getBusyRegions()).toHaveLength(2);
        expect(
          screen.getAllByText(AppsEditorI18nKeys.SettingsStepLoadingLabel),
        ).toEqual([announcement]);
        expect(getDeploymentDetails).toHaveBeenCalledWith(APP_ID);
        expect(getApplicationSchema).toHaveBeenCalledWith(SCHEMA_ID);

        await act(async () =>
          resolveDetails({
            applicationDetails: { applicationProperties: { labels: 'a,b' } },
          }),
        );
        expect(screen.queryByRole('textbox', { name: /^Labels/ })).toBeNull();
        expect(getBusyRegions()).toHaveLength(2);

        await act(async () => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));
        await act(async () => undefined);

        expect(
          (
            screen.getByRole('textbox', {
              name: /^Labels/,
            }) as HTMLInputElement
          ).value,
        ).toBe('a,b');
        expect(
          screen.queryByText(AppsEditorI18nKeys.SettingsStepLoadingLabel),
        ).toBeNull();
        expect(getBackButton()).toBe(backButton);

        /* The schema came with the page's load, so the Setup draws no second skeleton. */
        act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
        expect(
          screen.queryByText(AppsEditorI18nKeys.SchemaFormLoadingLabel),
        ).toBeNull();
        expect(getApplicationSchema).toHaveBeenCalledOnce();
      });
    });
  });

  describe('while the schema loads', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    /* Restored here rather than in a `finally`: a test that times out never reaches its own cleanup. */
    afterEach(() => {
      vi.useRealTimers();
    });

    it('draws a settings skeleton, announced after the delay', () => {
      vi.mocked(getApplicationSchema).mockReturnValue(
        new Promise(() => undefined),
      );
      renderPage(createSearch);
      const regions = screen.getAllByRole('status');

      expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
      expect(
        screen.queryByText(AppsEditorI18nKeys.SchemaFormLoadingLabel),
      ).toBeNull();

      act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

      expect(regions).toContain(
        screen.getByText(AppsEditorI18nKeys.SchemaFormLoadingLabel),
      );
    });
  });

  it('creates the app in one request through the Save panel carrying the form values as applicationProperties', async () => {
    renderPage(createSearch);

    await user.type(getNameInput(), 'Classifier');
    await user.type(await findLabelsInput(), 'spam,ham');
    await user.click(getAction(ButtonsI18nKeys.Create));

    expect(
      await screen.findByRole('dialog', { name: 'Save panel' }),
    ).toBeTruthy();
    expect(createApplication).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Finish save' }));

    await waitFor(() =>
      expect(createApplication).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Classifier',
          type: SCHEMA_ID,
          applicationProperties: { labels: 'spam,ham' },
        }),
      ),
    );
    expect(await screen.findByText('Catalog')).toBeTruthy();
    /* The panel confirms the create; the editor adds no second notification. */
    expect(mockNotifyOperationSuccess).not.toHaveBeenCalled();
  });

  it('opens the create form with version 1.0.0 and an empty name', async () => {
    renderPage(createSearch);

    await findLabelsInput();
    expect(getVersionInput().value).toBe('1.0.0');
    expect((getNameInput() as HTMLInputElement).value).toBe('');
  });

  it('sends the default version when the Version field is left untouched', async () => {
    renderPage(createSearch);

    await user.type(getNameInput(), 'Classifier');
    await user.type(await findLabelsInput(), 'spam,ham');
    await createThroughPanel(user);

    await waitFor(() =>
      expect(createApplication).toHaveBeenCalledWith(
        expect.objectContaining({ version: '1.0.0' }),
      ),
    );
  });

  it('omits the version when the user clears the Version field', async () => {
    renderPage(createSearch);

    await user.type(getNameInput(), 'Classifier');
    await user.clear(getVersionInput());
    await user.type(await findLabelsInput(), 'spam,ham');
    await createThroughPanel(user);

    await waitFor(() => expect(createApplication).toHaveBeenCalled());
    expect(
      vi.mocked(createApplication).mock.calls[0][0].version,
    ).toBeUndefined();
  });

  describe('creation permissions', () => {
    const denySchema = () =>
      setCatalogCreationState({
        allowedTypes: Object.values(CatalogCreationType),
        restrictedSchemaIds: [SCHEMA_ID],
      });

    it('shows the denied state for a restricted schema-form schema and never loads its form', () => {
      denySchema();
      renderPage(createSearch);

      expect(
        screen.getByRole('heading', {
          level: 1,
          name: CatalogI18nKeys.CreationDenied,
        }),
      ).toBeTruthy();
      expect(getApplicationSchema).not.toHaveBeenCalled();
      expect(createApplication).not.toHaveBeenCalled();
    });

    it('creates from a schema-form schema another rule restricts nothing about', async () => {
      setCatalogCreationState({
        allowedTypes: Object.values(CatalogCreationType),
        restrictedSchemaIds: ['https://example.com/schemas/other'],
      });
      renderPage(createSearch);

      expect(await findLabelsInput()).toBeTruthy();
      expect(alertText()).toBe('');
    });

    it('opens an existing app of a restricted schema for editing', async () => {
      denySchema();
      vi.mocked(getDeploymentDetails).mockResolvedValue({
        applicationDetails: { applicationProperties: { labels: 'a,b' } },
      } as never);
      renderPage(editSearch);

      expect((await findLabelsInput()).value).toBe('a,b');
      expect(alertText()).toBe('');
    });

    it('does not turn a failed edit load into creation when creation is denied', async () => {
      denySchema();
      vi.mocked(getDeploymentDetails).mockRejectedValue(new Error('404'));
      renderPage(editSearch);

      await screen.findByText('Catalog');
      expect(createApplication).not.toHaveBeenCalled();
    });
  });

  describe('editing', () => {
    beforeEach(() => {
      vi.mocked(DeploymentsContextModule.useDeployments).mockReturnValue({
        schemas: [SUMMARY],
        items: [
          {
            id: APP_ID,
            displayName: 'Classifier',
            displayVersion: '1.0.0',
            applicationTypeSchemaId: SCHEMA_ID,
          },
        ],
        isLoading: false,
        refetchDeployments: vi.fn().mockResolvedValue(undefined),
      } as unknown as ReturnType<
        typeof DeploymentsContextModule.useDeployments
      >);
      vi.mocked(getDeploymentDetails).mockResolvedValue({
        applicationDetails: { applicationProperties: { labels: 'a,b' } },
      } as never);
    });

    it('requests the schema while the saved properties still load, and renders the form from that request', async () => {
      let resolveDetails: (dto: unknown) => void = () => undefined;
      vi.mocked(getDeploymentDetails).mockReturnValue(
        new Promise((resolve) => {
          resolveDetails = resolve;
        }) as never,
      );
      renderPage(editSearch);

      expect(getApplicationSchema).toHaveBeenCalledWith(SCHEMA_ID);
      expect(screen.queryByRole('textbox', { name: /^Labels/ })).toBeNull();

      await act(async () =>
        resolveDetails({
          applicationDetails: { applicationProperties: { labels: 'a,b' } },
        }),
      );

      expect((await findLabelsInput()).value).toBe('a,b');
      expect(getApplicationSchema).toHaveBeenCalledOnce();
    });

    it('requests the schema of an edited app once under StrictMode', async () => {
      renderPage(editSearch, { isStrict: true });

      expect((await findLabelsInput()).value).toBe('a,b');
      expect(getApplicationSchema).toHaveBeenCalledOnce();
    });

    it('shows the load error when the schema an edited app was loaded with failed', async () => {
      vi.mocked(getApplicationSchema).mockRejectedValue(new Error('502'));
      renderPage(editSearch);

      expect(
        await screen.findByText(AppsEditorI18nKeys.SchemaFormLoadFailed),
      ).toBeTruthy();
      expect(getApplicationSchema).toHaveBeenCalledOnce();
    });

    it("prefills an edited app's saved properties and saves them back", async () => {
      renderPage(editSearch);

      const labels = await findLabelsInput();
      expect(labels.value).toBe('a,b');

      await user.type(labels, ',c');
      await user.click(getAction(ButtonsI18nKeys.Save));

      await waitFor(() =>
        expect(updateApplication).toHaveBeenCalledWith(
          APP_ID,
          expect.objectContaining({
            applicationProperties: { labels: 'a,b,c' },
          }),
        ),
      );
      await waitFor(() =>
        expect(mockNotifyOperationSuccess).toHaveBeenCalledWith(
          NotifiableEntity.SchemaApp,
          EntityOperation.Edited,
          { name: 'Classifier', type: SUMMARY.displayName },
        ),
      );
    });

    it('fills in the default of a property added to the schema after the app was saved', async () => {
      vi.mocked(getApplicationSchema).mockResolvedValue({
        ...FULL_SCHEMA,
        properties: {
          ...FULL_SCHEMA.properties,
          mode: { type: 'string', title: 'Mode', default: 'strict' },
        },
        required: ['labels', 'mode'],
      });
      renderPage(editSearch);
      /* Two fields share the kit's broken group label, so wait for readiness instead of the field. */
      await waitFor(() =>
        expect(getAction(ButtonsI18nKeys.Save).disabled).toBe(false),
      );

      await user.click(getAction(ButtonsI18nKeys.Save));

      await waitFor(() =>
        expect(updateApplication).toHaveBeenCalledWith(
          APP_ID,
          expect.objectContaining({
            applicationProperties: { labels: 'a,b', mode: 'strict' },
          }),
        ),
      );
    });
  });

  it('shows an empty state for a schema without settings', async () => {
    vi.mocked(getApplicationSchema).mockResolvedValue({
      ...FULL_SCHEMA,
      properties: {},
      required: undefined,
    });
    renderPage(createSearch);

    expect(
      await screen.findByText(AppsEditorI18nKeys.SchemaFormEmpty),
    ).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: /^Labels/ })).toBeNull();
  });

  it('shows the load error when the schema cannot be fetched', async () => {
    vi.mocked(getApplicationSchema).mockRejectedValue(new Error('502'));
    renderPage(createSearch);

    expect(
      await screen.findByText(AppsEditorI18nKeys.SchemaFormLoadFailed),
    ).toBeTruthy();
  });

  describe('leave guard', () => {
    const navigateAway = (router: ReturnType<typeof renderPage>['router']) =>
      act(() => router.navigate(ROUTES.FileManager));

    it('treats a freshly mounted schema app, schema defaults included, as clean', async () => {
      vi.mocked(getApplicationSchema).mockResolvedValue({
        ...FULL_SCHEMA,
        properties: {
          ...FULL_SCHEMA.properties,
          mode: { type: 'string', title: 'Mode', default: 'strict' },
        },
      });
      const { router } = renderPage(createSearch);
      await waitFor(() =>
        expect(getAction(ButtonsI18nKeys.Create).disabled).toBe(false),
      );

      await navigateAway(router);

      expect(await screen.findByText('Files')).toBeTruthy();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('asks before leaving once the Name was edited', async () => {
      const { router } = renderPage(createSearch);
      await findLabelsInput();
      await user.type(getNameInput(), 'Classifier');

      await navigateAway(router);

      expect(
        screen.getByRole('dialog', { name: UnsavedChangesI18nKeys.Title }),
      ).toBeTruthy();
      expect(router.state.location.pathname).toBe(ROUTES.AppsEditor);
    });

    it('lands on the chosen route without a request when changes are discarded', async () => {
      const { router } = renderPage(createSearch);
      await user.type(await findLabelsInput(), 'spam');
      await navigateAway(router);

      await user.click(
        screen.getByRole('button', {
          name: UnsavedChangesI18nKeys.ConfirmLabel,
        }),
      );

      expect(await screen.findByText('Files')).toBeTruthy();
      expect(createApplication).not.toHaveBeenCalled();
      expect(updateApplication).not.toHaveBeenCalled();
    });

    it('keeps the edited values when Keep editing is chosen', async () => {
      const { router } = renderPage(createSearch);
      await findLabelsInput();
      await user.type(getNameInput(), 'Classifier');
      await navigateAway(router);

      await user.click(
        screen.getByRole('button', {
          name: UnsavedChangesI18nKeys.CancelLabel,
        }),
      );

      expect(router.state.location.pathname).toBe(ROUTES.AppsEditor);
      expect((getNameInput() as HTMLInputElement).value).toBe('Classifier');
    });

    it('treats a reverted edit as clean', async () => {
      const { router } = renderPage(createSearch);
      await findLabelsInput();
      await user.type(getNameInput(), 'X');
      await user.clear(getNameInput());

      await navigateAway(router);

      expect(await screen.findByText('Files')).toBeTruthy();
    });

    it('exits after a successful create without the dialog', async () => {
      renderPage(createSearch);
      await user.type(getNameInput(), 'Classifier');
      await user.type(await findLabelsInput(), 'spam,ham');

      await createThroughPanel(user);

      expect(await screen.findByText('Catalog')).toBeTruthy();
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});
