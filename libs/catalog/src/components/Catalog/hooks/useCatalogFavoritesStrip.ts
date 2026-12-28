import { useSkeletonTiming } from '@epam/ai-dial-ui-kit';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CatalogItem } from '../../../models/catalog-item';

interface UseCatalogFavoritesStripParams {
  favorites: CatalogItem[];
  isFavoritesLoading: boolean;
  isReadonly: boolean;
  skeletonDelay: number | undefined;
}

/**
 * The Favorites strip's lifecycle: its skeleton timing, staying mounted while
 * the last favorite animates out, and skipping the entrance animation when it
 * takes over from the skeleton that already held its height.
 */
export const useCatalogFavoritesStrip = ({
  favorites: favoritesProp,
  isFavoritesLoading,
  isReadonly,
  skeletonDelay,
}: UseCatalogFavoritesStripParams) => {
  const favorites = useMemo(
    () => favoritesProp.filter((item) => !item.isHidden),
    [favoritesProp],
  );

  /*
   * With no favorites there is no strip to fade over, and a leaving skeleton
   * laid over an empty slot would cover the toolbar, so it goes at once.
   */
  const favoritesLoading = useSkeletonTiming(
    isFavoritesLoading && !isReadonly,
    { crossfade: favorites.length > 0, delay: skeletonDelay },
  );

  const [isFavoritesRendered, setIsFavoritesRendered] = useState(
    favorites.length > 0,
  );

  useEffect(() => {
    if (favorites.length > 0 && !isFavoritesRendered) {
      setIsFavoritesRendered(true);
    }
  }, [favorites.length, isFavoritesRendered]);

  /*
   * The strip skips its entrance only when it takes over from the favorites
   * placeholder, which already holds its height. A first favorite starred
   * later still animates in, matching the exit collapse.
   */
  const [isFavoritesSkeletonHandoff, setIsFavoritesSkeletonHandoff] =
    useState(false);
  const [wasFavoritesPlaceholder, setWasFavoritesPlaceholder] = useState(
    favoritesLoading.showPlaceholder,
  );
  if (wasFavoritesPlaceholder !== favoritesLoading.showPlaceholder) {
    setWasFavoritesPlaceholder(favoritesLoading.showPlaceholder);
    setIsFavoritesSkeletonHandoff(
      wasFavoritesPlaceholder && favorites.length > 0,
    );
  }

  const handleFavoritesExitComplete = useCallback(() => {
    setIsFavoritesRendered(false);
    setIsFavoritesSkeletonHandoff(false);
  }, []);

  const isFavoritesLeaving = isFavoritesRendered && favorites.length === 0;

  /*
   * A read-only catalog cannot favorite anything, so the strip has no way to
   * gain or lose entries and is dropped rather than shown frozen. Favorites
   * that arrive inside the skeleton delay keep the slot mounted in the render
   * before the effect sets `isFavoritesRendered`, so the strip never drops
   * to zero height in between.
   */
  const isFavoritesVisible =
    (isFavoritesRendered ||
      favorites.length > 0 ||
      favoritesLoading.showPlaceholder) &&
    !isReadonly;

  return {
    favorites,
    favoritesLoading,
    isFavoritesRendered,
    isFavoritesSkeletonHandoff,
    isFavoritesLeaving,
    isFavoritesVisible,
    handleFavoritesExitComplete,
  };
};
