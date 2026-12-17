import type { UserBudgetDto } from '@epam/ai-dial-chat-api-client';
import {
  UsageLimitBannerSeverity,
  type UsageLimitBannerViewProps,
} from '@epam/ai-dial-conversation-input';
import { useCallback, useMemo } from 'react';
import { findPickedPackage } from '../../budgets/package-pick';
import {
  type PackageBannerRow,
  selectPackageBannerRows,
} from '../../budgets/select-package-banner-rows';
import {
  omitAccountCostStats,
  resolveSpendingLimitsMode,
  SpendingLimitsMode,
} from '../spending-limits-mode';
import {
  type UsageBannerSource,
  selectUsageBannerSource,
} from '../usage-banner-source';
import { UsageLimitKind } from '../usage-limit-kind';
import { UsagePeriod } from '../usage-period';
import { type TranslateFn, formatUsageResetShort } from '../usage-reset-time';
import {
  type UsageLimitsApi,
  useDeploymentUsageLimits,
} from '../useDeploymentUsageLimits/useDeploymentUsageLimits';
import { useRefreshUsageAfterGeneration } from '../useRefreshUsageAfterGeneration/useRefreshUsageAfterGeneration';
import { useUsageLimitBannerDismissal } from '../useUsageLimitBannerDismissal/useUsageLimitBannerDismissal';

/**
 * i18n key strings the consuming app's translation bundle must define for
 * `useUsageLimitBanner` to produce translated strings, in addition to
 * `USAGE_RESET_I18N_KEYS`. The values are the default key paths used by AI
 * DIAL Chat.
 */
export const USAGE_BANNER_I18N_KEYS = {
  /** Warning sentence for a daily token limit. Receives `{ percent: number }`. */
  warningTokenDay: 'conversationInput.usageBanner.warningTokenDay',
  /** Warning sentence for a weekly token limit. Receives `{ percent: number }`. */
  warningTokenWeek: 'conversationInput.usageBanner.warningTokenWeek',
  /** Warning sentence for a monthly token limit. Receives `{ percent: number }`. */
  warningTokenMonth: 'conversationInput.usageBanner.warningTokenMonth',
  /** Warning sentence for a daily cost limit. Receives `{ percent: number }`. */
  warningCostDay: 'conversationInput.usageBanner.warningCostDay',
  /** Warning sentence for a weekly cost limit. Receives `{ percent: number }`. */
  warningCostWeek: 'conversationInput.usageBanner.warningCostWeek',
  /** Warning sentence for a monthly cost limit. Receives `{ percent: number }`. */
  warningCostMonth: 'conversationInput.usageBanner.warningCostMonth',
  /** Warning sentence for a daily package limit. Receives `{ percent: number }`. */
  warningPackageDay: 'conversationInput.usageBanner.warningPackageDay',
  /** Warning sentence for a monthly package limit. Receives `{ percent: number }`. */
  warningPackageMonth: 'conversationInput.usageBanner.warningPackageMonth',
  /** Reached sentence for a daily token limit. Receives `{ percent: number }`. */
  reachedTokenDay: 'conversationInput.usageBanner.reachedTokenDay',
  /** Reached sentence for a weekly token limit. Receives `{ percent: number }`. */
  reachedTokenWeek: 'conversationInput.usageBanner.reachedTokenWeek',
  /** Reached sentence for a monthly token limit. Receives `{ percent: number }`. */
  reachedTokenMonth: 'conversationInput.usageBanner.reachedTokenMonth',
  /** Reached sentence for a daily cost limit. Receives `{ percent: number }`. */
  reachedCostDay: 'conversationInput.usageBanner.reachedCostDay',
  /** Reached sentence for a weekly cost limit. Receives `{ percent: number }`. */
  reachedCostWeek: 'conversationInput.usageBanner.reachedCostWeek',
  /** Reached sentence for a monthly cost limit. Receives `{ percent: number }`. */
  reachedCostMonth: 'conversationInput.usageBanner.reachedCostMonth',
  /** Reached sentence for a daily package limit. Receives `{ percent: number }`. */
  reachedPackageDay: 'conversationInput.usageBanner.reachedPackageDay',
  /** Reached sentence for a monthly package limit. Receives `{ percent: number }`. */
  reachedPackageMonth: 'conversationInput.usageBanner.reachedPackageMonth',
  /** Reached sentence of the select-a-package state. */
  selectPackage: 'conversationInput.usageBanner.selectPackage',
  /** Accessible name of the close button. */
  closeLabel: 'conversationInput.usageBanner.closeLabel',
} as const;

/** Period sentence keys of the token and cost kinds, by severity and period. */
const PERIOD_SENTENCE_KEYS: Record<
  UsageLimitKind.Token | UsageLimitKind.Cost,
  Record<UsageLimitBannerSeverity, Record<UsagePeriod, string>>
