/** Why DIAL Core's dependency listing could not be used. */
export enum DependencyListingFailure {
  /** Core answered with a status other than `200`. */
  Status = 'status',
  /** The request did not get an answer. */
  Transport = 'transport',
  /** Core answered `200` with a body that is not a dependency graph. */
  MalformedBody = 'malformed-body',
}

/**
 * The dependency listing failed. Not an `HttpException`: the caller decides
 * how a failed listing is answered (an empty list, `503`). The message holds
 * the failure and a status or a short shape reason only, never a url, a token
 * or a body, so it is safe to log.
 */
export class DependencyListingError extends Error {
  /**
   * @param failure - what went wrong
   * @param detail - the HTTP status for `Status`, a short shape reason for `MalformedBody`
   */
  constructor(
    readonly failure: DependencyListingFailure,
    readonly detail?: number | string,
  ) {
    super(
      detail == null
        ? `Dependency listing failed: ${failure}`
        : `Dependency listing failed: ${failure} (${detail})`,
    );
    this.name = 'DependencyListingError';
  }
}
