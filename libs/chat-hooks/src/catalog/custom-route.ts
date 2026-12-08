import { safeDecodeURIComponent } from '../shared/string-utils';
import { DeploymentCustomRouteMethod } from './entity-details';

const CUSTOM_ROUTE_METHODS = new Set<string>(
  Object.values(DeploymentCustomRouteMethod),
);

const MAX_PATH_LENGTH = 2048;
/* A second `/` or `\` after the first would make the path protocol-relative. */
const SINGLE_LEADING_SLASH = /^\/(?![/\\])/;
// eslint-disable-next-line no-control-regex -- control characters are exactly what is rejected
const FORBIDDEN_PATH_CHARACTERS = /[\s\u0000-\u001f\u007f\\#]/;

/** Whether `method` is a custom route method this lib knows. */
export const isDeploymentCustomRouteMethod = (
  method: string,
): method is DeploymentCustomRouteMethod => CUSTOM_ROUTE_METHODS.has(method);

/*
 * The BFF applies the same rule; it is checked again here because a Connect
 * snippet carries the caller's key, and a host may feed these helpers from
 * another BFF. Each segment before the query is decoded on its own, so
 * `%2e%2e` and `a%2F..%2Fb` count as dot segments.
 */
/** Whether `path` stays on the DIAL Core host: at most 2048 characters, one leading `/`, no traversal, fragment, whitespace or backslash. */
export const isSafeCustomRoutePath = (path: string): boolean =>
  path.length <= MAX_PATH_LENGTH &&
  SINGLE_LEADING_SLASH.test(path) &&
  !FORBIDDEN_PATH_CHARACTERS.test(path) &&
  !path
    .split('?', 1)[0]
    .split('/')
    .some((segment) =>
      safeDecodeURIComponent(segment)
        .split(/[/\\]/)
        .some((piece) => piece === '.' || piece === '..'),
    );
