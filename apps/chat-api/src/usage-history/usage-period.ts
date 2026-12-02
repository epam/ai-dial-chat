import { UsageHistoryPeriod } from './types/usage-history-period';

const DAY_MS = 24 * 60 * 60 * 1000;

/** A half-open UTC interval `[from, to)`, all a usage query filter reads. */
export interface UsageInterval {
  from: Date;
  to: Date;
}

/** The half-open window `[from, to)` of one request, and every UTC date it touches. */
export interface UsageWindow extends UsageInterval {
  /** `YYYY-MM-DD`, ascending, from the date of `from` through the date of `to`. */
  dates: string[];
}

const startOfUtcDay = (instant: Date): number =>
  Date.UTC(
    instant.getUTCFullYear(),
    instant.getUTCMonth(),
    instant.getUTCDate(),
  );

const windowStart = (period: UsageHistoryPeriod, now: Date): number => {
  switch (period) {
    case UsageHistoryPeriod.Today:
      return startOfUtcDay(now);
    case UsageHistoryPeriod.Week:
      /* ISO week: Monday is day 0, so Sunday (getUTCDay() === 0) is 6 days in. */
      return startOfUtcDay(now) - ((now.getUTCDay() + 6) % 7) * DAY_MS;
    case UsageHistoryPeriod.Month:
      return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  }
};

/** `YYYY-MM-DD` of an instant in UTC. */
export const toUtcDate = (instant: number): string =>
  new Date(instant).toISOString().slice(0, 10);

/**
 * The UTC calendar window of `period` that contains `now`, matching DIAL
 * Core's day, week (ISO, Monday start) and month stats. `to` is `now` itself,
 * so a request at exactly 00:00:00.000Z has an empty window but still lists
 * the current date once.
 */
export const resolveUsageWindow = (
  period: UsageHistoryPeriod,
  now: Date,
): UsageWindow => {
  const from = windowStart(period, now);
  const lastDay = startOfUtcDay(now);
  const dates: string[] = [];
  for (let day = from; day <= lastDay; day += DAY_MS) {
    dates.push(toUtcDate(day));
  }
  return { from: new Date(from), to: new Date(now.getTime()), dates };
};

/** The current window of a period and the same elapsed time of the previous one. */
export interface UsagePeriodComparison {
  current: UsageWindow;
  previous: UsageInterval;
}

const previousWindowStart = (
  period: UsageHistoryPeriod,
  currentStart: number,
): number => {
  switch (period) {
    case UsageHistoryPeriod.Today:
      return currentStart - DAY_MS;
    case UsageHistoryPeriod.Week:
      return currentStart - 7 * DAY_MS;
    case UsageHistoryPeriod.Month: {
      const start = new Date(currentStart);
      /* Date.UTC normalises month -1 to December of the previous year. */
      return Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - 1, 1);
    }
  }
};

/**
 * The current window of `period` (as `resolveUsageWindow`) and the previous
 * day, ISO week or month over the same elapsed time: from the previous start
 * to that start plus `now − current start`, cut at the current start when the
 * previous period is shorter (on 31 March the previous month is all of
 * February). Exactly at a period's start both windows are empty. See
 * openspec/changes/archive/2026-12-01-add-usage-spend-totals/design.md (D2).
 */
export const resolveUsageComparison = (
  period: UsageHistoryPeriod,
  now: Date,
): UsagePeriodComparison => {
  const current = resolveUsageWindow(period, now);
  const currentStart = current.from.getTime();
  const previousStart = previousWindowStart(period, currentStart);
  const elapsed = current.to.getTime() - currentStart;
  return {
    current,
    previous: {
      from: new Date(previousStart),
      to: new Date(Math.min(previousStart + elapsed, currentStart)),
    },
  };
};
