import type {
  CreateFolderResponseDto,
  ListFilesItemDto,
} from '@epam/ai-dial-chat-api-client';
import { ListFilesItemDtoNodeTypeEnum } from '@epam/ai-dial-chat-api-client';
import { getParentFolderPath } from '@epam/ai-dial-chat-shared';
import type { DialFile } from '@epam/ai-dial-react-file-manager';
import {
  DialFileManagerTabs,
  DialFileNodeType,
} from '@epam/ai-dial-react-file-manager';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getApiErrorStatus } from '../../api-error/api-error';
import {
  buildFromCache,
  fetchByTab,
  fetchForSearch,
  mapCorePermissions,
  buildSharedSearchScope,
  mapSearchItem,
  mergeCreatedFolderIntoCache,
} from '../dial-file-manager-mapping.util';
import {
  buildSharedItemVirtualPath,
  dialCorePathToRelative,
  findFolderByVirtualPath,
  normalizeVirtualPath,
} from '../dial-file-manager-path.util';
import type { SharedRootMeta } from '../dial-file-manager.model';
import {
  FileManagerNotificationReason,
  type FileManagerNotification,
} from '../dial-file-manager.types';
import type { DialFilesApi } from '../dial-files-api';
import { virtualPathToApiPath } from '../resolve-dial-file-api-path';

/** Options accepted by `useDialFileListing`. */
export interface UseDialFileListingOptions {
  /** Injected operation port used for every listing/search network call. */
  filesApi: DialFilesApi;
  /** DIAL Core bucket to browse (used only for the my_files tab). */
  bucket: string;
  /** Display name for the root folder node (e.g. `'My files'`). */
  rootLabel: string;
  /** Active tab — drives listing source and per-tab options. */
  activeTab: DialFileManagerTabs;
  /** Called with a structured event when a folder-load operation fails. */
  onNotification?: (notification: FileManagerNotification) => void;
  /** When false, the hook issues no `DialFilesApi` call and reports `isLoading: false`. Defaults to `true`. */
  isActive?: boolean;
  /** Changing this value resets cache and navigation exactly like an `activeTab` change. Defaults to `undefined`. */
  sessionKey?: string;
  /**
   * Host rule for whether a public folder is listed, given its decoded path
   * relative to the public bucket (`Acme/Reports`). Applies only to the
   * Organization tab: a refused folder is dropped from `items` with its
   * subtree, search results inside it are dropped, and a current folder inside
   * it falls back to the root. Omit it to list every folder.
   */
  isPublicFolderVisible?: (publicPath: string) => boolean;
}

/* The decoded public-relative path of a virtual `/<rootLabel>/a/b/` path (`a/b`; `''` for the root). */
const toPublicPath = (virtualPath: string, rootLabel: string): string => {
  const trimmed = virtualPath.replace(/^\/+|\/+$/g, '');
  if (trimmed === rootLabel) return '';
  return trimmed.startsWith(`${rootLabel}/`)
    ? trimmed.slice(rootLabel.length + 1)
    : trimmed;
};

/* Drops every folder `isVisible` refuses, with its subtree; files and untouched branches keep their identity. */
const pruneHiddenFolders = (
  files: DialFile[],
  isVisible: (virtualPath: string) => boolean,
): DialFile[] =>
  files.reduce<DialFile[]>((acc, file) => {
    if (file.nodeType !== DialFileNodeType.FOLDER) {
      acc.push(file);
      return acc;
    }
    if (!isVisible(file.path)) return acc;
    if (!file.items) {
      acc.push(file);
      return acc;
    }
    const children = pruneHiddenFolders(file.items, isVisible);
    acc.push(
      children.length === file.items.length &&
        children.every((child, index) => child === file.items?.[index])
        ? file
        : { ...file, items: children },
    );
    return acc;
  }, []);

