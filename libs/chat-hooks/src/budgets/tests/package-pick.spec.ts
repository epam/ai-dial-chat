import type { UserBudgetDto } from '@epam/ai-dial-chat-api-client';
import { describe, expect, it } from 'vitest';
import { findPickedPackage, reconcilePackageDraft } from '../package-pick';

const teamA = { budget: 'PRJ/team-a' } as UserBudgetDto;
const personal = { budget: 'ORG/personal' } as UserBudgetDto;

describe('findPickedPackage', () => {
  it('returns the listed package with that budget id', () => {
    expect(findPickedPackage([teamA, personal], 'ORG/personal')).toBe(personal);
  });

  it('returns undefined for no pick or a pick that is not listed', () => {
    expect(findPickedPackage([teamA], null)).toBeUndefined();
    expect(findPickedPackage([teamA], 'PRJ/gone')).toBeUndefined();
  });
});

describe('reconcilePackageDraft', () => {
  it('keeps a draft the user changed', () => {
    expect(
      reconcilePackageDraft({
        draft: 'ORG/personal',
        previousPick: 'PRJ/team-a',
        pick: 'PRJ/team-a',
        budgets: [teamA, personal],
      }),
    ).toBe('ORG/personal');
  });

  it('moves an untouched draft to the new saved pick', () => {
    expect(
      reconcilePackageDraft({
        draft: 'PRJ/team-a',
        previousPick: 'PRJ/team-a',
        pick: 'ORG/personal',
        budgets: [teamA, personal],
      }),
    ).toBe('ORG/personal');
  });

  it('falls back to the saved pick when the drafted package is withdrawn', () => {
    expect(
      reconcilePackageDraft({
        draft: 'ORG/personal',
        previousPick: 'PRJ/team-a',
        pick: 'PRJ/team-a',
        budgets: [teamA],
      }),
    ).toBe('PRJ/team-a');
  });

  it('falls back to no pick when neither the draft nor the saved pick is listed', () => {
    expect(
      reconcilePackageDraft({
        draft: 'ORG/personal',
        previousPick: 'PRJ/team-a',
        pick: 'PRJ/team-a',
        budgets: [],
      }),
    ).toBeNull();
  });

  it('keeps no pick as no pick', () => {
    expect(
      reconcilePackageDraft({
        draft: null,
        previousPick: 'PRJ/team-a',
        pick: null,
        budgets: [teamA],
      }),
    ).toBeNull();
  });
});
