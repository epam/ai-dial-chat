import { metrics } from '@opentelemetry/api';
import packageJson from '../../package.json';

export const UNMATCHED_ROUTE = 'unmatched';

const meter = metrics.getMeter('dial-chat-api', packageJson.version);

/*
 * The only HTTP server metric instrument in the app. Its implicit `count` (available via any
 * backend's count-over-time aggregation) already answers "how many requests" for the same
 * attribute set, so a separate `Counter` would just double the maintained instrument surface for
 * no new information — see `openspec/changes/archive/2026-08-05-add-observability-support/design.md` §4.
 */
export const httpServerRequestDuration = meter.createHistogram(
  'http.server.request.duration',
  {
    description:
      'Duration of inbound HTTP requests handled by the application.',
    unit: 's',
  },
);

/*
 * With a global prefix, NestJS 12's Express adapter mounts its not-found handler on a prefix
 * router as `router.all('*path', …)`, so an unmatched `/api/...` request carries this bare
 * template in `req.route.path`. Every real route is registered with its full path (for example
 * `/api/v1/deployments/:id/*path`), so only the not-found handler matches this value exactly.
 */
const NEST_NOT_FOUND_ROUTE = '*path';

interface RequestWithRoute {
  route?: { path?: unknown };
}

/*
 * Returns the matched Express/Nest route template (e.g. `/api/v1/themes/:id`), never the raw
 * incoming path — bounded fallback keeps metric attribute cardinality bounded regardless of what
 * a client sends (unmatched routes, path-traversal attempts, arbitrary IDs in the URL, etc).
 */
export const resolveRouteTemplate = (request: RequestWithRoute): string => {
  const path = request.route?.path;
  if (typeof path !== 'string' || path === NEST_NOT_FOUND_ROUTE) {
    return UNMATCHED_ROUTE;
  }
  return path;
};
