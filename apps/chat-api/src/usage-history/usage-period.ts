import { UsageHistoryPeriod } from './types/usage-history-period';

const DAY_MS = 24 * 60 * 60 * 1000;

/** A half-open UTC interval `[from, to)`, all a usage query filter reads. */
export interface UsageInterval {
  from: Date;
  to: Date;
}

/** The half-open window `[from, to)` of one request, and the UTC dates it reports. */
export interface UsageWindow extends UsageInterval {
  /** `YYYY-MM-DD`, ascending: the dates the response's `daily` lists. */
  dates: string[];
}

/** A UTC calendar date as a request names it: `YYYY-MM-DD`, nothing else. */
export const USAGE_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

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

/* Every date from one UTC midnight to another, both included, ascending. */
const listUtcDates = (firstDay: number, lastDay: number): string[] => {
  const dates: string[] = [];
  for (let day = firstDay; day <= lastDay; day += DAY_MS) {
    dates.push(toUtcDate(day));
  }
  return dates;
};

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
  return {
    from: new Date(from),
    to: new Date(now.getTime()),
    dates: listUtcDates(from, startOfUtcDay(now)),
  };
};

/**
 * The UTC midnight of a `YYYY-MM-DD` calendar date, or undefined when the
 * text is not one. The parts must round-trip through `Date.UTC`, so
 * `2026-02-30` and `2026-13-01` are rejected rather than rolled over;
 * `Date.parse` is not used because engines differ on out-of-range days.
 */
export const parseUtcDate = (value: string): number | undefined => {
  if (!USAGE_DATE_PATTERN.test(value)) return undefined;
  const [year, month, day] = value.split('-').map(Number);
  const instant = Date.UTC(year, month - 1, day);
  return toUtcDate(instant) === value ? instant : undefined;
};

/** The dates a one-day sessions request may name, both `YYYY-MM-DD`. */
export interface UsageDateBounds {
  earliest: string;
  latest: string;
}

/**
 * The first day of the previous UTC month through the current UTC date. Every
 * date a `week` or `month` window lists is inside, and a calendar loaded
 * before a month or week rollover keeps every date it shows (openspec spec
 * user-usage-history, "Usage sessions parameters").
 */
export const resolveUsageDateBounds = (now: Date): UsageDateBounds => ({
  /* Date.UTC normalises month -1 to December of the previous year. */
  earliest: toUtcDate(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)),
  latest: toUtcDate(startOfUtcDay(now)),
});

/** The first and the last UTC date of a range, both `YYYY-MM-DD` and both inclusive. */
export interface UsageDateRange {
  from: string;
  to: string;
}

/**
 * The most dates a range may hold: those of a full month, so every per-day
 * page of the history keeps the limit a `month` window already needs.
 */
export const USAGE_RANGE_MAX_DATES = 31;

/** The dates from one UTC midnight to another, both included. */
export const countUsageDates = (from: number, to: number): number =>
  (to - from) / DAY_MS + 1;

/**
 * The window of a range of UTC calendar dates: from the midnight of its first
 * date to the one after its last, or to `now` when the last is the current
 * date, listing every date of the range. Throws a `RangeError` for a malformed
 * date, ends in the wrong order, an end after `now`'s date or more than
 * `USAGE_RANGE_MAX_DATES` dates, whose last days a per-day page would cut.
 * Request validation already rejects them all.
 */
export const resolveUsageRangeWindow = (
  range: UsageDateRange,
  now: Date,
): UsageWindow => {
  const from = parseUtcDate(range.from);
  const lastDay = parseUtcDate(range.to);
  if (
    from === undefined ||
    lastDay === undefined ||
    from > lastDay ||
    lastDay > startOfUtcDay(now) ||
    countUsageDates(from, lastDay) > USAGE_RANGE_MAX_DATES
  ) {
    throw new RangeError(
      `Not a range of at most ${USAGE_RANGE_MAX_DATES} UTC calendar dates up to the current one`,
    );
  }
  return {
    from: new Date(from),
    to: new Date(Math.min(lastDay + DAY_MS, now.getTime())),
    dates: listUtcDates(from, lastDay),
  };
};

/**
 * The window of one UTC calendar date: from its midnight to the next one, or
 * to `now` when it is the current date, listing that date alone. For the
 * current date it equals `resolveUsageWindow(Today, now)`. Throws a
 * `RangeError` as `resolveUsageRangeWindow` does.
 */
export const resolveUsageDayWindow = (date: string, now: Date): UsageWindow =>
  resolveUsageRangeWindow({ from: date, to: date }, now);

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
