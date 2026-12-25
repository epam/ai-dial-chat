import type { UsageDateRange } from '../usage-period';
import type { UsageHistoryPeriod } from './usage-history-period';

/**
 * How a `GET /user/usage/history` request names its window: a UTC calendar
 * period, or a range of UTC calendar dates. Request validation lets exactly
 * one through.
 */
export type UsageHistorySpan = UsageHistoryPeriod | UsageDateRange;
