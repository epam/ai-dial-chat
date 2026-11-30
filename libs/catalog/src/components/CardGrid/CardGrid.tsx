import { PanelEmptyState } from '@epam/ai-dial-chat-shared';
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

    if (isLoading) {
      return (
        <CardGridSkeleton
          columnCount={columnCount}
          cardHeight={cardHeight}
          loadingLabel={titles?.loadingLabel}
        />
      );
    }

    if (items.length === 0) {
      return (
        <div className="flex size-full flex-col items-center justify-center">
          <PanelEmptyState
            label={noResultsTitle}
            description={titles?.noResultsDescription}
          />
        </div>
      );
    }

    return (
      <div
        ref={containerRef}
        className="relative"
        style={{ height: totalHeight }}
      >
        {Array.from({ length: endRow - startRow }, (_, i) => {
          const rowIndex = startRow + i;
          return (
            <CardRowRenderer key={rowIndex} rowIndex={rowIndex} {...rowData} />
          );
        })}
      </div>
    );
  },
);
