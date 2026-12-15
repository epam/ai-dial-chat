import type {
  DeploymentCreationFormValues,
  MetadataFormAvatarPicker,
} from '@epam/ai-dial-builder-form';
import {
  type ApplicationValuesDependenciesRequestDto,
  CatalogCreationType,
  type DeploymentItemDto,
} from '@epam/ai-dial-chat-api-client';
import {
  createEmbeddedApplicationSaveAdapter,
  createHostApplicationSaveAdapter,
  isResourceCreateAdapter,
  ResourceSaveError,
  type ResourceSaveAdapter,
} from '@epam/ai-dial-chat-hooks/catalog';
import { act, renderHook } from '@testing-library/react';
import type { TFunction } from 'i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CatalogI18nKeys,
  CustomAppI18nKeys,
} from '../../../constants/translation-keys';
import type {
  ApplicationEditorContext,
  ApplicationEditorFormDefinition,
  ApplicationSetupHandle,
} from '../../../models/application-editor';
import { applicationsApi } from '../../../server-api/api-client';
import { publishApiClient } from '../../../server-api/publish.api';
import { ApplicationCreateStrategy } from '../../../types/application-editor';
import { CatalogCreationDecision } from '../../../types/catalog-creation';
import { NotifiableEntity } from '../../../types/entity-notification';
import { ROUTES } from '../../../types/routes';
import { defineApplicationEditor } from '../../../utils/application-editor';
import { useApplicationSavePanel } from '../useApplicationSavePanel';

vi.mock('@epam/ai-dial-chat-hooks/catalog', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@epam/ai-dial-chat-hooks/catalog')
  >()),
  createHostApplicationSaveAdapter: vi.fn(),
  createEmbeddedApplicationSaveAdapter: vi.fn(),
}));
vi.mock('../../../context/auth/UserContext', () => ({
  useUser: () => ({ user: { bucket: 'b' } }),
}));

const { t, mockNavigate, mockRefetchDeployments } = vi.hoisted(() => ({
  t: ((key: string) => key) as unknown as TFunction,
  mockNavigate: vi.fn(),
  mockRefetchDeployments: vi.fn(),
}));

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({ t }),
}));
vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useNavigate: () => mockNavigate,
}));
vi.mock('../../../context/DeploymentsContext', () => ({
  useDeployments: () => ({ refetchDeployments: mockRefetchDeployments }),
}));

interface FakeSetup {
  endpoint: string;
}

const mockCreate = vi.fn();
const mockUpdate = vi.fn();
const mockSetupSave = vi.fn();
const mockAllowNextNavigation = vi.fn();
const mockResolveIconUrl = vi.fn((url: string) => `resolved:${url}`);

const HOST_ADAPTER = { kind: 'host' } as unknown as ResourceSaveAdapter;
const EMBEDDED_ADAPTER = { kind: 'embedded' } as unknown as ResourceSaveAdapter;
const ICON_URL = 'files/b/icons/app.png';
const VALUES: DeploymentCreationFormValues = {
  name: 'My app',
  description: '',
  iconUrl: ICON_URL,
  version: '1.0.0',
  topics: [],
  otherLocales: [],
};
const SETUP: FakeSetup = { endpoint: 'https://x.test' };
const APP_ID = 'applications/b/Design/my-app__1.0.0';
const DEPENDENCY_VALUES = {
  schemaId: 'schema-1',
} as unknown as ApplicationValuesDependenciesRequestDto;
const CONTEXT = {
  searchParams: new URLSearchParams(),
  schemas: [],
  t,
} as ApplicationEditorContext;
const AVATAR_PICKER = {
  resolveIconUrl: mockResolveIconUrl,
} as unknown as MetadataFormAvatarPicker;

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
    defaultMetadata: VALUES,
    defaultSetup: SETUP,
    validateSetup: () => ({}),
    Setup: () => null,
    create: mockCreate,
    update: mockUpdate,
    savePanel: {
      getTypeLabel: () => 'Fake type',
      getDependencyValues: () => DEPENDENCY_VALUES,
    },
    ...overrides,
  });

