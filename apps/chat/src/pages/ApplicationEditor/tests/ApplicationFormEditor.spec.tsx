import type { DeploymentCreationFormValues } from '@epam/ai-dial-builder-form';
import {
  CatalogCreationType,
  type ApplicationValuesDependenciesRequestDto,
  type DeploymentItemDto,
} from '@epam/ai-dial-chat-api-client';
import {
  isResourceCreateAdapter,
  ResourceSaveError,
  type ResourceSaveAdapter,
} from '@epam/ai-dial-chat-hooks/catalog';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useImperativeHandle, useSyncExternalStore } from 'react';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  CatalogI18nKeys,
  CustomAppI18nKeys,
  EditorI18nKeys,
  TextRefinementI18nKeys,
  UnsavedChangesI18nKeys,
} from '../../../constants/translation-keys';
import { useNotification } from '../../../context/NotificationContext';
import {
  resetCatalogCreationState,
  setCatalogCreationState,
} from '../../../context/tests/catalog-creation-state';
import { createNotificationContextValue } from '../../../context/tests/notification-context-mock';
import { renderWithLeaveGuard } from '../../../hooks/unsaved-changes/tests/render-with-leave-guard';
import type {
  ApplicationEditorFormDefinition,
  ApplicationPreviewProps,
  ApplicationSetupProps,
} from '../../../models/application-editor';
import type { CatalogCreationCheck } from '../../../models/catalog-creation';
import { ApplicationCreateStrategy } from '../../../types/application-editor';
import { NotifiableEntity } from '../../../types/entity-notification';
import { ROUTES } from '../../../types/routes';
import { defineApplicationEditor } from '../../../utils/application-editor';
import { resolveCatalogIconUrl } from '../../../utils/icon-path';
import ApplicationFormEditor from '../ApplicationFormEditor';

interface FakeSetup {
  endpoint: string;
  model: string;
}

const {
  mockCreate,
  mockUpdate,
  mockLoadSetup,
  mockSetupSave,
  mockStartPreview,
  mockPreviewMount,
  mockSavePanelProps,
  mockShowNotification,
  mockRefetchDeployments,
  mockNotifyOperationSuccess,
  mockGenerateDescription,
  mockGenerateIcon,
  mockRefineText,
  refinementConfig,
} = vi.hoisted(() => ({
  mockCreate: vi.fn(),
  mockUpdate: vi.fn(),
  mockLoadSetup: vi.fn(),
  mockSetupSave: vi.fn(),
  mockStartPreview: vi.fn(),
  mockPreviewMount: vi.fn(),
  mockSavePanelProps: vi.fn(),
  mockShowNotification: vi.fn(),
  mockRefetchDeployments: vi.fn(),
  mockNotifyOperationSuccess: vi.fn(),
  mockGenerateDescription: vi.fn(),
  mockGenerateIcon: vi.fn(),
  mockRefineText: vi.fn(),
  refinementConfig: { available: false, iconAvailable: false },
}));

/* The deployments list as a store, so an update re-renders the editor the way the real context does. */
let deploymentItems: DeploymentItemDto[] = [];
const deploymentListeners = new Set<() => void>();
const subscribeToDeployments = (listener: () => void) => {
  deploymentListeners.add(listener);
  return () => {
    deploymentListeners.delete(listener);
  };
};
const setDeploymentItems = (items: DeploymentItemDto[]) => {
  deploymentItems = items;
  deploymentListeners.forEach((listener) => listener());
};
const NO_SCHEMAS: never[] = [];
const useMockDeployments = () => ({
  items: useSyncExternalStore(subscribeToDeployments, () => deploymentItems),
  refetchDeployments: mockRefetchDeployments,
  isLoading: false,
  schemas: NO_SCHEMAS,
});

vi.mock('../../../context/AppConfigContext', async () => {
  const { useCatalogCreationState } =
    await import('../../../context/tests/catalog-creation-state');
  return {
    useAppConfig: () => ({
      status: 'ready',
      config: {
        additionalContentLocales: [],
        aiTextRefinementAvailable: refinementConfig.available,
        iconGenerationAvailable: refinementConfig.iconAvailable,
      },
      ...useCatalogCreationState(),
    }),
  };
});
vi.mock('../../../server-api/metadata-generation.api', () => ({
  generateDescription: mockGenerateDescription,
  generateIcon: mockGenerateIcon,
}));
vi.mock('../../../server-api/text-refinement.api', () => ({
  refineText: mockRefineText,
}));
vi.mock('../../../context/NotificationContext');
const mockUnitRights = {
  canEdit: vi.fn((_url: string, _type: string) => false),
  isEnabled: false,
  refresh: vi.fn(),
};
vi.mock('../../../hooks/useCanEditUnitEntity', () => ({
  useCanEditUnitEntity: () => mockUnitRights,
}));
vi.mock('../../../context/auth/UserContext', () => ({
  useUser: () => ({ user: { bucket: 'b' } }),
}));
vi.mock('../../../context/DeploymentsContext', () => ({
  useDeployments: () => useMockDeployments(),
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
    default: (props: { isOpen: boolean }) => {
      mockSavePanelProps(props);
      return props.isOpen ? (
        <div role="dialog" aria-label="Save panel" />
      ) : null;
    },
  }),
);

/* Two required fields, plus buttons that play what a real Setup does in one handler. */
const FakeSetupForm = ({
  value,
  errors,
  onChange,
  onFieldBlur,
  onPreviewReset,
  ref,
}: ApplicationSetupProps<FakeSetup>) => {
  useImperativeHandle(
    ref,
    () => ({ save: mockSetupSave, startPreview: mockStartPreview }),
    [],
  );
  return (
    <div>
      <label>
        fake-endpoint
        <input
          value={value.endpoint}
          onChange={(event) => onChange({ endpoint: event.target.value })}
          onBlur={() => onFieldBlur('endpoint')}
        />
      </label>
      {errors.endpoint && <span>{errors.endpoint}</span>}
      <label>
        fake-model
        <input
          value={value.model}
          onChange={(event) => onChange({ model: event.target.value })}
          onBlur={() => onFieldBlur('model')}
        />
      </label>
      {errors.model && <span>{errors.model}</span>}
      <button
        type="button"
        onClick={() => {
          onChange({ endpoint: '' });
          onFieldBlur('endpoint');
        }}
      >
        clear-endpoint
      </button>
      <button type="button" onClick={onPreviewReset}>
        reset-preview
      </button>
    </div>
  );
};

