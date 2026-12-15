export enum ShareDependencyErrorCode {
  /** A dependency application of the shared item no longer exists. */
  NotFound = 'shareDependencyNotFound',
  /** DIAL Core refused the share because of a dependency application, for example a schema file outside the sharer's bucket. */
  Rejected = 'shareDependencyRejected',
  /** DIAL Core refused the shared application itself because its schema names a file that is public or belongs to another user. */
  ApplicationFileRejected = 'shareApplicationFileRejected',
}
