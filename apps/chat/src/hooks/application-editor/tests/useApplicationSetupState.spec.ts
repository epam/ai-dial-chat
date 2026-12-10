import { CatalogCreationType } from '@epam/ai-dial-chat-api-client';
import type { DeploymentItemDto } from '@epam/ai-dial-chat-api-client';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { TFunction } from 'i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CustomAppI18nKeys } from '../../../constants/translation-keys';
import type { ApplicationEditorFormDefinition } from '../../../models/application-editor';
import { ApplicationCreateStrategy } from '../../../types/application-editor';
import { NotifiableEntity } from '../../../types/entity-notification';
import { ROUTES } from '../../../types/routes';
import { defineApplicationEditor } from '../../../utils/application-editor';
import { useApplicationSetupState } from '../useApplicationSetupState';

const { t, mockNavigate, mockShowErrorNotification } = vi.hoisted(() => ({
  t: ((key: string) => key) as unknown as TFunction,
  mockNavigate: vi.fn(),
  mockShowErrorNotification: vi.fn(),
}));

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({ t }),
}));
vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useNavigate: () => mockNavigate,
}));
vi.mock('../../../context/NotificationContext', () => ({
  useNotification: () => ({ showErrorNotification: mockShowErrorNotification }),
}));

interface FakeSetup {
  endpoint: string;
  model: string;
}

const mockLoadSetup = vi.fn();

const DEFAULT_SETUP: FakeSetup = { endpoint: '', model: '' };
const LOADED_SETUP: FakeSetup = { endpoint: 'https://x.test', model: 'm' };
const APP_ID = 'applications/b/my-app__1.0.0';
const DEPLOYMENT = { id: APP_ID } as unknown as DeploymentItemDto;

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
    defaultMetadata: {
      name: '',
      description: '',
      iconUrl: '',
      version: '',
      topics: [],
      otherLocales: [],
    },
    defaultSetup: DEFAULT_SETUP,
    validateSetup: (setup) => ({
      ...(setup.endpoint ? {} : { endpoint: 'fake.endpointRequired' }),
      ...(setup.model ? {} : { model: 'fake.modelRequired' }),
    }),
    Setup: () => null,
    create: vi.fn(),
    ...overrides,
  });

const renderSetupState = (
  definition: ApplicationEditorFormDefinition<object>,
  appId = '',
) =>
  renderHook(
    ({ deployment }: { deployment?: DeploymentItemDto }) =>
      useApplicationSetupState({
        definition,
        appId,
        isEditMode: Boolean(appId),
        deployment,
      }),
    { initialProps: {} as { deployment?: DeploymentItemDto } },
  );

const deferred = <T>() => {
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise<T>((_, rej) => {
    reject = rej;
  });
  return { promise, reject };
};

