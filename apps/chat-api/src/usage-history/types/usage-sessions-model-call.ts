/**
 * Which rows a user-scope sessions read on `dial_usage_log` counts as model
 * calls: the whole rule when the caller's schema lists its columns, otherwise
 * the widest rule the listed columns allow
 * (openspec/changes/archive/2026-12-22-degrade-sessions-without-model-call-columns/design.md, D1).
 */
export enum UsageSessionsModelCall {
  /** A price, a budget outcome, or a failed model call outside an application. */
  Full = 'full',
  /** A price or a budget outcome: failed calls without either are not counted. */
  PricedOrOutcome = 'priced_or_outcome',
  /** A price only: failed and refused calls without one are not counted. */
  Priced = 'priced',
}
