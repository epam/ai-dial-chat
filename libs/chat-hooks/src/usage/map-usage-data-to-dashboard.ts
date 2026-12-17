import type {
  LimitStatsDto,
  UserBudgetDto,
  UserBudgetWindowsDto,
  UserLimitStatsResponseDto,
} from '@epam/ai-dial-chat-api-client';
import { formatCost } from '@epam/ai-dial-chat-shared';
import type {
  SpendingBudgetData,
  UsageLimitCardData,
} from '@epam/ai-dial-usage-dashboard';
import { UsageLimitStatus } from '@epam/ai-dial-usage-dashboard';
import {
  RUNNING_LOW_THRESHOLD_PERCENT,
  UNLIMITED_TOTAL_THRESHOLD,
} from '../shared/usage-stat';
import type { ResetTimeDisplay } from './usage-reset-time';

/** A translate function compatible with i18next's `TFunction`. */
type Translate = (key: string, options?: Record<string, unknown>) => string;

/** Formats a raw `resetsAt` into display strings, or returns `undefined` when it cannot be formatted. */
export type FormatResetTime = (
  resetsAt: string | undefined,
) => ResetTimeDisplay | undefined;

/**
 * i18n key strings that the consuming app's translation bundle must define for
 * `mapUsageDataToDashboard` to produce correctly translated strings. The
 * values are the default key paths used by AI DIAL Chat.
 */
export const USAGE_DATA_I18N_KEYS = {
  /** Title for the current-UTC-day card (e.g. `'Today'`). */
  todayTitle: 'usage.todayTitle',
  /** Accessible period description for the current-UTC-day card. */
  todayPeriodDescription: 'usage.todayPeriodDescription',
  /** Title for the current-UTC-week card (e.g. `'This week'`). */
  thisWeekTitle: 'usage.thisWeekTitle',
  /** Accessible period description for the current-UTC-week card. */
  thisWeekPeriodDescription: 'usage.thisWeekPeriodDescription',
  /** Title for the current-UTC-month card (e.g. `'This month'`). */
  thisMonthTitle: 'usage.thisMonthTitle',
  /** Accessible period description for the current-UTC-month card. */
  thisMonthPeriodDescription: 'usage.thisMonthPeriodDescription',
  /** Aria label when there is no limit. Receives `{ used: string }`. */
  unlimitedProgressAriaLabel: 'usage.unlimitedProgressAriaLabel',
  /** Aria label for a progress bar with a finite limit. Receives `{ used: string, total: string, percent: number }`. */
  progressAriaLabel: 'usage.progressAriaLabel',
} as const;

const isUsableStats = (
  stats: LimitStatsDto | undefined,
): stats is LimitStatsDto =>
  stats != null && Number.isFinite(stats.total) && Number.isFinite(stats.used);

const getStatus = (usedPercent: number): UsageLimitStatus => {
  if (usedPercent >= 100) {
    return UsageLimitStatus.LimitReached;
  }
  if (usedPercent >= RUNNING_LOW_THRESHOLD_PERCENT) {
    return UsageLimitStatus.RunningLow;
  }
  return UsageLimitStatus.Default;
};

/*
 * Spread into a card so that an unformattable reset time leaves all three
 * fields absent rather than present-and-undefined.
 */
const buildResetFields = (
  reset: ResetTimeDisplay | undefined,
): Pick<
  UsageLimitCardData,
  'resetLabel' | 'resetIsoValue' | 'resetAriaLabel'
> => {
  if (!reset) {
    return {};
  }
  return {
    resetLabel: reset.label,
    resetIsoValue: reset.isoValue,
    resetAriaLabel: reset.ariaLabel,
  };
};

