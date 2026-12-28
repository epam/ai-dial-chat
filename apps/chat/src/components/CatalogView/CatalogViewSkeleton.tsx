import { CatalogSelectorSkeleton } from '@epam/ai-dial-catalog';
import { hasFavoritesOfTypes } from '@epam/ai-dial-chat-hooks/catalog';
import type { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { useSkeletonTiming } from '@epam/ai-dial-ui-kit';
import { memo, useContext, useEffect, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import { PICKER_VISIBLE_TYPES } from '../../constants/catalog';
import {
  CatalogI18nKeys,
  FavoritesI18nKeys,
} from '../../constants/translation-keys';
import { FavoriteApplicationsContext } from '../../context/FavoriteApplicationsContext';

interface Props {
  /** The entity types the picker shows, as passed to its `CatalogView`. Default: `PICKER_VISIBLE_TYPES`. */
  visibleTypes?: ReadonlySet<CatalogEntityType>;
  /** Called once the fallback is drawn, so the picker's `CatalogView` can carry the skeleton on without a show delay. */
  onDrawn?: () => void;
}

/*
 * `Suspense` fallback of the model and prompt catalog dialogs, which are
 * already open while the `CatalogView` chunk loads. It draws the selector-mode
 * catalog's own loading layout (`CatalogSelectorSkeleton`) for the picker's
 * `visibleTypes`: the toolbar row held at its height above the results
 * skeleton, the tab row only for a picker of several types (a single-type
 * catalog builds none), and the Favorites skeleton when `CatalogView` would
 * draw it too — while favourites load, or when the user has a favourite of a
 * type the picker shows. It announces the catalog's own loading label and
 * reports `onDrawn`, so `CatalogView` draws its own skeleton without the show
 * delay and the chunk wait and a data wait read as one skeleton. The kit
 * guide asks for `{ delay: 0 }` here: a blank dialog for the default
 * `SKELETON_DELAY_MS` reads as broken, so the cards are drawn at once. They
 * are mounted from the first render (`showPlaceholder`); the label is
 * announced once `showSkeleton` is true.
 *
 * As a `Suspense` fallback it unmounts the moment the chunk resolves, so the
 * hook's `SKELETON_MIN_DURATION_MS` cannot apply. That is accepted: it happens
 * only on the first open before the chunk is cached, and holding the catalog
 * back to honour the minimum would make the first open slower.
 */
const CatalogViewSkeleton: FC<Props> = ({
  visibleTypes = PICKER_VISIBLE_TYPES,
  onDrawn,
}) => {
  const { t } = useTranslation();
  /*
   * Read without the provider guard of `useFavoriteApplications`: a fallback
   * must not be what fails a dialog mounted outside the provider, which then
   * simply draws no Favorites skeleton.
   */
  const favorites = useContext(FavoriteApplicationsContext);
  const hasVisibleFavorites =
    favorites?.favoriteIdsByType != null
      ? hasFavoritesOfTypes(favorites.favoriteIdsByType, visibleTypes)
      : (favorites?.favoriteIds.size ?? 0) > 0;
  const isFavoritesLoading =
    favorites != null && (favorites.isLoading || hasVisibleFavorites);
  const { showSkeleton, placeholderClassName } = useSkeletonTiming(true, {
    delay: 0,
  });

  useEffect(() => {
    if (showSkeleton) onDrawn?.();
  }, [showSkeleton, onDrawn]);

  return (
    <CatalogSelectorSkeleton
      labels={{
        loadingLabel: t(CatalogI18nKeys.Loading),
        favoritesTitle: t(FavoritesI18nKeys.Title),
      }}
      isLoadingAnnounced={showSkeleton}
      placeholderClassName={placeholderClassName}
      isFavoritesLoading={isFavoritesLoading}
      isTabRowHeld={visibleTypes.size > 1}
    />
  );
};

export default memo(CatalogViewSkeleton);
