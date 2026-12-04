import type { DeploymentCreationFormValues } from '@epam/ai-dial-builder-form';
import {
  CatalogCreationType,
  ResourceNameConflictCode,
} from '@epam/ai-dial-chat-api-client';
import { act, renderHook } from '@testing-library/react';
import type { TFunction } from 'i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AppsEditorI18nKeys,
  CatalogI18nKeys,
  CustomAppI18nKeys,
} from '../../../constants/translation-keys';
import type {
  ApplicationEditorContext,
  ApplicationEditorFormDefinition,
  ApplicationSetupHandle,
} from '../../../models/application-editor';
import { ApplicationCreateStrategy } from '../../../types/application-editor';
import { CatalogCreationDecision } from '../../../types/catalog-creation';
import {
  EntityOperation,
  NotifiableEntity,
} from '../../../types/entity-notification';
import { ROUTES } from '../../../types/routes';
import { defineApplicationEditor } from '../../../utils/application-editor';
import { useApplicationPersist } from '../useApplicationPersist';

const {
  t,
  mockNavigate,
  mockSetSearchParams,
  mockRefetchDeployments,
  mockShowErrorNotification,
  mockNotifyOperationSuccess,
} = vi.hoisted(() => ({
  t: ((key: string) => key) as unknown as TFunction,
  mockNavigate: vi.fn(),
  mockSetSearchParams: vi.fn(),
  mockRefetchDeployments: vi.fn(),
  mockShowErrorNotification: vi.fn(),
  mockNotifyOperationSuccess: vi.fn(),
}));

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({ t }),
}));
vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useNavigate: () => mockNavigate,
  useSearchParams: () => [new URLSearchParams(), mockSetSearchParams],
}));
vi.mock('../../../context/DeploymentsContext', () => ({
  useDeployments: () => ({ refetchDeployments: mockRefetchDeployments }),
}));
vi.mock('../../../context/NotificationContext', () => ({
  useNotification: () => ({ showErrorNotification: mockShowErrorNotification }),
}));
vi.mock('../../useOperationNotification', () => ({
  useOperationNotification: () => ({
    notifyOperationSuccess: mockNotifyOperationSuccess,
  }),
}));

interface FakeSetup {
  endpoint: string;
}

const mockCreate = vi.fn();
const mockUpdate = vi.fn();
const mockSetupSave = vi.fn();
const mockReset = vi.fn();
const mockSetIsSaving = vi.fn();
const mockMarkCreatedThisSession = vi.fn();
const mockRebaselineSetup = vi.fn();
const mockSetConflictedIdentity = vi.fn();
const mockAllowNextNavigation = vi.fn();

const VALUES: DeploymentCreationFormValues = {
  name: ' My app ',
  description: '',
  iconUrl: '',
  version: ' 1.0.0 ',
  topics: [],
  otherLocales: [],
};
const SETUP: FakeSetup = { endpoint: 'https://x.test' };
const APP_ID = 'applications/b/my-app__1.0.0';
const TRACE_ID = '4bf92f3577b34da6a3ce929d0e0e4736';
const CONTEXT = {
  searchParams: new URLSearchParams(),
  schemas: [],
  t,
} as ApplicationEditorContext;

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
    ...overrides,
  });

interface Options {
  definition?: ApplicationEditorFormDefinition<object>;
  appId?: string;
  creationDecision?: CatalogCreationDecision;
}

const renderPersist = ({
  definition = buildDefinition(),
  appId = '',
  creationDecision = CatalogCreationDecision.Allowed,
}: Options = {}) => {
  const setupRef = {
    current: { save: mockSetupSave } as ApplicationSetupHandle,
  };
  return renderHook(() =>
    useApplicationPersist({
      definition,
      appId,
      isEditMode: Boolean(appId),
      isMetadataFirst:
        definition.createStrategy === ApplicationCreateStrategy.MetadataFirst,
      context: CONTEXT,
      creationDecision,
      metadata: { values: VALUES, reset: mockReset },
      setup: SETUP,
      setupRef,
      notifiableEntity: NotifiableEntity.CustomApp,
      notificationType: undefined,
      setIsSaving: mockSetIsSaving,
      markCreatedThisSession: mockMarkCreatedThisSession,
      rebaselineSetup: mockRebaselineSetup,
      setConflictedIdentity: mockSetConflictedIdentity,
      allowNextNavigation: mockAllowNextNavigation,
    }),
  );
};

