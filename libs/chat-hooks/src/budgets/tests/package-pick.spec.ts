import type { UserBudgetDto } from '@epam/ai-dial-chat-api-client';
import { describe, expect, it } from 'vitest';
import { findPickedPackage } from '../package-pick';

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
