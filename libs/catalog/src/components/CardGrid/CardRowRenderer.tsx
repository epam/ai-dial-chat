import { type CSSProperties, type FC, memo } from 'react';
import { CARD_HEIGHT, CARD_ROW_GAP } from '../../constants/virtual-grid';
import type { CardRowData } from '../../models/card-row-data';
import type { CatalogItem } from '../../models/catalog-item';
import { Card } from './Card';

/** Props for a single virtual row in the card grid. */
export interface CardRowRendererProps extends CardRowData {
  /** Zero-based row index used to slice the correct items and set vertical position. */
  rowIndex: number;
}

/**
 * Renders a single absolutely-positioned row of up to `columnCount` cards.
 * Empty column slots in the last row are filled with invisible spacer divs
 * so that earlier cards keep their flex-1 width.
 */
export const CardRowRenderer: FC<CardRowRendererProps> = memo(
  ({
    rowIndex,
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
    cardHeight = CARD_HEIGHT,
  }) => {
    const rowHeight = cardHeight + CARD_ROW_GAP;

    /** The star state a host card gets: none in a read-only grid or when the rule hides it. */
    const getCardFavoriteState = (item: CatalogItem) => {
      const isStarVisible = !isReadonly && isFavoriteVisible?.(item) !== false;
      return {
        isStarred: item.isStarred === true,
        isFavoriteVisible: isStarVisible,
        onToggleFavorite: isStarVisible
          ? (isStarred: boolean) => onToggleFavorite?.(item.id, isStarred)
          : undefined,
      };
    };
    const start = rowIndex * columnCount;
    const rowItems = items.slice(start, start + columnCount);

    const style: CSSProperties = {
      top: rowIndex * rowHeight,
      height: rowHeight,
    };

    return (
      <div style={style} className="absolute flex w-full gap-5 pb-5">
        {Array.from({ length: columnCount }, (_, colIndex) => {
          const item = rowItems[colIndex];
          return (
            <div
              key={item?.id ?? `spacer-${colIndex}`}
              className="h-full min-w-0 flex-1"
            >
              {item &&
                (renderCard ? (
                  renderCard({
                    item,
                    query,
                    isSelected: item.id === selectedItemId,
                    isReadonly: isReadonly ?? false,
                    activeTab,
                    onClick: onItemClick ? () => onItemClick(item) : undefined,
                    ...getCardFavoriteState(item),
                  })
                ) : (
                  <Card
                    item={item}
                    query={query}
                    initialIsStarred={item.isStarred}
                    onToggle={onToggleFavorite}
                    isFavoriteVisible={isFavoriteVisible}
                    onClick={onItemClick}
                    featuredLabel={featuredLabel}
                    addToFavoritesAriaLabel={addToFavoritesAriaLabel}
                    removeFromFavoritesAriaLabel={removeFromFavoritesAriaLabel}
                    isSelected={item.id === selectedItemId}
                    className="h-full"
                    credentialsBadgeLoggedOutLabel={
                      credentialsBadgeLoggedOutLabel
                    }
                    noFolderLabel={noFolderLabel}
                    isReadonly={isReadonly}
                    styles={{ colors: { featuredChipStyle } }}
                    markdownLabels={markdownLabels}
                    activeTab={activeTab}
                  />
                ))}
            </div>
          );
        })}
      </div>
    );
  },
);
