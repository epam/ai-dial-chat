import type { ReactNode } from 'react';
import type { CatalogFavoriteCardRenderProps } from './card-props';
import { CatalogItem } from './catalog-item';

/** Typography class overrides for `CatalogFavorites`. */
export interface FavoritesTypography {
  /** Typography class for the section title. Default: `'dial-body-semi-text'`. */
  titleClassName?: string;
  /** Typography class for the total count and the page counter. Default: `'dial-tiny-semi-text'`. */
  countClassName?: string;
}

/** Color overrides for `CatalogFavorites`, applied via CSS custom properties. */
export interface FavoritesColors {
  /** Section title color. Fallback: `--text-primary`. */
  titleText?: string;
  /** Total-count and page-counter text color. Fallback: `--text-secondary`. */
  countText?: string;
  /** Border color of the selected favorite card. Fallback: `--stroke-accent`. */
  selectedCardBorder?: string;
  /** Background color of the selected favorite card. Fallback: `--bg-layer-raised` (the card's regular background). */
  selectedCardBackground?: string;
  /** Icon color of the pagination arrows. Fallback: `--text-accent`. */
  navButton?: string;
  /** Icon color of a disabled pagination arrow. Fallback: `--stroke-secondary`. */
  navButtonDisabled?: string;
  /** Background of a pagination arrow on hover. Fallback: `--bg-control-accent-alpha-hover`. */
  navButtonHoverBackground?: string;
  /** Background of a pagination arrow while pressed. Fallback: `--bg-control-accent-alpha-active`. */
  navButtonActiveBackground?: string;
  /** Border color of the pagination control. Fallback: `--stroke-accent-alpha`. */
  pageNavBorder?: string;
  /** Background of the pagination control. Fallback: `--bg-control-accent-alpha`. */
  pageNavBackground?: string;
}

/** Grouped style overrides for `CatalogFavorites`. */
export interface FavoritesStyles {
  /** Typography class overrides for title and count. */
  typography?: FavoritesTypography;
  /** Color overrides applied as CSS custom properties. */
  colors?: FavoritesColors;
}

/** Props for `CatalogFavorites`. */
export interface FavoritesProps {
  /** Favorite items to paginate and display. */
  items: CatalogItem[];
  /** Total favorites count shown in the heading (may exceed items.length). Default: items.length. */
  totalCount?: number;
  /** Section heading text. Default: 'Your Favorites'. */
  title?: string;
  /** Called when a favorite card's star is toggled. */
  onToggleFavorite?: (id: string, isStarred: boolean) => void;
  /** Rule for whether the favorite star is shown on a favorite card; `false` hides it and makes the item non-favoritable. Defaults to visible when omitted. */
  isFavoriteVisible?: (item: CatalogItem) => boolean;
  /** Called when a favorite card body is clicked. Opens the details panel. */
  onItemClick?: (item: CatalogItem) => void;
  /** Grouped typography and color overrides for the section. */
  styles?: FavoritesStyles;
  /** Whether to animate the section's initial height and entrance; sampled on mount. Defaults to `true`. */
  isEnterAnimationEnabled?: boolean;
  /** When true the section plays its exit animation. The parent should unmount the section once `onExitComplete` fires. */
  isLeaving?: boolean;
  /** Called when the section exit animation finishes so the parent can safely unmount. */
  onExitComplete?: () => void;
  /** Accessible label for the "previous page" button. Default: 'Previous page'. */
  prevPageAriaLabel?: string;
  /** Accessible label for the "next page" button. Default: 'Next page'. */
  nextPageAriaLabel?: string;
  /** Accessible label for the star button when the item is not starred. Default: 'Add to favorites'. */
  addToFavoritesAriaLabel?: string;
  /** Accessible label for the star button when the item is already starred. Default: 'Remove from favorites'. */
  removeFromFavoritesAriaLabel?: string;
  /** ID of an item to visually mark as selected (border, tint, and checkmark). */
  selectedItemId?: string;
  /** Accessible label for the logged-out warning icon on a favorited item's avatar, and the text shown in its hover tooltip. Default: `'Authorize to use this toolset.'`. */
  credentialsBadgeLoggedOutLabel?: string;
  /** Drops the pager: the desktop grid shows every favorite at once, and the mobile row is only swiped. Default: `false`. */
  isPaginationHidden?: boolean;
  /**
   * Draws each favorite in place of the built-in `FavoriteCard`, so a host can
   * give the strip its own card design. The strip keeps owning each card's
   * cell (`data-card-id`, the public `dial-catalog-favorite-card` class, keys,
   * page fade-in, row snap and the fade-out after an unstar); the host draws
   * what is inside it. Keep this function stable (memoized). When omitted, the
   * built-in cards render and nothing changes.
   */
  renderFavoriteCard?: (props: CatalogFavoriteCardRenderProps) => ReactNode;
}
