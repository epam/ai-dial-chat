import type { DeploymentCreationFormValues } from '@epam/ai-dial-builder-form';
import type { DeploymentItemDto } from '@epam/ai-dial-chat-api-client';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useApplicationMetadataForm } from '../useApplicationMetadataForm';
import { useEditedApplication } from '../useEditedApplication';

vi.mock('../useEditedApplication', () => ({
  useEditedApplication: vi.fn(),
}));

const DEFAULT_METADATA: DeploymentCreationFormValues = {
  name: '',
  description: '',
  iconUrl: '',
  version: '1.0.0',
  topics: [],
  otherLocales: [],
};
const APP_ID = 'applications/b/my-app__2.0.0';
const DEPLOYMENT = {
  id: APP_ID,
  displayName: 'Stored name',
  displayVersion: '2.0.0',
} as unknown as DeploymentItemDto;
/* Fails the create-mode version rule (trailing dot) but matches the looser stored rule. */
const LEGACY_VERSION = '2.0.';

const resolveDeployment = (deployment: DeploymentItemDto | undefined) =>
  vi.mocked(useEditedApplication).mockReturnValue({
    deployment,
    isResolving: false,
  });

const renderMetadataForm = (appId = '') =>
  renderHook(
    ({ id }: { id: string }) =>
      useApplicationMetadataForm({
        appId: id,
        isEditMode: Boolean(id),
        defaultMetadata: DEFAULT_METADATA,
        metadataValidation: { validateVersionPattern: true },
      }),
    { initialProps: { id: appId } },
  );

describe('useApplicationMetadataForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolveDeployment(undefined);
  });

  it('seeds the defaults in create mode', () => {
    const { result } = renderMetadataForm();

    expect(result.current.metadata.values).toEqual(DEFAULT_METADATA);
    expect(result.current.wasCreatedThisSession).toBe(false);
    expect(useEditedApplication).toHaveBeenCalledWith('');
  });

  it('reseeds once when the edited deployment resolves', () => {
    const { result, rerender } = renderMetadataForm(APP_ID);
    expect(result.current.metadata.values.name).toBe('');

    resolveDeployment(DEPLOYMENT);
    rerender({ id: APP_ID });
    expect(result.current.deployment).toBe(DEPLOYMENT);
    expect(result.current.metadata.values.name).toBe('Stored name');

    act(() => result.current.metadata.setValues({ name: 'Typed' }));
    rerender({ id: APP_ID });

    expect(result.current.metadata.values.name).toBe('Typed');
  });

  it('never reseeds after a metadata-first create switched the session to edit mode', () => {
    const { result, rerender } = renderMetadataForm();
    act(() => result.current.metadata.setValues({ name: 'Typed' }));

    act(() => result.current.markCreatedThisSession());
    resolveDeployment(DEPLOYMENT);
    rerender({ id: APP_ID });

    expect(result.current.wasCreatedThisSession).toBe(true);
    expect(result.current.deployment).toBe(DEPLOYMENT);
    expect(result.current.metadata.values.name).toBe('Typed');
  });

  it('reseeds with the defaults of the kind a pending schema list resolves to', () => {
    const resolvedDefaults = { ...DEFAULT_METADATA, version: '2.0.0' };
    const { result, rerender } = renderHook(
      ({
        defaultMetadata,
      }: {
        defaultMetadata: DeploymentCreationFormValues;
      }) =>
        useApplicationMetadataForm({
          appId: '',
          isEditMode: false,
          defaultMetadata,
          metadataValidation: {},
        }),
      { initialProps: { defaultMetadata: DEFAULT_METADATA } },
    );

    rerender({ defaultMetadata: resolvedDefaults });

    expect(result.current.metadata.values).toEqual(resolvedDefaults);
  });

  it('applies the stored-version rule only in edit mode', () => {
    const { result, rerender } = renderMetadataForm();
    act(() => result.current.metadata.setValues({ version: LEGACY_VERSION }));
    expect(result.current.metadata.errorCodes.version).toBeDefined();

    rerender({ id: APP_ID });

    expect(result.current.metadata.values.version).toBe(LEGACY_VERSION);
    expect(result.current.metadata.errorCodes.version).toBeUndefined();
  });

  it('keeps markCreatedThisSession stable', () => {
    const { result, rerender } = renderMetadataForm(APP_ID);
    const { markCreatedThisSession } = result.current;

    act(() => markCreatedThisSession());
    rerender({ id: APP_ID });

    expect(result.current.markCreatedThisSession).toBe(markCreatedThisSession);
  });
});