const FakePreview = ({ onExit }: ApplicationPreviewProps) => {
  useEffect(() => {
    mockPreviewMount();
  }, []);
  return (
    <button type="button" onClick={onExit}>
      back-to-editor
    </button>
  );
};

const DEFAULT_METADATA: DeploymentCreationFormValues = {
  name: '',
  description: '',
  iconUrl: '',
  version: '',
  topics: [],
  otherLocales: [],
};
const VALID_SETUP: FakeSetup = { endpoint: 'https://x.test', model: 'm' };
const DEPENDENCY_VALUES = {
  schemaId: 'schema-1',
} as unknown as ApplicationValuesDependenciesRequestDto;
const SAVE_PANEL = {
  getTypeLabel: () => 'Fake type',
  getDependencyValues: () => DEPENDENCY_VALUES,
};
const PREVIEW_OVERRIDES = {
  Preview: FakePreview,
  messageKeys: {
    createTitle: CustomAppI18nKeys.CreateTitle,
    editTitle: CustomAppI18nKeys.EditTitle,
    createFailed: CustomAppI18nKeys.ErrorCreateFailed,
    saveFailed: CustomAppI18nKeys.ErrorSaveFailed,
    loadFailed: CustomAppI18nKeys.ErrorLoadFailed,
    savingOverlay: CustomAppI18nKeys.SavingOverlayLabel,
    loadingOverlay: CustomAppI18nKeys.LoadingOverlayLabel,
    preview: BasicI18nKeys.Preview,
  },
};

const buildDefinition = (
  overrides: Partial<ApplicationEditorFormDefinition<FakeSetup>> = {},
) =>
  defineApplicationEditor<FakeSetup>({
    kind: 'fake-kind' as ApplicationEditorFormDefinition<FakeSetup>['kind'],
    creationType: CatalogCreationType.CustomApp,
    notifiableEntity: NotifiableEntity.CustomApp,
    createStrategy: ApplicationCreateStrategy.AllAtOnce,
    idQueryParam: 'id',
    messageKeys: {
      createTitle: CustomAppI18nKeys.CreateTitle,
      editTitle: CustomAppI18nKeys.EditTitle,
      createFailed: CustomAppI18nKeys.ErrorCreateFailed,
      saveFailed: CustomAppI18nKeys.ErrorSaveFailed,
      loadFailed: CustomAppI18nKeys.ErrorLoadFailed,
      savingOverlay: CustomAppI18nKeys.SavingOverlayLabel,
      loadingOverlay: CustomAppI18nKeys.LoadingOverlayLabel,
    },
    metadataValidation: {},
    defaultMetadata: DEFAULT_METADATA,
    defaultSetup: { endpoint: '', model: '' },
    validateSetup: (setup) => ({
      ...(setup.endpoint ? {} : { endpoint: 'fake.endpointRequired' }),
      ...(setup.model ? {} : { model: 'fake.modelRequired' }),
    }),
    Setup: FakeSetupForm,
    create: mockCreate,
    update: mockUpdate,
    ...overrides,
  });

const CREATION_CHECK: CatalogCreationCheck = {
  type: CatalogCreationType.CustomApp,
};
const APP_ID = 'applications/b/Design/my-app__1.0.0';
const ICON_URL = 'files/b/icons/app.png';
const DEPLOYMENT = {
  id: APP_ID,
  displayName: 'My app',
  displayVersion: '1.0.0',
  iconUrl: ICON_URL,
  isMy: true,
} as unknown as DeploymentItemDto;
const TRACE_ID = '4bf92f3577b34da6a3ce929d0e0e4736';
const EDIT_SEARCH = `?id=${encodeURIComponent(APP_ID)}`;

const renderEditor = (
  definition: ApplicationEditorFormDefinition<object>,
  search = '',
) =>
  renderWithLeaveGuard(
    <Routes>
      <Route
        path="/editor"
        element={
          <ApplicationFormEditor
            definition={definition}
            creationCheck={CREATION_CHECK}
          />
        }
      />
      <Route path={ROUTES.Catalog} element={<div>Catalog</div>} />
    </Routes>,
    [`/editor${search}`],
  );

/* The layout renders its actions in the header and again in the mobile bar; take the header copy. */
const getAction = (name: string) =>
  screen.getAllByRole<HTMLButtonElement>('button', { name })[0];
/* Required labels carry an sr-only "(required)" suffix, hence the loose match. */
const getNameInput = () =>
  screen.getByLabelText(EditorI18nKeys.NameLabel, { exact: false });
const getEndpointInput = () =>
  screen.getByLabelText<HTMLInputElement>('fake-endpoint');
const getTitle = (name: string) =>
  screen.getByRole('heading', { level: 1, name });
/* The editor layout has its own saving status; the page's busy region is rendered after it. */
const getBusyRegion = () => screen.getAllByRole('status').at(-1);
const isEditorInert = () =>
  // eslint-disable-next-line testing-library/no-node-access -- `inert` has no Testing Library query
  getTitle(CustomAppI18nKeys.EditTitle).closest('[inert]') != null;

