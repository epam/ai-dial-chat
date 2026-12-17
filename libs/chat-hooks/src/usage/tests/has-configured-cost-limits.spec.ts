import type {
  LimitStatsDto,
  UserBudgetDto,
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
});

const windows = (day: number, month: number) => ({
  day: stats(day),
  month: stats(month),
});

const budget = (overrides: Partial<UserBudgetDto>): UserBudgetDto => ({
  budget: 'ORG/team',
  costObject: 'ORG',
  default: false,
  ...overrides,
});

describe('hasConfiguredCostLimits', () => {
  it('reports no limits when every cost stat is unlimited', () => {
    expect(hasConfiguredCostLimits(unlimitedUsage(), undefined)).toBe(false);
  });

  it.each(['dayCostStats', 'weekCostStats', 'monthCostStats'] as const)(
    'reports a limit when only %s is finite',
    (field) => {
      expect(
        hasConfiguredCostLimits(
          { ...unlimitedUsage(), [field]: stats(50) },
          undefined,
        ),
      ).toBe(true);
    },
  );

  it('reports a limit when only a budget window is finite', () => {
    expect(
      hasConfiguredCostLimits(unlimitedUsage(), [
        budget({ windows: windows(UNLIMITED, 100) }),
      ]),
    ).toBe(true);
  });

  it('reports a limit when only a slice window is finite', () => {
    expect(
      hasConfiguredCostLimits(unlimitedUsage(), [
        budget({
          slices: [
            { slice: 'a', windows: windows(UNLIMITED, UNLIMITED) },
            { slice: 'b', windows: windows(5, UNLIMITED) },
          ],
        }),
      ]),
    ).toBe(true);
  });

  it('reports no limits when every budget window is unlimited', () => {
    expect(
      hasConfiguredCostLimits(unlimitedUsage(), [
        budget({ windows: windows(UNLIMITED, UNLIMITED) }),
        budget({
          slices: [{ slice: 'a', windows: windows(UNLIMITED, UNLIMITED) }],
        }),
        budget({}),
      ]),
    ).toBe(false);
  });

  it('ignores the budgets of the usage body', () => {
    const usage = {
      ...unlimitedUsage(),
      budgets: [
        { costObject: 'ORG', policy: 'p', day: stats(5), month: stats(50) },
      ],
    } as UserLimitStatsResponseDto;

    expect(hasConfiguredCostLimits(usage, undefined)).toBe(false);
    expect(hasConfiguredCostLimits(usage, [])).toBe(false);
  });

  it('reads the budgets without a usage response', () => {
    expect(
      hasConfiguredCostLimits(undefined, [
        budget({ windows: windows(10, UNLIMITED) }),
      ]),
    ).toBe(true);
  });

  it('reports no limits before a response arrives', () => {
    expect(hasConfiguredCostLimits(undefined, undefined)).toBe(false);
  });

  it('reports no limits when the response carries no cost stats', () => {
    expect(hasConfiguredCostLimits({}, undefined)).toBe(false);
  });

  it('ignores a total that is not a finite number', () => {
    expect(
      hasConfiguredCostLimits(
        { ...unlimitedUsage(), dayCostStats: stats(Number.NaN) },
        undefined,
      ),
    ).toBe(false);
  });

  it('ignores the minute cost stat', () => {
    expect(
      hasConfiguredCostLimits(
        { ...unlimitedUsage(), minuteCostStats: stats(10) },
        undefined,
      ),
    ).toBe(false);
  });

  it('ignores per-deployment cost stats', () => {
    expect(
      hasConfiguredCostLimits(
        {
          ...unlimitedUsage(),
          deployments: {
            gpt: { cost: { day: stats(5) } },
          } as unknown as UserLimitStatsResponseDto['deployments'],
        },
        undefined,
      ),
    ).toBe(false);
  });
});