/** Values returned by `useDialFileListing`. */
export interface UseDialFileListingResult {
  items: DialFile[];
  isLoading: boolean;
  error: string | null;
  path: string;
  /** Bucket-relative path of the currently browsed folder (e.g. `"reports/"`, `""` for root). */
  folderPath: string;
  onPathChange: (nextPath?: string) => void;
  retry: () => void;
  onSearchFiles: (folder: string, query: string) => void;
  isSearching: boolean;
  searchResults: DialFile[] | null;
  clearSearchResults: () => void;
  expandedPaths: Set<string>;
  loadedPaths: Set<string>;
  onExpandedPathsChange: (paths: Set<string>) => void;
  onFolderPopupPathChange: (nextPath?: string) => void;
  folderPopupLoadingPaths: Set<string>;
  sharedWithMeIds: string[] | undefined;
  sharedByMePaths: Set<string>;
  currentFolder: DialFile | undefined;
  /** Read-only snapshot of the per-folder listing cache, for `useDialFileUploadBatch`'s overwrite-mode check. */
  cache: Map<string, ListFilesItemDto[]>;
  /** Read-only snapshot of per-folder permissions, for `useDialFileMutations`'s create-folder inherited permissions. */
  listingPermissionsCache: Map<string, string[] | undefined>;
  /** Owner-bucket resolution metadata for the Shared tab, populated by the root listing fetch. */
  sharedRootMetaRef: React.RefObject<Map<string, SharedRootMeta>>;
  /** Imperatively navigates the current folder — used by mutations after a rename/delete of the browsed folder. */
  setFolderPath: React.Dispatch<React.SetStateAction<string>>;
  /**
   * Deletes the given API-path cache keys so the next listing fetch/expand for
   * that folder re-fetches from the server. The only way sibling sub-hooks may
   * invalidate the shared cache (`openspec/changes/archive/2026-07-21-split-use-dial-file-manager/design.md` D1).
   */
  invalidateFolders: (apiPaths: string[]) => void;
  /** Merges a just-created folder into its parent's cache entry (optimistic display for create-folder). */
  mergeCreatedFolder: (
    parentApiPath: string,
    created: CreateFolderResponseDto,
    inheritedPermissions?: string[],
  ) => void;
  /** Forces the listing effect to re-fetch the currently browsed folder and re-runs the active search, if any. */
  bumpRetry: () => void;
  /**
   * Drops the named root rows from the Shared tab's cached listing, so an
   * unshared item disappears at once instead of waiting for the refetch.
   */
  removeSharedRootItems: (names: string[]) => void;
}

/**
 * Manages DIAL file-storage browsing state: folder listing/navigation, the
 * tree's expand/collapse state, search, and the shared per-folder cache that
 * `useDialFileUploadBatch`/`useDialFileMutations`/`useDialFileSharing` invalidate
 * through `invalidateFolders`/`bumpRetry` after their own mutations settle
 * (`openspec/changes/archive/2026-07-21-split-use-dial-file-manager/design.md` D1) — this hook is the sole owner/writer of that cache.
 *
 * Supports three listing sources via `activeTab`:
 * - my_files: user's own bucket via `DialFilesApi.listFiles`
 * - shared: files shared with the user via `DialFilesApi.listSharedFiles`
 * - organization: public bucket via `DialFilesApi.listPublicFiles`
 */
