import {
  ResponseError,
  ShareDependencyErrorCode,
  ShareLinkResponseDtoAccessEnum,
  type ResourceDependencyDto,
  type ShareApi,
  type ShareDependenciesDto,
  type ShareDependencyErrorDto,
} from '@epam/ai-dial-chat-api-client';
import type { PublishDependency } from '@epam/ai-dial-publish-panel';
import { ShareLinkAccess, ShareLinkData } from '@epam/ai-dial-share';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mapResourceDependencyDto } from '../catalog/resource-dependency-mapper';

const toShareLinkAccess = (
  access: ShareLinkResponseDtoAccessEnum[],
): ShareLinkAccess[] =>
  access.map((level) =>
    level === ShareLinkResponseDtoAccessEnum.Edit
      ? ShareLinkAccess.Edit
      : ShareLinkAccess.View,
  );

const UNPROCESSABLE_ENTITY_STATUS = 422;

const SHARE_DEPENDENCY_ERROR_CODES = new Set<string>(
  Object.values(ShareDependencyErrorCode),
);

/** What an application or conversation share link grants besides the item, in the publish panel's dependency model. */
export interface ShareDependencies {
  /** Dependencies the link grants. */
  shared: PublishDependency[];
  /** Dependencies left out of the link because the sharer does not own them. */
  notShared: PublishDependency[];
  /** `false` when the dependencies could not be fully read, so the lists may be incomplete. */
  isComplete: boolean;
  /** `true` when `shared` holds an application whose own dependencies were not read, so they are not granted. `false` when the backend does not say. */
  hasUnexpandedApplications: boolean;
}

/** The dependency application that blocked link creation, taken from the `422` answer. */
export type ShareDependencyError = Pick<
  ShareDependencyErrorDto,
  'code' | 'resourceUrl'
>;

/** Host inputs of {@link useShareLink}. */
export interface UseShareLinkOptions {
  /** The host's lookup of a displayable icon URL for a dependency; a new function only re-maps `dependencies` and never requests another link. Omitted when the host shows no icons. */
  resolveDependencyIconUrl?: (dto: ResourceDependencyDto) => string | undefined;
  /** Whether a conversation's link also grants its agents, toolsets and skills. Defaults to `true`, only matters for a conversation, and a change requests a new link with the access levels last asked for. */
  includeDependencies?: boolean;
}

/** Result returned by {@link useShareLink}. */
export interface UseShareLinkResult {
  /** Resolved share-link data, or `undefined` while loading or on error. */
  data: ShareLinkData | undefined;
  /** Whether the share link is still being created. */
  isLoading: boolean;
  /** Set when the share link could not be created. */
  error: Error | null;
  /** What the link grants besides the item; kept while a new access level loads, cleared when the request fails or `itemId` changes, and `undefined` until a response that carries it arrives. */
  dependencies: ShareDependencies | undefined;
  /** Set when the request failed with the `422` answer that names a dependency application. */
  dependencyError: ShareDependencyError | undefined;
  /** Requests a new share link for the given access levels, with the current `includeDependencies`. */
  setAccess: (access: ShareLinkAccess[]) => void;
}

/*
 * DIAL Core resolves `url` against its own configured host, which does not
 * always match the origin the frontend is actually being served from (e.g.
 * local dev runs the API and the SPA on different ports). Re-anchoring the
 * path to the caller's origin keeps the displayed/copied link pointing at
 * the host the user is on.
 */
const withOrigin = (url: string, origin: string): string => {
  const resolved = new URL(url, origin);
  return `${origin}${resolved.pathname}${resolved.search}${resolved.hash}`;
};

const parseShareDependencyError = async (
  error: unknown,
): Promise<ShareDependencyError | undefined> => {
  if (
    !(error instanceof ResponseError) ||
    error.response.status !== UNPROCESSABLE_ENTITY_STATUS
  ) {
    return undefined;
  }
  try {
    const body: unknown = await error.response.clone().json();
    if (typeof body !== 'object' || body === null) return undefined;
    const { code, resourceUrl } = body as Partial<ShareDependencyErrorDto>;
    if (typeof code !== 'string' || !SHARE_DEPENDENCY_ERROR_CODES.has(code)) {
      return undefined;
    }
    return {
      code,
      ...(typeof resourceUrl === 'string' && { resourceUrl }),
    };
  } catch {
    return undefined;
  }
};

