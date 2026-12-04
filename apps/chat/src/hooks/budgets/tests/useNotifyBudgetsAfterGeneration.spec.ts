import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useNotifyBudgetsAfterGeneration } from '../useNotifyBudgetsAfterGeneration';

const notifyGenerationCompleted = vi.fn();

vi.mock('../../../context/UserBudgetsContext', () => ({
  useUserBudgetsContext: () => ({ notifyGenerationCompleted }),
}));

describe('useNotifyBudgetsAfterGeneration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('notifies once when streaming goes from on to off', () => {
    const { rerender } = renderHook(
      ({ isStreaming }) => useNotifyBudgetsAfterGeneration(isStreaming),
      { initialProps: { isStreaming: true } },
    );
    expect(notifyGenerationCompleted).not.toHaveBeenCalled();

    rerender({ isStreaming: false });
    rerender({ isStreaming: false });

    expect(notifyGenerationCompleted).toHaveBeenCalledTimes(1);
  });

  it('does not notify on mount, whatever the flag is', () => {
    renderHook(() => useNotifyBudgetsAfterGeneration(false));
    renderHook(() => useNotifyBudgetsAfterGeneration(true));

    expect(notifyGenerationCompleted).not.toHaveBeenCalled();
  });

  it('does not notify when streaming goes from off to on', () => {
    const { rerender } = renderHook(
      ({ isStreaming }) => useNotifyBudgetsAfterGeneration(isStreaming),
      { initialProps: { isStreaming: false } },
    );

    rerender({ isStreaming: true });

    expect(notifyGenerationCompleted).not.toHaveBeenCalled();
  });

  it('notifies again after a second response', () => {
    const { rerender } = renderHook(
      ({ isStreaming }) => useNotifyBudgetsAfterGeneration(isStreaming),
      { initialProps: { isStreaming: true } },
    );

    rerender({ isStreaming: false });
    rerender({ isStreaming: true });
    rerender({ isStreaming: false });

    expect(notifyGenerationCompleted).toHaveBeenCalledTimes(2);
  });
});
