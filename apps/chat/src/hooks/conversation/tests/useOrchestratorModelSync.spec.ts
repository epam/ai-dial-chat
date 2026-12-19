import type { Message } from '@epam/ai-dial-chat-shared';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useOrchestratorModelSync } from '../useOrchestratorModelSync';

const ID = 'conversations/b/a';
const MESSAGES = [
  {
    role: 'user',
    content: 'hi',
    timestamp: '2024-01-01T00:00:00.000Z',
    custom_content: { configuration_value: { orchestrator_model: 'gpt-4o' } },
  },
] as Message[];

describe('useOrchestratorModelSync', () => {
  it('restores the pick once per conversation id', () => {
    const restoreOrchestratorModelSelection = vi.fn();
    const { result } = renderHook(() =>
      useOrchestratorModelSync({ restoreOrchestratorModelSelection }),
    );

    act(() => result.current(ID, MESSAGES));
    act(() => result.current(ID, MESSAGES));

    expect(restoreOrchestratorModelSelection).toHaveBeenCalledOnce();
    expect(restoreOrchestratorModelSelection).toHaveBeenCalledWith(
      {
        orchestrator_model: 'gpt-4o',
      },
      undefined,
    );
  });

  it('restores again when a different conversation id loads', () => {
    const restoreOrchestratorModelSelection = vi.fn();
    const { result } = renderHook(() =>
      useOrchestratorModelSync({ restoreOrchestratorModelSelection }),
    );

    act(() => result.current(ID, MESSAGES));
    act(() => result.current('conversations/b/other', []));

    expect(restoreOrchestratorModelSelection).toHaveBeenCalledTimes(2);
    expect(restoreOrchestratorModelSelection).toHaveBeenLastCalledWith(
      undefined,
      undefined,
    );
  });
});
