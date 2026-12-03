import {
  type DeploymentCreationFormErrorCodes,
  type DeploymentCreationFormValues,
  DeploymentCreationFieldErrorCode,
  MetadataField,
} from '@epam/ai-dial-builder-form';
import { act, renderHook } from '@testing-library/react';
import type { TFunction } from 'i18next';
import { describe, expect, it, vi } from 'vitest';
import { AppsEditorI18nKeys } from '../../../constants/translation-keys';
import { translateDeploymentCreationErrors } from '../../../utils/entity-field-validation';
import { useApplicationNameConflict } from '../useApplicationNameConflict';

const t = ((key: string) => key) as unknown as TFunction;

const VALUES: DeploymentCreationFormValues = {
  name: 'My app',
  description: '',
  iconUrl: '',
  version: '1.0.0',
  topics: [],
  otherLocales: [],
};
const CONFLICT = {
  name: 'My app',
  version: '1.0.0',
  messageKey: AppsEditorI18nKeys.ErrorNameConflictAgent,
};

interface HookProps {
  values?: DeploymentCreationFormValues;
  visibleErrorCodes?: DeploymentCreationFormErrorCodes;
}

const renderNameConflict = (markTouched = vi.fn()) =>
  renderHook(
    ({ values = VALUES, visibleErrorCodes = {} }: HookProps) =>
      useApplicationNameConflict({
        metadata: { values, visibleErrorCodes, markTouched },
        t,
      }),
    { initialProps: {} as HookProps },
  );

describe('useApplicationNameConflict', () => {
  it('shows only the translated validation errors while no conflict is recorded', () => {
    const codes = { version: DeploymentCreationFieldErrorCode.InvalidFormat };
    const { result, rerender } = renderNameConflict();

    rerender({ visibleErrorCodes: codes });

    expect(result.current.metadataErrors).toEqual(
      translateDeploymentCreationErrors(codes, t),
    );
    expect(result.current.metadataErrors.name).toBeUndefined();
  });

  it('shows the recorded conflict message on Name', () => {
    const { result } = renderNameConflict();

    act(() => result.current.setConflictedIdentity(CONFLICT));

    expect(result.current.metadataErrors.name).toBe(
      AppsEditorI18nKeys.ErrorNameConflictAgent,
    );
  });

  it('drops the conflict when the trimmed name or version changes and restores it when they match again', () => {
    const { result, rerender } = renderNameConflict();
    act(() => result.current.setConflictedIdentity(CONFLICT));

    rerender({ values: { ...VALUES, name: 'Other app' } });
    expect(result.current.metadataErrors.name).toBeUndefined();

    rerender({ values: { ...VALUES, version: '2.0.0' } });
    expect(result.current.metadataErrors.name).toBeUndefined();

    rerender({ values: { ...VALUES, name: '  My app ', version: ' 1.0.0' } });
    expect(result.current.metadataErrors.name).toBe(
      AppsEditorI18nKeys.ErrorNameConflictAgent,
    );
  });

  it('keeps a Name validation error over the conflict', () => {
    const codes = { name: DeploymentCreationFieldErrorCode.TooLong };
    const { result, rerender } = renderNameConflict();
    act(() => result.current.setConflictedIdentity(CONFLICT));

    rerender({ visibleErrorCodes: codes });

    expect(result.current.metadataErrors.name).toBe(
      translateDeploymentCreationErrors(codes, t).name,
    );
  });

  it('marks Name and Version touched on blur', () => {
    const markTouched = vi.fn();
    const { result } = renderNameConflict(markTouched);

    result.current.handleNameBlur();
    result.current.handleVersionBlur();

    expect(markTouched).toHaveBeenNthCalledWith(1, MetadataField.Name);
    expect(markTouched).toHaveBeenNthCalledWith(2, MetadataField.Version);
  });
});