const mapStatsToCardData = (
  stats: LimitStatsDto,
  title: string,
  periodDescription: string,
  t: Translate,
  reset: ResetTimeDisplay | undefined,
): UsageLimitCardData => {
  const used = Math.max(0, stats.used);
  const usedLabel = formatCost(used);
  const resetFields = buildResetFields(reset);

  if (stats.total >= UNLIMITED_TOTAL_THRESHOLD) {
    return {
      title,
      periodDescription,
      used,
      total: stats.total,
      usedLabel,
      isUnlimited: true,
      status: UsageLimitStatus.Default,
      progressAriaLabel: t(USAGE_DATA_I18N_KEYS.unlimitedProgressAriaLabel, {
        used: usedLabel,
      }),
      ...resetFields,
    };
  }

  const total = Math.max(stats.total, 0);
  const remaining = Math.max(total - used, 0);
  const uncappedUsedPercent = total > 0 ? (used / total) * 100 : 100;
  const totalLabel = formatCost(total);

  return {
    title,
    periodDescription,
    used,
    total,
    usedLabel,
    totalLabel,
    remainingLabel: formatCost(remaining),
    usedPercent: uncappedUsedPercent,
    status: getStatus(uncappedUsedPercent),
    progressAriaLabel: t(USAGE_DATA_I18N_KEYS.progressAriaLabel, {
      used: usedLabel,
      total: totalLabel,
      percent: Math.round(uncappedUsedPercent),
    }),
    ...resetFields,
  };
};

/**
 * Maps a `UserLimitStatsResponseDto` into `UsageLimitCardGroup`'s `cards` prop,
 * in Today / This week / This month order. A period is omitted entirely when
 * the response carries no usable stat for it. Each card's reset trio comes from
 * `formatResetTime`, and is absent when that callback returns `undefined`.
 */
export const mapUsageDataToDashboard = (
  usage: UserLimitStatsResponseDto | undefined,
  t: Translate,
  formatResetTime: FormatResetTime,
): UsageLimitCardData[] => {
  const periods: {
    stats: LimitStatsDto | undefined;
    titleKey: string;
    periodDescriptionKey: string;
  }[] = [
    {
      stats: usage?.dayCostStats,
      titleKey: USAGE_DATA_I18N_KEYS.todayTitle,
      periodDescriptionKey: USAGE_DATA_I18N_KEYS.todayPeriodDescription,
    },
    {
      stats: usage?.weekCostStats,
      titleKey: USAGE_DATA_I18N_KEYS.thisWeekTitle,
      periodDescriptionKey: USAGE_DATA_I18N_KEYS.thisWeekPeriodDescription,
    },
    {
      stats: usage?.monthCostStats,
      titleKey: USAGE_DATA_I18N_KEYS.thisMonthTitle,
      periodDescriptionKey: USAGE_DATA_I18N_KEYS.thisMonthPeriodDescription,
    },
  ];

  return periods.flatMap(({ stats, titleKey, periodDescriptionKey }) =>
    isUsableStats(stats)
      ? [
          mapStatsToCardData(
            stats,
            t(titleKey),
            t(periodDescriptionKey),
            t,
            formatResetTime(stats.resetsAt),
          ),
        ]
      : [],
  );
};

/**
 * i18n key strings that the consuming app's translation bundle must define for
 * `mapBudgetsToDashboard`, beyond the Today and This month keys of
 * `USAGE_DATA_I18N_KEYS`. The values are the default key paths used by AI DIAL Chat.
 */
export const BUDGET_DATA_I18N_KEYS = {
  /** Coverage line of a budget that covers every model (e.g. `'All models'`). */
  allModels: 'usage.budgets.allModels',
  /** Coverage line of a budget that lists its models. Receives `{ models: string }`. */
  coveredModels: 'usage.budgets.coveredModels',
} as const;

/** Resolves a deployment id to its display name, or `undefined` when the host does not know it. */
export type ResolveModelName = (deploymentId: string) => string | undefined;

/* DIAL Core's `packages` entry of a budget that covers every deployment. */
const ALL_MODELS_PACKAGE = '*';

