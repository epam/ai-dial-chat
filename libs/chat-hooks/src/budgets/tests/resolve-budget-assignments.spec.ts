import type { UserBudgetDto } from '@epam/ai-dial-chat-api-client';
import { describe, expect, it } from 'vitest';
import {
  resolveChatsBudget,
  resolveTasksDefaultBudget,
} from '../resolve-budget-assignments';

const teamA = { budget: 'PRJ/team-a' } as UserBudgetDto;
const personal = { budget: 'ORG/personal' } as UserBudgetDto;
const budgets = [teamA, personal];

describe('resolveChatsBudget', () => {
  it('is the stored Chats budget while it is held', () => {
    expect(
      resolveChatsBudget({
        chatBudget: 'ORG/personal',
        defaultBudget: 'PRJ/team-a',
        budgets,
      }),
    ).toBe('ORG/personal');
  });

  it.each([null, 'PRJ/old'])(
    'is DIAL Core default when the stored Chats budget is %s',
    (chatBudget) => {
      expect(
        resolveChatsBudget({
          chatBudget,
          defaultBudget: 'PRJ/team-a',
          budgets,
        }),
      ).toBe('PRJ/team-a');
    },
  );

  it('is null when nothing is stored and DIAL Core has no default', () => {
    expect(
      resolveChatsBudget({ chatBudget: null, defaultBudget: null, budgets }),
    ).toBeNull();
  });
});

describe('resolveTasksDefaultBudget', () => {
  const state = {
    schedulerBudget: 'ORG/personal',
    defaultBudget: 'PRJ/team-a',
    budgets,
  };

  it('is the Scheduled tasks default while it is held', () => {
    expect(resolveTasksDefaultBudget(state)).toBe('ORG/personal');
  });

  it.each([null, 'PRJ/old'])(
    'falls back to DIAL Core default when the Scheduled tasks default is %s',
    (schedulerBudget) => {
      expect(resolveTasksDefaultBudget({ ...state, schedulerBudget })).toBe(
        'PRJ/team-a',
      );
    },
  );

  it('does not follow a DIAL Core default the user no longer holds', () => {
    expect(
      resolveTasksDefaultBudget({
        ...state,
        schedulerBudget: null,
        defaultBudget: 'PRJ/old',
      }),
    ).toBeNull();
  });

  it('is null when neither resolves', () => {
    expect(
      resolveTasksDefaultBudget({
        schedulerBudget: null,
        defaultBudget: null,
        budgets,
      }),
    ).toBeNull();
  });
});