> = {
  [UsageLimitKind.Token]: {
    [UsageLimitBannerSeverity.Warning]: {
      [UsagePeriod.Day]: USAGE_BANNER_I18N_KEYS.warningTokenDay,
      [UsagePeriod.Week]: USAGE_BANNER_I18N_KEYS.warningTokenWeek,
      [UsagePeriod.Month]: USAGE_BANNER_I18N_KEYS.warningTokenMonth,
    },
    [UsageLimitBannerSeverity.Reached]: {
      [UsagePeriod.Day]: USAGE_BANNER_I18N_KEYS.reachedTokenDay,
      [UsagePeriod.Week]: USAGE_BANNER_I18N_KEYS.reachedTokenWeek,
      [UsagePeriod.Month]: USAGE_BANNER_I18N_KEYS.reachedTokenMonth,
    },
  },
  [UsageLimitKind.Cost]: {
    [UsageLimitBannerSeverity.Warning]: {
      [UsagePeriod.Day]: USAGE_BANNER_I18N_KEYS.warningCostDay,
      [UsagePeriod.Week]: USAGE_BANNER_I18N_KEYS.warningCostWeek,
      [UsagePeriod.Month]: USAGE_BANNER_I18N_KEYS.warningCostMonth,
    },
    [UsageLimitBannerSeverity.Reached]: {
      [UsagePeriod.Day]: USAGE_BANNER_I18N_KEYS.reachedCostDay,
      [UsagePeriod.Week]: USAGE_BANNER_I18N_KEYS.reachedCostWeek,
      [UsagePeriod.Month]: USAGE_BANNER_I18N_KEYS.reachedCostMonth,
    },
  },
};

/** Period sentence keys of the package kind, by severity; a package has a day and a month window only. */
const PACKAGE_SENTENCE_KEYS: Record<
  UsageLimitBannerSeverity,
  Record<PackageBannerRow['period'], string>
> = {
  [UsageLimitBannerSeverity.Warning]: {
    [UsagePeriod.Day]: USAGE_BANNER_I18N_KEYS.warningPackageDay,
    [UsagePeriod.Month]: USAGE_BANNER_I18N_KEYS.warningPackageMonth,
  },
  [UsageLimitBannerSeverity.Reached]: {
    [UsagePeriod.Day]: USAGE_BANNER_I18N_KEYS.reachedPackageDay,
    [UsagePeriod.Month]: USAGE_BANNER_I18N_KEYS.reachedPackageMonth,
  },
};

/** Looks up the sentence key of the source row by its kind, severity and period. */
const getSentenceKey = (source: UsageBannerSource): string => {
  if (source.kind === UsageLimitKind.Package) {
    return PACKAGE_SENTENCE_KEYS[source.severity][source.period];
  }

  return PERIOD_SENTENCE_KEYS[source.kind][source.severity][source.period];
};

/** The user's packages as the host loaded them; lets the banner report a picked package's limits and a missing pick. */
export interface UsageLimitBannerPackageInput {
  /** The packages DIAL Core listed, in Core's order. */
  budgets: readonly UserBudgetDto[];
  /** The `budget` id of the pick, or `null` when none is picked. */
  selectedBudget: string | null;
  /** Whether DIAL Core refuses model calls that declare no package. */
  budgetMandatory: boolean;
}

/** Dismissal key of the select-a-package state; it does not depend on the deployment. */
const SELECT_PACKAGE_DISMISSAL_KEY = 'select-package';

/** Inputs of {@link useUsageLimitBanner}. */
export interface UseUsageLimitBannerOptions {
  /** ID of the currently selected deployment. */
  deploymentId: string | undefined;
  /** Whether the selected deployment is currently generating a response. Defaults to `false`. */
  isGenerationInProgress?: boolean;
  /** Host-configured call that fetches one deployment's own usage. */
  getDeploymentUsage: UsageLimitsApi['getDeploymentUsage'];
  /** Host-configured call that fetches the caller's account usage. */
  getAccountUsage: UsageLimitsApi['getAccountUsage'];
  /** Used percentage at or above which a not-yet-exhausted limit raises a warning. */
  warningThresholdPercent: number;
  /** Active UI locale, used to format the reset time. */
  activeLocale: string;
  /** Translate function compatible with i18next's `TFunction`. */
  t: TranslateFn;
  /** The host's configured spending limits mode; in an effective `Enforce`, the account cost is not reported. Defaults to `SpendingLimitsMode.Off`. */
  spendingLimitsMode?: SpendingLimitsMode;
  /**
   * The user's packages. In an effective `Enforce` the picked package's day and month windows (or its slice
   * for the selected deployment) join the candidate rows. In every mode, a mandatory package with a non-empty
   * list and no valid pick raises the select-a-package state, which outranks the rows. Omitted: neither applies.
   */
  packageBanner?: UsageLimitBannerPackageInput;
}

