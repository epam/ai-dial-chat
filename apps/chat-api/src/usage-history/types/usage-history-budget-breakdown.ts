/**
 * How a usage history narrowed to a budget groups its paid model rows
 * (`ANALYTICS_BUDGET_BREAKDOWN`). The user's whole history ignores it.
 */
export enum UsageHistoryBudgetBreakdown {
  /** By the model that served each call (`deployment`). */
  Model = 'model',
  /**
   * By the deployment or route the user called (`root_deployment`, DIAL Core
   * with ai-dial-core#2419 and DIAL Analytics 0.24); rows without one form `unattributed`.
   */
  Root = 'root',
  /** As `root`, with the models that served each named root (`servedBy`). */
  RootNested = 'root_nested',
}
