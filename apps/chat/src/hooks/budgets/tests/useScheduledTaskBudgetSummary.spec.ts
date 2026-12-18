import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildUserBudgetsValue,
  makeBudget,
  useUserBudgetsContext,
} from '../../../context/tests/user-budgets-context-mock';
import { useScheduledTaskBudgetSummary } from '../useScheduledTaskBudgetSummary';

const mocks = vi.hoisted(() => ({ list: vi.fn() }));

vi.mock(
  '../../../context/UserBudgetsContext',
  async () => import('../../../context/tests/user-budgets-context-mock'),
);
vi.mock('../../../server-api/scheduled-tasks.api', () => ({
  listScheduledTaskBudgets: () => mocks.list(),
}));

const personal = makeBudget('ORG/personal');
const teamA = makeBudget('PRJ/team-a');

const holdWithPick = (pick: string | null) =>
  useUserBudgetsContext.mockReturnValue(
    buildUserBudgetsValue([personal, teamA], pick),
  );

describe('useScheduledTaskBudgetSummary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    holdWithPick('PRJ/team-a');
    mocks.list.mockResolvedValue({
      tasks: [
        { id: 't1', displayName: 'One', budget: null },
        { id: 't2', displayName: 'Two', budget: 'ORG/personal' },
      ],
    });
  });

  it('answers at once, without a request, with the held Chats budget as the effective default', () => {
    const { result } = renderHook(() => useScheduledTaskBudgetSummary());

    expect(result.current.isLoading).toBe(false);
    expect(result.current.summary).toEqual({
      defaultBudget: null,
      effectiveDefaultBudget: 'PRJ/team-a',
    });
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it('has no effective default when the Chats budget is not held or not set', () => {
    holdWithPick('PRJ/old');
    expect(
      renderHook(() => useScheduledTaskBudgetSummary()).result.current.summary
        ?.effectiveDefaultBudget,
    ).toBeNull();

    holdWithPick(null);
    expect(
      renderHook(() => useScheduledTaskBudgetSummary()).result.current.summary
        ?.effectiveDefaultBudget,
    ).toBeNull();
  });

  it('counts the live tasks from the per-task list when asked', async () => {
    const { result } = renderHook(() =>
      useScheduledTaskBudgetSummary({ includeTaskCount: true }),
    );

    expect(result.current.isLoading).toBe(true);
    expect(result.current.summary).toBeUndefined();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.summary?.taskCount).toBe(2);
    expect(result.current.error).toBeUndefined();
  });

  it('reads nothing while disabled', () => {
    const { result } = renderHook(() =>
      useScheduledTaskBudgetSummary({
        includeTaskCount: true,
        isEnabled: false,
      }),
    );

    expect(result.current.isLoading).toBe(false);
    expect(result.current.summary).toBeUndefined();
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it('reports a failure as an error and clears the loading flag', async () => {
    mocks.list.mockRejectedValue(new Error('down'));

    const { result } = renderHook(() =>
      useScheduledTaskBudgetSummary({ includeTaskCount: true }),
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error?.message).toBe('down');
    expect(result.current.summary).toBeUndefined();
  });

  it('wraps a rejection that is not an Error', async () => {
    mocks.list.mockRejectedValue('nope');

    const { result } = renderHook(() =>
      useScheduledTaskBudgetSummary({ includeTaskCount: true }),
    );

    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
  });

  it('reads again on reload', async () => {
    const { result } = renderHook(() =>
      useScheduledTaskBudgetSummary({ includeTaskCount: true }),
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.reload());

    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2));
  });
});
