/**
 * The table one sessions request reads: the per-user daily sessions rollup
 * when the caller's schema lists its columns, the usage log otherwise
 * (openspec/changes/archive/2026-12-18-read-sessions-from-daily-rollup/design.md, D1).
 */
export enum UsageSessionsSource {
  /** `user_sessions_daily`, the rollup of the recommended catalog. */
  Rollup = 'rollup',
  /** `dial_usage_log`, the call-level usage log. */
  Log = 'log',
}
