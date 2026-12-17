import { mergeClasses } from '@epam/ai-dial-chat-shared';
import { AnimationEvent, FC, ReactNode, useCallback, useState } from 'react';
import { CATALOG_CLASS } from '../../constants/public-class-names';
import { CatalogFavoriteCardRenderProps } from '../../models/card-props';
import { CatalogItem } from '../../models/catalog-item';
import styles from './Favorites.module.scss';

/** Props for FavoriteCardSlot. */
export interface FavoriteCardSlotProps {
  /** The favorite item to draw. */
  item: CatalogItem;
  /** The host's card renderer (`renderFavoriteCard`). */
  renderFavoriteCard: (props: CatalogFavoriteCardRenderProps) => ReactNode;
  /** Whether this item is the selected one. Default: false. */
  isSelected?: boolean;
  /** Rule for whether the favorite star is offered; visible when omitted. */
  isFavoriteVisible?: (item: CatalogItem) => boolean;
  /** Called with the item id and the new starred state, after the fade-out for an unstar. */
  onToggleFavorite?: (id: string, isStarred: boolean) => void;
  /** Called with the item when the card opens it. */
  onItemClick?: (item: CatalogItem) => void;
}

/**
 * The strip's cell around a host-drawn favorite card. It keeps what the strip
 * relies on — `data-card-id` for the FLIP reposition and the row pager, the
 * public favorite-card class, and the fade-out after an unstar — so the host
 * draws only the card. The unstar is reported once the cell's own fade-out
 * ends, as the built-in `FavoriteCard` does, so the strip removes the card
 * only after it has faded.
 */
export const FavoriteCardSlot: FC<FavoriteCardSlotProps> = ({
  item,
  renderFavoriteCard,
  isSelected = false,
  isFavoriteVisible,
  onToggleFavorite,
  onItemClick,
}) => {
  const [isLeaving, setIsLeaving] = useState(false);
  const isStarVisible = isFavoriteVisible?.(item) !== false;
  const itemId = item.id;

  const handleToggleFavorite = useCallback(
    (isStarred: boolean) => {
      if (isStarred) {
        onToggleFavorite?.(itemId, true);
        return;
      }
      setIsLeaving(true);
    },
    [onToggleFavorite, itemId],
  );

  const handleAnimationEnd = (event: AnimationEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    onToggleFavorite?.(itemId, false);
  };

  /* Stable, so a memoized host card does not redraw on every strip render. */
  const openItem = useCallback(() => onItemClick?.(item), [onItemClick, item]);
  const handleClick = onItemClick && !isLeaving ? openItem : undefined;

  return (
    <div
      data-card-id={itemId}
      className={mergeClasses(
        'min-w-0',
        isLeaving && styles.cardLeaving,
        CATALOG_CLASS.favoriteCard,
      )}
      onAnimationEnd={isLeaving ? handleAnimationEnd : undefined}
    >
      {renderFavoriteCard({
        item,
        isSelected,
        isStarred: !isLeaving,
        isLeaving,
        isFavoriteVisible: isStarVisible,
        onToggleFavorite: isStarVisible ? handleToggleFavorite : undefined,
        onClick: handleClick,
      })}
    </div>
  );
};
