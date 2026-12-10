import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { FavoriteEntityType } from './useFavoriteEntitiesState/useFavoriteEntitiesState';

/*
 * Each favoritable entity type writes to its own user-config section, so the
 * toggle has to know which one a catalog item belongs to. Types absent here
 * are deployments as far as the user config is concerned.
 */
const FAVORITE_ENTITY_TYPE_BY_CATALOG_TYPE: Partial<
  Record<CatalogEntityType, FavoriteEntityType>
> = {
  [CatalogEntityType.Toolset]: FavoriteEntityType.Toolset,
  [CatalogEntityType.Prompt]: FavoriteEntityType.Prompt,
  [CatalogEntityType.Skill]: FavoriteEntityType.Skill,
};

/** Returns the user-config section a catalog item's favorite state is stored in. */
export const resolveFavoriteEntityType = (
  type?: CatalogEntityType,
): FavoriteEntityType => {
  if (type == null) return FavoriteEntityType.Deployment;
  return (
    FAVORITE_ENTITY_TYPE_BY_CATALOG_TYPE[type] ?? FavoriteEntityType.Deployment
  );
};

/**
 * Whether any favorite is stored in a section one of `types` is stored in,
 * e.g. whether a prompt-only picker has favorites to show. Models and agents
 * share the deployments section, so it counts for either.
 */
export const hasFavoritesOfTypes = (
  favoriteIdsByType: Readonly<Record<FavoriteEntityType, ReadonlySet<string>>>,
  types: Iterable<CatalogEntityType>,
): boolean => {
  const sections = new Set(
    [...types].map((type) => resolveFavoriteEntityType(type)),
  );
  return [...sections].some((section) => favoriteIdsByType[section].size > 0);
};