interface Options {
  definition?: ApplicationEditorFormDefinition<object>;
  appId?: string;
  isMetadataFirst?: boolean;
  wasCreatedThisSession?: boolean;
  deployment?: DeploymentItemDto;
  creationDecision?: CatalogCreationDecision;
}

const renderSavePanel = ({
  definition = buildDefinition(),
  appId = '',
  isMetadataFirst = false,
  wasCreatedThisSession = false,
  deployment,
  creationDecision: initialCreationDecision = CatalogCreationDecision.Allowed,
}: Options = {}) => {
  const setupRef = {
    current: { save: mockSetupSave } as ApplicationSetupHandle,
  };
  return renderHook(
    /* A bare `rerender()` keeps the initial decision. */
    ({
      creationDecision = initialCreationDecision,
    }: { creationDecision?: CatalogCreationDecision } = {}) =>
      useApplicationSavePanel({
        definition,
        appId,
        isEditMode: Boolean(appId),
        isMetadataFirst,
        wasCreatedThisSession,
        deployment,
        context: CONTEXT,
        creationDecision,
        metadata: { values: VALUES },
        setup: SETUP,
        setupRef,
        avatarPicker: AVATAR_PICKER,
        allowNextNavigation: mockAllowNextNavigation,
      }),
    { initialProps: { creationDecision: initialCreationDecision } },
  );
};

const ownDeployment = { id: APP_ID, isMy: true } as DeploymentItemDto;
const sharedDeployment = { id: APP_ID, isMy: false } as DeploymentItemDto;

