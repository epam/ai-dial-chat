import { MetadataGenerationEntityType } from '@epam/ai-dial-chat-api-client';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateDescription } from '../../../server-api/metadata-generation.api';
import { useDescriptionGeneration } from '../useDescriptionGeneration';

vi.mock('../../../server-api/metadata-generation.api', () => ({
  generateDescription: vi.fn(),
}));

const getInputs = () => ({ name: 'Travel Helper', topics: ['travel', 'hr'] });

describe('useDescriptionGeneration', () => {
  const onRefine = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    onRefine.mockResolvedValue('Refined');
    vi.mocked(generateDescription).mockResolvedValue('Generated');
  });

  const setup = (refine: typeof onRefine | null = onRefine) =>
    renderHook(
      (props: { refine: typeof onRefine | null }) =>
        useDescriptionGeneration({
          entityType: MetadataGenerationEntityType.Application,
          onRefine: props.refine ?? undefined,
          getInputs,
        }),
      { initialProps: { refine } as { refine: typeof onRefine | null } },
    );

  it('generates from the name and tags when the value is empty', async () => {
    const signal = new AbortController().signal;
    const { result } = setup();

    await expect(
      result.current.onRefineDescription?.('', signal),
    ).resolves.toBe('Generated');

    expect(generateDescription).toHaveBeenCalledWith(
      'application',
      'Travel Helper',
      ['travel', 'hr'],
      signal,
    );
    expect(onRefine).not.toHaveBeenCalled();
  });

  it('generates when the value is only whitespace', async () => {
    const { result } = setup();

    await result.current.onRefineDescription?.(
      '  \n',
      new AbortController().signal,
    );

    expect(generateDescription).toHaveBeenCalledOnce();
    expect(onRefine).not.toHaveBeenCalled();
  });

  it('refines text through the editor callback and generates nothing', async () => {
    const signal = new AbortController().signal;
    const { result } = setup();

    await expect(
      result.current.onRefineDescription?.('My draft', signal),
    ).resolves.toBe('Refined');

    expect(onRefine).toHaveBeenCalledWith('My draft', signal);
    expect(generateDescription).not.toHaveBeenCalled();
  });

  it('forwards the caller signal so aborting it cancels the generation', async () => {
    const controller = new AbortController();
    const { result } = setup();

    await result.current.onRefineDescription?.('', controller.signal);

    const forwarded = vi.mocked(generateDescription).mock.calls[0][3];
    expect(forwarded).toBe(controller.signal);
    controller.abort();
    expect(forwarded.aborted).toBe(true);
  });

  it('passes a generation failure to the caller', async () => {
    const error = new Error('Unavailable');
    vi.mocked(generateDescription).mockRejectedValue(error);
    const { result } = setup();

    await expect(
      result.current.onRefineDescription?.('', new AbortController().signal),
    ).rejects.toBe(error);
  });

  it('reads the latest name and tags at call time', async () => {
    let name = 'First';
    const { result } = renderHook(() =>
      useDescriptionGeneration({
        entityType: MetadataGenerationEntityType.Toolset,
        onRefine,
        getInputs: () => ({ name, topics: [] }),
      }),
    );
    name = 'Second';

    await result.current.onRefineDescription?.(
      '',
      new AbortController().signal,
    );

    expect(generateDescription).toHaveBeenCalledWith(
      'toolset',
      'Second',
      [],
      expect.any(AbortSignal),
    );
  });

  it('is unavailable without the editor refine callback', () => {
    const { result } = setup(null);

    expect(result.current.onRefineDescription).toBeUndefined();
    expect(result.current.isGenerationAvailable).toBe(false);
  });

  it('is available with the editor refine callback', () => {
    const { result } = setup();

    expect(result.current.isGenerationAvailable).toBe(true);
  });

  it('keeps one callback across re-renders and renews it when availability changes', () => {
    const { result, rerender } = setup();
    const first = result.current.onRefineDescription;

    rerender({ refine: onRefine });
    expect(result.current.onRefineDescription).toBe(first);

    rerender({ refine: null });
    expect(result.current.onRefineDescription).toBeUndefined();
  });
});
