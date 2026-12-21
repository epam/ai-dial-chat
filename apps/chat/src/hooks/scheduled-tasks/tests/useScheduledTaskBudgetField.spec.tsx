import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildUserBudgetsValue,
  holdBudgets,
  makeBudget,
  useUserBudgetsContext,
} from '../../../context/tests/user-budgets-context-mock';
import type { UserBudgetsContextValue } from '../../../context/UserBudgetsContext';
import { useScheduledTaskBudgetField } from '../useScheduledTaskBudgetField';

const mocks = vi.hoisted(() => ({ isBudgetsFeatureOn: true }));

vi.mock('../../../context/AppConfigContext', () => ({
  useFeatureFlag: (key: string) =>
    key === 'scheduledTaskBudgetsEnabled' && mocks.isBudgetsFeatureOn,
}));

vi.mock(
  '../../../context/UserBudgetsContext',
  async () => import('../../../context/tests/user-budgets-context-mock'),
);

const personal = makeBudget('ORG/personal', 'Personal');
const teamA = makeBudget('PRJ/team-a', 'Team A');

const holdWithDefault = (
  tasksDefaultBudget: string | null,
  overrides: Partial<UserBudgetsContextValue> = {},
) =>
  useUserBudgetsContext.mockReturnValue(
    buildUserBudgetsValue([personal, teamA], null, {
      tasksDefaultBudget,
      ...overrides,
    }),
  );

describe('useScheduledTaskBudgetField', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isBudgetsFeatureOn = true;
    holdBudgets([]);
  });

  it('builds no group while the scheduled-task budgets feature is off', () => {
    mocks.isBudgetsFeatureOn = false;
    holdWithDefault('PRJ/team-a');

    const { result } = renderHook(() => useScheduledTaskBudgetField());

    expect(result.current).toBeUndefined();
  });

  it('builds no group for a user who holds no budget', () => {
    const { result } = renderHook(() => useScheduledTaskBudgetField());

    expect(result.current).toBeUndefined();
  });

  it('builds a read-only group for one budget, with the Default it stands for', () => {
    holdBudgets([personal]);
    useUserBudgetsContext.mockReturnValue(
      buildUserBudgetsValue([personal], null, {
        tasksDefaultBudget: 'ORG/personal',
      }),
    );

    const { result } = renderHook(() => useScheduledTaskBudgetField());

    expect(result.current?.isReadOnly).toBe(true);
    expect(result.current).not.toHaveProperty('readOnlyDisplay');
    expect(result.current?.options.map((option) => option.id)).toEqual([
      'ORG/personal',
    ]);
    expect(result.current?.defaultBudget?.id).toBe('ORG/personal');
  });

  describe('before the budgets answer', () => {
    const notLoaded = (overrides: Partial<UserBudgetsContextValue> = {}) =>
      useUserBudgetsContext.mockReturnValue(
        buildUserBudgetsValue([], null, {
          hasLoaded: false,
          isAssignmentsPending: true,
          ...overrides,
        }),
      );

    it('builds a loading group so the field slot shows the skeleton', () => {
      notLoaded();

      const { result } = renderHook(() => useScheduledTaskBudgetField());

      expect(result.current).toMatchObject({ options: [], isLoading: true });
      expect(result.current?.labels?.loadingLabel).toBe(
        'scheduledTasks.form.budgetLoading',
      );
    });

    it('builds no group once the load failed', () => {
      notLoaded({ loadError: new Error('500') });

      const { result } = renderHook(() => useScheduledTaskBudgetField());

      expect(result.current).toBeUndefined();
    });

    it('builds no group when the feature is off, even while loading', () => {
      mocks.isBudgetsFeatureOn = false;
      notLoaded();

      const { result } = renderHook(() => useScheduledTaskBudgetField());

      expect(result.current).toBeUndefined();
    });

    it('drops the group once the budgets loaded empty', () => {
      notLoaded();
      const { result, rerender } = renderHook(() =>
        useScheduledTaskBudgetField(),
      );
      expect(result.current?.isLoading).toBe(true);

      holdBudgets([]);
      rerender();

      expect(result.current).toBeUndefined();
    });
  });

  it('lists several budgets in order and names the Scheduled tasks default as the Default option', () => {
    holdWithDefault('PRJ/team-a');

    const { result } = renderHook(() => useScheduledTaskBudgetField());

    expect(result.current?.options.map((option) => option.id)).toEqual([
      'ORG/personal',
      'PRJ/team-a',
    ]);
    expect(result.current?.isLoading).toBe(false);
    expect(result.current?.defaultBudget?.id).toBe('PRJ/team-a');
  });

  it('leaves the Default option unnamed when nothing resolves', () => {
    holdWithDefault(null);

    const { result } = renderHook(() => useScheduledTaskBudgetField());

    expect(result.current?.defaultBudget).toBeUndefined();
    expect(result.current?.options).toHaveLength(2);
  });

  it('is loading while the assignments are pending and not once they settle', () => {
    holdWithDefault(null, { isAssignmentsPending: true });
    const { result, rerender } = renderHook(() =>
      useScheduledTaskBudgetField(),
    );
    expect(result.current?.isLoading).toBe(true);

    holdWithDefault('PRJ/team-a');
    rerender();

    expect(result.current?.isLoading).toBe(false);
    expect(result.current?.defaultBudget?.id).toBe('PRJ/team-a');
  });

  it('splits the translated Default option around the budget name and fills the labels', () => {
    holdWithDefault(null);

    const { result } = renderHook(() => useScheduledTaskBudgetField());

    expect(result.current?.labels).toMatchObject({
      label: 'scheduledTasks.form.budgetLabel',
      loadingLabel: 'scheduledTasks.form.budgetLoading',
      defaultOptionNone: 'settings.budgets.defaultOptionNone',
    });
  });

  it('returns the same group while nothing it depends on changes', () => {
    const value = buildUserBudgetsValue([personal, teamA], null, {
      tasksDefaultBudget: 'PRJ/team-a',
    });
    useUserBudgetsContext.mockReturnValue(value);
    const { result, rerender } = renderHook(() =>
      useScheduledTaskBudgetField(),
    );
    const first = result.current;

    rerender();

    expect(result.current).toBe(first);
  });
});
