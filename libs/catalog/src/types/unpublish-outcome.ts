/** How an unpublish ended, as the host reports it to the panel. */
export enum UnpublishOutcome {
  /** A removal request was filed and awaits approval; the published copy still exists. */
  Requested = 'requested',
  /** The published copy was removed. */
  Removed = 'removed',
}
