import type { UserBudgetDto } from '@epam/ai-dial-chat-api-client';
import { pickAvatarColor } from '@epam/ai-dial-chat-shared';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_OPTION_NAME_PLACEHOLDER,
  describeBudget,
  mapBudgetsToOptions,
  resolveTasksDefaultDraft,
  splitDefaultOptionTemplate,
  toTaskBudgetDraft,
} from '../task-budget-options';

const teamA = {
  budget: 'PRJ/team-a',
  costObject: 'PRJ',
  displayName: 'Team A',
} as UserBudgetDto;
const personal = {
  budget: 'ORG/personal',
  costObject: 'ORG',
  displayName: '  ',
} as UserBudgetDto;

describe('mapBudgetsToOptions', () => {
  it('maps every budget in order with its title, cost object and tint', () => {
    expect(mapBudgetsToOptions([teamA, personal])).toEqual([
      {
        id: 'PRJ/team-a',
        title: 'Team A',
        costObject: 'PRJ',
        iconTint: pickAvatarColor('PRJ/team-a'),
      },
      {
        id: 'ORG/personal',
        title: 'ORG/personal',
        costObject: 'ORG',
        iconTint: pickAvatarColor('ORG/personal'),
      },
    ]);
  });

  it('returns an empty list for no budgets', () => {
    expect(mapBudgetsToOptions([])).toEqual([]);
  });
});

describe('describeBudget', () => {
  it('describes a held budget', () => {
    expect(describeBudget([teamA], 'PRJ/team-a')).toEqual({
      id: 'PRJ/team-a',
      title: 'Team A',
      costObject: 'PRJ',
      iconTint: pickAvatarColor('PRJ/team-a'),
    });
  });

  it('shows only the raw id for a budget the user no longer holds', () => {
    expect(describeBudget([teamA], 'PRJ/old')).toEqual({
      id: 'PRJ/old',
      title: 'PRJ/old',
    });
  });

  it('returns undefined for no budget', () => {
    expect(describeBudget([teamA], null)).toBeUndefined();
    expect(describeBudget([teamA], undefined)).toBeUndefined();
  });
});

describe('toTaskBudgetDraft', () => {
  it.each([
    [{ budget: 'PRJ/team-a', budgetFollowsDefault: true }, null],
    [{ budget: null, budgetFollowsDefault: true }, null],
    [{ budget: 'PRJ/team-a', budgetFollowsDefault: false }, 'PRJ/team-a'],
    [{ budget: 'PRJ/team-a' }, 'PRJ/team-a'],
    [{ budget: null }, null],
    [{}, null],
  ])('maps %j to %j', (task, draft) => {
    expect(toTaskBudgetDraft(task)).toBe(draft);
  });
});

describe('resolveTasksDefaultDraft', () => {
  const state = {
    draft: undefined,
    storedDefault: 'PRJ/team-a',
    budgets: [teamA, personal],
    chatsDraft: 'ORG/personal',
  };

  it('shows the user pick first', () => {
    expect(resolveTasksDefaultDraft({ ...state, draft: 'ORG/personal' })).toBe(
      'ORG/personal',
    );
  });

  it('shows the stored default while it is held', () => {
    expect(resolveTasksDefaultDraft(state)).toBe('PRJ/team-a');
  });

  it('follows the Chats draft when nothing is stored', () => {
    expect(resolveTasksDefaultDraft({ ...state, storedDefault: null })).toBe(
      'ORG/personal',
    );
  });

  it('follows the Chats draft when the stored default is no longer held', () => {
    expect(
      resolveTasksDefaultDraft({ ...state, storedDefault: 'PRJ/old' }),
    ).toBe('ORG/personal');
  });

  it('is null when nothing resolves', () => {
    expect(
      resolveTasksDefaultDraft({
        ...state,
        storedDefault: null,
        chatsDraft: null,
      }),
    ).toBeNull();
  });
});

describe('splitDefaultOptionTemplate', () => {
  it('cuts the text around the placeholder', () => {
    expect(
      splitDefaultOptionTemplate(
        `Default (${DEFAULT_OPTION_NAME_PLACEHOLDER})`,
      ),
    ).toEqual({ prefix: 'Default (', suffix: ')' });
  });

  it('keeps the translator word order', () => {
    expect(
      splitDefaultOptionTemplate(
        `(${DEFAULT_OPTION_NAME_PLACEHOLDER}) Default`,
      ),
    ).toEqual({ prefix: '(', suffix: ') Default' });
  });

  it('treats a template without the placeholder as a prefix', () => {
    expect(splitDefaultOptionTemplate('Default')).toEqual({
      prefix: 'Default',
      suffix: '',
    });
  });
});
