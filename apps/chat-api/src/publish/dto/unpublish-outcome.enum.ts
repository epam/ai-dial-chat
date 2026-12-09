/** How an unpublish ended: a request awaiting an administrator, or an approved removal. */
export enum UnpublishOutcome {
  Requested = 'requested',
  Removed = 'removed',
}