const deferred = <T,>() => {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('ApplicationFormEditor', () => {
  const user = userEvent.setup({ delay: null });

  /*
   * Fills a field the case only needs filled. One paste commits the value in a
   * single input event: typing it key by key re-renders the whole editor once
   * per character, which under a loaded parallel run pushed these cases past
   * the 5 s test timeout. Cases that test typing itself still type.
   */
  const fillField = async (field: HTMLElement, value: string) => {
    await user.click(field);
    await user.paste(value);
  };

  const fillValidForm = async () => {
    await fillField(getNameInput(), 'Fake app');
    await fillField(getEndpointInput(), VALID_SETUP.endpoint);
    await fillField(screen.getByLabelText('fake-model'), VALID_SETUP.model);
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockUnitRights.isEnabled = false;
    mockUnitRights.canEdit.mockReturnValue(false);
    resetCatalogCreationState();
    refinementConfig.available = false;
    refinementConfig.iconAvailable = false;
    setDeploymentItems([]);
    vi.mocked(useNotification).mockReturnValue(
      createNotificationContextValue(mockShowNotification),
    );
    mockCreate.mockResolvedValue({ id: 'new-id' });
    mockUpdate.mockResolvedValue(undefined);
    mockSetupSave.mockResolvedValue(undefined);
    mockStartPreview.mockResolvedValue(undefined);
    mockRefetchDeployments.mockResolvedValue(undefined);
  });

  it('clears only the error of the Setup field the user edits after a failed submit', async () => {
    renderEditor(buildDefinition());
    await user.type(getNameInput(), 'Fake app');
    await user.click(getAction(ButtonsI18nKeys.Create));

    expect(screen.getByText('fake.endpointRequired')).toBeTruthy();
    expect(screen.getByText('fake.modelRequired')).toBeTruthy();

    await user.type(getEndpointInput(), 'h');

    expect(screen.queryByText('fake.endpointRequired')).toBeNull();
    expect(screen.getByText('fake.modelRequired')).toBeTruthy();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('validates the value a Setup changed in the same handler as its field blur', async () => {
    renderEditor(buildDefinition({ defaultSetup: VALID_SETUP }));

    await user.click(screen.getByRole('button', { name: 'clear-endpoint' }));

    expect(screen.getByText('fake.endpointRequired')).toBeTruthy();
  });

  it('loads the setup once per edited id, even after the deployments list updates', async () => {
    mockLoadSetup.mockResolvedValue({
      endpoint: 'https://loaded.test',
      model: 'm',
    });
    renderEditor(buildDefinition({ loadSetup: mockLoadSetup }), EDIT_SEARCH);

    await waitFor(() =>
      expect(getEndpointInput().value).toBe('https://loaded.test'),
    );
    await user.type(getEndpointInput(), '/v2');
    act(() => setDeploymentItems([DEPLOYMENT]));

    await waitFor(() =>
      expect((getNameInput() as HTMLInputElement).value).toBe('My app'),
    );
    expect(mockLoadSetup).toHaveBeenCalledOnce();
    expect(mockLoadSetup).toHaveBeenCalledWith(APP_ID, undefined);
    expect(getEndpointInput().value).toBe('https://loaded.test/v2');
  });

  it('announces a save from its status region while the editor is inert', async () => {
    const update = deferred<void>();
    mockUpdate.mockReturnValue(update.promise);
    setDeploymentItems([DEPLOYMENT]);
    renderEditor(buildDefinition({ defaultSetup: VALID_SETUP }), EDIT_SEARCH);
    const region = getBusyRegion();
    expect(region?.textContent).toBe('');

    await user.click(getAction(ButtonsI18nKeys.Save));

    expect(getBusyRegion()).toBe(region);
    expect(region?.textContent).toBe(CustomAppI18nKeys.SavingOverlayLabel);
    expect(isEditorInert()).toBe(true);

    await act(async () => update.resolve());
    await screen.findByText('Catalog');
  });

  describe('while the edited application loads', () => {
    /* The kit shimmer marks each loading region `aria-busy`; it has no role or text of its own. */
    const getSkeletonRegions = () =>
      // eslint-disable-next-line testing-library/no-node-access -- see above
      document.querySelectorAll('[aria-busy="true"]');

    beforeEach(() => {
      vi.useFakeTimers();
    });

    /* Restored here rather than in a `finally`: a test that times out never reaches its own cleanup. */
    afterEach(() => {
      vi.useRealTimers();
    });

    it('draws skeletons in the form slots and keeps the header, Back and Cancel usable', async () => {
      const load = deferred<FakeSetup>();
      mockLoadSetup.mockReturnValue(load.promise);
      setDeploymentItems([DEPLOYMENT]);
      const { router } = renderEditor(
        buildDefinition({ loadSetup: mockLoadSetup }),
        EDIT_SEARCH,
      );

      expect(getTitle(CustomAppI18nKeys.EditTitle)).toBeTruthy();
      expect(isEditorInert()).toBe(false);
      expect(getSkeletonRegions()).toHaveLength(2);
      expect(screen.queryByLabelText('fake-endpoint')).toBeNull();
      expect(getAction(ButtonsI18nKeys.Save).disabled).toBe(true);
      /* No overlay spinner: the skeleton is the only loading indicator. */
      expect(
        screen.queryByRole('img', {
          name: CustomAppI18nKeys.LoadingOverlayLabel,
        }),
      ).toBeNull();

      /* `fireEvent`, not `userEvent`: its async wrapper never settles under Vitest fake timers. */
      fireEvent.click(getAction(ButtonsI18nKeys.Cancel));
      await act(async () => undefined);
      expect(router.state.location.pathname).toBe(ROUTES.Catalog);
    });

    it('announces the load after the delay and shows the form once the skeleton is done', async () => {
      const load = deferred<FakeSetup>();
      mockLoadSetup.mockReturnValue(load.promise);
      setDeploymentItems([DEPLOYMENT]);
      renderEditor(buildDefinition({ loadSetup: mockLoadSetup }), EDIT_SEARCH);
      const regions = screen.getAllByRole('status');
      expect(
        screen.queryByText(CustomAppI18nKeys.LoadingOverlayLabel),
      ).toBeNull();

      act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
      expect(regions).toContain(
        screen.getByText(CustomAppI18nKeys.LoadingOverlayLabel),
      );

      await act(async () => load.resolve(VALID_SETUP));
      expect(screen.queryByLabelText('fake-endpoint')).toBeNull();

      act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));
      expect(getEndpointInput().value).toBe(VALID_SETUP.endpoint);
      expect(
        screen.queryByText(CustomAppI18nKeys.LoadingOverlayLabel),
      ).toBeNull();
      expect(getAction(ButtonsI18nKeys.Save).disabled).toBe(false);
    });

    it('keeps Save and Preview disabled until the Setup replaces the drawn skeleton', async () => {
      const load = deferred<FakeSetup>();
      mockLoadSetup.mockReturnValue(load.promise);
      setDeploymentItems([DEPLOYMENT]);
      renderEditor(
        buildDefinition({ ...PREVIEW_OVERRIDES, loadSetup: mockLoadSetup }),
        EDIT_SEARCH,
      );
      expect(getAction(BasicI18nKeys.Preview).disabled).toBe(true);

      act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
      await act(async () => load.resolve(VALID_SETUP));

      /* Loaded, but the drawn skeleton holds its minimum time and the Setup is not mounted yet. */
      expect(screen.queryByLabelText('fake-endpoint')).toBeNull();
      expect(getAction(ButtonsI18nKeys.Save).disabled).toBe(true);
      expect(getAction(BasicI18nKeys.Preview).disabled).toBe(true);

      act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));

      expect(getEndpointInput().value).toBe(VALID_SETUP.endpoint);
      expect(getAction(ButtonsI18nKeys.Save).disabled).toBe(false);
      expect(getAction(BasicI18nKeys.Preview).disabled).toBe(false);
    });
  });

  it('falls back to the save-failed message with the trace id when an update fails without an API message', async () => {
    mockUpdate.mockRejectedValue(
      Object.assign(new Error(''), {
        response: new Response(
          JSON.stringify({
            statusCode: 500,
            traceparent: `00-${TRACE_ID}-00f067aa0ba902b7-01`,
          }),
          { status: 500, headers: { 'Content-Type': 'application/json' } },
        ),
      }),
    );
    setDeploymentItems([DEPLOYMENT]);
    renderEditor(buildDefinition({ defaultSetup: VALID_SETUP }), EDIT_SEARCH);

    await user.click(getAction(ButtonsI18nKeys.Save));

    await waitFor(() =>
      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          message: CustomAppI18nKeys.ErrorSaveFailed,
          requestId: TRACE_ID,
        }),
      ),
    );
    expect(mockUpdate).toHaveBeenCalledOnce();
    expect(screen.queryByText('Catalog')).toBeNull();
    expect(getTitle(CustomAppI18nKeys.EditTitle)).toBeTruthy();
  });

  it('stays in create mode when a metadata-first create resolves without an id', async () => {
    mockCreate.mockResolvedValue({});
    const { router } = renderEditor(
      buildDefinition({
        createStrategy: ApplicationCreateStrategy.MetadataFirst,
      }),
    );
    await fillValidForm();

    await user.click(getAction(ButtonsI18nKeys.Create));

    await waitFor(() =>
      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          message: CustomAppI18nKeys.ErrorCreateFailed,
        }),
      ),
    );
    expect(mockNotifyOperationSuccess).not.toHaveBeenCalled();
    expect(router.state.location.search).toBe('');
    expect(getTitle(CustomAppI18nKeys.CreateTitle)).toBeTruthy();
    expect(getAction(ButtonsI18nKeys.Create)).toBeTruthy();
  });

  it('leaves without asking after a metadata-first create and opens the Save panel on the next Save', async () => {
    const definition = buildDefinition({
      createStrategy: ApplicationCreateStrategy.MetadataFirst,
      savePanel: SAVE_PANEL,
    });
    const createApp = async () => {
      await fillValidForm();
      await user.click(getAction(ButtonsI18nKeys.Create));
      await waitFor(() => getTitle(CustomAppI18nKeys.EditTitle));
    };

    const { unmount, router } = renderEditor(definition);
    await createApp();
    expect(router.state.location.search).toBe('?id=new-id');

    await user.click(getAction(ButtonsI18nKeys.Cancel));

    expect(await screen.findByText('Catalog')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    unmount();

    renderEditor(definition);
    await createApp();
    expect(screen.queryByRole('dialog', { name: 'Save panel' })).toBeNull();

    await user.click(getAction(ButtonsI18nKeys.Save));

    expect(
      await screen.findByRole('dialog', { name: 'Save panel' }),
    ).toBeTruthy();
    /* One create per render; the Save after it goes through the panel. */
    expect(mockCreate).toHaveBeenCalledTimes(2);
  });

  it('opens no Save panel when the creation permission is lost after the form opened', async () => {
    renderEditor(buildDefinition({ savePanel: SAVE_PANEL }));
    await fillValidForm();
    act(() =>
      setCatalogCreationState({
        allowedTypes: Object.values(CatalogCreationType).filter(
          (type) => type !== CatalogCreationType.CustomApp,
        ),
        restrictedSchemaIds: [],
      }),
    );

    await user.click(getAction(ButtonsI18nKeys.Create));

    expect(mockShowNotification).toHaveBeenCalledWith(
      expect.objectContaining({ message: CatalogI18nKeys.CreationDenied }),
    );
    expect(screen.queryByRole('dialog', { name: 'Save panel' })).toBeNull();
    expect(mockSavePanelProps).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('creates nothing from an open Save panel once the creation permission is lost', async () => {
    renderEditor(buildDefinition({ savePanel: SAVE_PANEL }));
    await fillValidForm();
    await user.click(getAction(ButtonsI18nKeys.Create));
    await screen.findByRole('dialog', { name: 'Save panel' });

    act(() =>
      setCatalogCreationState({
        allowedTypes: Object.values(CatalogCreationType).filter(
          (type) => type !== CatalogCreationType.CustomApp,
        ),
        restrictedSchemaIds: [],
      }),
    );

    /* The panel is mocked; its Save runs the adapter's create and shows a ResourceSaveError inline. */
    const { adapter } = mockSavePanelProps.mock.lastCall?.[0] as {
      adapter: ResourceSaveAdapter;
    };
    if (!isResourceCreateAdapter(adapter)) {
      throw new Error('expected a create adapter');
    }
    const created = adapter.createIn([]);
    await expect(created).rejects.toBeInstanceOf(ResourceSaveError);
    await expect(created).rejects.toThrow(CatalogI18nKeys.CreationDenied);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('sends nothing when the confirmation popup is cancelled', async () => {
    renderEditor(
      buildDefinition({
        savePanel: SAVE_PANEL,
        needsConfirmation: () => true,
        confirmation: {
          titleKey: CustomAppI18nKeys.SaveConfirmTitle,
          descriptionKey: CustomAppI18nKeys.SaveConfirmDescription,
          confirmKey: ButtonsI18nKeys.Save,
        },
      }),
    );
    await fillValidForm();

    await user.click(getAction(ButtonsI18nKeys.Create));
    const popup = await screen.findByRole('dialog', {
      name: CustomAppI18nKeys.SaveConfirmTitle,
    });
    await user.click(
      within(popup).getByRole('button', { name: ButtonsI18nKeys.Cancel }),
    );

    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', {
          name: CustomAppI18nKeys.SaveConfirmTitle,
        }),
      ).toBeNull(),
    );
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockSavePanelProps).not.toHaveBeenCalled();
  });

  it('remounts the Preview when the Setup asks for a preview reset', async () => {
    renderEditor(buildDefinition(PREVIEW_OVERRIDES), EDIT_SEARCH);
    expect(mockPreviewMount).toHaveBeenCalledOnce();

    await user.click(screen.getByRole('button', { name: 'reset-preview' }));

    expect(mockPreviewMount).toHaveBeenCalledTimes(2);
  });

  it('keeps the editor and re-enables Save when starting the preview fails', async () => {
    const start = deferred<void>();
    mockStartPreview.mockReturnValue(start.promise);
    setDeploymentItems([DEPLOYMENT]);
    renderEditor(
      buildDefinition({ ...PREVIEW_OVERRIDES, defaultSetup: VALID_SETUP }),
      EDIT_SEARCH,
    );
    const region = getBusyRegion();

    await user.click(getAction(BasicI18nKeys.Preview));

    expect(mockStartPreview).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'My app' }),
    );
    expect(region?.textContent).toBe(CustomAppI18nKeys.SavingOverlayLabel);

    await act(async () => start.reject(new Error('preview failed')));

    expect(region?.textContent).toBe('');
    expect(getTitle(CustomAppI18nKeys.EditTitle)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'back-to-editor' })).toBeNull();
    expect(getAction(ButtonsI18nKeys.Save).disabled).toBe(false);
  });

  it('passes the derived folder, icon, version and dependency values to the Save panel', async () => {
    setDeploymentItems([DEPLOYMENT]);
    renderEditor(
      buildDefinition({ savePanel: SAVE_PANEL, defaultSetup: VALID_SETUP }),
      EDIT_SEARCH,
    );

    await user.click(getAction(ButtonsI18nKeys.Save));

    await screen.findByRole('dialog', { name: 'Save panel' });
    expect(mockSavePanelProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        isOpen: true,
        resourceId: APP_ID,
        currentFolderPath: ['Design'],
        iconUrl: resolveCatalogIconUrl(ICON_URL),
        hasUploadedIcon: true,
        dependencyValues: DEPENDENCY_VALUES,
        currentVersion: '1.0.0',
      }),
    );
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  describe('Description generation', () => {
    const getDescription = () =>
      screen.getByRole<HTMLTextAreaElement>('textbox', {
        name: new RegExp(EditorI18nKeys.DescriptionLabel),
      });
    const generateButton = () =>
      screen.queryByRole<HTMLButtonElement>('button', {
        name: TextRefinementI18nKeys.GenerateAction,
      });

    beforeEach(() => {
      refinementConfig.available = true;
      mockGenerateDescription.mockResolvedValue('Generated description');
      mockRefineText.mockResolvedValue('Refined description');
    });

    it('generates into the empty Description of the create form from the typed name and tags without saving', async () => {
      renderEditor(buildDefinition());
      await user.type(getNameInput(), 'Travel Helper');

      await user.click(generateButton() as HTMLButtonElement);

      await waitFor(() =>
        expect(getDescription().value).toBe('Generated description'),
      );
      expect(mockGenerateDescription).toHaveBeenCalledWith(
        'application',
        'Travel Helper',
        [],
        'en',
        expect.any(AbortSignal),
      );
      expect(mockCreate).not.toHaveBeenCalled();
      expect(mockUpdate).not.toHaveBeenCalled();
      expect(mockRefineText).not.toHaveBeenCalled();
    });

    it('marks the form as changed so leaving asks first', async () => {
      const { router } = renderEditor(buildDefinition());
      await user.type(getNameInput(), 'Travel Helper');
      await user.click(generateButton() as HTMLButtonElement);
      await waitFor(() =>
        expect(getDescription().value).toBe('Generated description'),
      );

      await user.click(getAction(ButtonsI18nKeys.Cancel));

      expect(router.state.location.pathname).toBe('/editor');
      expect(screen.queryByText('Catalog')).toBeNull();
    });

    it('returns the empty field with Restore original', async () => {
      renderEditor(buildDefinition());
      await user.type(getNameInput(), 'Travel Helper');
      await user.click(generateButton() as HTMLButtonElement);
      await waitFor(() =>
        expect(getDescription().value).toBe('Generated description'),
      );

      await user.click(
        screen.getByRole('button', { name: TextRefinementI18nKeys.Undo }),
      );

      expect(getDescription().value).toBe('');
    });

    it('disables Generate while the Name is blank and enables it once a Name is typed', async () => {
      renderEditor(buildDefinition());

      expect(generateButton()?.disabled).toBe(true);
      await user.type(getNameInput(), 'A');
      expect(generateButton()?.disabled).toBe(false);
    });

    it('refines a filled Description with the application-description purpose even with a blank Name', async () => {
      renderEditor(buildDefinition());
      await user.type(getDescription(), 'My draft');

      const refine = screen.getByRole<HTMLButtonElement>('button', {
        name: TextRefinementI18nKeys.Action,
      });
      expect(refine.disabled).toBe(false);
      await user.click(refine);

      await waitFor(() =>
        expect(getDescription().value).toBe('Refined description'),
      );
      expect(mockRefineText).toHaveBeenCalledWith(
        'application-description',
        'My draft',
        expect.any(AbortSignal),
      );
      expect(mockGenerateDescription).not.toHaveBeenCalled();
    });

    it('offers no action when AI text refinement is unavailable', () => {
      refinementConfig.available = false;
      renderEditor(buildDefinition());

      expect(generateButton()).toBeNull();
      expect(
        screen.queryByRole('button', { name: TextRefinementI18nKeys.Action }),
      ).toBeNull();
    });

    it('mirrors correctly in a right-to-left page', async () => {
      document.documentElement.dir = 'rtl';
      try {
        renderEditor(buildDefinition());
        await user.type(getNameInput(), 'اسم');
        await user.click(generateButton() as HTMLButtonElement);

        await waitFor(() =>
          expect(getDescription().value).toBe('Generated description'),
        );
        expect(mockGenerateDescription).toHaveBeenCalledWith(
          'application',
          'اسم',
          [],
          'en',
          expect.any(AbortSignal),
        );
        expect(
          within(screen.getByRole('group', { name: /description/i })).getByRole(
            'status',
          ).textContent,
        ).toBe(TextRefinementI18nKeys.GenerateSuccess);
      } finally {
        document.documentElement.removeAttribute('dir');
      }
    });
  });

  describe('Icon generation', () => {
    const iconButton = () =>
      screen.queryByRole<HTMLButtonElement>('button', {
        name: EditorI18nKeys.GenerateIconButtonLabel,
      });
    const clickIcon = async () => user.click(iconButton() as HTMLButtonElement);

    beforeEach(() => {
      refinementConfig.available = true;
      refinementConfig.iconAvailable = true;
      mockGenerateIcon.mockResolvedValue(
        'files/b/uploads/generated-icons/x/icon.svg',
      );
      mockGenerateDescription.mockResolvedValue('Generated description');
    });

    it('offers the action on the create form and generates from the typed values', async () => {
      renderEditor(buildDefinition());
      await user.type(getNameInput(), 'Travel Helper');

      await clickIcon();

      expect(
        await screen.findByText(EditorI18nKeys.GenerateIconSuccess),
      ).toBeTruthy();
      expect(mockGenerateIcon).toHaveBeenCalledWith(
        'application',
        'Travel Helper',
        '',
        [],
        expect.any(AbortSignal),
      );
    });

    it('offers the action on the edit form', async () => {
      setDeploymentItems([DEPLOYMENT]);
      mockLoadSetup.mockResolvedValue(VALID_SETUP);
      renderEditor(buildDefinition({ loadSetup: mockLoadSetup }), EDIT_SEARCH);

      await waitFor(() =>
        expect((getNameInput() as HTMLInputElement).value).toBe('My app'),
      );

      expect(iconButton()?.disabled).toBe(false);
    });

    it('never offers the action while icon generation is unavailable, and the Description actions stay', async () => {
      refinementConfig.iconAvailable = false;
      renderEditor(buildDefinition());
      await user.type(getNameInput(), 'A');

      expect(iconButton()).toBeNull();
      expect(
        screen.getByRole('button', {
          name: TextRefinementI18nKeys.GenerateAction,
        }),
      ).toBeTruthy();
    });

    it('offers the action with only icon generation available, and no Description action', () => {
      refinementConfig.available = false;
      renderEditor(buildDefinition());

      expect(iconButton()).not.toBeNull();
      expect(
        screen.queryByRole('button', {
          name: TextRefinementI18nKeys.GenerateAction,
        }),
      ).toBeNull();
    });

    it('disables the action while the Name is blank', async () => {
      renderEditor(buildDefinition());

      expect(iconButton()?.disabled).toBe(true);
      await user.type(getNameInput(), 'A');
      expect(iconButton()?.disabled).toBe(false);
    });

    it('sends the current Description with the icon request', async () => {
      renderEditor(buildDefinition());
      await user.type(getNameInput(), 'Travel Helper');
      await user.type(
        screen.getByRole('textbox', {
          name: new RegExp(EditorI18nKeys.DescriptionLabel),
        }),
        'Helps with travel.',
      );

      await clickIcon();

      await waitFor(() => expect(mockGenerateIcon).toHaveBeenCalled());
      expect(mockGenerateIcon.mock.calls[0][2]).toBe('Helps with travel.');
    });

    it('marks the form as changed without sending a save request', async () => {
      const { router } = renderEditor(buildDefinition());
      await user.type(getNameInput(), 'Travel Helper');
      await clickIcon();
      await screen.findByText(EditorI18nKeys.GenerateIconSuccess);

      await user.click(getAction(ButtonsI18nKeys.Cancel));

      expect(router.state.location.pathname).toBe('/editor');
      expect(
        screen.getByRole('dialog', { name: UnsavedChangesI18nKeys.Title }),
      ).toBeTruthy();
      expect(mockCreate).not.toHaveBeenCalled();
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('saves nothing when the author leaves without saving', async () => {
      setDeploymentItems([DEPLOYMENT]);
      mockLoadSetup.mockResolvedValue(VALID_SETUP);
      renderEditor(buildDefinition({ loadSetup: mockLoadSetup }), EDIT_SEARCH);
      await waitFor(() =>
        expect((getNameInput() as HTMLInputElement).value).toBe('My app'),
      );
      await clickIcon();
      await screen.findByText(EditorI18nKeys.GenerateIconSuccess);
      /* The changed flag reaches the leave guard through an effect one render later; flush it before leaving. */
      await act(async () => undefined);

      await user.click(getAction(ButtonsI18nKeys.Cancel));
      await user.click(
        screen.getByRole('button', {
          name: UnsavedChangesI18nKeys.ConfirmLabel,
        }),
      );

      expect(await screen.findByText('Catalog')).toBeTruthy();
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('shows an inline error on failure and lets the author retry', async () => {
      mockGenerateIcon.mockRejectedValueOnce(new Error('unavailable'));
      renderEditor(buildDefinition());
      await user.type(getNameInput(), 'Travel Helper');

      await clickIcon();

      const error = await screen.findByText(EditorI18nKeys.GenerateIconError);
      expect(iconButton()?.getAttribute('aria-describedby')).toBe(error.id);
      expect(iconButton()?.disabled).toBe(false);

      await clickIcon();

      await screen.findByText(EditorI18nKeys.GenerateIconSuccess);
      expect(screen.queryByText(EditorI18nKeys.GenerateIconError)).toBeNull();
    });

    it('keeps Generate with AI working after an icon failure', async () => {
      mockGenerateIcon.mockRejectedValue(new Error('unavailable'));
      renderEditor(buildDefinition());
      await user.type(getNameInput(), 'Travel Helper');
      await clickIcon();
      await screen.findByText(EditorI18nKeys.GenerateIconError);

      await user.click(
        screen.getByRole('button', {
          name: TextRefinementI18nKeys.GenerateAction,
        }),
      );

      await waitFor(() =>
        expect(
          screen.getByRole<HTMLTextAreaElement>('textbox', {
            name: new RegExp(EditorI18nKeys.DescriptionLabel),
          }).value,
        ).toBe('Generated description'),
      );
    });

    it('generates an icon while a Description generation is pending, and the reverse', async () => {
      const description = deferred<string>();
      mockGenerateDescription.mockReturnValue(description.promise);
      renderEditor(buildDefinition());
      await user.type(getNameInput(), 'Travel Helper');

      await user.click(
        screen.getByRole('button', {
          name: TextRefinementI18nKeys.GenerateAction,
        }),
      );
      expect(
        screen.getByRole('button', { name: TextRefinementI18nKeys.Generating }),
      ).toBeTruthy();

      await clickIcon();

      await screen.findByText(EditorI18nKeys.GenerateIconSuccess);
      expect(
        screen.getByRole('button', { name: TextRefinementI18nKeys.Generating }),
      ).toBeTruthy();
      await act(async () => description.resolve('Late description'));
    });

    it('shows Generating icon and a disabled action while pending, with Description generation still usable', async () => {
      const icon = deferred<string>();
      mockGenerateIcon.mockReturnValue(icon.promise);
      renderEditor(buildDefinition());
      await user.type(getNameInput(), 'Travel Helper');

      await clickIcon();

      expect(
        screen.getByRole<HTMLButtonElement>('button', {
          name: EditorI18nKeys.GenerateIconPending,
        }).disabled,
      ).toBe(true);
      await user.click(
        screen.getByRole('button', {
          name: TextRefinementI18nKeys.GenerateAction,
        }),
      );
      await waitFor(() =>
        expect(
          screen.getByRole<HTMLTextAreaElement>('textbox', {
            name: new RegExp(EditorI18nKeys.DescriptionLabel),
          }).value,
        ).toBe('Generated description'),
      );
      await act(async () => icon.resolve('files/b/icon.svg'));
    });

    it('wraps the action beside the avatar with logical spacing in a right-to-left page', async () => {
      document.documentElement.dir = 'rtl';
      try {
        renderEditor(buildDefinition());
        await user.type(getNameInput(), 'اسم');

        // eslint-disable-next-line testing-library/no-node-access -- layout classes have no role
        const row = iconButton()?.parentElement;
        expect(row?.className).toContain('flex-wrap');
        expect(row?.outerHTML).not.toMatch(/\b(?:ml|mr|pl|pr)-\d/);
        await clickIcon();
        await screen.findByText(EditorI18nKeys.GenerateIconSuccess);
      } finally {
        document.documentElement.removeAttribute('dir');
      }
    });
  });

  describe('a public application inside an org unit', () => {
    const PUBLIC_ID = 'applications/public/Delivery/Teams/my-app__1.0.0';
    const PUBLIC_SEARCH = `?id=${encodeURIComponent(PUBLIC_ID)}`;
    const PUBLIC_DEPLOYMENT = {
      id: PUBLIC_ID,
      displayName: 'My app',
      displayVersion: '1.0.0',
      isMy: false,
    } as unknown as DeploymentItemDto;
    const getVersionInput = () =>
      screen.getByLabelText<HTMLInputElement>(EditorI18nKeys.VersionLabel, {
        exact: false,
      });

    const openEditor = async (
      overrides: Partial<ApplicationEditorFormDefinition<FakeSetup>> = {},
    ) => {
      mockLoadSetup.mockResolvedValue(VALID_SETUP);
      setDeploymentItems([PUBLIC_DEPLOYMENT]);
      renderEditor(
        buildDefinition({
          loadSetup: mockLoadSetup,
          savePanel: SAVE_PANEL,
          ...overrides,
        }),
        PUBLIC_SEARCH,
      );
      await waitFor(() =>
        expect((getNameInput() as HTMLInputElement).value).toBe('My app'),
      );
      await waitFor(() => expect(isEditorInert()).toBe(false));
    };
    const allowEdit = () => {
      mockUnitRights.isEnabled = true;
      mockUnitRights.canEdit.mockReturnValue(true);
    };

    describe('with the edit feature on and the write right', () => {
      beforeEach(allowEdit);

      it('overwrites the application at its public id through the in-place update and opens no panel', async () => {
        await openEditor();

        await user.click(getAction(ButtonsI18nKeys.Save));

        await waitFor(() => expect(mockUpdate).toHaveBeenCalledOnce());
        expect(mockUpdate.mock.calls[0][0]).toBe(PUBLIC_ID);
        expect(mockUpdate.mock.calls[0][1]).toMatchObject({
          name: 'My app',
          version: '1.0.0',
        });
        expect(screen.queryByRole('dialog', { name: 'Save panel' })).toBeNull();
        expect(mockSavePanelProps).not.toHaveBeenCalled();
      });

      it('reports an edit and returns to the catalog', async () => {
        await openEditor();

        await user.click(getAction(ButtonsI18nKeys.Save));

        await screen.findByText('Catalog');
        expect(mockNotifyOperationSuccess).toHaveBeenCalledWith(
          NotifiableEntity.CustomApp,
          'edited',
          expect.objectContaining({ name: 'My app' }),
        );
        expect(mockRefetchDeployments).toHaveBeenCalled();
      });

      it('renders the Name and Version read-only with Save enabled', async () => {
        await openEditor();

        expect((getNameInput() as HTMLInputElement).disabled).toBe(true);
        expect(getVersionInput().readOnly).toBe(true);
        expect(getAction(ButtonsI18nKeys.Save).disabled).toBe(false);
      });

      it('asks the rights for the application id as an agent and refreshes them when the editor opens', async () => {
        await openEditor();

        expect(mockUnitRights.canEdit).toHaveBeenCalledWith(
          PUBLIC_ID,
          CatalogEntityType.Agent,
        );
        expect(mockUnitRights.refresh).toHaveBeenCalled();
      });

      it.each([403, 409, 500])(
        'shows the existing save error, nothing on the read-only Name, and stays when Core answers %s',
        async (status) => {
          mockUpdate.mockRejectedValue(
            Object.assign(new Error(''), {
              response: new Response(JSON.stringify({ statusCode: status }), {
                status,
                headers: { 'Content-Type': 'application/json' },
              }),
            }),
          );
          await openEditor();

          await user.click(getAction(ButtonsI18nKeys.Save));

          await waitFor(() =>
            expect(mockShowNotification).toHaveBeenCalledWith(
              expect.objectContaining({
                message: CustomAppI18nKeys.ErrorSaveFailed,
              }),
            ),
          );
          expect(screen.queryByText('Catalog')).toBeNull();
          expect((getNameInput() as HTMLInputElement).disabled).toBe(true);
          expect(
            screen.queryByText(/errorNameConflict|nameTaken|already/i),
          ).toBeNull();
        },
      );

      it('offers Save for an application with an embedded editor and runs the same in-place save, with the Name and Version read-only', async () => {
        await openEditor({ isSetupEmbedded: () => true });

        expect(getAction(ButtonsI18nKeys.Save).disabled).toBe(false);
        expect((getNameInput() as HTMLInputElement).disabled).toBe(true);
        expect(getVersionInput().readOnly).toBe(true);
        await user.click(getAction(ButtonsI18nKeys.Save));

        await waitFor(() => expect(mockUpdate).toHaveBeenCalledOnce());
        expect(mockUpdate.mock.calls[0][0]).toBe(PUBLIC_ID);
        expect(mockSavePanelProps).not.toHaveBeenCalled();
      });
    });

    it('offers no Save for an application with an embedded editor when the feature is on but there is no write right', async () => {
      mockUnitRights.isEnabled = true;
      mockUnitRights.canEdit.mockReturnValue(false);
      await openEditor({ isSetupEmbedded: () => true });

      expect(getAction(ButtonsI18nKeys.Save).disabled).toBe(true);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('keeps today’s behaviour for an application with an embedded editor while the feature is off', async () => {
      await openEditor({ isSetupEmbedded: () => true });

      expect(getAction(ButtonsI18nKeys.Save).disabled).toBe(false);
      expect((getNameInput() as HTMLInputElement).disabled).toBe(false);
    });

    it('keeps today’s behaviour with the edit feature off: Save is offered and the in-place update is attempted', async () => {
      await openEditor();

      expect((getNameInput() as HTMLInputElement).disabled).toBe(false);
      expect(getAction(ButtonsI18nKeys.Save).disabled).toBe(false);
      await user.click(getAction(ButtonsI18nKeys.Save));

      await waitFor(() =>
        expect(mockUpdate).toHaveBeenCalledWith(
          PUBLIC_ID,
          expect.anything(),
          expect.anything(),
        ),
      );
      expect(mockSavePanelProps).not.toHaveBeenCalled();
    });

    it('offers no Save with the feature on but no write right, and writes nothing', async () => {
      mockUnitRights.isEnabled = true;
      mockUnitRights.canEdit.mockReturnValue(false);
      await openEditor();

      expect(getAction(ButtonsI18nKeys.Save).disabled).toBe(true);
      expect(mockUpdate).not.toHaveBeenCalled();
      expect(mockSavePanelProps).not.toHaveBeenCalled();
    });

    it('renders the Name and Version read-only while the write right is not held, so nothing typed can be locked in later', async () => {
      mockUnitRights.isEnabled = true;
      mockUnitRights.canEdit.mockReturnValue(false);
      await openEditor();

      expect((getNameInput() as HTMLInputElement).disabled).toBe(true);
      expect(getVersionInput().readOnly).toBe(true);
    });

    describe('Preview, which saves the Setup first and so follows the Save gate', () => {
      const openPreviewEditor = () => openEditor(PREVIEW_OVERRIDES);

      it('starts the preview through the Setup when the write right is held', async () => {
        allowEdit();
        await openPreviewEditor();

        expect(getAction(BasicI18nKeys.Preview).disabled).toBe(false);
        await user.click(getAction(BasicI18nKeys.Preview));

        await waitFor(() => expect(mockStartPreview).toHaveBeenCalledOnce());
      });

      it('is disabled and never reaches the Setup when the feature is on but there is no write right', async () => {
        mockUnitRights.isEnabled = true;
        mockUnitRights.canEdit.mockReturnValue(false);
        await openPreviewEditor();

        expect(getAction(BasicI18nKeys.Preview).disabled).toBe(true);
        expect(mockStartPreview).not.toHaveBeenCalled();
        expect(mockUpdate).not.toHaveBeenCalled();
      });

      it('keeps today’s behaviour while the feature is off', async () => {
        await openPreviewEditor();

        expect(getAction(BasicI18nKeys.Preview).disabled).toBe(false);
        await user.click(getAction(BasicI18nKeys.Preview));

        await waitFor(() => expect(mockStartPreview).toHaveBeenCalledOnce());
      });
    });

    it('does not refresh the unit rights for an application outside the public bucket', async () => {
      mockUnitRights.isEnabled = true;
      mockLoadSetup.mockResolvedValue(VALID_SETUP);
      setDeploymentItems([DEPLOYMENT]);
      renderEditor(
        buildDefinition({ loadSetup: mockLoadSetup, savePanel: SAVE_PANEL }),
        EDIT_SEARCH,
      );
      await waitFor(() =>
        expect((getNameInput() as HTMLInputElement).value).toBe('My app'),
      );

      expect(mockUnitRights.refresh).not.toHaveBeenCalled();
    });
  });
});
