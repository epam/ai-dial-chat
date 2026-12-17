import type { CreateUnauthorizedMiddlewareDeps } from './create-unauthorized-middleware';

/** Host capabilities {@link replayWithFreshCsrfToken} needs; the same ones the unauthorized middleware takes. */
export type CsrfReplayDeps = Pick<
  CreateUnauthorizedMiddlewareDeps,
  | 'getCsrfToken'
  | 'refreshCsrfToken'
  | 'notifyUnauthorized'
  | 'createUnauthorizedError'
>;

/** What one {@link replayWithFreshCsrfToken} attempt produced. */
export type CsrfReplayResult =
  { status: 'replayed'; response: Response } | { status: 'refresh-failed' };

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
    return { status: 'replayed', response: await send(currentToken) };
  }

  const refreshed = await deps.refreshCsrfToken();
  if (refreshed.status === 'unauthorized') {
    deps.notifyUnauthorized(url);
    throw deps.createUnauthorizedError(url);
  }
  if (refreshed.status !== 'ok') return { status: 'refresh-failed' };

  return { status: 'replayed', response: await send(refreshed.token) };
};
