import { CatalogCreationType } from '@epam/ai-dial-chat-api-client';
import { act, renderHook } from '@testing-library/react';
import type { TFunction } from 'i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CustomAppI18nKeys } from '../../../constants/translation-keys';
import type { ApplicationEditorFormDefinition } from '../../../models/application-editor';
import { ApplicationCreateStrategy } from '../../../types/application-editor';
import { NotifiableEntity } from '../../../types/entity-notification';
import { defineApplicationEditor } from '../../../utils/application-editor';
import { useApplicationSubmit } from '../useApplicationSubmit';

interface FakeSetup {
  endpoint: string;
}

const t = ((key: string) => key) as unknown as TFunction;
const mockAttemptSubmit = vi.fn();
const mockSetSetupErrors = vi.fn();
const mockIsCreationBlocked = vi.fn();
const mockOpenSavePanel = vi.fn();
const mockPersist = vi.fn();

const VALID_SETUP: FakeSetup = { endpoint: 'https://x.test' };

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
    defaultSetup: { endpoint: '' },
    validateSetup: (setup) =>
      setup.endpoint ? {} : { endpoint: 'fake.endpointRequired' },
    Setup: () => null,
    create: vi.fn(),
    ...overrides,
  });

interface Options {
  definition?: ApplicationEditorFormDefinition<object>;
  setup?: FakeSetup;
  isSavePanelFlow?: boolean;
}

const renderSubmit = ({
  definition = buildDefinition(),
  setup = VALID_SETUP,
  isSavePanelFlow = false,
}: Options = {}) =>
  renderHook(() =>
    useApplicationSubmit({
      definition,
      metadata: { attemptSubmit: mockAttemptSubmit },
      setup,
      setSetupErrors: mockSetSetupErrors,
      isSavePanelFlow,
      isCreationBlocked: mockIsCreationBlocked,
      openSavePanel: mockOpenSavePanel,
      persist: mockPersist,
      t,
    }),
  );

describe('useApplicationSubmit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAttemptSubmit.mockReturnValue(true);
    mockIsCreationBlocked.mockReturnValue(false);
    mockPersist.mockResolvedValue(undefined);
  });

  it('stops when the Metadata is invalid', () => {
    mockAttemptSubmit.mockReturnValue(false);
    const { result } = renderSubmit();

    act(() => result.current.handleSubmit());

    expect(mockSetSetupErrors).not.toHaveBeenCalled();
    expect(mockPersist).not.toHaveBeenCalled();
  });

  it('shows the Setup errors and stops when the Setup is invalid', () => {
    const { result } = renderSubmit({ setup: { endpoint: '' } });

    act(() => result.current.handleSubmit());

    expect(mockSetSetupErrors).toHaveBeenCalledWith({
      endpoint: 'fake.endpointRequired',
    });
    expect(mockPersist).not.toHaveBeenCalled();
  });

  it('clears the Setup errors and saves a valid submit', () => {
    const { result } = renderSubmit();

    act(() => result.current.handleSubmit());

    expect(mockSetSetupErrors).toHaveBeenCalledWith({});
    expect(mockPersist).toHaveBeenCalledOnce();
    expect(mockOpenSavePanel).not.toHaveBeenCalled();
  });

  it('asks for confirmation first and saves once confirmed', () => {
    const { result } = renderSubmit({
      definition: buildDefinition({ needsConfirmation: () => true }),
    });

    act(() => result.current.handleSubmit());
    expect(result.current.isConfirmOpen).toBe(true);
    expect(mockPersist).not.toHaveBeenCalled();

    act(() => result.current.handleConfirm());

    expect(result.current.isConfirmOpen).toBe(false);
    expect(mockPersist).toHaveBeenCalledOnce();
  });

  it('saves nothing when the confirmation is closed', () => {
    const { result } = renderSubmit({
      definition: buildDefinition({ needsConfirmation: () => true }),
    });
    act(() => result.current.handleSubmit());

    act(() => result.current.handleConfirmClose());

    expect(result.current.isConfirmOpen).toBe(false);
    expect(mockPersist).not.toHaveBeenCalled();
  });

  it('opens the Save panel in the panel flow', () => {
    const { result } = renderSubmit({ isSavePanelFlow: true });

    act(() => result.current.handleSubmit());

    expect(mockOpenSavePanel).toHaveBeenCalledOnce();
    expect(mockPersist).not.toHaveBeenCalled();
  });

  it('opens no Save panel when creation is blocked', () => {
    mockIsCreationBlocked.mockReturnValue(true);
    const { result } = renderSubmit({ isSavePanelFlow: true });

    act(() => result.current.handleSubmit());

    expect(mockOpenSavePanel).not.toHaveBeenCalled();
    expect(mockPersist).not.toHaveBeenCalled();
  });
});
