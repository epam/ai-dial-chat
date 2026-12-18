/** What the Scheduled tasks row of the Budget Assignments tab can do, given the scheduler access and the summary. */
export enum ScheduledTasksRowAccess {
  /** The summary or the offline-credentials status is still loading. */
  Loading = 'loading',
  /** The row is not shown: the administrator's consent is missing and the user has no tasks. */
  Hidden = 'hidden',
  /** The row can be changed. */
  Editable = 'editable',
  /** The row is read-only: the administrator's consent is missing and the user has tasks. */
  ReadOnlyLimitedAccess = 'read-only-limited-access',
  /** The row is read-only: the user must sign in to the scheduler and has tasks. */
  ReadOnlyLogin = 'read-only-login',
  /** The row is read-only: the summary could not be loaded. */
  ReadOnlyLoadError = 'read-only-load-error',
}
