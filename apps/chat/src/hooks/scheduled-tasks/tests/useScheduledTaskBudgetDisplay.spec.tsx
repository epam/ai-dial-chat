import type { ScheduledTaskDto } from '@epam/ai-dial-chat-api-client';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  holdBudgets,
  makeBudget,
} from '../../../context/tests/user-budgets-context-mock';
import { useScheduledTaskBudgetDisplay } from '../useScheduledTaskBudgetDisplay';

vi.mock(
  '../../../context/UserBudgetsContext',
  async () => import('../../../context/tests/user-budgets-context-mock'),
);

const personal = makeBudget('ORG/personal', 'Personal');
const teamA = makeBudget('PRJ/team-a', 'Team A');

type TaskFields = Pick<ScheduledTaskDto, 'budget' | 'budgetFollowsDefault'>;

const display = (task: TaskFields | null) =>
  renderHook(() => useScheduledTaskBudgetDisplay(task)).result.current;

describe('useScheduledTaskBudgetDisplay', () => {
  beforeEach(() => {
    holdBudgets([personal, teamA]);
  });

  it('is absent before the task loads', () => {
    expect(display(null)).toBeUndefined();
  });

  it('is absent when the user holds no budget', () => {
    holdBudgets([]);

    expect(
      display({ budget: 'ORG/personal', budgetFollowsDefault: false }),
    ).toBeUndefined();
  });

  it('is absent when the task carries no budget fields', () => {
    expect(display({})).toBeUndefined();
  });

  it('shows a Default follower with the held default budget and the host prefix', () => {
    expect(
      display({ budget: 'PRJ/team-a', budgetFollowsDefault: true }),
    ).toMatchObject({
      title: 'Team A',
      costObject: 'PRJ',
      icon: 'neutral',
      prefix: 'settings.budgets.defaultOption',
    });
  });

  it('shows plain Default when a follower holds no budget', () => {
    expect(display({ budget: null, budgetFollowsDefault: true })).toEqual({
      title: 'settings.budgets.defaultOptionNone',
      icon: 'neutral',
    });
  });

  it('shows the raw id inside Default for a follower whose budget is not held', () => {
    const shown = display({ budget: 'PRJ/old', budgetFollowsDefault: true });

    expect(shown).toMatchObject({ title: 'PRJ/old', icon: 'neutral' });
    expect(shown?.costObject).toBeUndefined();
  });

  it('shows an explicit held budget with a tinted icon', () => {
    expect(
      display({ budget: 'ORG/personal', budgetFollowsDefault: false }),
    ).toMatchObject({ title: 'Personal', costObject: 'ORG', icon: 'tinted' });
  });

  it('shows an explicit budget that is not held as its raw id only', () => {
    expect(display({ budget: 'PRJ/old', budgetFollowsDefault: false })).toEqual(
      { title: 'PRJ/old' },
    );
  });

  it('is absent for an explicit task that stores no budget', () => {
    expect(
      display({ budget: null, budgetFollowsDefault: false }),
    ).toBeUndefined();
  });
});
