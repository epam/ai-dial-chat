import type { DeploymentLimitsResponseDto } from '@epam/ai-dial-chat-api-client';
import { UsageLimitBannerSeverity } from '@epam/ai-dial-conversation-input';
import type { PackageBannerRow } from '../budgets/select-package-banner-rows';
import { isCappedStat } from '../shared/usage-stat';
import { UsageLimitKind } from './usage-limit-kind';
import { UsagePeriod } from './usage-period';
import type { UsageLimitsSources } from './useDeploymentUsageLimits/useDeploymentUsageLimits';

export { isCappedStat };

/** The day/week/month usage stat the composer banner reports on, and how close it is to its limit. */
export interface UsageBannerSource {
  /** Calendar period of the stat. */
  period: UsagePeriod;
  /** `Reached` at or above 100%, otherwise `Warning`. */
  severity: UsageLimitBannerSeverity;
  /** Consumed share of the stat's limit, rounded and clamped to 0–100. */
  usedPercent: number;
  /** DIAL Core's `resetsAt` for the stat, when it sent one. */
  resetsAt: string | undefined;
  /** Kind of the stat that won: a deployment token stat, an account cost stat or a window of the picked package. */
  kind: UsageLimitKind;
}

type CalendarTokenKey = keyof Pick<
  DeploymentLimitsResponseDto,
  'dayTokenStats' | 'weekTokenStats' | 'monthTokenStats'
>;

type CalendarCostKey = keyof Pick<
  DeploymentLimitsResponseDto,
  'dayCostStats' | 'weekCostStats' | 'monthCostStats'
>;

/** The part of a usage stat the banner reads; `LimitStatsDto` and `UserBudgetWindowStatsDto` both fit it. */
interface BannerStat {
  total: number;
  used: number;
  resetsAt?: string;
}

/*
 * Visited longest period first, so a longer period wins an equal ratio. Within a
 * period the order is token stat, then package row, then account cost stat. Only a
 * strictly higher ratio replaces the current pick, so the first entry of a tie is
 * kept. The minute stats are a rolling counter the user cannot act on, so they are
 * left out, as in the usage dial.
 *
 * Token stats come from the deployment's own usage and cost stats from the
 * account usage, never the other way round: the account budget is the only
 * cost cap, and reading it from a deployment-limits response would count an
 * agent's spend twice (#9361).
 */
const BANNER_PERIODS: ReadonlyArray<
  readonly [UsagePeriod, CalendarTokenKey, CalendarCostKey]
> = [
  [UsagePeriod.Month, 'monthTokenStats', 'monthCostStats'],
  [UsagePeriod.Week, 'weekTokenStats', 'weekCostStats'],
  [UsagePeriod.Day, 'dayTokenStats', 'dayCostStats'],
];

/**
 * Returns the capped day/week/month token stat of `sources.deployment`, cost
 * stat of `sources.account` or package row with the highest used/total ratio,
 * classified against `thresholdPercent`, or `undefined` when no stat is capped
 * or the worst one is below the threshold. An equal ratio goes to the longer
 * period, then to the token stat, then to the package row, then to the account stat.
 * The result's `kind` names which of the three the winning row is.
 * @param sources - the selected deployment's usage and the account usage
 * @param thresholdPercent - used percentage from which a not yet exhausted stat warns
 * @param packageRows - day and month windows of the picked package; none when omitted
 */
export const selectUsageBannerSource = (
  sources: UsageLimitsSources,
  thresholdPercent: number,
  packageRows: readonly PackageBannerRow[] = [],
): UsageBannerSource | undefined => {
  let worst:
    | {
        stat: BannerStat;
        period: UsagePeriod;
        ratio: number;
        kind: UsageLimitKind;
      }
    | undefined;

  for (const [period, tokenKey, costKey] of BANNER_PERIODS) {
    const candidates: Array<{
      stat: BannerStat | undefined;
      kind: UsageLimitKind;
    }> = [
      { stat: sources.deployment?.[tokenKey], kind: UsageLimitKind.Token },
      ...packageRows
        .filter((row) => row.period === period)
        .map((row) => ({ stat: row.stat, kind: UsageLimitKind.Package })),
      { stat: sources.account?.[costKey], kind: UsageLimitKind.Cost },
    ];

    for (const { stat, kind } of candidates) {
      if (stat == null || !isCappedStat(stat.total)) {
        continue;
      }

      const ratio = Math.max(stat.used, 0) / stat.total;
      if (worst == null || ratio > worst.ratio) {
        worst = { stat, period, ratio, kind };
      }
    }
  }

  if (worst == null) {
    return undefined;
  }

  const usedPercent = Math.min(100, Math.round(worst.ratio * 100));
  let severity: UsageLimitBannerSeverity;
  if (worst.ratio >= 1) {
    severity = UsageLimitBannerSeverity.Reached;
  } else if (usedPercent >= thresholdPercent) {
    severity = UsageLimitBannerSeverity.Warning;
  } else {
    return undefined;
  }

  return {
    period: worst.period,
    severity,
    usedPercent,
    resetsAt: worst.stat.resetsAt,
    kind: worst.kind,
  };
};
