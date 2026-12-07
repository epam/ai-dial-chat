import { MetadataGenerationIconEntityType } from '@epam/ai-dial-chat-api-client';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorI18nKeys } from '../../../constants/translation-keys';
import { generateIcon } from '../../../server-api/metadata-generation.api';
import { useIsIconGenerationAvailable } from '../../useTextRefinementCallback';
import { useIconGeneration } from '../useIconGeneration';

vi.mock('../../../server-api/metadata-generation.api', () => ({
  generateIcon: vi.fn(),
}));
vi.mock('../../useTextRefinementCallback', () => ({
  useIsIconGenerationAvailable: vi.fn(),
}));

const values = {
  name: 'Travel Helper',
  version: '1.0.0',
  iconUrl: '',
  description: 'Helps with travel.',
  topics: ['travel'],
  otherLocales: [],
};

describe('useIconGeneration', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(useIsIconGenerationAvailable).mockReturnValue(true);
    vi.mocked(generateIcon).mockResolvedValue('files/b/icon.svg');
  });

  const setup = (isDisabled = false) =>
    renderHook(
      ({ disabled }: { disabled: boolean }) =>
        useIconGeneration(MetadataGenerationIconEntityType.Toolset, disabled),
      { initialProps: { disabled: isDisabled } },
    );

  it('is undefined while icon generation is unavailable', () => {
    vi.mocked(useIsIconGenerationAvailable).mockReturnValue(false);

    expect(setup().result.current).toBeUndefined();
  });

  it('supplies the translated labels and the disabled state', () => {
    const { result } = setup(true);

    expect(result.current?.isDisabled).toBe(true);
    expect(result.current?.labels).toEqual({
      generateLabel: EditorI18nKeys.GenerateIconButtonLabel,
      generatingLabel: EditorI18nKeys.GenerateIconPending,
      errorLabel: EditorI18nKeys.GenerateIconError,
      successAriaLabel: EditorI18nKeys.GenerateIconSuccess,
    });
  });

  it('generates from the values the form passes and resolves with the icon reference', async () => {
    const signal = new AbortController().signal;
    const { result } = setup();

    await expect(result.current?.onGenerate(values, signal)).resolves.toBe(
      'files/b/icon.svg',
    );

    expect(generateIcon).toHaveBeenCalledWith(
      'toolset',
      'Travel Helper',
      'Helps with travel.',
      ['travel'],
      signal,
    );
  });

  it('keeps the same wiring object across re-renders with unchanged inputs', () => {
    const { result, rerender } = setup();
    const first = result.current;

    rerender({ disabled: false });
    expect(result.current).toBe(first);

    rerender({ disabled: true });
    expect(result.current).not.toBe(first);
  });
});
