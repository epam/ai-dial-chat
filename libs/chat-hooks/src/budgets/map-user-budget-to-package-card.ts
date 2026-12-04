import type {
  UserBudgetDto,
  UserBudgetWindowStatsDto,
} from '@epam/ai-dial-chat-api-client';
import { formatCost } from '@epam/ai-dial-chat-shared';
import { PackageStatus } from '@epam/ai-dial-settings-panel';
import {
  RUNNING_LOW_THRESHOLD_PERCENT,
  UNLIMITED_TOTAL_THRESHOLD,
} from '../shared/usage-stat';
import { getPackageTitle } from './get-package-title';
import { parseResetsAt } from './parse-resets-at';

const FULL_PERCENT = 100;

/** What a package card shows for the month. */
export enum PackageCardState {
  /** A finite month limit: amounts, percent and a bar. */
  Limited = 'limited',
  /** An unlimited month: only the spend. */
  Unlimited = 'unlimited',
  /** A per-model package nothing has been spent on yet: DIAL Core lists only models with spend. */
  NoSpend = 'no-spend',
}

/** One model's month figures, for the per-model tooltip. */
export interface PackageCardSlice {
  /** The slice id, normally a deployment id. */
  id: string;
  /** The slice's month spend, formatted. */
  usedLabel: string;
  /** The slice's month limit, formatted; `undefined` when unlimited. */
  totalLabel: string | undefined;
}

/** Host-supplied formatting for {@link mapUserBudgetToPackageCard}. */
export interface PackageCardFormatters {
  /** Formats an amount; defaults to `formatCost` (USD, two decimals). */
  formatAmount?: (value: number) => string;
  /** Formats the date a window resets, in the viewer's locale and time zone. */
  formatResetDate: (resetsAt: Date) => string;
}

/** Everything a package card shows, prepared for the host to label. */
export interface PackageCardData {
  /** The package's `budget` id; the radio value. */
  id: string;
  /** `displayName` when non-blank, otherwise the `budget` id. */
  title: string;
  /** The package's cost object. */
  subtitle: string;
  /** Which figures the card shows. */
  state: PackageCardState;
  /** Month spend, formatted. Empty for {@link PackageCardState.NoSpend}. */
  usedLabel: string;
  /** Month limit, formatted; set only for {@link PackageCardState.Limited}. */
  totalLabel: string | undefined;
  /** Used share of the month limit, rounded and not clamped, for the accessible value; set only when limited. */
  percent: number | undefined;
  /** `percent` clamped to 0–100, for the bar fill; set only when limited. */
  fillPercent: number | undefined;
  /** Bar and percent colour state; `WithinLimits` when the card has no bar. */
  status: PackageStatus;
  /** The reset date, formatted; `undefined` when `resetsAt` is absent or unparseable. */
  resetDateLabel: string | undefined;
  /** The month window the card is built from, for the "On pace" projection; `undefined` when there is none. */
  monthWindow: UserBudgetWindowStatsDto | undefined;
  /** Whether the figures come from the worst of several per-model slices. */
  isPerModel: boolean;
  /** Every slice, in DIAL Core's order, for the tooltip; empty unless per-model. */
  slices: PackageCardSlice[];
}

const isUnlimited = (stat: UserBudgetWindowStatsDto): boolean =>
  !(stat.total < UNLIMITED_TOTAL_THRESHOLD);

/* A finite window with a non-positive total has no room left: it reads as fully used. */
const getUsedRatio = (stat: UserBudgetWindowStatsDto): number =>
  stat.total > 0 ? Math.max(stat.used, 0) / stat.total : 1;

/*
 * The slice with the highest used share of its month limit. A tie keeps the first slice, and an
 * unlimited slice is never chosen over a finite one.
 */
const pickWorstMonthWindow = (
  windows: readonly UserBudgetWindowStatsDto[],
): UserBudgetWindowStatsDto => {
  let worst = windows[0];
  for (const window of windows.slice(1)) {
    const isBetter = isUnlimited(worst)
      ? !isUnlimited(window)
      : !isUnlimited(window) && getUsedRatio(window) > getUsedRatio(worst);
    if (isBetter) worst = window;
  }
  return worst;
};

const getStatus = (ratio: number): PackageStatus => {
  if (ratio >= 1) return PackageStatus.LimitReached;
  if (ratio * FULL_PERCENT >= RUNNING_LOW_THRESHOLD_PERCENT) {
    return PackageStatus.RunningLow;
  }
  return PackageStatus.WithinLimits;
};

/**
 * Maps one DIAL Core package to the figures its card shows. A package with `windows` shows its month
 * window. One with `slices` shows the slice with the highest used share and lists every slice for the
 * tooltip; with `slices: []` it shows no figures. A month `total` at or above 2^53 is unlimited and
 * has no percent or bar. The reset date is parsed with its own offset, so `+01:00` midnight is the
 * previous day for a viewer in UTC.
 * @param budget - the package, as DIAL Core listed it
 * @param formatters - host formatting for amounts and the reset date
 */
export const mapUserBudgetToPackageCard = (
  budget: UserBudgetDto,
  { formatAmount = formatCost, formatResetDate }: PackageCardFormatters,
): PackageCardData => {
  const slices = budget.slices ?? [];
  const isPerModel =
    budget.windows === undefined && budget.slices !== undefined;
  let monthWindow = budget.windows?.month;
  if (isPerModel && slices.length > 0) {
    monthWindow = pickWorstMonthWindow(
      slices.map((slice) => slice.windows.month),
    );
  }

  const base = {
    id: budget.budget,
    title: getPackageTitle(budget),
    subtitle: budget.costObject,
    isPerModel,
    slices: isPerModel
      ? slices.map(({ slice, windows }) => ({
          id: slice,
          usedLabel: formatAmount(windows.month.used),
          totalLabel: isUnlimited(windows.month)
            ? undefined
            : formatAmount(windows.month.total),
        }))
      : [],
    monthWindow,
  };

  if (monthWindow === undefined) {
    return {
      ...base,
      state: PackageCardState.NoSpend,
      usedLabel: '',
      totalLabel: undefined,
      percent: undefined,
      fillPercent: undefined,
      status: PackageStatus.WithinLimits,
      resetDateLabel: undefined,
    };
  }

  const resetsAt = parseResetsAt(monthWindow.resetsAt);
  const resetDateLabel = resetsAt
    ? formatResetDate(resetsAt.instant)
    : undefined;
  const usedLabel = formatAmount(monthWindow.used);

  if (isUnlimited(monthWindow)) {
    return {
      ...base,
      state: PackageCardState.Unlimited,
      usedLabel,
      totalLabel: undefined,
      percent: undefined,
      fillPercent: undefined,
      status: PackageStatus.WithinLimits,
      resetDateLabel,
    };
  }

  const ratio = getUsedRatio(monthWindow);
  const percent = Math.round(ratio * FULL_PERCENT);
  return {
    ...base,
    state: PackageCardState.Limited,
    usedLabel,
    totalLabel: formatAmount(Math.max(monthWindow.total, 0)),
    percent,
    fillPercent: Math.min(FULL_PERCENT, Math.max(0, percent)),
    status: getStatus(ratio),
    resetDateLabel,
  };
};
