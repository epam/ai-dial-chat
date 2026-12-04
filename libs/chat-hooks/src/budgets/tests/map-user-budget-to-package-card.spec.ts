import type { UserBudgetDto } from '@epam/ai-dial-chat-api-client';
import { PackageStatus } from '@epam/ai-dial-settings-panel';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  mapUserBudgetToPackageCard,
  PackageCardState,
} from '../map-user-budget-to-package-card';

const formatResetDate = (date: Date) =>
  new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
const map = (budget: Partial<UserBudgetDto>) =>
  mapUserBudgetToPackageCard(
    { budget: 'ORG/personal', costObject: 'ORG', default: false, ...budget },
    { formatResetDate },
  );
const month = (used: number, total: number, resetsAt?: string) => ({
  day: { used: 0, total: 20 },
  month: { used, total, resetsAt },
});

describe('mapUserBudgetToPackageCard', () => {
  beforeAll(() => {
    /* The viewer's time zone decides the reset date; fix it to UTC. */
    process.env.TZ = 'UTC';
  });

  it('maps a finite month window', () => {
    const card = map({
      displayName: 'Personal',
      windows: month(420, 500, '2026-12-01T00:00:00Z'),
    });

    expect(card).toMatchObject({
      id: 'ORG/personal',
      title: 'Personal',
      subtitle: 'ORG',
      state: PackageCardState.Limited,
      usedLabel: '$420',
      totalLabel: '$500',
      percent: 84,
      fillPercent: 84,
      status: PackageStatus.RunningLow,
      resetDateLabel: 'Dec 1',
      isPerModel: false,
      slices: [],
    });
    expect(card.monthWindow).toEqual({
      used: 420,
      total: 500,
      resetsAt: '2026-12-01T00:00:00Z',
    });
  });

  it('computes the reset date from its own offset', () => {
    const card = map({ windows: month(1, 500, '2026-12-01T00:00:00+01:00') });

    expect(card.resetDateLabel).toBe('Nov 30');
  });

  it('omits the reset date when resetsAt is absent or unparseable', () => {
    expect(map({ windows: month(1, 500) }).resetDateLabel).toBeUndefined();
    expect(
      map({ windows: month(1, 500, 'soon') }).resetDateLabel,
    ).toBeUndefined();
  });

  it('titles the card with the budget id when the display name is missing or blank', () => {
    expect(map({ budget: 'ORG/t-17', windows: month(1, 5) }).title).toBe(
      'ORG/t-17',
    );
    expect(
      map({ budget: 'ORG/t-17', displayName: '  ', windows: month(1, 5) })
        .title,
    ).toBe('ORG/t-17');
  });

  it.each([
    [0, 0, PackageStatus.WithinLimits],
    [74, 74, PackageStatus.WithinLimits],
    [75, 75, PackageStatus.RunningLow],
    [99, 99, PackageStatus.RunningLow],
    [100, 100, PackageStatus.LimitReached],
  ])('reads %s of 100 as %s%% and %s', (used, percent, status) => {
    const card = map({ windows: month(used, 100) });

    expect(card.percent).toBe(percent);
    expect(card.status).toBe(status);
  });

  it('keeps the real percent over the limit but clamps the fill', () => {
    const card = map({ windows: month(130, 100) });

    expect(card.percent).toBe(130);
    expect(card.fillPercent).toBe(100);
    expect(card.status).toBe(PackageStatus.LimitReached);
  });

  it('shows an unlimited month as spend only', () => {
    const card = map({
      windows: month(120, 9223372036854776000, '2026-12-01T00:00:00Z'),
    });

    expect(card).toMatchObject({
      state: PackageCardState.Unlimited,
      usedLabel: '$120',
      totalLabel: undefined,
      percent: undefined,
      fillPercent: undefined,
      resetDateLabel: 'Dec 1',
    });
  });

  it('builds a per-model card from the slice with the highest used share', () => {
    const card = map({
      slices: [
        { slice: 'gpt-4o', windows: month(61, 300) },
        { slice: 'claude', windows: month(290, 300, '2026-12-01T00:00:00Z') },
      ],
    });

    expect(card).toMatchObject({
      state: PackageCardState.Limited,
      isPerModel: true,
      usedLabel: '$290',
      totalLabel: '$300',
      percent: 97,
      status: PackageStatus.RunningLow,
      resetDateLabel: 'Dec 1',
    });
    expect(card.slices).toEqual([
      { id: 'gpt-4o', usedLabel: '$61', totalLabel: '$300' },
      { id: 'claude', usedLabel: '$290', totalLabel: '$300' },
    ]);
  });

  it('keeps the first slice on a tie, and never prefers an unlimited slice to a finite one', () => {
    const tie = map({
      slices: [
        { slice: 'first', windows: month(150, 300) },
        { slice: 'second', windows: month(50, 100) },
      ],
    });
    const unlimitedFirst = map({
      slices: [
        { slice: 'free', windows: month(900, 2 ** 53) },
        { slice: 'capped', windows: month(1, 300) },
      ],
    });

    expect(tie.usedLabel).toBe('$150');
    expect(unlimitedFirst.state).toBe(PackageCardState.Limited);
    expect(unlimitedFirst.usedLabel).toBe('$1');
    expect(unlimitedFirst.slices[0].totalLabel).toBeUndefined();
  });

  it('shows an all-unlimited per-model package as unlimited', () => {
    const card = map({
      slices: [{ slice: 'free', windows: month(900, 2 ** 53) }],
    });

    expect(card.state).toBe(PackageCardState.Unlimited);
  });

  it('shows no figures for a per-model package with no slices yet', () => {
    const card = map({ slices: [] });

    expect(card).toMatchObject({
      state: PackageCardState.NoSpend,
      isPerModel: true,
      slices: [],
      monthWindow: undefined,
      percent: undefined,
      usedLabel: '',
    });
  });

  it('uses the host amount formatter when given', () => {
    const card = mapUserBudgetToPackageCard(
      {
        budget: 'ORG/p',
        costObject: 'ORG',
        default: false,
        windows: month(1, 2),
      },
      { formatResetDate, formatAmount: (value) => `${value} credits` },
    );

    expect(card.usedLabel).toBe('1 credits');
    expect(card.totalLabel).toBe('2 credits');
  });
});