/** The part of `UsageLimitBannerViewProps` the hook decides. */
export type UsageLimitBannerState = Pick<
  UsageLimitBannerViewProps,
  'severity' | 'limitText' | 'reset' | 'onClose' | 'closeAriaLabel'
>;

/** Return shape of {@link useUsageLimitBanner}. */
export interface UseUsageLimitBannerResult {
  /** Props for `UsageLimitBannerView`, or `undefined` when no banner should render (no deployment, below the threshold, or dismissed). */
  banner: UsageLimitBannerState | undefined;
}

/**
 * Everything the composer usage banner needs except its rendering: fetches the
 * selected deployment's own usage and the account usage, refreshes both after
 * each generation, picks the limit worth reporting, formats its sentences, and
 * tracks tab-lifetime dismissal. Spread `banner` onto `UsageLimitBannerView`
 * from `@epam/ai-dial-conversation-input`.
 */
export const useUsageLimitBanner = ({
  deploymentId,
  isGenerationInProgress = false,
  getDeploymentUsage,
  getAccountUsage,
  warningThresholdPercent,
  activeLocale,
  t,
  spendingLimitsMode = SpendingLimitsMode.Off,
  packageBanner,
}: UseUsageLimitBannerOptions): UseUsageLimitBannerResult => {
  const api = useMemo(
    () => ({ getDeploymentUsage, getAccountUsage }),
    [getDeploymentUsage, getAccountUsage],
  );
  const { sources, isLoading, refresh } = useDeploymentUsageLimits(
    deploymentId,
    api,
  );
  const { isDismissed, dismiss } = useUsageLimitBannerDismissal();

  useRefreshUsageAfterGeneration({
    isGenerationInProgress,
    isLoading,
    refresh,
  });

  const effectiveMode = useMemo(
    () => resolveSpendingLimitsMode(spendingLimitsMode, sources.account),
    [spendingLimitsMode, sources.account],
  );

  const packageBudgets = packageBanner?.budgets;
  const selectedBudget = packageBanner?.selectedBudget ?? null;
  const budgetMandatory = packageBanner?.budgetMandatory ?? false;

  const packageRows = useMemo(
    () =>
      effectiveMode === SpendingLimitsMode.Enforce && packageBudgets
        ? selectPackageBannerRows(packageBudgets, selectedBudget, deploymentId)
        : undefined,
    [effectiveMode, packageBudgets, selectedBudget, deploymentId],
  );

  const isPackageSelectionMissing =
    budgetMandatory &&
    packageBudgets != null &&
    packageBudgets.length > 0 &&
    !findPickedPackage(packageBudgets, selectedBudget);

  /*
   * Applied here rather than to the fetched value, so a mode change takes
   * effect without a re-fetch: in enforce, DIAL Core no longer gates model
   * calls on the role cost limit.
   */
  const source = useMemo(
    () =>
      selectUsageBannerSource(
        {
          ...sources,
          account:
            effectiveMode === SpendingLimitsMode.Enforce && sources.account
              ? omitAccountCostStats(sources.account)
              : sources.account,
        },
        warningThresholdPercent,
        packageRows,
      ),
    [sources, warningThresholdPercent, effectiveMode, packageRows],
  );

  const display = useMemo(() => {
    if (!deploymentId) {
      return undefined;
    }

    if (isPackageSelectionMissing) {
      return {
        severity: UsageLimitBannerSeverity.Reached,
        dismissalKey: SELECT_PACKAGE_DISMISSAL_KEY,
        limitText: t(USAGE_BANNER_I18N_KEYS.selectPackage),
        reset: undefined,
      };
    }

    if (source == null) {
      return undefined;
    }

    return {
      severity: source.severity,
      dismissalKey: `${deploymentId}:${source.kind}:${source.period}:${source.severity}`,
      limitText: t(getSentenceKey(source), { percent: source.usedPercent }),
      reset: formatUsageResetShort(
        source.resetsAt,
        source.period,
        activeLocale,
        t,
      ),
    };
  }, [source, deploymentId, isPackageSelectionMissing, activeLocale, t]);

  const dismissalKey = display?.dismissalKey;
  const onClose = useCallback(() => {
    if (dismissalKey != null) {
      dismiss(dismissalKey);
    }
  }, [dismiss, dismissalKey]);

  const closeAriaLabel = t(USAGE_BANNER_I18N_KEYS.closeLabel);

  const banner = useMemo<UsageLimitBannerState | undefined>(() => {
    if (display == null || isDismissed(display.dismissalKey)) {
      return undefined;
    }

    return {
      severity: display.severity,
      limitText: display.limitText,
      reset: display.reset,
      onClose,
      closeAriaLabel,
    };
  }, [display, isDismissed, onClose, closeAriaLabel]);

  return { banner };
};
