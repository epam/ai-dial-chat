import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPrompt } from '../../../server-api/prompts.api';
import { usePromptEditorLoader } from '../usePromptEditorLoader';

vi.mock('../../../server-api/prompts.api', () => ({
  getPrompt: vi.fn(),
}));

const DTO = {
  name: 'Greeting',
  description: undefined,
  content: 'Hello',
  isMy: true,
  folderId: 'prompts/bucket/team',
};

describe('usePromptEditorLoader', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads the edited prompt into form values and ownership facts', async () => {
    vi.mocked(getPrompt).mockResolvedValue(DTO as never);

    const { result } = renderHook(() =>
      usePromptEditorLoader({
        isPromptsEnabled: true,
        promptId: 'prompt-1',
        loadAttempt: 0,
      }),
    );

    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(getPrompt).toHaveBeenCalledWith('prompt-1');
    expect(result.current.loadedValues).toEqual({
      name: 'Greeting',
      description: '',
      content: 'Hello',
    });
    expect(result.current.loadedPrompt).toEqual({
      isMy: true,
      folderPath: ['prompts', 'bucket', 'team'],
    });
  });

  it('loads nothing in create mode or while prompts are disabled', () => {
    const { result: create } = renderHook(() =>
      usePromptEditorLoader({
        isPromptsEnabled: true,
        promptId: undefined,
        loadAttempt: 0,
      }),
    );
    renderHook(() =>
      usePromptEditorLoader({
        isPromptsEnabled: false,
        promptId: 'prompt-1',
        loadAttempt: 0,
      }),
    );

    expect(create.current.isLoading).toBe(false);
    expect(getPrompt).not.toHaveBeenCalled();
  });

  it('keeps a failure and retries when the load attempt changes', async () => {
    const failure = new Error('offline');
    vi.mocked(getPrompt)
      .mockRejectedValueOnce(failure)
      .mockResolvedValueOnce(DTO as never);

    const { result, rerender } = renderHook(
      ({ loadAttempt }) =>
        usePromptEditorLoader({
          isPromptsEnabled: true,
          promptId: 'prompt-1',
          loadAttempt,
        }),
      { initialProps: { loadAttempt: 0 } },
    );
    await waitFor(() => expect(result.current.loadError).toBe(failure));

    rerender({ loadAttempt: 1 });
    await waitFor(() => expect(result.current.loadedValues).toBeDefined());
    expect(result.current.loadError).toBeNull();
  });

  it('ignores a load superseded by another prompt', async () => {
    let resolveFirst: (dto: unknown) => void = () => undefined;
    vi.mocked(getPrompt)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirst = resolve;
        }) as never,
      )
      .mockResolvedValueOnce({ ...DTO, name: 'Second' } as never);

    const { result, rerender } = renderHook(
      ({ promptId }) =>
        usePromptEditorLoader({
          isPromptsEnabled: true,
          promptId,
          loadAttempt: 0,
        }),
      { initialProps: { promptId: 'prompt-1' } },
    );
    rerender({ promptId: 'prompt-2' });
    await waitFor(() =>
      expect(result.current.loadedValues?.name).toBe('Second'),
    );
    await act(async () => {
      resolveFirst(DTO);
    });

    expect(result.current.loadedValues?.name).toBe('Second');
  });
});
