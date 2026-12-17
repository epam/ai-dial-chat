import type {
  LimitStatsDto,
  UserBudgetDto,
  UserBudgetWindowStatsDto,
  UserLimitStatsResponseDto,
} from '@epam/ai-dial-chat-api-client';
import { UNLIMITED_TOTAL_THRESHOLD } from '../shared/usage-stat';

const isFiniteCostLimit = (
  stats: LimitStatsDto | UserBudgetWindowStatsDto | undefined,
): boolean =>
  stats != null &&
  Number.isFinite(stats.total) &&
  stats.total < UNLIMITED_TOTAL_THRESHOLD;

const getBudgetWindowStats = (budget: UserBudgetDto) =>
  [
    budget.windows,
    ...(budget.slices ?? []).map((slice) => slice.windows),
  ].flatMap((windows) => [windows?.day, windows?.month]);

/**
 * Returns `true` when the day, week or month cost stats of `usage`, or any day
 * or month window of `budgets` (its own or any slice's), carry a finite limit;
 * `false` for no response or only unlimited stats. `usage.budgets` is not read.
 * @param usage - the user usage or limits response
 * @param budgets - the `budgets` of `GET /user/budgets`, or `undefined` while they are not loaded; required so a call that still passes only `usage` fails to compile
 */
export const hasConfiguredCostLimits = (
  usage: UserLimitStatsResponseDto | undefined,
  budgets: UserBudgetDto[] | undefined,
): boolean => {
  const overallStats =
    usage == null
      ? []
      : [usage.dayCostStats, usage.weekCostStats, usage.monthCostStats];
  const budgetStats = Array.isArray(budgets)
    ? budgets.flatMap(getBudgetWindowStats)
    : [];

  return [...overallStats, ...budgetStats].some(isFiniteCostLimit);
};
