import type { RouteConflictPolicy } from '@nestjs/common';

/**
 * Route-conflict policy for the production boot (`main.ts`).
 *
 * A duplicate route (same method, path, host and version) has no correct
 * winner, so startup fails. A shadowed route still serves the requests it
 * matches, so failing a deployment over it would be out of proportion; it is
 * logged instead and the CI gate (`app/tests/route-conflicts.spec.ts`) keeps
 * the tree free of them.
 */
export const BOOT_ROUTE_CONFLICT_POLICY: RouteConflictPolicy = {
  duplicate: 'error',
  shadow: 'warn',
};

/**
 * Route-conflict policy for CI and OpenAPI generation (`openapi-spec.ts`).
 *
 * Express matches routes in registration order, so a parametric or wildcard
 * route registered before a literal one silently takes its requests. Both
 * kinds fail here, where the developer who added the route can still fix it.
 */
export const STRICT_ROUTE_CONFLICT_POLICY: RouteConflictPolicy = {
  duplicate: 'error',
  shadow: 'error',
};
