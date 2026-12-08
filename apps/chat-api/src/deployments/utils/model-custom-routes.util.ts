import type { LocalizedText } from '../../common/types/localized-text';
import type {
  ModelCatalogPropertiesWithRoutesDto,
  ModelCustomRouteDto,
} from '../dto/deployment-details.dto';
import { ModelCustomRouteMethod } from '../dto/model-custom-route-method.enum';
import { isRecord, mapCatalogProperties } from './deployment-mapper.util';

/*
 * Rules for `catalog_properties.customRoutes`, the extra DIAL Core paths an
 * administrator declares for a model (openspec capability
 * `model-custom-routes`). Every viewer of a model, and every signed-in user of
 * the model catalog, receives these entries, and the frontends turn them into
 * URLs and snippets that carry the caller's DIAL key. So only five known fields
 * leave this module, and only a path that stays on the DIAL Core host does.
 */

const MAX_CUSTOM_ROUTES = 20;
const MAX_PATH_LENGTH = 2048;
const MAX_NAME_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 500;
const MAX_REQUEST_EXAMPLE_LENGTH = 8192;

const LOCALE_KEY = /^[a-z]{2}(-[A-Z]{2})?$/;
/* A second `/` or `\` would make the path protocol-relative. */
const SINGLE_LEADING_SLASH = /^\/(?![/\\])/;
// eslint-disable-next-line no-control-regex -- control characters are exactly what is rejected
const FORBIDDEN_PATH_CHARACTERS = /[\s\u0000-\u001f\u007f\\#]/;
const DOT_SEGMENTS = new Set(['.', '..']);

const METHODS = new Set<string>(Object.values(ModelCustomRouteMethod));
const BODY_METHODS = new Set<string>([
  ModelCustomRouteMethod.Post,
  ModelCustomRouteMethod.Put,
  ModelCustomRouteMethod.Patch,
]);

const decodeLeniently = (segment: string): string => {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
};

/*
 * Each segment is decoded on its own, then split again, so `%2e%2e` and
 * `a%2F..%2Fb` are caught as dot segments too. Only the part before the query
 * is a path.
 */
const hasDotSegment = (path: string): boolean =>
  path
    .split('?', 1)[0]
    .split('/')
    .some((segment) =>
      decodeLeniently(segment)
        .split(/[/\\]/)
        .some((piece) => DOT_SEGMENTS.has(piece)),
    );

/* A safe path on the DIAL Core host: one leading `/`, no traversal, fragment, whitespace or backslash. */
const isSafeCustomRoutePath = (path: unknown): path is string =>
  typeof path === 'string' &&
  path.length <= MAX_PATH_LENGTH &&
  SINGLE_LEADING_SLASH.test(path) &&
  !FORBIDDEN_PATH_CHARACTERS.test(path) &&
  !hasDotSegment(path);

const isNonEmptyText = (value: unknown, maxLength: number): value is string =>
  typeof value === 'string' &&
  value.trim().length > 0 &&
  value.length <= maxLength;

/* A locale map keeps its valid entries; a map with none left is no text. */
const toLocalizedText = (
  value: unknown,
  maxLength: number,
): LocalizedText | undefined => {
  if (isNonEmptyText(value, maxLength)) return value;
  if (!isRecord(value)) return undefined;

  const entries = Object.entries(value).filter(
    ([locale, text]) =>
      LOCALE_KEY.test(locale) && isNonEmptyText(text, maxLength),
  ) as [string, string][];
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
};

const toMethod = (value: unknown): ModelCustomRouteMethod | undefined => {
  if (typeof value !== 'string') return undefined;
  const method = value.toUpperCase();
  return METHODS.has(method) ? (method as ModelCustomRouteMethod) : undefined;
};

/* Re-parsing the serialized copy keeps only JSON and detaches Core's object. */
const toRequestExample = (
  value: unknown,
  method: ModelCustomRouteMethod,
): Record<string, unknown> | undefined => {
  if (!BODY_METHODS.has(method) || !isRecord(value)) return undefined;
  try {
    const serialized = JSON.stringify(value);
    return serialized.length <= MAX_REQUEST_EXAMPLE_LENGTH
      ? (JSON.parse(serialized) as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
};

const toCustomRoute = (value: unknown): ModelCustomRouteDto | undefined => {
  if (!isRecord(value)) return undefined;

  const name = toLocalizedText(value.name, MAX_NAME_LENGTH);
  const method = toMethod(value.method);
  if (name == null || method == null || !isSafeCustomRoutePath(value.path)) {
    return undefined;
  }

  const route: ModelCustomRouteDto = { name, method, path: value.path };
  const description = toLocalizedText(
    value.description,
    MAX_DESCRIPTION_LENGTH,
  );
  if (description != null) route.description = description;
  const requestExample = toRequestExample(value.requestExample, method);
  if (requestExample != null) route.requestExample = requestExample;
  return route;
};

/**
 * Returns the valid custom routes a model declares, built only from their five
 * known fields: first 20, declared order, first wins on a repeated method and
 * path. `undefined` when none is valid.
 */
export const mapModelCustomRoutes = (
  raw: unknown,
): ModelCustomRouteDto[] | undefined => {
  if (!Array.isArray(raw)) return undefined;

  const routes: ModelCustomRouteDto[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    if (routes.length === MAX_CUSTOM_ROUTES) break;
    const route = toCustomRoute(value);
    if (route == null) continue;
    const key = `${route.method} ${route.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    routes.push(route);
  }
  return routes.length > 0 ? routes : undefined;
};

/**
 * Returns a model's allow-listed catalog properties with its validated custom
 * routes, or `undefined` when neither remains. Applications and toolsets use
 * `mapCatalogProperties`, which never reads `customRoutes`.
 */
export const mapModelCatalogProperties = (
  raw: unknown,
): ModelCatalogPropertiesWithRoutesDto | undefined => {
  const properties = mapCatalogProperties(raw);
  const customRoutes = isRecord(raw)
    ? mapModelCustomRoutes(raw.customRoutes)
    : undefined;
  if (customRoutes == null) return properties;
  return { ...properties, customRoutes };
};
