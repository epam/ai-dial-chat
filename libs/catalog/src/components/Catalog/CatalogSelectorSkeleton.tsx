import { mergeClasses } from '@epam/ai-dial-chat-shared';
import { FC } from 'react';
import {
  CATALOG_ROOT_LAYOUT_CLASS,
  CATALOG_SCROLL_BODY_CLASS,
  CONTENT_COLUMN_CLASS,
  FAVORITES_ROW_CLASS,
  FULL_WIDTH_CONTENT_CAP_CLASS,
  RESULTS_PADDING_CLASS,
  RESULTS_SLOT_CLASS,
  RESULTS_WIDTH_CAP_CLASS,
  TOOLBAR_ROW_CLASS,
} from '../../constants/catalog-layout';
import type { CatalogFolderNode } from '../../models/catalog-folders';
import { CatalogViewMode } from '../../types/view-mode';
import { CardGridSkeleton } from '../CardGrid/CardGridSkeleton';
import { FavoritesSkeleton } from '../Favorites/FavoritesSkeleton';
import { Toolbar } from '../Toolbar/Toolbar';
import styles from './Catalog.module.scss';
import { TabRowPlaceholder } from './TabRowPlaceholder';

/* The held toolbar is never operated, so its callbacks do nothing. */
const ignoreChange = () => undefined;
/* `Catalog` always hands its toolbar a folder tree, so the Folders control holds its place here too. */
const NO_FOLDERS: CatalogFolderNode[] = [];

/** Text of `CatalogSelectorSkeleton`. Every field has an English default. */
export interface CatalogSelectorSkeletonLabels {
  /** Announced while the skeleton is drawn. Default: `'Loading catalog'`. */
  loadingLabel?: string;
  /** Heading of the Favorites skeleton. Default: `'Your favorites'`. */
  favoritesTitle?: string;
}

/** Props for CatalogSelectorSkeleton. */
export interface CatalogSelectorSkeletonProps {
  /** Text of the skeleton. */
  labels?: CatalogSelectorSkeletonLabels;
  /** Whether `labels.loadingLabel` is announced; pass `useSkeletonTiming`'s `showSkeleton`, so nothing is announced before the skeleton is drawn. Default: `true`. */
  isLoadingAnnounced?: boolean;
  /** Timing class of the placeholders, such as `useSkeletonTiming`'s `placeholderClassName`. */
  placeholderClassName?: string;
  /** Whether the Favorites skeleton is drawn above the toolbar, as `Catalog` draws it while `isFavoritesLoading`. Default: `false`. */
  isFavoritesLoading?: boolean;
  /** Whether the content column is full width (centered, at most 1600 px), as `CatalogProps.isFullWidth`. Default: `false`. */
  isFullWidth?: boolean;
  /** Height in px of each placeholder card, as `CatalogProps.cardHeight`. Default: the built-in card height. */
  cardHeight?: number;
  /** Whether the tab row's height is held, as `CatalogProps.isTabRowHeld`; pass `false` for a single-type picker, whose catalog builds no tab row. Default: true. */
  isTabRowHeld?: boolean;
}

/** Loading layout of a selector-mode `Catalog`: its toolbar and tab rows held above the Favorites and results skeletons. */
export const CatalogSelectorSkeleton: FC<CatalogSelectorSkeletonProps> = ({
  labels,
  isLoadingAnnounced = true,
  placeholderClassName,
  isFavoritesLoading = false,
  isFullWidth = false,
  cardHeight,
  isTabRowHeld = true,
}) => {
  const loadingLabel = labels?.loadingLabel ?? 'Loading catalog';
  const favoritesTitle = labels?.favoritesTitle ?? 'Your favorites';

  /*
   * The rows mirror the selector-mode `Catalog` (no page heading or Create
   * button) while it loads, so nothing moves when it takes over.
   */
  return (
    <div className={mergeClasses(CATALOG_ROOT_LAYOUT_CLASS, styles.root)}>
      <div className={CATALOG_SCROLL_BODY_CLASS}>
        {/* The same capped column as the loaded catalog, so a full-width catalog does not narrow when it takes over. */}
        <div
          className={mergeClasses(
            CONTENT_COLUMN_CLASS,
            isFullWidth && FULL_WIDTH_CONTENT_CAP_CLASS,
          )}
        >
          {isFavoritesLoading && (
            <div className={FAVORITES_ROW_CLASS}>
              <FavoritesSkeleton
                title={favoritesTitle}
                className={placeholderClassName}
              />
            </div>
          )}
          {/* The toolbar works only once the catalog is there, so its row holds the height without drawing it. */}
          <div
            aria-hidden
            inert
            className={mergeClasses(TOOLBAR_ROW_CLASS, 'invisible')}
          >
            <Toolbar
              viewMode={CatalogViewMode.Grid}
              onViewModeChange={ignoreChange}
              query=""
              onQueryChange={ignoreChange}
              folderTree={NO_FOLDERS}
            />
          </div>
          {isTabRowHeld && <TabRowPlaceholder />}
          <div
            className={mergeClasses(
              RESULTS_SLOT_CLASS,
              !isFullWidth && RESULTS_WIDTH_CAP_CLASS,
            )}
          >
            <CardGridSkeleton
              className={mergeClasses(
                RESULTS_PADDING_CLASS,
                placeholderClassName,
              )}
              loadingLabel={isLoadingAnnounced ? loadingLabel : undefined}
              isFullWidth={isFullWidth}
              cardHeight={cardHeight}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