export const useDialFileListing = ({
  filesApi,
  bucket,
  rootLabel,
  activeTab,
  onNotification,
  isActive = true,
  sessionKey,
  isPublicFolderVisible,
}: UseDialFileListingOptions): UseDialFileListingResult => {
  const [folderPath, setFolderPath] = useState('');
  /* The visibility rule judges only the Organization tab's public folders. */
  const isFolderVisible = useMemo(
    () =>
      activeTab === DialFileManagerTabs.Organization && isPublicFolderVisible
        ? (virtualPath: string) =>
            isPublicFolderVisible(toPublicPath(virtualPath, rootLabel))
        : undefined,
    [activeTab, isPublicFolderVisible, rootLabel],
  );
  /* A current folder inside a hidden one (deep link, stale path, rule loaded after navigation) shows the root instead. */
  if (
    isFolderVisible &&
    folderPath !== '' &&
    !isFolderVisible(`/${rootLabel}/${folderPath}`)
  ) {
    setFolderPath('');
  }
  const [cache, setCache] = useState<Map<string, ListFilesItemDto[]>>(
    () => new Map(),
  );
  const cacheRef = useRef(cache);
  useEffect(() => {
    cacheRef.current = cache;
  }, [cache]);
  const [listingPermissionsCache, setListingPermissionsCache] = useState<
    Map<string, string[] | undefined>
  >(() => new Map());
  const [isLoading, setIsLoading] = useState(isActive);
  /* Mirror an `isActive` flip during render, so an activated section never paints as loaded-but-empty before the listing effect runs. */
  const [wasActive, setWasActive] = useState(isActive);
  if (wasActive !== isActive) {
    setWasActive(isActive);
    setIsLoading(isActive);
  }
  const [error, setError] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);
  const [sharedRootIds, setSharedRootIds] = useState<string[] | undefined>(
    undefined,
  );
  const [sharedByMePaths, setSharedByMePaths] = useState<Set<string>>(
    () => new Set(),
  );

  // Maps shared root folder name → { bucket, dialCorePath } for subfolder navigation.
  const sharedRootMetaRef = useRef<Map<string, SharedRootMeta>>(new Map());

  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<DialFile[] | null>(null);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchCancelRef = useRef<(() => void) | null>(null);
  /** Re-runs the search whose results are on screen in its own tab and folder scope, `null` when none can be re-run. */
  const rerunSearchRef = useRef<(() => void) | null>(null);
  const expandingApiPathsRef = useRef<Set<string>>(new Set());
  /*
   * Folder api paths whose last expand fetch failed — excluded from auto-retry
   * on unrelated expand/collapse until the user collapses and re-expands them.
   */
  const erroredApiPathsRef = useRef<Set<string>>(new Set());

  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(
    () => new Set(),
  );
  const [folderPopupLoadingPaths, setFolderPopupLoadingPaths] = useState<
    Set<string>
  >(() => new Set());
  const [folderPopupPaths, setFolderPopupPaths] = useState<Set<string>>(
    () => new Set(),
  );

  // Clear cache and reset path on tab switch or session change
  const sessionId = `${activeTab}|${sessionKey ?? ''}`;
  const prevSessionRef = useRef(sessionId);
  useEffect(() => {
    if (prevSessionRef.current === sessionId) return;
    prevSessionRef.current = sessionId;
    setCache(new Map());
    setListingPermissionsCache(new Map());
    setFolderPath('');
    setSharedRootIds(undefined);
    sharedRootMetaRef.current = new Map();
    expandingApiPathsRef.current = new Set();
    erroredApiPathsRef.current = new Set();
    setFolderPopupLoadingPaths(new Set());
    setFolderPopupPaths(new Set());
    setExpandedPaths(new Set());
    /*
     * The cache was just emptied, but a session change that keeps `activeTab`,
     * `folderPath` and `isActive` (All ↔ My files keeps the My files section
     * active at its root) re-triggers no listing dependency — refetch explicitly.
     */
    setRetryCounter((c) => c + 1);
  }, [sessionId]);

  /*
   * Fires on mount for every variant (including Standalone) because
   * `folderPath` initializes to `''` above — no separate mount-effect is
   * needed to satisfy the standalone page's "load root listing on open"
   * requirement; it falls out of this effect's existing dependency array.
   */
  useEffect(() => {
    if (!isActive) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    fetchByTab(
      filesApi,
      activeTab,
      bucket,
      folderPath,
      sharedRootMetaRef.current,
    )
      .then(({ items: flat, permissions }) => {
        if (cancelled) return;
        setCache((prev) => {
          const next = new Map(prev);
          next.set(folderPath, flat);
          return next;
        });
        setListingPermissionsCache((prev) =>
          new Map(prev).set(folderPath, permissions),
        );
        /*
         * Capture root-level shared item paths for sharedWithMeIds. They have to match
         * the row paths `buildFromCache` produces — `/<rootLabel>/<name>` — and not the
         * item's location inside the owner's bucket: DIAL Core lists shared items flat,
         * so a file nested under the owner's folders still shows up as a root row.
         */
        if (activeTab === DialFileManagerTabs.Shared && folderPath === '') {
          setSharedRootIds(
            flat.map((item) =>
              item.nodeType === ListFilesItemDtoNodeTypeEnum.Folder
                ? `/${rootLabel}/${item.name}/`
                : `/${rootLabel}/${item.name}`,
            ),
          );
          sharedRootMetaRef.current = new Map(
            flat.map((item) => [
              item.name,
              { bucket: item.bucket ?? '', dialCorePath: item.path },
            ]),
          );
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        /*
         * The folder just browsed into can vanish (e.g. its last file was
         * deleted, dropping the now-empty folder from DIAL Core) — DIAL Core
         * then 404s the listing. Fall back to the parent folder instead of
         * surfacing a dead-end error.
         */
        if (folderPath !== '' && getApiErrorStatus(err) === 404) {
          setFolderPath(getParentFolderPath(folderPath));
          return;
        }
        setError('dialFileManager.error');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeTab,
    bucket,
    filesApi,
    folderPath,
    isActive,
    retryCounter,
    rootLabel,
  ]);

  /*
   * sharedByMePaths is bucket-scoped (not folder-scoped) — fetched once per
   * my_files tab activation/retry, independent of the folder-listing effect above.
   */
  useEffect(() => {
    if (!isActive || activeTab !== DialFileManagerTabs.MyFiles) {
      setSharedByMePaths(new Set());
      return;
    }

    let cancelled = false;
    filesApi
      .listSharedByMe(bucket)
      .then((res) => {
        if (cancelled) return;
        setSharedByMePaths(
          new Set(
            res.items.map((item) => {
              const relative = dialCorePathToRelative(item.path, bucket);
              return buildSharedItemVirtualPath(
                relative,
                rootLabel,
                item.nodeType === ListFilesItemDtoNodeTypeEnum.Folder,
              );
            }),
          ),
        );
      })
      .catch(() => {
        if (!cancelled) setSharedByMePaths(new Set());
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, bucket, filesApi, isActive, retryCounter, rootLabel]);

  const items = useMemo((): DialFile[] => {
    const rootItems = buildFromCache(
      cache,
      listingPermissionsCache,
      '',
      `/${rootLabel}`,
      bucket,
    );
    return [
      {
        id: bucket,
        name: rootLabel,
        path: `/${rootLabel}`,
        parentPath: '',
        nodeType: DialFileNodeType.FOLDER,
        folderId: bucket,
        permissions: mapCorePermissions(listingPermissionsCache.get('')),
        items: isFolderVisible
          ? pruneHiddenFolders(rootItems, isFolderVisible)
          : rootItems,
      },
    ];
  }, [cache, listingPermissionsCache, rootLabel, bucket, isFolderVisible]);

  /* A search result is listed while the folder it is (a folder) or sits in (a file) is visible. */
  const visibleSearchResults = useMemo(
    (): DialFile[] | null =>
      searchResults && isFolderVisible
        ? searchResults.filter((result) =>
            isFolderVisible(
              result.nodeType === DialFileNodeType.FOLDER
                ? result.path
                : (result.parentPath ?? ''),
            ),
          )
        : searchResults,
    [searchResults, isFolderVisible],
  );

  const onPathChange = useCallback(
    (nextPath?: string) => {
      if (nextPath == null) {
        setFolderPath('');
        return;
      }
      const rootWithSlash = `/${rootLabel}/`;
      const labelWithSlash = `${rootLabel}/`;

      if (
        nextPath === `/${rootLabel}` ||
        nextPath === rootWithSlash ||
        nextPath === rootLabel ||
        nextPath === labelWithSlash
      ) {
        setFolderPath('');
        return;
      }

      let stripped: string;
      if (nextPath.startsWith(rootWithSlash)) {
        stripped = nextPath.slice(rootWithSlash.length);
      } else if (nextPath.startsWith(labelWithSlash)) {
        stripped = nextPath.slice(labelWithSlash.length);
      } else {
        const withoutLeadingSlash = nextPath.replace(/^\//, '');
        stripped = withoutLeadingSlash.startsWith(labelWithSlash)
          ? withoutLeadingSlash.slice(labelWithSlash.length)
          : withoutLeadingSlash;
      }

      setFolderPath(
        stripped && !stripped.endsWith('/') ? `${stripped}/` : stripped,
      );
    },
    [rootLabel],
  );

  /**
   * Fetches the unfiltered recursive listing under `searchFolderPath` into `searchResults`.
   * A refresh keeps the results already shown on failure instead of showing an empty list.
   * @param searchFolderPath - bucket-relative folder the search is scoped to
   * @param isRefresh - true when re-running an active search; on failure the shown results are kept if there are any
   */
  const loadSearchResults = useCallback(
    (searchFolderPath: string, isRefresh: boolean) => {
      searchCancelRef.current?.();
      let cancelled = false;
      searchCancelRef.current = () => {
        cancelled = true;
      };
      setIsSearching(true);
      const runSearch = async (): Promise<void> => {
        try {
          const { items: searchItems } = await fetchForSearch(
            filesApi,
            activeTab,
            bucket,
            searchFolderPath,
            sharedRootMetaRef.current,
          );
          if (cancelled) return;
          const scope =
            activeTab === DialFileManagerTabs.Shared
              ? buildSharedSearchScope(
                  rootLabel,
                  searchFolderPath,
                  sharedRootMetaRef.current,
                )
              : undefined;
          setSearchResults(
            searchItems.map((item) =>
              mapSearchItem(item, item.bucket ?? bucket, rootLabel, scope),
            ),
          );
        } catch {
          if (!cancelled) {
            setSearchResults((previous) =>
              isRefresh && previous != null ? previous : [],
            );
            if (isRefresh) {
              onNotification?.({
                variant: NotificationVariant.Error,
                reason: FileManagerNotificationReason.FolderLoadFailed,
              });
            }
          }
        } finally {
          if (!cancelled) setIsSearching(false);
        }
      };
      void runSearch();
    },
    [activeTab, bucket, filesApi, onNotification, rootLabel],
  );

  const retry = useCallback(() => {
    setRetryCounter((c) => c + 1);
  }, []);

  const bumpRetry = useCallback(() => {
    retry();
    rerunSearchRef.current?.();
  }, [retry]);

  const invalidateFolders = useCallback(
    (apiPaths: string[]) => {
      if (apiPaths.length === 0) return;

      /*
       * `folderPath` itself is refetched by the retryCounter-driven effect
       * above (via bumpRetry), which already replaces the cache entry only
       * once fresh data arrives rather than deleting it upfront. Any other
       * invalidated key that is an ancestor of `folderPath` — or an
       * already-expanded tree node — is otherwise never refetched:
       * `buildFromCache` recurses top-down from the bucket root, so a
       * deleted ancestor entry breaks the tree walk and makes the
       * still-cached `folderPath` node disappear from `items` until the
       * ancestor is explicitly refetched here.
       */
      const expandedApiPaths = new Set(
        [...expandedPaths].map((p) => virtualPathToApiPath(p, rootLabel)),
      );
      const isVisible = (k: string): boolean =>
        k === folderPath || folderPath.startsWith(k) || expandedApiPaths.has(k);

      /*
       * Keys that aren't currently rendered are safe to purge outright — the
       * next browse/expand will lazily refetch them. Keys that ARE visible
       * are refreshed in place instead (fetch first, then overwrite the
       * cache entry): deleting a visible key before the refetch resolves
       * makes `buildFromCache` treat it as empty for that window, producing
       * a visible flash of "No files yet" even though the old data was
       * still correct.
       */
      const keysToPurgeImmediately = apiPaths.filter((k) => !isVisible(k));
      const keysNeedingRefetch = apiPaths.filter(
        (k) => isVisible(k) && k !== folderPath,
      );

      if (keysToPurgeImmediately.length > 0) {
        setCache((prev) => {
          const next = new Map(prev);
          keysToPurgeImmediately.forEach((k) => next.delete(k));
          return next;
        });
        setListingPermissionsCache((prev) => {
          const next = new Map(prev);
          keysToPurgeImmediately.forEach((k) => next.delete(k));
          return next;
        });
      }

      keysNeedingRefetch.forEach((apiPath) => {
        const loadFolder = async (): Promise<void> => {
          try {
            const { items: flat, permissions } = await fetchByTab(
              filesApi,
              activeTab,
              bucket,
              apiPath,
              sharedRootMetaRef.current,
            );
            setCache((prev) => new Map(prev).set(apiPath, flat));
            if (permissions != null) {
              setListingPermissionsCache((prev) =>
                new Map(prev).set(apiPath, permissions),
              );
            }
          } catch {
            onNotification?.({
              variant: NotificationVariant.Error,
              reason: FileManagerNotificationReason.FolderLoadFailed,
            });
          }
        };
        void loadFolder();
      });
    },
    [
      activeTab,
      bucket,
      filesApi,
      folderPath,
      expandedPaths,
      rootLabel,
      onNotification,
    ],
  );

  const mergeCreatedFolder = useCallback(
    (
      parentApiPath: string,
      created: CreateFolderResponseDto,
      inheritedPermissions?: string[],
    ) => {
      setCache((prev) =>
        mergeCreatedFolderIntoCache(
          prev,
          parentApiPath,
          created,
          inheritedPermissions,
        ),
      );
    },
    [],
  );

  const removeSharedRootItems = useCallback(
    (names: string[]) => {
      if (names.length === 0) return;
      const removed = new Set(names);
      setCache((prev) => {
        const root = prev.get('');
        if (root == null) return prev;
        const next = new Map(prev);
        next.set(
          '',
          root.filter((item) => !removed.has(item.name)),
        );
        return next;
      });
      setSharedRootIds((prev) =>
        prev?.filter(
          (id) => !names.some((name) => id === `/${rootLabel}/${name}`),
        ),
      );
      /* A Shared root search lists the root items only, so a name identifies the removed row. */
      setSearchResults(
        (prev) => prev?.filter((file) => !removed.has(file.name)) ?? null,
      );
    },
    [rootLabel],
  );

  const onFolderPopupPathChange = useCallback(
    (nextPath?: string) => {
      if (!isActive) return;
      const apiPath =
        nextPath == null ? '' : virtualPathToApiPath(nextPath, rootLabel);
      const virtualPath = nextPath == null ? `/${rootLabel}` : nextPath;

      setFolderPopupPaths((prev) => {
        if (prev.has(virtualPath)) return prev;
        const next = new Set(prev);
        next.add(virtualPath);
        return next;
      });

      if (cacheRef.current.has(apiPath)) {
        return;
      }

      if (expandingApiPathsRef.current.has(apiPath)) {
        setFolderPopupLoadingPaths((prev) => {
          const next = new Set(prev);
          next.add(virtualPath);
          return next;
        });
        return;
      }

      expandingApiPathsRef.current.add(apiPath);
      setFolderPopupLoadingPaths((prev) => {
        const next = new Set(prev);
        next.add(virtualPath);
        return next;
      });

      const loadFolder = async (): Promise<void> => {
        try {
          const { items: flat, permissions } = await fetchByTab(
            filesApi,
            activeTab,
            bucket,
            apiPath,
            sharedRootMetaRef.current,
          );
          setCache((prev) => new Map(prev).set(apiPath, flat));
          if (permissions != null) {
            setListingPermissionsCache((prev) =>
              new Map(prev).set(apiPath, permissions),
            );
          }
          erroredApiPathsRef.current.delete(apiPath);
        } catch {
          onNotification?.({
            variant: NotificationVariant.Error,
            reason: FileManagerNotificationReason.FolderLoadFailed,
          });
        } finally {
          expandingApiPathsRef.current.delete(apiPath);
          setFolderPopupLoadingPaths((prev) => {
            const next = new Set(prev);
            next.delete(virtualPath);
            return next;
          });
        }
      };

      void loadFolder();
    },
    [activeTab, bucket, filesApi, isActive, onNotification, rootLabel],
  );

  const loadedPaths = useMemo(() => {
    const result = new Set<string>();
    const candidatePaths = new Set([...expandedPaths, ...folderPopupPaths]);
    for (const virtualPath of candidatePaths) {
      const apiPath = virtualPathToApiPath(virtualPath, rootLabel);
      if (cache.has(apiPath)) {
        result.add(virtualPath);
      }
    }
    return result;
  }, [expandedPaths, folderPopupPaths, cache, rootLabel]);

  const onExpandedPathsChange = useCallback(
    (paths: Set<string>) => {
      if (!isActive) return;
      /*
       * Collapsed folders drop out of `paths` — clear their errored state so
       * re-expanding the same folder later retries instead of staying blocked.
       */
      expandedPaths.forEach((p) => {
        if (!paths.has(p)) {
          erroredApiPathsRef.current.delete(virtualPathToApiPath(p, rootLabel));
        }
      });

      setExpandedPaths(paths);
      const newlyExpanded = [...paths].filter((p) => {
        const apiPath = virtualPathToApiPath(p, rootLabel);
        return (
          !cacheRef.current.has(apiPath) &&
          !expandingApiPathsRef.current.has(apiPath) &&
          !erroredApiPathsRef.current.has(apiPath)
        );
      });
      newlyExpanded.forEach((virtualPath) => {
        const apiPath = virtualPathToApiPath(virtualPath, rootLabel);
        expandingApiPathsRef.current.add(apiPath);
        const loadFolder = async (): Promise<void> => {
          try {
            const { items: flat, permissions } = await fetchByTab(
              filesApi,
              activeTab,
              bucket,
              apiPath,
              sharedRootMetaRef.current,
            );
            setCache((prev) => new Map(prev).set(apiPath, flat));
            if (permissions != null) {
              setListingPermissionsCache((prev) =>
                new Map(prev).set(apiPath, permissions),
              );
            }
          } catch {
            erroredApiPathsRef.current.add(apiPath);
            onNotification?.({
              variant: NotificationVariant.Error,
              reason: FileManagerNotificationReason.FolderLoadFailed,
            });
          } finally {
            expandingApiPathsRef.current.delete(apiPath);
            setFolderPopupLoadingPaths((prev) => {
              const next = new Set(prev);
              next.delete(virtualPath);
              return next;
            });
          }
        };
        void loadFolder();
      });
    },
    [
      activeTab,
      bucket,
      filesApi,
      expandedPaths,
      isActive,
      onNotification,
      rootLabel,
    ],
  );

  const clearSearchResults = useCallback(() => {
    if (searchDebounceRef.current != null) {
      clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    searchCancelRef.current?.();
    searchCancelRef.current = null;
    rerunSearchRef.current = null;
    setSearchResults(null);
    setIsSearching(false);
  }, []);

  /* A search ends when its folder, the session or `isActive` changes, and on unmount. */
  useEffect(
    () => clearSearchResults,
    [folderPath, isActive, sessionId, clearSearchResults],
  );

  const onSearchFiles = useCallback(
    (_folder: string, query: string) => {
      if (!isActive) return;
      if (searchDebounceRef.current != null) {
        clearTimeout(searchDebounceRef.current);
        searchDebounceRef.current = null;
      }
      /*
       * Cancel any in-flight search immediately on every keystroke, so a
       * slower stale fetch can never overwrite the results of a newer one.
       */
      searchCancelRef.current?.();
      searchCancelRef.current = null;

      if (!query.trim()) {
        clearSearchResults();
        return;
      }
      /*
       * Results are the unfiltered recursive listing: `DialFileManager` calls
       * `onSearchFiles` once per search session and applies the name filter
       * for every later query itself. Pre-filtering here by the first query
       * would leave nothing for a replacement query to match ([#9125](https://github.com/epam/ai-dial-chat/issues/9125)).
       */
      searchDebounceRef.current = setTimeout(() => {
        searchDebounceRef.current = null;

        // Shared root: reuse already-loaded root items from the cache (no BFF call).
        if (activeTab === DialFileManagerTabs.Shared && folderPath === '') {
          searchCancelRef.current?.();
          searchCancelRef.current = null;
          setIsSearching(true);
          const rootItems = cache.get('') ?? [];
          const scope = buildSharedSearchScope(rootLabel, '', new Map());
          setSearchResults(
            rootItems.map((item) =>
              mapSearchItem(item, item.bucket ?? bucket, rootLabel, scope),
            ),
          );
          setIsSearching(false);
          return;
        }

        rerunSearchRef.current = () => loadSearchResults(folderPath, true);
        loadSearchResults(folderPath, false);
      }, 300);
    },
    [
      activeTab,
      bucket,
      cache,
      clearSearchResults,
      folderPath,
      isActive,
      loadSearchResults,
      rootLabel,
    ],
  );

  const path = folderPath ? `/${rootLabel}/${folderPath}` : `/${rootLabel}`;

  const currentFolder = useMemo((): DialFile | undefined => {
    const root = items[0];
    if (!root) return undefined;
    if (normalizeVirtualPath(path) === normalizeVirtualPath(`/${rootLabel}`)) {
      return root;
    }
    return findFolderByVirtualPath(root.items ?? [], path);
  }, [items, path, rootLabel]);

  const sharedWithMeIds = useMemo(
    (): string[] | undefined =>
      activeTab === DialFileManagerTabs.Shared ? sharedRootIds : undefined,
    [activeTab, sharedRootIds],
  );

  return {
    items,
    isLoading,
    error,
    path,
    folderPath,
    onPathChange,
    retry,
    onSearchFiles,
    isSearching,
    searchResults: visibleSearchResults,
    clearSearchResults,
    expandedPaths,
    loadedPaths,
    onExpandedPathsChange,
    onFolderPopupPathChange,
    folderPopupLoadingPaths,
    sharedWithMeIds,
    sharedByMePaths,
    currentFolder,
    cache,
    listingPermissionsCache,
    sharedRootMetaRef,
    setFolderPath,
    invalidateFolders,
    mergeCreatedFolder,
    bumpRetry,
    removeSharedRootItems,
  };
};
