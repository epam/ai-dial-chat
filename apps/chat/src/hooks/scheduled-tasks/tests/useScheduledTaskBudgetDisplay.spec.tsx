import type { ScheduledTaskDto } from '@epam/ai-dial-chat-api-client';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildUserBudgetsValue,
  holdBudgets,
  makeBudget,
  useUserBudgetsContext,
} from '../../../context/tests/user-budgets-context-mock';
import { useScheduledTaskBudgetDisplay } from '../useScheduledTaskBudgetDisplay';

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

type TaskFields = Pick<ScheduledTaskDto, 'properties'>;

const display = (task: TaskFields | null) =>
  renderHook(() => useScheduledTaskBudgetDisplay(task)).result.current;

describe('useScheduledTaskBudgetDisplay', () => {
  beforeEach(() => {
    mocks.isBudgetsFeatureOn = true;
    holdBudgets([personal, teamA]);
  });

  it('is absent while the scheduled-task budgets feature is off', () => {
    mocks.isBudgetsFeatureOn = false;

    expect(
      display({ properties: { dial: { budget: 'ORG/personal' } } }),
    ).toBeUndefined();
  });

  it('is absent before the task loads', () => {
    expect(display(null)).toBeUndefined();
  });

  it('is absent when the user holds no budget', () => {
    holdBudgets([]);

    expect(
      display({ properties: { dial: { budget: 'ORG/personal' } } }),
    ).toBeUndefined();
  });

  it('is absent when the task carries no properties', () => {
    expect(display({})).toBeUndefined();
  });

  it('shows Default named after the Scheduled tasks default, with the host prefix', () => {
    useUserBudgetsContext.mockReturnValue(
      buildUserBudgetsValue([personal, teamA], null, {
        tasksDefaultBudget: 'PRJ/team-a',
      }),
    );

    expect(display({ properties: { dial: { budget: null } } })).toMatchObject({
      title: 'Team A',
      costObject: 'PRJ',
      icon: 'neutral',
      prefix: 'settings.budgets.defaultOption',
    });
  });

  it('shows plain Default for a task that follows Default', () => {
    expect(display({ properties: { dial: { budget: null } } })).toEqual({
      title: 'settings.budgets.defaultOptionNone',
      icon: 'neutral',
    });
  });

  it('shows an explicit held budget with a tinted icon', () => {
    expect(
      display({ properties: { dial: { budget: 'ORG/personal' } } }),
    ).toMatchObject({
      title: 'Personal',
      costObject: 'ORG',
      icon: 'tinted',
    });
  });

  it('shows an explicit budget that is not held as its raw id only', () => {
    expect(display({ properties: { dial: { budget: 'PRJ/old' } } })).toEqual({
      title: 'PRJ/old',
    });
  });
});
