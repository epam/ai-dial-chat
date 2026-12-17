/** Recoverable error of a resource-consent row. */
export enum ResourceConsentRowError {
  /** Consent details could not be loaded. */
  LoadFailed = 'load-failed',
  /** Reporting the decision failed; retry only the report. */
  ReportFailed = 'report-failed',
}

/** Resolution announced after a resource-consent row ends. */
export enum ResourceConsentAnnouncementKind {
  /** Resource consent was granted and reported. */
  Allowed = 'allowed',
  /** The question was denied. */
  Refused = 'refused',
  /** The application stopped waiting for a decision. */
  Expired = 'expired',
  /** The grant failed and the question was denied. */
  GrantFailed = 'grant-failed',
}