/* Separates the budget id from the slice value in a slice item's key. */
const SLICE_KEY_SEPARATOR = '\u0000';

const getBudgetTitle = (budget: UserBudgetDto): string =>
  budget.displayName?.trim() ? budget.displayName : budget.budget;

const getBudgetCoverage = (
  packages: UserBudgetDto['packages'],
  t: Translate,
  resolveModelName: ResolveModelName,
): string | undefined => {
  if (!Array.isArray(packages) || packages.length === 0) {
    return undefined;
  }
  if (packages.length === 1 && packages[0] === ALL_MODELS_PACKAGE) {
    return t(BUDGET_DATA_I18N_KEYS.allModels);
  }
  const models = packages.map((term) => resolveModelName(term) ?? term);
  return t(BUDGET_DATA_I18N_KEYS.coveredModels, { models: models.join(', ') });
};

const mapWindowsToCards = (
  windows: UserBudgetWindowsDto | undefined,
  t: Translate,
  formatResetTime: FormatResetTime,
): UsageLimitCardData[] =>
  [
    {
      stats: windows?.day,
      titleKey: USAGE_DATA_I18N_KEYS.todayTitle,
      periodDescriptionKey: USAGE_DATA_I18N_KEYS.todayPeriodDescription,
    },
    {
      stats: windows?.month,
      titleKey: USAGE_DATA_I18N_KEYS.thisMonthTitle,
      periodDescriptionKey: USAGE_DATA_I18N_KEYS.thisMonthPeriodDescription,
    },
  ].flatMap(({ stats, titleKey, periodDescriptionKey }) =>
    isUsableStats(stats)
      ? [
          mapStatsToCardData(
            stats,
            t(titleKey),
            t(periodDescriptionKey),
            t,
            formatResetTime(stats.resetsAt),
          ),
        ]
      : [],
  );

/**
 * Maps the budgets of a `GET /user/budgets` response that are charged for the
 * caller's model calls (those whose `costObject` equals `source.costObject`)
 * into `SpendingBudgetsSection`'s `budgets` prop, in response order, each with
 * a Today card and a This month card. A budget with `windows` gives one item
 * keyed by `budget`; a budget with `slices` gives one item per slice, in slice
 * order, keyed by `budget` and `slice`. The title is the `displayName`, else
 * the `budget` id. Coverage comes from `packages`: `["*"]` reads as all models,
 * another list names its models in its own order, and none gives no line.
 * Returns `[]` when `source` carries no `costObject` or no `budgets` array.
 * @param source - the budgets and the charged cost object
 * @param t - translate function
 * @param formatResetTime - formats a window's `resetsAt` for display
 * @param resolveModelName - resolves a deployment id to its display name
 */
export const mapBudgetsToDashboard = (
  source: { budgets: UserBudgetDto[]; costObject?: string } | undefined,
  t: Translate,
  formatResetTime: FormatResetTime,
  resolveModelName: ResolveModelName,
): SpendingBudgetData[] => {
  const costObject = source?.costObject;
  if (!costObject || !Array.isArray(source?.budgets)) {
    return [];
  }

  return source.budgets
    .filter((budget) => budget.costObject === costObject)
    .flatMap((budget): SpendingBudgetData[] => {
      const title = getBudgetTitle(budget);
      const coverageLabel = getBudgetCoverage(
        budget.packages,
        t,
        resolveModelName,
      );
      const item = (id: string, windows: UserBudgetWindowsDto | undefined) => ({
        id,
        title,
        ...(coverageLabel == null ? {} : { coverageLabel }),
        cards: mapWindowsToCards(windows, t, formatResetTime),
      });

      if (budget.slices != null) {
        return budget.slices.map((slice) =>
          item(
            `${budget.budget}${SLICE_KEY_SEPARATOR}${slice.slice}`,
            slice.windows,
          ),
        );
      }
      return [item(budget.budget, budget.windows)];
    });
};