describe('useApplicationSavePanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreate.mockResolvedValue({ id: 'new-id' });
    mockRefetchDeployments.mockResolvedValue(undefined);
    vi.mocked(createHostApplicationSaveAdapter).mockReturnValue(
      HOST_ADAPTER as ReturnType<typeof createHostApplicationSaveAdapter>,
    );
    vi.mocked(createEmbeddedApplicationSaveAdapter).mockReturnValue(
      EMBEDDED_ADAPTER as ReturnType<
        typeof createEmbeddedApplicationSaveAdapter
      >,
    );
  });

  it.each<[string, Options, boolean]>([
    ['an all-at-once create', {}, true],
    ['a metadata-first create', { isMetadataFirst: true }, false],
    ['an own edit', { appId: APP_ID, deployment: ownDeployment }, true],
    ['a shared edit', { appId: APP_ID, deployment: sharedDeployment }, false],
    [
      'an edit after a create this session',
      { appId: APP_ID, isMetadataFirst: true, wasCreatedThisSession: true },
      true,
    ],
    [
      'a kind without a Save panel',
      { definition: buildDefinition({ savePanel: undefined }) },
      false,
    ],
  ])('decides whether %s saves through the panel', (_, options, expected) => {
    const { result } = renderSavePanel(options);

    expect(result.current.isSavePanelFlow).toBe(expected);
  });

  it('opens a create-only adapter that creates in the chosen folder', async () => {
    const { result } = renderSavePanel();

    act(() => result.current.openSavePanel());

    expect(result.current.isSavePanelOpen).toBe(true);
    const adapter = result.current.saveAdapter;
    if (!adapter || !isResourceCreateAdapter(adapter)) {
      throw new Error('expected a create adapter');
    }
    expect(adapter).toMatchObject({
      publishEntityType: 'application',
      isVersioned: false,
    });
    await expect(adapter.createIn(['Design'])).resolves.toEqual({
      id: 'new-id',
    });
    expect(mockCreate).toHaveBeenCalledWith(VALUES, SETUP, CONTEXT, {
      folderPath: ['Design'],
    });
  });

  it('rejects with the translated create-failed text when the create returns no id', async () => {
    mockCreate.mockResolvedValue({});
    const { result } = renderSavePanel();
    act(() => result.current.openSavePanel());

    const adapter = result.current.saveAdapter;
    if (!adapter || !isResourceCreateAdapter(adapter)) {
      throw new Error('expected a create adapter');
    }
    const created = adapter.createIn([]);
    await expect(created).rejects.toBeInstanceOf(ResourceSaveError);
    await expect(created).rejects.toThrow(CustomAppI18nKeys.ErrorCreateFailed);
  });

  it('creates nothing and rejects with the denied text when the permission is lost while the panel is open', async () => {
    const { result, rerender } = renderSavePanel();
    act(() => result.current.openSavePanel());

    rerender({ creationDecision: CatalogCreationDecision.Denied });

    const adapter = result.current.saveAdapter;
    if (!adapter || !isResourceCreateAdapter(adapter)) {
      throw new Error('expected a create adapter');
    }
    const created = adapter.createIn(['Design']);
    await expect(created).rejects.toBeInstanceOf(ResourceSaveError);
    await expect(created).rejects.toThrow(CatalogI18nKeys.CreationDenied);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('opens the host adapter for an edited application of a kind with update', async () => {
    const { result } = renderSavePanel({ appId: APP_ID });

    act(() => result.current.openSavePanel());

    expect(result.current.saveAdapter).toBe(HOST_ADAPTER);
    expect(createHostApplicationSaveAdapter).toHaveBeenCalledWith(
      expect.objectContaining({
        applicationsApi,
        applicationId: APP_ID,
        publishClient: publishApiClient,
      }),
    );
    const [options] =
      vi.mocked(createHostApplicationSaveAdapter).mock.lastCall ?? [];
    await options?.update();
    expect(mockUpdate).toHaveBeenCalledWith(APP_ID, VALUES, SETUP);
    expect(options?.getMissingIdMessage()).toBe(
      CustomAppI18nKeys.ErrorCreateFailed,
    );
  });

  it('opens the embedded adapter for an edited application of a kind without update', async () => {
    const { result } = renderSavePanel({
      appId: APP_ID,
      definition: buildDefinition({ update: undefined }),
    });

    act(() => result.current.openSavePanel());

    expect(result.current.saveAdapter).toBe(EMBEDDED_ADAPTER);
    const [options] =
      vi.mocked(createEmbeddedApplicationSaveAdapter).mock.lastCall ?? [];
    await options?.runEmbeddedSave();
    expect(mockSetupSave).toHaveBeenCalledWith(VALUES);
    expect(createHostApplicationSaveAdapter).not.toHaveBeenCalled();
  });

  it('closes the panel with a stable handler', () => {
    const { result, rerender } = renderSavePanel();
    const { handleSavePanelClose } = result.current;
    act(() => result.current.openSavePanel());

    act(() => handleSavePanelClose());
    rerender();

    expect(result.current.isSavePanelOpen).toBe(false);
    expect(result.current.handleSavePanelClose).toBe(handleSavePanelClose);
  });

  it('refetches, closes and returns to the catalog once the panel saved', () => {
    const { result } = renderSavePanel({ appId: APP_ID });
    act(() => result.current.openSavePanel());

    act(() => result.current.handleSavePanelSaved());

    expect(mockRefetchDeployments).toHaveBeenCalledOnce();
    expect(result.current.isSavePanelOpen).toBe(false);
    expect(mockAllowNextNavigation).toHaveBeenCalledOnce();
    expect(mockNavigate).toHaveBeenCalledWith(ROUTES.Catalog);
  });

  it('derives the folder, icon, version and dependency values the panel shows', () => {
    const { result } = renderSavePanel({ appId: APP_ID });

    expect(result.current.currentFolderPath).toEqual(['Design']);
    expect(result.current.savePanelIconUrl).toBe(`resolved:${ICON_URL}`);
    expect(result.current.hasUploadedIcon).toBe(true);
    expect(result.current.savedVersion).toBe('1.0.0');
    expect(result.current.savePanelDependencyValues).toBe(DEPENDENCY_VALUES);
  });
});
