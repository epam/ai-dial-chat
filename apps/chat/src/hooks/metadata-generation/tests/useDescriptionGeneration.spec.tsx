import { MetadataGenerationEntityType } from '@epam/ai-dial-chat-api-client';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateDescription } from '../../../server-api/metadata-generation.api';
import { useIsTextRefinementAvailable } from '../../useTextRefinementCallback';
import { useDescriptionGeneration } from '../useDescriptionGeneration';

vi.mock('../../../server-api/metadata-generation.api', () => ({
  generateDescription: vi.fn(),
}));
vi.mock('../../useTextRefinementCallback', () => ({
  useIsTextRefinementAvailable: vi.fn(),
}));

describe('useDescriptionGeneration', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(useIsTextRefinementAvailable).mockReturnValue(true);
    vi.mocked(generateDescription).mockResolvedValue('Generated');
  });

  const setup = (
    entityType: MetadataGenerationEntityType = MetadataGenerationEntityType.Application,
  ) =>
    renderHook(
      (type: MetadataGenerationEntityType) => useDescriptionGeneration(type),
      { initialProps: entityType },
    );

  it('generates from the passed name and tags in the UI language', async () => {
    const signal = new AbortController().signal;
    const { result } = setup();

    await expect(
      result.current?.({ name: 'Travel Helper', topics: ['travel'] }, signal),
    ).resolves.toBe('Generated');

    expect(generateDescription).toHaveBeenCalledWith(
      'application',
      'Travel Helper',
      ['travel'],
      'en',
      signal,
    );
  });

  it('passes a generation failure to the caller', async () => {
    const error = new Error('Unavailable');
    vi.mocked(generateDescription).mockRejectedValue(error);
    const { result } = setup();

    await expect(
      result.current?.(
        { name: 'Name', topics: [] },
        new AbortController().signal,
      ),
    ).rejects.toBe(error);
  });

  it('is undefined while AI text capability is unavailable', () => {
    vi.mocked(useIsTextRefinementAvailable).mockReturnValue(false);
    const { result } = setup();

    expect(result.current).toBeUndefined();
  });

  it('keeps one callback across re-renders and renews it with the entity type', () => {
    const { result, rerender } = setup();
    const first = result.current;

    rerender(MetadataGenerationEntityType.Application);
    expect(result.current).toBe(first);

    rerender(MetadataGenerationEntityType.Toolset);
    expect(result.current).not.toBe(first);
  });
});
