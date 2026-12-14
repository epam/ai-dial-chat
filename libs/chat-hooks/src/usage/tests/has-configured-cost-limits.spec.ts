import type {
  BudgetStatsDto,
  LimitStatsDto,
  UserLimitStatsResponseDto,
} from '@epam/ai-dial-chat-api-client';
import { describe, expect, it } from 'vitest';
import { hasConfiguredCostLimits } from '../has-configured-cost-limits';

const UNLIMITED = 9007199254740992;

const stats = (total: number): LimitStatsDto => ({
  total,
  used: 0,
  resetsAt: '2026-12-15T00:00:00Z',
});

const unlimitedUsage = (): UserLimitStatsResponseDto => ({
  minuteCostStats: stats(UNLIMITED),
  dayCostStats: stats(UNLIMITED),
  weekCostStats: stats(UNLIMITED),
  monthCostStats: stats(UNLIMITED),
  budgets: [],
});

describe('hasConfiguredCostLimits', () => {
  it('reports no limits when every cost stat is unlimited', () => {
    expect(hasConfiguredCostLimits(unlimitedUsage())).toBe(false);
  });

  it.each(['dayCostStats', 'weekCostStats', 'monthCostStats'] as const)(
    'reports a limit when only %s is finite',
    (field) => {
      expect(
        hasConfiguredCostLimits({ ...unlimitedUsage(), [field]: stats(50) }),
      ).toBe(true);
    },
  );

  it('reports a limit when only a budget window is finite', () => {
    const budget = {
      costObject: 'team',
      policy: 'p',
      day: stats(UNLIMITED),
      month: stats(100),
    } as BudgetStatsDto;

    expect(
      hasConfiguredCostLimits({ ...unlimitedUsage(), budgets: [budget] }),
    ).toBe(true);
  });

  it('reports no limits before a response arrives', () => {
    expect(hasConfiguredCostLimits(undefined)).toBe(false);
  });

  it('reports no limits when the response carries no cost stats', () => {
    expect(hasConfiguredCostLimits({})).toBe(false);
  });

  it('ignores a total that is not a finite number', () => {
    expect(
      hasConfiguredCostLimits({
        ...unlimitedUsage(),
        dayCostStats: stats(Number.NaN),
      }),
    ).toBe(false);
  });

  it('ignores the minute cost stat', () => {
    expect(
      hasConfiguredCostLimits({
        ...unlimitedUsage(),
        minuteCostStats: stats(10),
      }),
    ).toBe(false);
  });

  it('ignores per-deployment cost stats', () => {
    expect(
      hasConfiguredCostLimits({
        ...unlimitedUsage(),
        deployments: {
          gpt: { cost: { day: stats(5) } },
        } as unknown as UserLimitStatsResponseDto['deployments'],
      }),
    ).toBe(false);
  });
});
