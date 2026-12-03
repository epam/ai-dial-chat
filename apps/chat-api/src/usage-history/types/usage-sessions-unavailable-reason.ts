/**
 * Why `GET /api/v1/user/usage/sessions` returned `available: false`: the
 * reasons of the other usage routes, plus `sessions_unsupported`. A named
 * enum of its own, so the history and totals schemas keep exactly the
 * reasons they can return (openspec/changes/archive/2026-12-03-add-usage-sessions-api/design.md, D7).
 */
export enum UsageSessionsUnavailableReason {
  /** `ANALYTICS_URL` is unset; no outbound call was made. */
  NotConfigured = 'not_configured',
  /** ADAS timed out, was unreachable, or answered 5xx or another unexpected response. */
  Unavailable = 'unavailable',
  /**
   * ADAS refused the token or the table (401/403/404), or rejected the own-rows
   * filter (400: older than ai-dial-analytics#86, or `user_hash` hidden by a column policy).
   */
  Forbidden = 'forbidden',
  /** A budget was requested, but the caller's ADAS schema has no budget columns. */
  BudgetUnsupported = 'budget_unsupported',
  /**
   * The caller's ADAS schema of the usage log does not list the session columns:
   * no recommended catalog (`usage_client_identity`), or a `columns` allowlist hides them.
   */
  SessionsUnsupported = 'sessions_unsupported',
}