const runPersist = async (options?: Options) => {
  const { result } = renderPersist(options);
  await act(async () => result.current.persist());
  return result;
};

const apiError = (status: number, body: Record<string, unknown>) =>
  Object.assign(new Error(''), {
    response: new Response(JSON.stringify({ statusCode: status, ...body }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  });

describe('useApplicationPersist', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreate.mockResolvedValue({ id: 'new-id' });
    mockUpdate.mockResolvedValue(undefined);
    mockSetupSave.mockResolvedValue(undefined);
    mockRefetchDeployments.mockResolvedValue(undefined);
  });

  it.each([
    [CatalogCreationDecision.Denied, CatalogI18nKeys.CreationDenied],
    [CatalogCreationDecision.Unavailable, CatalogI18nKeys.CreationUnavailable],
  ])(
    'notifies and creates nothing when the creation decision is %s',
    async (creationDecision, message) => {
      const result = await runPersist({ creationDecision });

      expect(result.current.isCreationBlocked()).toBe(true);
      expect(mockShowErrorNotification).toHaveBeenCalledWith({ message });
      expect(mockCreate).not.toHaveBeenCalled();
      expect(mockSetIsSaving).not.toHaveBeenCalled();
    },
  );

  it('never blocks an edit', () => {
    const { result } = renderPersist({
      appId: APP_ID,
      creationDecision: CatalogCreationDecision.Denied,
    });

    expect(result.current.isCreationBlocked()).toBe(false);
    expect(mockShowErrorNotification).not.toHaveBeenCalled();
  });

  it('updates an edited application, then returns to the catalog and notifies', async () => {
    await runPersist({ appId: APP_ID });

    expect(mockUpdate).toHaveBeenCalledWith(APP_ID, VALUES, SETUP);
    expect(mockRefetchDeployments).toHaveBeenCalledOnce();
    expect(mockAllowNextNavigation).toHaveBeenCalledOnce();
    expect(mockNavigate).toHaveBeenCalledWith(ROUTES.Catalog);
    expect(mockNotifyOperationSuccess).toHaveBeenCalledWith(
      NotifiableEntity.CustomApp,
      EntityOperation.Edited,
      { name: VALUES.name, type: undefined },
    );
    expect(mockSetIsSaving).toHaveBeenNthCalledWith(1, true);
    expect(mockSetIsSaving).toHaveBeenLastCalledWith(false);
  });

  it('saves an edited application through the Setup handle when the kind has no update', async () => {
    await runPersist({
      appId: APP_ID,
      definition: buildDefinition({ update: undefined }),
    });

    expect(mockSetupSave).toHaveBeenCalledWith(VALUES);
    expect(mockNavigate).toHaveBeenCalledWith(ROUTES.Catalog);
  });

  it('stays silent when the Setup handle save fails, since the Setup shows its own error', async () => {
    mockSetupSave.mockRejectedValue(new Error('inline'));

    await runPersist({
      appId: APP_ID,
      definition: buildDefinition({ update: undefined }),
    });

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockShowErrorNotification).not.toHaveBeenCalled();
    expect(mockNotifyOperationSuccess).not.toHaveBeenCalled();
    expect(mockSetIsSaving).toHaveBeenLastCalledWith(false);
  });

  it('creates an all-at-once application, then returns to the catalog and notifies', async () => {
    await runPersist();

    expect(mockCreate).toHaveBeenCalledWith(VALUES, SETUP, CONTEXT);
    expect(mockNavigate).toHaveBeenCalledWith(ROUTES.Catalog);
    expect(mockNotifyOperationSuccess).toHaveBeenCalledWith(
      NotifiableEntity.CustomApp,
      EntityOperation.Created,
      { name: VALUES.name, type: undefined },
    );
  });

  it('switches a metadata-first create to edit mode in place', async () => {
    await runPersist({
      definition: buildDefinition({
        createStrategy: ApplicationCreateStrategy.MetadataFirst,
      }),
    });

    expect(mockNotifyOperationSuccess).toHaveBeenCalledWith(
      NotifiableEntity.CustomApp,
      EntityOperation.Created,
      { name: VALUES.name, type: undefined },
    );
    expect(mockMarkCreatedThisSession).toHaveBeenCalledOnce();
    expect(mockReset).toHaveBeenCalledWith(VALUES);
    expect(mockRebaselineSetup).toHaveBeenCalledOnce();
    expect(mockAllowNextNavigation).toHaveBeenCalledOnce();
    expect(mockSetSearchParams).toHaveBeenCalledWith(expect.any(Function), {
      replace: true,
    });
    const update = mockSetSearchParams.mock.lastCall?.[0] as (
      prev: URLSearchParams,
    ) => URLSearchParams;
    expect(update(new URLSearchParams('schemaId=s')).toString()).toBe(
      'schemaId=s&id=new-id',
    );
    expect(mockRefetchDeployments).toHaveBeenCalledOnce();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockSetIsSaving).toHaveBeenLastCalledWith(false);
  });

  it('notifies the create-failed message and stays in create mode when a metadata-first create returns no id', async () => {
    mockCreate.mockResolvedValue({});

    await runPersist({
      definition: buildDefinition({
        createStrategy: ApplicationCreateStrategy.MetadataFirst,
      }),
    });

    expect(mockShowErrorNotification).toHaveBeenCalledWith({
      message: CustomAppI18nKeys.ErrorCreateFailed,
    });
    expect(mockMarkCreatedThisSession).not.toHaveBeenCalled();
    expect(mockNotifyOperationSuccess).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockSetIsSaving).toHaveBeenLastCalledWith(false);
  });

  it('records the trimmed identity and notifies when a create gets a 409', async () => {
    mockCreate.mockRejectedValue(apiError(409, {}));

    await runPersist();

    expect(mockSetConflictedIdentity).toHaveBeenCalledWith({
      name: 'My app',
      version: '1.0.0',
      messageKey: AppsEditorI18nKeys.ErrorNameConflict,
    });
    expect(mockShowErrorNotification).toHaveBeenCalledWith({
      message: AppsEditorI18nKeys.ErrorNameConflict,
      requestId: undefined,
    });
    expect(mockSetIsSaving).toHaveBeenLastCalledWith(false);
  });

  it('records a duplicate-identity code on an edit as a conflict too', async () => {
    mockUpdate.mockRejectedValue(
      apiError(409, { code: ResourceNameConflictCode.NameTakenAgent }),
    );

    await runPersist({ appId: APP_ID });

    expect(mockSetConflictedIdentity).toHaveBeenCalledWith(
      expect.objectContaining({
        messageKey: AppsEditorI18nKeys.ErrorNameConflictAgent,
      }),
    );
  });

  it('shows the API message of another failure', async () => {
    mockCreate.mockRejectedValue(apiError(500, { message: 'Upstream down' }));

    await runPersist();

    expect(mockShowErrorNotification).toHaveBeenCalledWith({
      message: 'Upstream down',
      requestId: undefined,
    });
    expect(mockSetConflictedIdentity).not.toHaveBeenCalled();
  });

  it.each([
    ['', CustomAppI18nKeys.ErrorCreateFailed],
    [APP_ID, CustomAppI18nKeys.ErrorSaveFailed],
  ])(
    'falls back to the kind message with the trace id (appId "%s")',
    async (appId, message) => {
      const error = apiError(500, {
        traceparent: `00-${TRACE_ID}-00f067aa0ba902b7-01`,
      });
      mockCreate.mockRejectedValue(error);
      mockUpdate.mockRejectedValue(error);

      await runPersist({ appId });

      expect(mockShowErrorNotification).toHaveBeenCalledWith({
        message,
        requestId: TRACE_ID,
      });
      expect(mockSetIsSaving).toHaveBeenLastCalledWith(false);
    },
  );
});