/**
 * Resolves and manages share-link data for a DIAL Core resource.
 *
 * Accepts an already-configured `ShareApi` instance — this hook owns only
 * the request lifecycle (loading/error, a stale-response guard, and
 * re-fetch on access or `includeDependencies` change), not the client's base
 * URL, auth, or CSRF setup, which stay the caller's responsibility.
 */
export const useShareLink = (
  shareApi: Pick<ShareApi, 'createShareLink'>,
  itemId: string,
  origin: string = window.location.origin,
  options?: UseShareLinkOptions,
): UseShareLinkResult => {
  const [data, setData] = useState<ShareLinkData>();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [rawDependencies, setRawDependencies] =
    useState<ShareDependenciesDto>();
  const [dependencyError, setDependencyError] =
    useState<ShareDependencyError>();
  const requestIdRef = useRef(0);
  const accessRef = useRef<ShareLinkAccess[]>([ShareLinkAccess.View]);
  const includeDependencies = options?.includeDependencies ?? true;
  const includeDependenciesRef = useRef(includeDependencies);
  includeDependenciesRef.current = includeDependencies;

  /*
   * Access is not merely display state: DIAL Core issues a distinct link per
   * access level, so changing it re-requests a fresh link rather than
   * patching the previous response in place.
   */
  const load = useCallback(
    async (access: ShareLinkAccess[] = [ShareLinkAccess.View]) => {
      const requestId = ++requestIdRef.current;
      accessRef.current = access;
      setIsLoading(true);
      setError(null);
      setDependencyError(undefined);

      try {
        const response = await shareApi.createShareLink({
          createShareLinkDto: {
            itemId,
            access,
            ...(!includeDependenciesRef.current && {
              includeDependencies: false,
            }),
          },
        });
        if (requestIdRef.current === requestId) {
          setData({
            url: withOrigin(response.url, origin),
            expiresInDays: response.expiresInDays,
            expiresInHours: response.expiresInHours,
            access: toShareLinkAccess(response.access),
          });
          setRawDependencies(response.dependencies);
        }
      } catch (err) {
        const parsedDependencyError = await parseShareDependencyError(err);
        if (requestIdRef.current === requestId) {
          setRawDependencies(undefined);
          setDependencyError(parsedDependencyError);
          setError(
            err instanceof Error
              ? err
              : new Error('Failed to create share link'),
          );
        }
      } finally {
        if (requestIdRef.current === requestId) setIsLoading(false);
      }
    },
    [itemId, origin, shareApi],
  );

  useEffect(() => {
    setData(undefined);
    setRawDependencies(undefined);
    void load();
  }, [itemId, load]);

  const requestedIncludeRef = useRef(includeDependencies);
  useEffect(() => {
    if (requestedIncludeRef.current === includeDependencies) return;
    requestedIncludeRef.current = includeDependencies;
    void load(accessRef.current);
  }, [includeDependencies, load]);

  const setAccess = useCallback(
    (access: ShareLinkAccess[]) => {
      void load(access);
    },
    [load],
  );

  const resolveDependencyIconUrl = options?.resolveDependencyIconUrl;
  /*
   * Mapping happens here and not in `load`: the icon lookup changes identity
   * whenever the host's lists refresh, and the request callback never reads
   * it, so a new lookup cannot create another invitation.
   */
  const dependencies = useMemo<ShareDependencies | undefined>(
    () =>
      rawDependencies && {
        isComplete: rawDependencies.isComplete,
        hasUnexpandedApplications:
          rawDependencies.hasUnexpandedApplications ?? false,
        shared: rawDependencies.shared.map((dto) =>
          mapResourceDependencyDto(dto, resolveDependencyIconUrl),
        ),
        notShared: rawDependencies.notShared.map(({ dependency }) =>
          mapResourceDependencyDto(dependency, resolveDependencyIconUrl),
        ),
      },
    [rawDependencies, resolveDependencyIconUrl],
  );

  return { data, isLoading, error, dependencies, dependencyError, setAccess };
};
