import type { ScheduledTaskBudgetSummaryDto } from '@epam/ai-dial-chat-api-client';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getScheduledTaskBudgetSummary } from '../../../server-api/scheduled-tasks.api';
import { useScheduledTaskBudgetSummary } from '../useScheduledTaskBudgetSummary';

vi.mock('../../../server-api/scheduled-tasks.api', () => ({
  getScheduledTaskBudgetSummary: vi.fn(),
}));

const SUMMARY: ScheduledTaskBudgetSummaryDto = {
  defaultBudget: 'PRJ/team-a',
  effectiveDefaultBudget: 'PRJ/team-a',
  syncPending: false,
};

describe('useScheduledTaskBudgetSummary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('makes the light read by default and reports the summary', async () => {
    vi.mocked(getScheduledTaskBudgetSummary).mockResolvedValue(SUMMARY);

    const { result } = renderHook(() => useScheduledTaskBudgetSummary());

    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.summary).toBe(SUMMARY);
    expect(result.current.error).toBeUndefined();
    expect(getScheduledTaskBudgetSummary).toHaveBeenCalledWith(false);
  });

  it('asks for the task count when requested', async () => {
    vi.mocked(getScheduledTaskBudgetSummary).mockResolvedValue({
      ...SUMMARY,
      taskCount: 6,
    });

    const { result } = renderHook(() =>
      useScheduledTaskBudgetSummary({ includeTaskCount: true }),
    );

    await waitFor(() => expect(result.current.summary?.taskCount).toBe(6));
    expect(getScheduledTaskBudgetSummary).toHaveBeenCalledWith(true);
  });

  it('reads nothing while disabled', () => {
    const { result } = renderHook(() =>
      useScheduledTaskBudgetSummary({ isEnabled: false }),
    );

    expect(result.current.isLoading).toBe(false);
    expect(getScheduledTaskBudgetSummary).not.toHaveBeenCalled();
  });

  it('reports a failure as an error and clears the loading flag', async () => {
    vi.mocked(getScheduledTaskBudgetSummary).mockRejectedValue(
      new Error('down'),
    );

    const { result } = renderHook(() => useScheduledTaskBudgetSummary());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error?.message).toBe('down');
    expect(result.current.summary).toBeUndefined();
  });

  it('wraps a rejection that is not an Error', async () => {
    vi.mocked(getScheduledTaskBudgetSummary).mockRejectedValue('nope');

    const { result } = renderHook(() => useScheduledTaskBudgetSummary());

    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
  });

  it('reads again on reload', async () => {
    vi.mocked(getScheduledTaskBudgetSummary).mockResolvedValue(SUMMARY);
    const { result } = renderHook(() => useScheduledTaskBudgetSummary());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.reload());

    await waitFor(() =>
      expect(getScheduledTaskBudgetSummary).toHaveBeenCalledTimes(2),
    );
  });

  it('never writes the state of a read that was superseded', async () => {
    let resolveFirst: (value: ScheduledTaskBudgetSummaryDto) => void = () =>
      undefined;
    vi.mocked(getScheduledTaskBudgetSummary)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
      )
      .mockResolvedValueOnce({ ...SUMMARY, effectiveDefaultBudget: 'ORG/new' });
    const { result, rerender } = renderHook(
      ({ includeTaskCount }) =>
        useScheduledTaskBudgetSummary({ includeTaskCount }),
      { initialProps: { includeTaskCount: false } },
    );

    rerender({ includeTaskCount: true });
    await waitFor(() =>
      expect(result.current.summary?.effectiveDefaultBudget).toBe('ORG/new'),
    );
    await act(async () => resolveFirst(SUMMARY));

    expect(result.current.summary?.effectiveDefaultBudget).toBe('ORG/new');
  });

  it('never writes state after unmount', async () => {
    let resolveRead: (value: ScheduledTaskBudgetSummaryDto) => void = () =>
      undefined;
    vi.mocked(getScheduledTaskBudgetSummary).mockReturnValue(
      new Promise((resolve) => {
        resolveRead = resolve;
      }),
    );
    const { unmount } = renderHook(() => useScheduledTaskBudgetSummary());

    unmount();

    await expect(
      act(async () => resolveRead(SUMMARY)),
    ).resolves.toBeUndefined();
  });
});