describe('useApplicationSetupState', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLoadSetup.mockResolvedValue(LOADED_SETUP);
  });

  it('starts from the default setup in create mode without loading', () => {
    const { result } = renderSetupState(
      buildDefinition({ loadSetup: mockLoadSetup }),
    );

    expect(result.current.setup).toEqual(DEFAULT_SETUP);
    expect(result.current.isLoadingSetup).toBe(false);
    expect(result.current.isSetupDirty).toBe(false);
    expect(mockLoadSetup).not.toHaveBeenCalled();
  });

  it('loads an edited setup once, as both the value and the baseline', async () => {
    const { result } = renderSetupState(
      buildDefinition({ loadSetup: mockLoadSetup }),
      APP_ID,
    );
    expect(result.current.isLoadingSetup).toBe(true);

    await waitFor(() => expect(result.current.isLoadingSetup).toBe(false));

    expect(mockLoadSetup).toHaveBeenCalledOnce();
    expect(mockLoadSetup).toHaveBeenCalledWith(APP_ID, undefined);
    expect(result.current.setup).toEqual(LOADED_SETUP);
    expect(result.current.isSetupDirty).toBe(false);
  });

  it('does not reload when the deployment changes', async () => {
    const { result, rerender } = renderSetupState(
      buildDefinition({ loadSetup: mockLoadSetup }),
      APP_ID,
    );
    await waitFor(() => expect(result.current.isLoadingSetup).toBe(false));

    rerender({ deployment: DEPLOYMENT });

    expect(mockLoadSetup).toHaveBeenCalledOnce();
  });

  it('reports a failed load and returns to the catalog in place', async () => {
    mockLoadSetup.mockRejectedValue(new Error('404'));
    const { result } = renderSetupState(
      buildDefinition({ loadSetup: mockLoadSetup }),
      APP_ID,
    );

    await waitFor(() => expect(result.current.isLoadingSetup).toBe(false));

    expect(mockShowErrorNotification).toHaveBeenCalledWith({
      message: CustomAppI18nKeys.ErrorLoadFailed,
    });
    expect(mockNavigate).toHaveBeenCalledWith(ROUTES.Catalog, {
      replace: true,
    });
  });

  it('applies nothing when unmounted before the load settles', async () => {
    const load = deferred<FakeSetup>();
    mockLoadSetup.mockReturnValue(load.promise);
    const { unmount } = renderSetupState(
      buildDefinition({ loadSetup: mockLoadSetup }),
      APP_ID,
    );

    unmount();
    await act(async () => load.reject(new Error('404')));

    expect(mockShowErrorNotification).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('shows every field error and reports an invalid setup on a submit validation', () => {
    const { result } = renderSetupState(buildDefinition());
    let isValid = true;

    act(() => {
      isValid = result.current.validateSetupForSubmit();
    });

    expect(isValid).toBe(false);
    expect(result.current.setupErrors).toEqual({
      endpoint: 'fake.endpointRequired',
      model: 'fake.modelRequired',
    });
  });

  it('clears every field error and reports a valid setup on a submit validation', () => {
    const validateSetup = vi
      .fn()
      .mockReturnValueOnce({ endpoint: 'fake.endpointRequired' })
      .mockReturnValue({});
    const { result } = renderSetupState(
      buildDefinition({ defaultSetup: LOADED_SETUP, validateSetup }),
    );
    act(() => {
      result.current.validateSetupForSubmit();
    });
    expect(result.current.setupErrors).toEqual({
      endpoint: 'fake.endpointRequired',
    });
    let isValid = false;

    act(() => {
      isValid = result.current.validateSetupForSubmit();
    });

    expect(isValid).toBe(true);
    expect(result.current.setupErrors).toEqual({});
    expect(validateSetup).toHaveBeenLastCalledWith(LOADED_SETUP, t);
  });

  it('clears only the errors of the patched fields and marks the setup dirty', () => {
    const { result } = renderSetupState(buildDefinition());
    act(() => {
      result.current.validateSetupForSubmit();
    });

    act(() => result.current.handleSetupChange({ endpoint: 'h' }));

    expect(result.current.setupErrors).toEqual({
      model: 'fake.modelRequired',
    });
    expect(result.current.isSetupDirty).toBe(true);
  });

  it('is clean again once a change is reverted', () => {
    const { result } = renderSetupState(buildDefinition());

    act(() => result.current.handleSetupChange({ endpoint: 'h' }));
    act(() => result.current.handleSetupChange({ endpoint: '' }));

    expect(result.current.isSetupDirty).toBe(false);
  });

  it('moves the baseline with what the Setup applies while initialising', () => {
    const { result } = renderSetupState(buildDefinition());

    act(() => result.current.handleSetupInitialize({ model: 'default-model' }));

    expect(result.current.setup).toEqual({
      endpoint: '',
      model: 'default-model',
    });
    expect(result.current.isSetupDirty).toBe(false);
  });

  it('validates the latest value on a field blur in the same event cycle', () => {
    const { result } = renderSetupState(
      buildDefinition({ defaultSetup: LOADED_SETUP }),
    );

    act(() => {
      result.current.handleSetupChange({ endpoint: '' });
      result.current.handleSetupFieldBlur('endpoint');
    });

    expect(result.current.setupErrors).toEqual({
      endpoint: 'fake.endpointRequired',
    });
  });

  it('makes the current values the baseline on rebaselineSetup', () => {
    const { result } = renderSetupState(buildDefinition());
    act(() => result.current.handleSetupChange({ endpoint: 'h' }));

    act(() => result.current.rebaselineSetup());

    expect(result.current.isSetupDirty).toBe(false);
    expect(result.current.setup).toEqual({ endpoint: 'h', model: '' });
  });

  it('keeps handleSetupChange and rebaselineSetup stable', () => {
    const { result } = renderSetupState(buildDefinition());
    const { handleSetupChange, rebaselineSetup } = result.current;

    act(() => handleSetupChange({ endpoint: 'h' }));

    expect(result.current.handleSetupChange).toBe(handleSetupChange);
    expect(result.current.rebaselineSetup).toBe(rebaselineSetup);
  });

  describe('while the kind is pending', () => {
    const PROVISIONAL_SETUP = { placeholder: true };
    /* A provisional kind with defaults of its own and no setup to load. */
    const provisionalDefinition: ApplicationEditorFormDefinition<object> = {
      ...buildDefinition(),
      defaultSetup: PROVISIONAL_SETUP,
    };

    const renderPendingSetupState = (
      definition: ApplicationEditorFormDefinition<object>,
    ) =>
      renderHook(
        (props: {
          definition: ApplicationEditorFormDefinition<object>;
          isKindPending: boolean;
        }) =>
          useApplicationSetupState({
            appId: APP_ID,
            isEditMode: true,
            deployment: DEPLOYMENT,
            ...props,
          }),
        { initialProps: { definition, isKindPending: true } },
      );

    it('starts no load until the kind is resolved', async () => {
      const definition = buildDefinition({ loadSetup: mockLoadSetup });
      const { result, rerender } = renderPendingSetupState(definition);

      expect(mockLoadSetup).not.toHaveBeenCalled();

      rerender({ definition, isKindPending: false });

      await waitFor(() => expect(result.current.isLoadingSetup).toBe(false));
      expect(mockLoadSetup).toHaveBeenCalledOnce();
      expect(mockLoadSetup).toHaveBeenCalledWith(APP_ID, DEPLOYMENT);
      expect(result.current.setup).toEqual(LOADED_SETUP);
    });

    it('re-seeds for the definition the kind resolves to and loads its setup', async () => {
      const { result, rerender } = renderPendingSetupState(
        provisionalDefinition,
      );
      expect(result.current.setup).toEqual(PROVISIONAL_SETUP);
      expect(result.current.isLoadingSetup).toBe(false);

      rerender({
        definition: buildDefinition({ loadSetup: mockLoadSetup }),
        isKindPending: false,
      });

      /* Loading again in the same render, so the editor's skeleton never lapses. */
      expect(result.current.isLoadingSetup).toBe(true);
      expect(result.current.setup).toEqual(DEFAULT_SETUP);
      await waitFor(() => expect(result.current.isLoadingSetup).toBe(false));
      expect(result.current.setup).toEqual(LOADED_SETUP);
      expect(result.current.isSetupDirty).toBe(false);
    });
  });
});
