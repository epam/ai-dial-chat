import { mergeClasses, PanelEmptyState } from '@epam/ai-dial-chat-shared';
import { LiveRegion, useSkeletonTiming } from '@epam/ai-dial-ui-kit';
import { type FC, memo, useMemo } from 'react';
import { CARD_HEIGHT } from '../../constants/virtual-grid';
import type { CardRowData } from '../../models/card-row-data';
import type { CardGridProps } from '../../models/grid-props';
import { useScrollVirtualizer } from '../../utils/use-scroll-virtualizer';
import { CardGridSkeleton } from './CardGridSkeleton';
import { CardRowRenderer } from './CardRowRenderer';

/** Three-column virtualized grid of Card items with loading skeleton and empty state. */
export const CardGrid: FC<CardGridProps> = memo(
  ({
    items,
    query = '',
    onToggleFavorite,
    isFavoriteVisible,
    onItemClick,
    titles,
    isLoading,
    selectedItemId,
    isReadonly = false,
    isFullWidth = false,
    featuredChipStyle,
    markdownLabels,
    activeTab,
    renderCard,
    cardHeight = CARD_HEIGHT,
  }) => {
    const noResultsTitle = titles?.noResultsTitle ?? 'No results';
    const featuredLabel = titles?.featuredLabel ?? 'Featured';
    const addToFavoritesAriaLabel =
      titles?.addToFavoritesAriaLabel ?? 'Add to favorites';
    const removeFromFavoritesAriaLabel =
      titles?.removeFromFavoritesAriaLabel ?? 'Remove from favorites';
    const credentialsBadgeLoggedOutLabel =
      titles?.credentialsBadgeLoggedOutLabel ??
      'Authorize to use this toolset.';
    const noFolderLabel = titles?.noFolderLabel ?? 'No folder';
    const loading = useSkeletonTiming(isLoading ?? false);

    const { containerRef, startRow, endRow, columnCount, totalHeight } =
      useScrollVirtualizer(items.length, { isFullWidth, cardHeight });

    const rowData = useMemo<CardRowData>(
      () => ({
        items,
        columnCount,
        query,
        onToggleFavorite,
        isFavoriteVisible,
        onItemClick,
        featuredLabel,
        addToFavoritesAriaLabel,
        removeFromFavoritesAriaLabel,
        selectedItemId,
        credentialsBadgeLoggedOutLabel,
        noFolderLabel,
        isReadonly,
        featuredChipStyle,
        markdownLabels,
        activeTab,
        renderCard,
        cardHeight,
      }),
      [
        items,
        columnCount,
        query,
        onToggleFavorite,
        isFavoriteVisible,
        onItemClick,
        featuredLabel,
        addToFavoritesAriaLabel,
        removeFromFavoritesAriaLabel,
        selectedItemId,
        credentialsBadgeLoggedOutLabel,
        noFolderLabel,
        isReadonly,
        featuredChipStyle,
        markdownLabels,
        activeTab,
        renderCard,
        cardHeight,
      ],
    );

    return (
      <>
        {/* Only a caller that drives `isLoading` gets a region; a host that owns the loading state announces it itself. */}
        {isLoading != null && (
          <LiveRegion visuallyHidden>
            {loading.showSkeleton ? (titles?.loadingLabel ?? 'Loading…') : ''}
          </LiveRegion>
        )}
        <div
          ref={containerRef}
          className={mergeClasses(
            'relative',
            loading.showContent && items.length === 0 && 'size-full',
          )}
          style={
            loading.showContent && items.length > 0
              ? { height: totalHeight }
              : undefined
          }
        >
          {loading.showPlaceholder && (
            <CardGridSkeleton
              columnCount={columnCount}
              cardHeight={cardHeight}
              className={loading.placeholderClassName}
            />
          )}
          {loading.showContent && items.length === 0 && (
            <div className="flex size-full flex-col items-center justify-center">
              <PanelEmptyState
                label={noResultsTitle}
                description={titles?.noResultsDescription}
              />
            </div>
          )}
          {loading.showContent && items.length > 0 && (
            <div className={loading.contentClassName}>
              {Array.from({ length: endRow - startRow }, (_, i) => {
                const rowIndex = startRow + i;
                return (
                  <CardRowRenderer
                    key={rowIndex}
                    rowIndex={rowIndex}
                    {...rowData}
                  />
                );
              })}
            </div>
          )}
        </div>
      </>
    );
  },
);
