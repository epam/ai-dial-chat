/** Outcome of a CSRF-token refresh attempt, reported back by the host. */
export type CsrfRefreshOutcome =
  { status: 'ok'; token: string } | { status: 'unauthorized' | 'failed' };

/** An error thrown to indicate the caller is unauthenticated. */
export interface UnauthorizedErrorLike extends Error {
  readonly status: 401;
  readonly url: string;
}

/** Host callbacks every transport that recovers from a stale CSRF token takes. */
export interface CsrfRecoveryCallbacks {
  /** Notifies the host that a request was unauthorized (also expected to clear any held CSRF token). */
  notifyUnauthorized: (url: string) => void;
  /** Attempts to refresh the CSRF token, de-duplicating concurrent calls. */
  refreshCsrfToken: () => Promise<CsrfRefreshOutcome>;
  /** Classifies a response body as an invalid-CSRF error. */
  isInvalidCsrfErrorBody: (body: string) => boolean;
  /** Constructs the error thrown to signal an unauthorized request. */
  createUnauthorizedError: (url: string) => UnauthorizedErrorLike;
}

/** Host capabilities {@link replayWithFreshCsrfToken} needs. */
export interface CsrfReplayDeps extends Omit<
  CsrfRecoveryCallbacks,
  'isInvalidCsrfErrorBody'
> {
  /** Returns the currently held CSRF token, or `null` when none is set. */
  getCsrfToken: () => string | null;
}

/** Status of one {@link replayWithFreshCsrfToken} attempt. */
export enum CsrfReplayStatus {
  /** The request was sent again; its response is attached. */
  Replayed = 'replayed',
  /** The token refresh failed, so the request was not sent again. */
  RefreshFailed = 'refresh-failed',
}

/** What one {@link replayWithFreshCsrfToken} attempt produced. */
export type CsrfReplayResult =
  | { status: CsrfReplayStatus.Replayed; response: Response }
  | { status: CsrfReplayStatus.RefreshFailed };

/** One request the backend rejected as invalid-CSRF, described so it can be sent again. */
export interface CsrfReplayRequest {
  /** URL of the rejected request, reported to `notifyUnauthorized`. */
  url: string;
  /** The CSRF token the rejected request carried, or `null` when it carried none. */
  sentToken: string | null;
  /** Sends the same request again with the given token. */
  send: (token: string) => Promise<Response>;
}

/**
 * Reads a response body without consuming the response, or `''` when it cannot be read.
 * @param response - response whose body is read from a clone
 */
export const readResponseBody = async (response: Response): Promise<string> => {
  try {
    return await response.clone().text();
  } catch {
    return '';
  }
};

/**
 * Replays a request the backend rejected as invalid-CSRF, exactly once. A token a concurrent
 * request already refreshed (one that differs from `sentToken`) is reused; otherwise the token
 * is refreshed through the host. An `'unauthorized'` refresh signals the host and throws its
 * unauthorized error; a failed refresh is reported to the caller, which decides how to surface
 * the original rejection. The caller classifies the replay's own response.
 * @param deps - host capabilities for reading and refreshing the token and signalling sign-out
 * @param request - the rejected request and how to send it again
 */
export const replayWithFreshCsrfToken = async (
  deps: CsrfReplayDeps,
  { url, sentToken, send }: CsrfReplayRequest,
): Promise<CsrfReplayResult> => {
  const currentToken = deps.getCsrfToken();
  if (currentToken !== null && currentToken !== sentToken) {
    return {
      status: CsrfReplayStatus.Replayed,
      response: await send(currentToken),
    };
  }

  const refreshed = await deps.refreshCsrfToken();
  if (refreshed.status === 'unauthorized') {
    deps.notifyUnauthorized(url);
    throw deps.createUnauthorizedError(url);
  }
  if (refreshed.status !== 'ok')
    return { status: CsrfReplayStatus.RefreshFailed };

  return {
    status: CsrfReplayStatus.Replayed,
    response: await send(refreshed.token),
  };
};
