import type { UsageHistoryPeriod } from './usage-history-period';

/**
 * How a `GET /user/usage/sessions` request names its window: a UTC calendar
 * period, or one UTC calendar date (`YYYY-MM-DD`). Request validation lets
 * exactly one through.
 */
export type UsageSessionsSpan =
  { period: UsageHistoryPeriod } | { date: string };
