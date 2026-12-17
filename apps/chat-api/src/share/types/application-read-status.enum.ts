/** How the read of one application for sharing ended. */
export enum ApplicationReadStatus {
  /** DIAL Core returned the application, so it exists; a failed schema fetch only makes the read incomplete. */
  Read = 'read',
  /** DIAL Core answered `404`: the application does not exist. */
  NotFound = 'notFound',
  /** The read failed with anything but `404`, so it is not known whether the application exists. */
  Failed = 'failed',
}
