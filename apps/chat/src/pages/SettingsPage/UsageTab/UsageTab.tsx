import {
  mapBudgetsToDashboard,
  mapOverallCostLimitsToPeriodStatuses,
  mapUsageDataToDashboard,
  mapUserUsageToModelLimits,
} from '@epam/ai-dial-chat-hooks/usage';
import {
  formatUsageResetTime,
  resolveChargedCostObject,
  resolveSpendingLimitsMode,
  SpendingLimitsMode,
  omitAccountCostStats,
} from '@epam/ai-dial-chat-hooks/usage-limits';
import { Spinner, LiveRegion, LiveRegionElement } from '@epam/ai-dial-ui-kit';
import {
  ModelLimitsSection,
  SpendingBudgetsSection,
  UsageLimitCardGroup,
} from '@epam/ai-dial-usage-dashboard';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FC,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { UsageI18nKeys } from '../../../constants/translation-keys';
import { useAppConfig } from '../../../context/AppConfigContext';
import { useDeployments } from '../../../context/DeploymentsContext';
import { useNotification } from '../../../context/NotificationContext';
import { useUserBudgetsContext } from '../../../context/UserBudgetsContext';
import { useModelNameResolver } from '../../../hooks/catalog/useModelNameResolver';
import { useResolveCatalogIconUrl } from '../../../hooks/catalog/useResolveCatalogIconUrl';
import { useLanguage } from '../../../hooks/language/useLanguage';
import { useUsageData } from '../../../hooks/usage/useUsageData';
import { resolveLocalizedText } from '../../../utils/locale';

/*
 * Small grace period so DIAL Core has rolled the window over before the
 * refresh request is sent.
 */
const RESET_SETTLE_MS = 5_000;

/*
 * `setTimeout`'s 32-bit ceiling. A month boundary can exceed it, and an
 * unclamped delay overflows and fires immediately — which would produce a
 * re-fetch storm rather than a single refresh. When clamped, the timer re-arms
 * on wake instead of re-fetching.
 */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/* Both load errors share it, so a second failure replaces the first toast instead of stacking one. */
const LOAD_ERROR_NOTIFICATION_ID = 'usage-load-error';

