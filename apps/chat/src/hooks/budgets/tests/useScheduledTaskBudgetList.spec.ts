import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useScheduledTaskBudgetList } from '../useScheduledTaskBudgetList';

const mocks = vi.hoisted(() => ({ list: vi.fn(), save: vi.fn() }));

vi.mock('../../../server-api/scheduled-tasks.api', () => ({
  listScheduledTaskBudgets: (signal?: AbortSignal) => mocks.list(signal),
  saveScheduledTaskBudgets: (body: unknown) => mocks.save(body),
}));

const item = (id: string) => ({
  id,
  displayName: `Task ${id}`,
  budget: null,
});

describe('useScheduledTaskBudgetList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.list.mockResolvedValue({ tasks: [item('t1'), item('t2')] });
  });

  it('reads nothing while disabled', () => {
    const { result } = renderHook(() =>
      useScheduledTaskBudgetList({ isEnabled: false }),
    );

    expect(mocks.list).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.tasks).toEqual([]);
  });

  it('is loading from the render that enables it, then holds the tasks in the answer order', async () => {
    const { result, rerender } = renderHook(
      ({ isEnabled }) => useScheduledTaskBudgetList({ isEnabled }),
      { initialProps: { isEnabled: false } },
    );

    rerender({ isEnabled: true });
    expect(result.current.isLoading).toBe(true);
    expect(result.current.hasError).toBe(false);

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.tasks.map((task) => task.id)).toEqual(['t1', 't2']);
  });

  it('reads once and reuses the list across re-renders while it stays enabled', async () => {
    const { result, rerender } = renderHook(() =>
      useScheduledTaskBudgetList({ isEnabled: true }),
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    rerender();

    expect(mocks.list).toHaveBeenCalledOnce();
  });

  it('reports a failure and reads again on retry', async () => {
    mocks.list.mockRejectedValueOnce(new Error('502'));
    const { result } = renderHook(() =>
      useScheduledTaskBudgetList({ isEnabled: true }),
    );
    await waitFor(() => expect(result.current.hasError).toBe(true));
    expect(result.current.isLoading).toBe(false);

    act(() => result.current.retry());
    expect(result.current.isLoading).toBe(true);
    expect(result.current.hasError).toBe(false);

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasError).toBe(false);
    expect(result.current.tasks).toHaveLength(2);
    expect(mocks.list).toHaveBeenCalledTimes(2);
  });

  it('ignores an answer that arrives after the hook is disabled', async () => {
    let resolve: (value: unknown) => void = () => undefined;
    mocks.list.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const { result, rerender } = renderHook(
      ({ isEnabled }) => useScheduledTaskBudgetList({ isEnabled }),
      { initialProps: { isEnabled: true } },
    );

    rerender({ isEnabled: false });
    await act(async () => {
      resolve({ tasks: [item('late')] });
    });

    expect(result.current.tasks).toEqual([]);
  });

  it('offers the save call, which sends the body as given', async () => {
    mocks.save.mockResolvedValue({
      updated: ['t1'],
      repauseFailed: [],
      failed: [],
    });
    const { result } = renderHook(() =>
      useScheduledTaskBudgetList({ isEnabled: false }),
    );
    const body = { tasks: [{ id: 't1', budget: null }] };

    await expect(result.current.saveBudgets(body)).resolves.toEqual({
      updated: ['t1'],
      repauseFailed: [],
      failed: [],
    });
    expect(mocks.save).toHaveBeenCalledWith(body);
  });

  it('passes an abort signal and aborts it when the hook unmounts mid-load', async () => {
    let resolveList: (value: unknown) => void = () => undefined;
    mocks.list.mockReturnValue(
      new Promise((resolve) => (resolveList = resolve)),
    );
    const { unmount } = renderHook(() =>
      useScheduledTaskBudgetList({ isEnabled: true }),
    );
    const signal = mocks.list.mock.calls[0][0] as AbortSignal;
    expect(signal.aborted).toBe(false);

    unmount();

    expect(signal.aborted).toBe(true);
    await act(async () => resolveList({ tasks: [] }));
  });

  it('aborts the previous read when a retry starts a new one, and reports no error for it', async () => {
    mocks.list.mockImplementationOnce(
      (signal: AbortSignal) =>
        new Promise((_resolve, reject) =>
          signal.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          ),
        ),
    );
    const { result } = renderHook(() =>
      useScheduledTaskBudgetList({ isEnabled: true }),
    );
    const first = mocks.list.mock.calls[0][0] as AbortSignal;

    act(() => result.current.retry());

    expect(first.aborted).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasError).toBe(false);
    expect(result.current.tasks).toHaveLength(2);
  });
});
