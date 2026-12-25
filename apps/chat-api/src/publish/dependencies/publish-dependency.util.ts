import { RESOURCE_VERSION_SEPARATOR } from '../../common/utils/next-free-path';
import { safeDecodeURIComponent } from '../../common/utils/uri';
import { PUBLIC_BUCKET } from '../../constants/dial.constants';
import {
  ResourceDependencyDto,
  ResourceDependencyType,
} from '../dto/resource-dependency.dto';

/** DIAL Core resource url prefix (first path segment) to the dependency kind it denotes. */
const DEPENDENCY_TYPE_BY_PREFIX: Record<string, ResourceDependencyType> = {
  applications: ResourceDependencyType.Application,
  toolsets: ResourceDependencyType.Toolset,
  prompts: ResourceDependencyType.Prompt,
  skills: ResourceDependencyType.Skill,
  files: ResourceDependencyType.File,
};

/** Kinds stored as `{name}__{version}`. */
const VERSIONED_TYPES = new Set([
  ResourceDependencyType.Application,
  ResourceDependencyType.Toolset,
]);

/** Legacy form of a folder attachment url: `metadata/` in front of the `files/` url. */
const LEGACY_METADATA_PREFIX = 'metadata/';

/**
 * Strips what a stored reference may carry besides the resource itself: a
 * `?query`, a `#fragment` and the legacy `metadata/` prefix.
 * @param resourceUrl - a reference as stored in an entity or a conversation
 */
export const normalizeResourceUrl = (resourceUrl: string): string => {
  const withoutSuffix = resourceUrl.split(/[?#]/, 1)[0];
  return withoutSuffix.startsWith(LEGACY_METADATA_PREFIX)
    ? withoutSuffix.slice(LEGACY_METADATA_PREFIX.length)
    : withoutSuffix;
};

/**
 * Whether a stored value is a reference to the dependency: a string that
 * names the same resource once percent-decoding, a `?query`, a `#fragment`
 * and the legacy `metadata/` prefix are set aside.
 * @param value - what the application stores at a pointer
 * @param dependencyId - the dependency's id, as {@link toResourceDependency} gives it
 */
export const namesDependency = (
  value: unknown,
  dependencyId: string,
): boolean =>
  typeof value === 'string' &&
  safeDecodeURIComponent(normalizeResourceUrl(value)) ===
    safeDecodeURIComponent(dependencyId);

/**
 * Whether a resource url sits in `bucket`, comparing the percent-decoded forms.
 * @param resourceUrl - `{prefix}/{bucket}/...`
 * @param bucket - the bucket to compare against
 */
export const isResourceInBucket = (
  resourceUrl: string,
  bucket: string,
): boolean =>
  safeDecodeURIComponent(
    normalizeResourceUrl(resourceUrl).split('/')[1] ?? '',
  ) === safeDecodeURIComponent(bucket);

/**
 * Turns one stored reference into a dependency, or `undefined` when it is not
 * one: an id without a bucket (a built-in model), a resource kind that is not
 * listed, or a resource in the public bucket, which every user already reads.
 * @param resourceUrl - a DIAL Core resource url, e.g. `prompts/{bucket}/{folder}/{name}`
 */
export const toResourceDependency = (
  resourceUrl: string,
): ResourceDependencyDto | undefined => {
  const normalizedUrl = normalizeResourceUrl(resourceUrl);
  const segments = normalizedUrl.split('/');
  const type = DEPENDENCY_TYPE_BY_PREFIX[segments[0]];
  const bucket = segments[1];
  if (type == null || !bucket || bucket === PUBLIC_BUCKET) return undefined;

  const path = segments.slice(2).filter((segment) => segment.length > 0);
  const lastSegment = path.at(-1);
  if (lastSegment == null) return undefined;

  const location = path.slice(0, -1).map(safeDecodeURIComponent).join('/');
  const separatorIndex = lastSegment.lastIndexOf(RESOURCE_VERSION_SEPARATOR);
  if (!VERSIONED_TYPES.has(type) || separatorIndex === -1) {
    return {
      id: normalizedUrl,
      name: safeDecodeURIComponent(lastSegment),
      type,
      location,
    };
  }
  return {
    id: normalizedUrl,
    name: safeDecodeURIComponent(lastSegment.slice(0, separatorIndex)),
    version: lastSegment.slice(
      separatorIndex + RESOURCE_VERSION_SEPARATOR.length,
    ),
    type,
    location,
  };
};

/**
 * Collapses dependencies that share an `id`, keeping the first occurrence and the first-seen order.
 * @param dependencies - dependencies in the order they were found
 */
export const dedupeDependencies = (
  dependencies: ResourceDependencyDto[],
): ResourceDependencyDto[] => {
  const seen = new Set<string>();
  return dependencies.filter((dependency) => {
    if (seen.has(dependency.id)) return false;
    seen.add(dependency.id);
    return true;
  });
};

/**
 * The dependencies among stored references, deduplicated, in first-seen order.
 * @param resourceUrls - stored references; any that is not a dependency is ignored
 */
export const collectDependencies = (
  resourceUrls: Iterable<string>,
): ResourceDependencyDto[] => {
  const dependencies: ResourceDependencyDto[] = [];
  for (const resourceUrl of resourceUrls) {
    const dependency = toResourceDependency(resourceUrl);
    if (dependency != null) dependencies.push(dependency);
  }
  return dedupeDependencies(dependencies);
};

/**
 * Whether any dependency is a folder of files: a `file` whose id ends with
 * `/`. DIAL Core refuses a copy of an application that refers to one when the
 * caller is not a DIAL admin.
 * @param dependencies - every dependency the application refers to, before any is filtered out
 */
export const hasFolderDependency = (
  dependencies: readonly ResourceDependencyDto[],
): boolean =>
  dependencies.some(
    (dependency) =>
      dependency.type === ResourceDependencyType.File &&
      dependency.id.endsWith('/'),
  );

/**
 * The dependencies that are added to the request and rewritten. A `file` is
 * left out on purpose: DIAL Core copies and relinks every FILE-typed value a
 * schema marks when it copies the application, so adding it here as well would
 * publish it twice. A dependency in another user's bucket is left as it is, as
 * the files of a published conversation are: publishing it would publish a
 * resource its owner never chose to share.
 * @param dependencies - the application's private dependencies
 * @param ownBucket - the caller's own bucket
 */
export const selectPublishableDependencies = (
  dependencies: ResourceDependencyDto[],
  ownBucket: string,
): ResourceDependencyDto[] =>
  dependencies.filter(
    (dependency) =>
      dependency.type !== ResourceDependencyType.File &&
      isResourceInBucket(dependency.id, ownBucket),
  );

/**
 * The dependencies that travel with an application written into an org unit:
 * those {@link selectPublishableDependencies} keeps, and every `file`, which
 * DIAL Core relinks itself. Left unfiltered while the caller's bucket is not
 * known yet.
 * @param dependencies - the application's private dependencies
 * @param ownBucket - the caller's own bucket, empty while it is not resolved
 */
export const selectDependenciesSavedWithApplication = (
  dependencies: ResourceDependencyDto[],
  ownBucket: string,
): ResourceDependencyDto[] => {
  if (!ownBucket) return dependencies;
  const copied = new Set(
    selectPublishableDependencies(dependencies, ownBucket),
  );
  return dependencies.filter(
    (dependency) =>
      dependency.type === ResourceDependencyType.File || copied.has(dependency),
  );
};
