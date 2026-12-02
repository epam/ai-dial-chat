import {
  formatUsageResetTime,
  normalizeDeploymentId,
  resolveSpendingLimitsMode,
  SpendingLimitsMode,
  omitAccountCostStats,
  useUsageData,
} from '@epam/ai-dial-chat-hooks';
import {
  mapBudgetsToDashboard,
  mapOverallCostLimitsToPeriodStatuses,
  mapUsageDataToDashboard,
  mapUserUsageToModelLimits,
} from '@epam/ai-dial-chat-hooks/usage';
import { LiveRegion, LiveRegionElement } from '@epam/ai-dial-ui-kit';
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
import { useResolveCatalogIconUrl } from '../../../hooks/catalog/useResolveCatalogIconUrl';
import { useLanguage } from '../../../hooks/language/useLanguage';
import { getUserUsage } from '../../../server-api/user-limits';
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

/** The Usage page: period cost-limit cards, the caller's spending budgets and the model limits table. */
const UsageTab: FC = () => {
  const { t } = useTranslation() as {
    t: (s: string, params?: Record<string, unknown>) => string;
  };
  const { language: activeLocale } = useLanguage();
  const { showErrorNotification } = useNotification();
  const [refreshToken, setRefreshToken] = useState(0);
  const {
    usage,
    isLoading: isUsageLoading,
    usageError,
  } = useUsageData(getUserUsage, true, refreshToken);
  const { items: deploymentItems, isLoading: isDeploymentsLoading } =
    useDeployments();
  const {
    config: { spendingLimitsMode },
  } = useAppConfig();

  /*
   * DIAL Core does not report its spending limits mode; the operator declares
   * it, and it falls back to off while the response shows no budgets.
   */
  const effectiveMode = useMemo(
    () => resolveSpendingLimitsMode(spendingLimitsMode, usage),
    [spendingLimitsMode, usage],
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
   * Keyed on the initial load only: a boundary-triggered refresh keeps the
   * figures on screen instead of showing the skeletons again.
   */
  const isUsageInitialLoading = isUsageLoading && usage == null;
  /* The budgets and the model table also show deployment names. */
  const isModelDataLoading = isUsageInitialLoading || isDeploymentsLoading;
  /*
   * The effective mode is unknown until usage arrives, so the skeletons follow
   * the configured mode; otherwise an enforce page would swap the card
   * skeleton for the budgets when the response lands.
   */
  const layoutMode = isUsageInitialLoading ? spendingLimitsMode : effectiveMode;

  const requestRefresh = useCallback(() => {
    setRefreshToken((token) => token + 1);
  }, []);

  useEffect(() => {
    if (usageError == null) return;

    showErrorNotification({ message: t(UsageI18nKeys.FullLoadError) });
  }, [usageError, showErrorNotification, t]);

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
      loadingLabel: t(UsageI18nKeys.LoadingCostLimits),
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

  const resolveModelName = useMemo(() => {
    const names = new Map(
      deploymentItems.map((item) => [
        normalizeDeploymentId(item.id),
        resolveLocalizedText(item.displayName, activeLocale) || item.id,
      ]),
    );
    return (deploymentId: string) =>
      names.get(normalizeDeploymentId(deploymentId));
  }, [deploymentItems, activeLocale]);

  const budgets = useMemo(
    () =>
      effectiveMode === SpendingLimitsMode.Off
        ? []
        : mapBudgetsToDashboard(usage, t, formatResetTime, resolveModelName),
    [effectiveMode, usage, t, formatResetTime, resolveModelName],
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
   * The future boundary the timer is currently armed for, so a wake-up check
   * can tell an elapsed boundary from one that was already past when the
   * response arrived — the latter arms nothing and must not trigger a refresh.
   */
  const armedBoundaryRef = useRef<number | undefined>(undefined);

  /*
   * Arms one timer for the earliest future boundary. On fire it bumps
   * `refreshToken`, which re-runs the hook's fetch — nothing here zeroes a
   * `used`, restores a `total`, or synthesizes any post-reset state. Figures
   * are only ever replaced by a resolved `getUserUsage()` response.
   */
  useEffect(() => {
    const earliestResetMs = resetBoundariesMs.find((ms) => ms > Date.now());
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
        armedBoundaryRef.current = undefined;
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
      loadingLabel: t(UsageI18nKeys.LoadingModelLimits),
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
      loadingLabel: t(UsageI18nKeys.BudgetsLoading),
      ...(layoutMode === SpendingLimitsMode.Shadow
        ? { noticeLabel: t(UsageI18nKeys.BudgetsShadowNotice) }
        : {}),
      ...(layoutMode === SpendingLimitsMode.Enforce
        ? { emptyStateLabel: t(UsageI18nKeys.BudgetsEnforceEmpty) }
        : {}),
    }),
    [layoutMode, t],
  );

  /*
   * Off renders today's page, and shadow adds the budgets below the role cost
   * cards, which still decide. Enforce shows the budgets only: model calls are
   * limited by them, not by the role cost limit.
   */
  const renderCostSections = (): ReactNode => {
    const cardGroup = (
      <UsageLimitCardGroup
        cards={cards}
        labels={labels}
        isLoading={isUsageInitialLoading}
      />
    );

    if (layoutMode === SpendingLimitsMode.Off) {
      return cardGroup;
    }

    const budgetsSection = (
      <SpendingBudgetsSection
        budgets={budgets}
        labels={budgetsLabels}
        cardLabels={labels}
        isLoading={isModelDataLoading}
      />
    );

    if (layoutMode === SpendingLimitsMode.Enforce) {
      return budgetsSection;
    }

    return (
      <>
        {cardGroup}
        {budgetsSection}
      </>
    );
  };

  /*
   * The page live region. It stays mounted so every change is announced. It is
   * empty while loading — each section's skeleton announces what it loads —
   * and after a fetch failure, whose error notification carries the message.
   */
  let statusMessage = '';
  if (!isModelDataLoading && usageError == null) {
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
        {renderCostSections()}
        <ModelLimitsSection
          rows={modelLimitRows}
          labels={modelLimitsLabels}
          periodStatuses={modelLimitPeriodStatuses}
          isLoading={isModelDataLoading}
        />
      </div>
    </div>
  );
};

export default memo(UsageTab);
