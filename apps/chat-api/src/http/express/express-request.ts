import type { Readable } from 'node:stream';
import type { HttpRequest } from '../http-request';
import { toExpressRequest, toNodeRequest } from './express-bridge';

/** `req.path`: the path without the query string, as Express parses it. */
export const getRequestPath = (req: HttpRequest): string =>
  toExpressRequest(req).path;

/** `req.originalUrl`: the path and query as the client sent them, before any router rewrote `req.url`. */
export const getRequestOriginalUrl = (req: HttpRequest): string =>
  toExpressRequest(req).originalUrl;

/** `req.body`, as the configured body parser left it. */
export const getRequestBody = (req: HttpRequest): unknown =>
  toExpressRequest(req).body;

/** `Boolean(req.is('application/json'))`, keeping `type-is` matching (parameters, case, `+json`). */
export const isJsonRequest = (req: HttpRequest): boolean =>
  Boolean(toExpressRequest(req).is('application/json'));

/** `req.query`, the parsed query object. */
export const getRequestQuery = (req: HttpRequest): Record<string, unknown> =>
  toExpressRequest(req).query;

/** `req.params`; a `*path` wildcard is an array of segments. */
export const getRouteParams = (
  req: HttpRequest,
): Record<string, string | string[] | undefined> =>
  toExpressRequest(req).params;

/** The raw request body as a stream, for a handler that must not buffer it. */
export const getRequestBodyStream = (req: HttpRequest): Readable =>
  toNodeRequest(req);
