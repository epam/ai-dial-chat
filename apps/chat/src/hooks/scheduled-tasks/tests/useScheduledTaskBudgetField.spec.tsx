import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  holdBudgets,
  makeBudget,
} from '../../../context/tests/user-budgets-context-mock';
import { getScheduledTaskBudgetSummary } from '../../../server-api/scheduled-tasks.api';
import { useScheduledTaskBudgetField } from '../useScheduledTaskBudgetField';

vi.mock(
  '../../../context/UserBudgetsContext',
  async () => import('../../../context/tests/user-budgets-context-mock'),
);

vi.mock('../../../server-api/scheduled-tasks.api', () => ({
  getScheduledTaskBudgetSummary: vi.fn(),
}));

const personal = makeBudget('ORG/personal', 'Personal');
const teamA = makeBudget('PRJ/team-a', 'Team A');

describe('useScheduledTaskBudgetField', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    holdBudgets([]);
    vi.mocked(getScheduledTaskBudgetSummary).mockResolvedValue({
      defaultBudget: null,
      effectiveDefaultBudget: 'PRJ/team-a',
      syncPending: false,
    });
  });

  it('builds no group for a user who holds no budget and reads no summary', () => {
    const { result } = renderHook(() => useScheduledTaskBudgetField());

    expect(result.current).toBeUndefined();
    expect(getScheduledTaskBudgetSummary).not.toHaveBeenCalled();
  });

  it('builds a read-only group for one budget without reading the summary', () => {
    holdBudgets([personal]);

    const { result } = renderHook(() => useScheduledTaskBudgetField());

    expect(result.current?.isReadOnly).toBe(true);
    expect(result.current?.readOnlyDisplay).toMatchObject({
      id: 'ORG/personal',
      title: 'Personal',
      costObject: 'ORG',
    });
    expect(getScheduledTaskBudgetSummary).not.toHaveBeenCalled();
  });

  it('lists several budgets in order and marks the group loading until the summary answers', async () => {
    holdBudgets([personal, teamA]);

    const { result } = renderHook(() => useScheduledTaskBudgetField());

    expect(result.current?.options.map((option) => option.id)).toEqual([
      'ORG/personal',
      'PRJ/team-a',
    ]);
    expect(result.current?.isLoading).toBe(true);
    await waitFor(() => expect(result.current?.isLoading).toBe(false));
    expect(result.current?.defaultBudget?.id).toBe('PRJ/team-a');
    expect(getScheduledTaskBudgetSummary).toHaveBeenCalledWith(false);
  });

  it('leaves the default unnamed when the effective default is not a listed budget', async () => {
    holdBudgets([personal, teamA]);
    vi.mocked(getScheduledTaskBudgetSummary).mockResolvedValue({
      defaultBudget: 'PRJ/old',
      effectiveDefaultBudget: null,
      syncPending: false,
    });

    const { result } = renderHook(() => useScheduledTaskBudgetField());

    await waitFor(() => expect(result.current?.isLoading).toBe(false));
    expect(result.current?.defaultBudget).toBeUndefined();
  });

  it('keeps the field usable with an unnamed default when the summary fails', async () => {
    holdBudgets([personal, teamA]);
    vi.mocked(getScheduledTaskBudgetSummary).mockRejectedValue(
      new Error('down'),
    );

    const { result } = renderHook(() => useScheduledTaskBudgetField());

    await waitFor(() => expect(result.current?.isLoading).toBe(false));
    expect(result.current?.defaultBudget).toBeUndefined();
    expect(result.current?.options).toHaveLength(2);
  });

  it('splits the translated Default option around the budget name and fills the labels', () => {
    holdBudgets([personal, teamA]);

    const { result } = renderHook(() => useScheduledTaskBudgetField());

    expect(result.current?.labels).toMatchObject({
      label: 'scheduledTasks.form.budgetLabel',
      loadingLabel: 'scheduledTasks.form.budgetLoading',
      defaultOptionNone: 'settings.budgets.defaultOptionNone',
    });
  });

  it('returns the same group while nothing it depends on changes', async () => {
    holdBudgets([personal, teamA]);
    const { result, rerender } = renderHook(() =>
      useScheduledTaskBudgetField(),
    );
    await waitFor(() => expect(result.current?.isLoading).toBe(false));
    const first = result.current;

    rerender();

    expect(result.current).toBe(first);
  });
});