/** The Usage page: period cost-limit cards, the caller's spending budgets and the model limits table. */
const UsageTab: FC = () => {
  const { t } = useTranslation() as {
    t: (s: string, params?: Record<string, unknown>) => string;
  };
  const { language: activeLocale } = useLanguage();
  const { showErrorNotification, dismissNotification } = useNotification();
  const [refreshToken, setRefreshToken] = useState(0);
  const {
    usage,
    isLoading: isUsageLoading,
    usageError,
  } = useUsageData(true, refreshToken);
  const { items: deploymentItems, isLoading: isDeploymentsLoading } =
    useDeployments();
  const {
    config: { spendingLimitsMode },
  } = useAppConfig();
  const {
    budgets: userBudgets,
    costObject: budgetsCostObject,
    hasLoaded: hasBudgetsLoaded,
    loadError: budgetsLoadError,
    reload: reloadBudgets,
  } = useUserBudgetsContext();

  const usageCostObject = usage?.costObject;
  /* The budgets response and the usage response agree on it; the budgets one wins, usage covers a Core that does not send it there yet. */
  const chargedCostObject = useMemo(
    () => resolveChargedCostObject(budgetsCostObject, usageCostObject),
    [budgetsCostObject, usageCostObject],
  );

  /*
   * DIAL Core does not report its spending limits mode; the operator declares
   * it, and it falls back to off while no charged cost object is reported.
   */
  const effectiveMode = useMemo(
    () =>
      resolveSpendingLimitsMode(spendingLimitsMode, {
        costObject: chargedCostObject,
      }),
    [spendingLimitsMode, chargedCostObject],
  );
  /* In enforce, model calls skip the role cost limit, so nothing derived from it reaches the model table. */
  const modelTableUsage = useMemo(
    () =>
      effectiveMode === SpendingLimitsMode.Enforce && usage != null
        ? omitAccountCostStats(usage)
        : usage,
    [effectiveMode, usage],
  );
  /*
   * Keyed on the initial load only: a boundary-triggered refresh must not
   * replace the whole tab with a spinner, which would flash the figures away.
   */
  const isUsageInitialLoading = isUsageLoading && usage == null;

  /*
   * The provider reads the budgets at startup, so the page asks for a fresh
   * read on every open, as the usage is fetched on every open.
   */
  useEffect(() => {
    reloadBudgets();
  }, [reloadBudgets]);

  /*
   * Armed boundary: the timer fires `requestRefresh` shortly after it. It is
   * kept across re-arms until the refresh fires, so a response that changes the
   * boundaries inside the settle window cannot drop an elapsed one.
   */
  const armedBoundaryRef = useRef<number | undefined>(undefined);

  const requestRefresh = useCallback(() => {
    armedBoundaryRef.current = undefined;
    setRefreshToken((token) => token + 1);
    reloadBudgets();
  }, [reloadBudgets]);

  const notifyLoadError = useCallback(() => {
    dismissNotification(LOAD_ERROR_NOTIFICATION_ID);
    showErrorNotification({
      id: LOAD_ERROR_NOTIFICATION_ID,
      message: t(UsageI18nKeys.FullLoadError),
    });
  }, [dismissNotification, showErrorNotification, t]);

  useEffect(() => {
    if (usageError == null) return;

    notifyLoadError();
  }, [usageError, notifyLoadError]);

  /*
   * The provider keeps a failure from its startup read until a read settles,
   * and the open-time reload above starts one. That error is not this page's,
   * so it is ignored by identity: a read that fails while the page is open
   * yields a new `Error`.
   */
  const [staleBudgetsLoadError] = useState(budgetsLoadError);
  const activeBudgetsLoadError =
    budgetsLoadError === staleBudgetsLoadError ? undefined : budgetsLoadError;

  /*
   * Budgets are shown only in shadow and enforce, and the mode is unknown until
   * usage settles. In off a failed read (a DIAL Core without the budgets route)
   * is not worth a toast on every visit.
   */
  const canNotifyBudgetsError =
    !isUsageInitialLoading && effectiveMode !== SpendingLimitsMode.Off;
  useEffect(() => {
    if (activeBudgetsLoadError == null || !canNotifyBudgetsError) return;

    notifyLoadError();
  }, [activeBudgetsLoadError, canNotifyBudgetsError, notifyLoadError]);

  /* Only the first read holds the spinner; a reload keeps the listed budgets, or the hidden section, as they are. */
  const isBudgetsInitialLoading =
    !hasBudgetsLoaded && activeBudgetsLoadError == null;
  /* A failed first read leaves the list unknown, which is not the same as empty. */
  const isBudgetsUnavailable =
    !hasBudgetsLoaded && activeBudgetsLoadError != null;
  /*
   * This branch has no section skeletons: the page spinner covers the initial
   * usage load, the deployment names, and the first budgets read in shadow and
   * enforce, so an enforce page never flashes its empty state.
   */
  const isLoading =
    isUsageInitialLoading ||
    isDeploymentsLoading ||
    (effectiveMode !== SpendingLimitsMode.Off && isBudgetsInitialLoading);

  const labels = useMemo(
    () => ({
      defaultBadgeLabel: t(UsageI18nKeys.DefaultBadgeLabel),
      runningLowBadgeLabel: t(UsageI18nKeys.RunningLowBadgeLabel),
      limitReachedBadgeLabel: t(UsageI18nKeys.LimitReachedBadgeLabel),
      usedOfTotalLabel: ({ total }: { total: string }) =>
        t(UsageI18nKeys.UsedOfTotalLabel, { total }),
      remainingCaptionLabel: ({ remaining }: { remaining: string }) =>
        t(UsageI18nKeys.RemainingCaptionLabel, { remaining }),
      usedPercentLabel: ({ percent }: { percent: number }) =>
        t(UsageI18nKeys.UsedPercentLabel, { percent: Math.round(percent) }),
    }),
    [t],
  );

  /*
   * Kept `useCallback`-stable: it is passed into mappers that sit behind
   * `useMemo`, so an unstable identity would recompute both on every render.
   */
  const formatResetTime = useCallback(
    (resetsAt: string | undefined) =>
      formatUsageResetTime(resetsAt, activeLocale, t),
    [activeLocale, t],
  );

  const cards = useMemo(
    () => mapUsageDataToDashboard(usage, t, formatResetTime),
    [usage, t, formatResetTime],
  );

  const resolveModelName = useModelNameResolver();

  const budgets = useMemo(
    () =>
      effectiveMode === SpendingLimitsMode.Off
        ? []
        : mapBudgetsToDashboard(
            { budgets: userBudgets, costObject: chargedCostObject },
            t,
            formatResetTime,
            resolveModelName,
          ),
    [
      effectiveMode,
      userBudgets,
      chargedCostObject,
      t,
      formatResetTime,
      resolveModelName,
    ],
  );

  /*
   * Every parsed reset boundary among the displayed cards, ascending, read
   * from each card's `resetIsoValue`. `UsageLimitCardData` carries only the
   * three preformatted display strings by design, so the epoch value is parsed
   * here at the application edge rather than threaded through the library.
   *
   * This stays pure — the clock is only read inside the effects below, which
   * is what decides whether a boundary is still in the future.
   */
  const resetBoundariesMs = useMemo(
    () =>
      /* Enforce hides the role cost cards, so their resets must not trigger a refresh. */
      [
        ...(effectiveMode === SpendingLimitsMode.Enforce ? [] : cards),
        ...budgets.flatMap((budget) => budget.cards),
      ]
        .map((card) =>
          card.resetIsoValue != null ? Date.parse(card.resetIsoValue) : NaN,
        )
        .filter((ms) => !Number.isNaN(ms))
        .sort((first, second) => first - second),
    [cards, budgets, effectiveMode],
  );

  /*
   * Arms one timer for the earliest future boundary. On fire it bumps
   * `refreshToken`, which re-runs the hook's fetch — nothing here zeroes a
   * `used`, restores a `total`, or synthesizes any post-reset state. Figures
   * are only ever replaced by a resolved `getUserUsage()` response.
   */
  useEffect(() => {
    const now = Date.now();
    const armedMs = armedBoundaryRef.current;
    /*
     * An armed boundary that has elapsed but not fired keeps its timer. A
     * boundary that was already past when a response arrived was never armed,
     * so it arms nothing and must not trigger a refresh.
     */
    const earliestResetMs =
      armedMs != null && armedMs <= now
        ? armedMs
        : resetBoundariesMs.find((ms) => ms > now);
    armedBoundaryRef.current = earliestResetMs;

    if (earliestResetMs == null) return;

    let timeoutId: ReturnType<typeof setTimeout>;

    const arm = () => {
      const remaining = earliestResetMs - Date.now() + RESET_SETTLE_MS;
      if (remaining <= 0) {
        requestRefresh();
        return;
      }

      const isClamped = remaining > MAX_TIMEOUT_MS;
      timeoutId = setTimeout(
        isClamped ? arm : requestRefresh,
        isClamped ? MAX_TIMEOUT_MS : remaining,
      );
    };

    arm();

    return () => {
      clearTimeout(timeoutId);
    };
  }, [resetBoundariesMs, requestRefresh]);

  /*
   * A suspended device may have fired the timer late or not at all, so
   * re-check on wake. The armed boundary is cleared once used, so one elapsed
   * boundary triggers exactly one refresh.
   */
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;

      const boundary = armedBoundaryRef.current;
      if (boundary != null && Date.now() >= boundary) {
        requestRefresh();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [requestRefresh]);

  const modelLimitsLabels = useMemo(
    () => ({
      headingLabel: t(UsageI18nKeys.ModelLimitsHeading),
      itemColumnLabel: t(UsageI18nKeys.ItemColumnLabel),
      dayColumnLabel: t(UsageI18nKeys.TodayPeriodDescription),
      weekColumnLabel: t(UsageI18nKeys.ThisWeekPeriodDescription),
      monthColumnLabel: t(UsageI18nKeys.ThisMonthPeriodDescription),
      statusColumnLabel: t(UsageI18nKeys.StatusColumnLabel),
      tokensLabel: t(UsageI18nKeys.TokensColumnLabel),
      costLabel: t(UsageI18nKeys.CostColumnLabel),
      modelTypeLabel: t(UsageI18nKeys.ModelTypeLabel),
      noLimitLabel: t(UsageI18nKeys.NoLimitLabel),
      unavailableLabel: t(UsageI18nKeys.UnavailableLabel),
      withinLimitsBadgeLabel: t(UsageI18nKeys.DefaultBadgeLabel),
      runningLowBadgeLabel: t(UsageI18nKeys.RunningLowBadgeLabel),
      limitReachedBadgeLabel: t(UsageI18nKeys.LimitReachedBadgeLabel),
      noLimitBadgeLabel: t(UsageI18nKeys.NoLimitLabel),
      unavailableBadgeLabel: t(UsageI18nKeys.UnavailableBadgeLabel),
      emptyStateLabel: t(UsageI18nKeys.ModelLimitsEmptyState),
    }),
    [t],
  );

  const resolveCatalogIconUrl = useResolveCatalogIconUrl();
  const modelLimitRows = useMemo(
    () =>
      mapUserUsageToModelLimits(
        modelTableUsage,
        deploymentItems,
        activeLocale,
        t,
        resolveCatalogIconUrl,
        resolveLocalizedText,
      ),
    [modelTableUsage, deploymentItems, activeLocale, t, resolveCatalogIconUrl],
  );
  const modelLimitPeriodStatuses = useMemo(
    () =>
      mapOverallCostLimitsToPeriodStatuses(
        modelTableUsage,
        activeLocale,
        t,
        formatResetTime,
      ),
    [modelTableUsage, activeLocale, t, formatResetTime],
  );

  const budgetsLabels = useMemo(
    () => ({
      headingLabel: t(UsageI18nKeys.BudgetsHeading),
      descriptionLabel: t(UsageI18nKeys.BudgetsDescription),
      ...(effectiveMode === SpendingLimitsMode.Shadow
        ? { noticeLabel: t(UsageI18nKeys.BudgetsShadowNotice) }
        : {}),
      ...(effectiveMode === SpendingLimitsMode.Enforce
        ? { emptyStateLabel: t(UsageI18nKeys.BudgetsEnforceEmpty) }
        : {}),
    }),
    [effectiveMode, t],
  );

  /*
   * Off renders today's page, and shadow adds the budgets below the role cost
   * cards, which still decide. Enforce shows the budgets only: model calls are
   * limited by them, not by the role cost limit.
   */
  const renderCostSections = (): ReactNode => {
    if (effectiveMode === SpendingLimitsMode.Off) {
      return <UsageLimitCardGroup cards={cards} labels={labels} />;
    }

    /* A failed first read leaves the list unknown, so no section (and no enforce empty state) is shown. */
    const budgetsSection = isBudgetsUnavailable ? null : (
      <SpendingBudgetsSection
        budgets={budgets}
        labels={budgetsLabels}
        cardLabels={labels}
      />
    );

    if (effectiveMode === SpendingLimitsMode.Enforce) {
      return budgetsSection;
    }

    return (
      <>
        <UsageLimitCardGroup cards={cards} labels={labels} />
        {budgetsSection}
      </>
    );
  };

  /*
   * The one live region for this tab. It stays mounted so every change is
   * announced; the kit Spinner (itself a status region) is hidden from
   * assistive tech below so the loading text is announced only once. A fetch
   * failure clears it: the error notification already carries that message.
   */
  let statusMessage = '';
  if (isLoading) {
    statusMessage = t(UsageI18nKeys.Loading);
  } else if (usageError == null) {
    statusMessage =
      modelLimitRows.length === 0
        ? `${t(UsageI18nKeys.Loaded)} ${t(UsageI18nKeys.ModelLimitsEmptyState)}`
        : t(UsageI18nKeys.Loaded);
  }

  return (
    <div className="flex size-full min-h-0 flex-col">
      {/* The page header is 16px above and below a 40px title row. */}
      <div className="flex flex-col gap-0.5 px-8 py-4">
        <h1 className="dial-h1-text m-0 flex min-h-10 items-center text-primary">
          {t(UsageI18nKeys.PageTitle)}
        </h1>
        <p className="dial-small-text m-0 text-secondary">
          {t(UsageI18nKeys.PageDescription)}
        </p>
      </div>
      <LiveRegion visuallyHidden as={LiveRegionElement.P}>
        {statusMessage}
      </LiveRegion>
      <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-8 py-4">
        {isLoading ? (
          <div className="flex flex-1 items-center justify-center" aria-hidden>
            <Spinner fullWidth={false} ariaLabel={t(UsageI18nKeys.Loading)} />
          </div>
        ) : (
          <>
            {renderCostSections()}
            <ModelLimitsSection
              rows={modelLimitRows}
              labels={modelLimitsLabels}
              periodStatuses={modelLimitPeriodStatuses}
            />
          </>
        )}
      </div>
    </div>
  );
};

export default memo(UsageTab);
