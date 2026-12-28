import type {
  CorsOptions,
  CorsOptionsDelegate,
} from '@nestjs/common/interfaces/external/cors-options.interface';
import { getRequestPath, type HttpRequest } from '../http';

/**
 * Routes that must never receive CORS headers. MCP Apps content is fetched
 * and its tool calls forwarded only by same-origin `apps/chat` code — see
 * `openspec/changes/archive/2026-09-30-mcp-apps-support/design.md` D17. This denies both the resource GET and the tool-call POST
 * explicit defense-in-depth alongside the CSP layered on top of them,
 * independent of the origin/credentials policy the rest of the API uses.
 */
const CORS_DENY_PATH_PATTERNS = [
  /^\/api\/v\d+\/toolsets\/[^/]+\/mcp-app-resource(?:$|[/?])/,
  /^\/api\/v\d+\/toolsets\/[^/]+\/mcp-app-tool-call(?:$|[/?])/,
];

/**
 * Returns whether `path` matches one of the routes CORS must always deny.
 * `path` is expected in the form Express's `req.path` returns — no query
 * string, prefixed with the global API prefix and version.
 */
export const isCorsDeniedPath = (path: string): boolean =>
  CORS_DENY_PATH_PATTERNS.some((pattern) => pattern.test(path));

/** The origin of `url`, or `url` itself when it does not parse. */
const originOf = (url: string): string => {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
};

/**
 * The `enableCors` origin: `CORS_ORIGIN`, or `false` (no CORS headers at all)
 * when sign-in is disabled and `CORS_ORIGIN` names the same origin as
 * `AUTH_CALLBACK_BASE_URL`. With sign-in disabled the callback base is either
 * the `http://localhost:{PORT}` placeholder or the deployment's own URL, and
 * `CORS_ORIGIN` falls back to it, so CORS would only advertise that
 * placeholder (with credentials) to every response. A separately served
 * frontend still gets CORS by setting `CORS_ORIGIN` to its own origin.
 */
export const resolveCorsOrigin = ({
  corsOrigin,
  callbackBaseUrl,
  signInDisabled,
}: {
  corsOrigin: string;
  callbackBaseUrl: string;
  signInDisabled: boolean;
}): string | false =>
  signInDisabled && originOf(corsOrigin) === originOf(callbackBaseUrl)
    ? false
    : corsOrigin;

/** `enableCors` options that send no CORS headers. */
export const CORS_DISABLED_OPTIONS: CorsOptions = {
  origin: false,
  credentials: false,
};

/**
 * Builds the `enableCors` options delegate for `bootstrap.ts`: the configured
 * origin/credentials policy for every route, except the MCP Apps routes
 * matched by `isCorsDeniedPath`, which get an explicit deny-by-default policy
 * (no `Access-Control-Allow-Origin`, no credentials) instead.
 */
export const buildCorsOptionsDelegate =
  (defaultOptions: CorsOptions): CorsOptionsDelegate<HttpRequest> =>
  (req, callback) => {
    if (isCorsDeniedPath(getRequestPath(req))) {
      callback(null, { origin: false, credentials: false });
      return;
    }
    callback(null, defaultOptions);
  };
