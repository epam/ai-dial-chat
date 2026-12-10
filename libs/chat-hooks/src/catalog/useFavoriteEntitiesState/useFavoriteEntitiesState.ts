import { useCallback, useEffect, useMemo, useState } from 'react';

/** Entity kind used to route a favorite toggle to the correct backend section. */
export enum FavoriteEntityType {
  Deployment = 'deployment',
  Toolset = 'toolset',
  Prompt = 'prompt',
  Skill = 'skill',
}

/** Raw favorites payload returned by `loadFavorites`. */
export interface FavoritesPayload {
  deployments: string[];
  toolsets: string[];
  prompts: string[];
  skills: string[];
}

type FavoriteIdsByType = Readonly<
  Record<FavoriteEntityType, ReadonlySet<string>>
>;

const EMPTY_FAVORITE_IDS_BY_TYPE: FavoriteIdsByType = {
  [FavoriteEntityType.Deployment]: new Set(),
  [FavoriteEntityType.Toolset]: new Set(),
  [FavoriteEntityType.Prompt]: new Set(),
  [FavoriteEntityType.Skill]: new Set(),
};

/*
 * Returns `byType` with `id` added to its `entityType` category, or removed
 * from every category: a removal must clear the id from `favoriteIds` even
 * when a caller passed the default `Deployment` for an id stored elsewhere.
 */
const withFavorite = (
  byType: FavoriteIdsByType,
  entityType: FavoriteEntityType,
  id: string,
  isFavorite: boolean,
): FavoriteIdsByType => {
  if (isFavorite) {
    return { ...byType, [entityType]: new Set(byType[entityType]).add(id) };
  }
  const next = { ...byType };
  for (const type of Object.values(FavoriteEntityType)) {
    if (next[type].has(id)) {
      const ids = new Set(next[type]);
      ids.delete(id);
      next[type] = ids;
    }
  }
  return next;
};

/** Parameters for {@link useFavoriteEntitiesState}. */
export interface UseFavoriteEntitiesStateParams {
  /** Fetches the initial set of favorite ids from the server. */
  loadFavorites: () => Promise<FavoritesPayload>;
  /** Persists a single favorite toggle for the given entity type. */
  updateFavorite: (
    id: string,
    isFavorite: boolean,
    entityType: FavoriteEntityType,
  ) => Promise<void>;
}

/** Result returned by {@link useFavoriteEntitiesState}. */
export interface UseFavoriteEntitiesStateResult {
  /** Union of all installed entity ids across every category. */
  favoriteIds: ReadonlySet<string>;
  /** The installed entity ids of each category, e.g. to count only the favorites a picker of one entity type can show. */
  favoriteIdsByType: Readonly<Record<FavoriteEntityType, ReadonlySet<string>>>;
  /** True until the initial load has settled. */
  isLoading: boolean;
  /** Optimistically toggles a favorite and rolls back on persistence failure. */
  toggleFavorite: (
    id: string,
    isFavorite: boolean,
    entityType?: FavoriteEntityType,
  ) => Promise<void>;
}

/**
 * Manages the set of favorited entity ids: loads on mount, applies optimistic
 * toggle with exact-inverse rollback on failure, and re-throws persistence
 * errors so callers can react. Does not import any app context or server-api.
 */
export const useFavoriteEntitiesState = ({
  loadFavorites,
  updateFavorite,
}: UseFavoriteEntitiesStateParams): UseFavoriteEntitiesStateResult => {
  const [favoriteIdsByType, setFavoriteIdsByType] = useState<FavoriteIdsByType>(
    EMPTY_FAVORITE_IDS_BY_TYPE,
  );
  const favoriteIds = useMemo<ReadonlySet<string>>(
    () => new Set(Object.values(favoriteIdsByType).flatMap((ids) => [...ids])),
    [favoriteIdsByType],
  );
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const cancelled = { value: false };

    const load = async () => {
      try {
        const payload = await loadFavorites();
        if (!cancelled.value) {
          setFavoriteIdsByType({
            [FavoriteEntityType.Deployment]: new Set(payload.deployments),
            [FavoriteEntityType.Toolset]: new Set(payload.toolsets),
            [FavoriteEntityType.Prompt]: new Set(payload.prompts),
            [FavoriteEntityType.Skill]: new Set(payload.skills),
          });
        }
      } catch {
        /* silently fall back to empty set */
      } finally {
        if (!cancelled.value) {
          setIsLoading(false);
        }
      }
    };

    load();

    return () => {
      cancelled.value = true;
    };
  }, [loadFavorites]);

  const toggleFavorite = useCallback(
    async (
      id: string,
      isFavorite: boolean,
      entityType = FavoriteEntityType.Deployment,
    ): Promise<void> => {
      setFavoriteIdsByType((prev) =>
        withFavorite(prev, entityType, id, isFavorite),
      );

      try {
        await updateFavorite(id, isFavorite, entityType);
      } catch (error) {
        setFavoriteIdsByType((prev) =>
          withFavorite(prev, entityType, id, !isFavorite),
        );
        throw error;
      }
    },
    [updateFavorite],
  );

  return useMemo(
    () => ({ favoriteIds, favoriteIdsByType, isLoading, toggleFavorite }),
    [favoriteIds, favoriteIdsByType, isLoading, toggleFavorite],
  );
};
