/*
 * Members tagged `@public` mirror keys that `@epam/ai-dial-chat-hooks`'s
 * usage mappers (`USAGE_DATA_I18N_KEYS`, the model-limits and reset-time
 * keys) pass to the host's `t()`. The app never reads them, so Knip would
 * report them unused; the tag keeps each key listed beside its siblings.
 * `tests/usage-key-maps.spec.ts` asserts that every value of those maps is a
 * member here and exists in en.json, so the mirrors cannot drift.
 */
export enum UsageI18nKeys {
  PageTitle = 'usage.pageTitle',
  PageDescription = 'usage.pageDescription',
  TodayTitle = 'usage.todayTitle',
  TodayPeriodDescription = 'usage.todayPeriodDescription',
  ThisWeekTitle = 'usage.thisWeekTitle',
  ThisWeekPeriodDescription = 'usage.thisWeekPeriodDescription',
  ThisMonthTitle = 'usage.thisMonthTitle',
  ThisMonthPeriodDescription = 'usage.thisMonthPeriodDescription',
  DefaultBadgeLabel = 'usage.defaultBadgeLabel',
  RunningLowBadgeLabel = 'usage.runningLowBadgeLabel',
  LimitReachedBadgeLabel = 'usage.limitReachedBadgeLabel',
  UsedOfTotalLabel = 'usage.usedOfTotalLabel',
  RemainingCaptionLabel = 'usage.remainingCaptionLabel',
  UsedPercentLabel = 'usage.usedPercentLabel',
  /** @public */
  UnlimitedProgressAriaLabel = 'usage.unlimitedProgressAriaLabel',
  /** @public */
  ProgressAriaLabel = 'usage.progressAriaLabel',
  /** @public */
  ResetsAtLabel = 'usage.resetsAtLabel',
  /** @public */
  ResetsAtAriaLabel = 'usage.resetsAtAriaLabel',
  FullLoadError = 'usage.fullLoadError',
  Loaded = 'usage.loaded',
  LoadingCostLimits = 'usage.loadingCostLimits',
  LoadingModelLimits = 'usage.loadingModelLimits',
  ModelLimitsHeading = 'usage.modelLimitsHeading',
  ModelLimitsEmptyState = 'usage.modelLimitsEmptyState',
  /** @public */
  SpentLabel = 'usage.spentLabel',
  /** @public */
  FollowsCostLimitLabel = 'usage.followsCostLimitLabel',
  /** @public */
  FollowsCostLimitAriaLabel = 'usage.followsCostLimitAriaLabel',
  /** @public */
  OverallCostLimitRunningLowTooltip = 'usage.overallCostLimitRunningLowTooltip',
  /** @public */
  OverallCostLimitReachedTooltip = 'usage.overallCostLimitReachedTooltip',
  ItemColumnLabel = 'usage.itemColumnLabel',
  CostColumnLabel = 'usage.costColumnLabel',
  TokensColumnLabel = 'usage.tokensColumnLabel',
  StatusColumnLabel = 'usage.statusColumnLabel',
  ModelTypeLabel = 'usage.modelTypeLabel',
  /** @public */
  ApplicationTypeLabel = 'usage.applicationTypeLabel',
  /** @public */
  IncludesCalledModelsLabel = 'usage.includesCalledModelsLabel',
  NoLimitLabel = 'usage.noLimitLabel',
  UnavailableLabel = 'usage.unavailableLabel',
  UnavailableBadgeLabel = 'usage.unavailableBadgeLabel',
  BudgetsHeading = 'usage.budgets.heading',
  BudgetsDescription = 'usage.budgets.description',
  BudgetsShadowNotice = 'usage.budgets.shadowNotice',
  BudgetsEnforceEmpty = 'usage.budgets.enforceEmpty',
  /** @public */
  BudgetsAllModels = 'usage.budgets.allModels',
  /** @public */
  BudgetsCoveredModels = 'usage.budgets.coveredModels',
  BudgetsLoading = 'usage.budgets.loading',
}
