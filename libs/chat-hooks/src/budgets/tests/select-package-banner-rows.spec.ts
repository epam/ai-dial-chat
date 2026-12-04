import type { UserBudgetDto } from '@epam/ai-dial-chat-api-client';
import { describe, expect, it } from 'vitest';
import { UsagePeriod } from '../../usage/usage-period';
import { selectPackageBannerRows } from '../select-package-banner-rows';

const win = (used: number, total = 300) => ({ used, total });
const windows = (month: ReturnType<typeof win>, day = win(1, 20)) => ({
  day,
  month,
});

const personal = {
  budget: 'ORG/personal',
  costObject: 'ORG',
  default: false,
  windows: windows(win(420, 500)),
} as UserBudgetDto;

const perModel = {
  budget: 'PRJ/team-a',
  costObject: 'PRJ',
  default: false,
  slices: [
    { slice: 'gpt-4o', windows: windows(win(61)) },
    { slice: 'claude', windows: windows(win(290)) },
  ],
} as UserBudgetDto;

describe('selectPackageBannerRows', () => {
  it('returns the day and month rows of a package with windows, for any deployment', () => {
    expect(
      selectPackageBannerRows([personal], 'ORG/personal', 'gpt-4o'),
    ).toEqual([
      { period: UsagePeriod.Day, stat: personal.windows?.day },
      { period: UsagePeriod.Month, stat: personal.windows?.month },
    ]);
    expect(
      selectPackageBannerRows([personal], 'ORG/personal', 'some-agent'),
    ).toHaveLength(2);
  });

  it('returns the rows of the slice that matches the deployment', () => {
    const rows = selectPackageBannerRows(
      [personal, perModel],
      'PRJ/team-a',
      'claude',
    );

    expect(rows.map((row) => row.stat.used)).toEqual([1, 290]);
    expect(
      selectPackageBannerRows([perModel], 'PRJ/team-a', 'gpt-4o')[1].stat.used,
    ).toBe(61);
  });

  it('returns nothing when no slice matches, as for an agent or a model with no spend', () => {
    expect(
      selectPackageBannerRows([perModel], 'PRJ/team-a', 'my-agent'),
    ).toEqual([]);
    expect(
      selectPackageBannerRows([perModel], 'PRJ/team-a', undefined),
    ).toEqual([]);
  });

  it('returns nothing for a package with an empty slice list', () => {
    const empty = { ...perModel, slices: [] } as UserBudgetDto;

    expect(selectPackageBannerRows([empty], 'PRJ/team-a', 'gpt-4o')).toEqual(
      [],
    );
  });

  it('returns nothing without a pick, or when the pick is not in the list', () => {
    expect(selectPackageBannerRows([personal], null, 'gpt-4o')).toEqual([]);
    expect(selectPackageBannerRows([personal], 'GONE/x', 'gpt-4o')).toEqual([]);
    expect(selectPackageBannerRows([], 'ORG/personal', 'gpt-4o')).toEqual([]);
  });
});
