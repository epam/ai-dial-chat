import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useScheduledTaskBudgetRepair } from '../useScheduledTaskBudgetRepair';

const mocks = vi.hoisted(() => ({
  summaryState: { summary: undefined as unknown },
  summaryOptions: vi.fn(),
  save: vi.fn(),
}));

vi.mock('../useScheduledTaskBudgetSummary', () => ({
  useScheduledTaskBudgetSummary: (options: unknown) => {
    mocks.summaryOptions(options);
    return mocks.summaryState;
  },
}));
vi.mock('../../../server-api/scheduled-tasks.api', () => ({
  saveScheduledTaskBudgets: mocks.save,
}));

const summaryOf = (syncPending: boolean) => ({
  defaultBudget: null,
  effectiveDefaultBudget: null,
  syncPending,
});

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('useScheduledTaskBudgetRepair', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.summaryState = { summary: undefined };
    mocks.save.mockResolvedValue({ updated: [], failed: [] });
  });

  it('reads the light summary, with no task count, only while enabled', () => {
    renderHook(() =>
      useScheduledTaskBudgetRepair({ isEnabled: true, onRepaired: vi.fn() }),
    );
    expect(mocks.summaryOptions).toHaveBeenLastCalledWith({ isEnabled: true });

    renderHook(() =>
      useScheduledTaskBudgetRepair({ isEnabled: false, onRepaired: vi.fn() }),
    );
    expect(mocks.summaryOptions).toHaveBeenLastCalledWith({ isEnabled: false });
  });

  it('sends one empty save, in the background, when the summary reports a pending sync', async () => {
    mocks.summaryState = { summary: summaryOf(true) };
    const { rerender } = renderHook(() =>
      useScheduledTaskBudgetRepair({ isEnabled: true, onRepaired: vi.fn() }),
    );
    rerender();
    await flush();

    expect(mocks.save).toHaveBeenCalledExactlyOnceWith({});
  });

  it('sends nothing when no sync is pending', async () => {
    mocks.summaryState = { summary: summaryOf(false) };
    renderHook(() =>
      useScheduledTaskBudgetRepair({ isEnabled: true, onRepaired: vi.fn() }),
    );
    await flush();

    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('sends nothing while disabled, even for a pending summary', async () => {
    mocks.summaryState = { summary: summaryOf(true) };
    renderHook(() =>
      useScheduledTaskBudgetRepair({ isEnabled: false, onRepaired: vi.fn() }),
    );
    await flush();

    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('reports a repair that rewrote schedules and stays quiet when none was written', async () => {
    mocks.summaryState = { summary: summaryOf(true) };
    mocks.save.mockResolvedValueOnce({ updated: ['t1'], failed: [] });
    const onRepaired = vi.fn();
    renderHook(() =>
      useScheduledTaskBudgetRepair({ isEnabled: true, onRepaired }),
    );
    await flush();
    expect(onRepaired).toHaveBeenCalledOnce();

    mocks.summaryState = { summary: summaryOf(true) };
    const quiet = vi.fn();
    mocks.save.mockResolvedValueOnce({ updated: [], failed: [] });
    renderHook(() =>
      useScheduledTaskBudgetRepair({ isEnabled: true, onRepaired: quiet }),
    );
    await flush();
    expect(quiet).not.toHaveBeenCalled();
  });

  it('ignores a failed repair', async () => {
    mocks.summaryState = { summary: summaryOf(true) };
    mocks.save.mockRejectedValue(new Error('502'));
    const onRepaired = vi.fn();

    expect(() =>
      renderHook(() =>
        useScheduledTaskBudgetRepair({ isEnabled: true, onRepaired }),
      ),
    ).not.toThrow();
    await flush();

    expect(onRepaired).not.toHaveBeenCalled();
  });

  it('repairs again for a fresh summary read after a sign-in', async () => {
    mocks.summaryState = { summary: summaryOf(true) };
    const { rerender } = renderHook(
      ({ isEnabled }) =>
        useScheduledTaskBudgetRepair({ isEnabled, onRepaired: vi.fn() }),
      { initialProps: { isEnabled: true } },
    );
    await flush();

    mocks.summaryState = { summary: summaryOf(true) };
    rerender({ isEnabled: true });
    await flush();

    expect(mocks.save).toHaveBeenCalledTimes(2);
  });
});
