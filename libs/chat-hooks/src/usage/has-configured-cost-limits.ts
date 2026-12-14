import type {
  LimitStatsDto,
  UserLimitStatsResponseDto,
} from '@epam/ai-dial-chat-api-client';
import { UNLIMITED_TOTAL_THRESHOLD } from '../shared/usage-stat';

const isFiniteCostLimit = (stats: LimitStatsDto | undefined): boolean =>
  stats != null &&
  Number.isFinite(stats.total) &&
  stats.total < UNLIMITED_TOTAL_THRESHOLD;

/** Returns `true` when the day, week or month cost stats, or any budget window, carry a finite limit; `false` for no response or only unlimited stats. */
export const hasConfiguredCostLimits = (
  usage: UserLimitStatsResponseDto | undefined,
): boolean => {
  if (usage == null) {
    return false;
  }

  const overallStats = [
    usage.dayCostStats,
    usage.weekCostStats,
    usage.monthCostStats,
  ];
  const budgetStats = (usage.budgets ?? []).flatMap((budget) => [
    budget.day,
    budget.month,
  ]);

  return [...overallStats, ...budgetStats].some(isFiniteCostLimit);
};
