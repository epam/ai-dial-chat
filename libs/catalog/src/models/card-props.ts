import type { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import type { CSSProperties } from 'react';
import type { CatalogItem } from './catalog-item';
import type { CatalogMarkdownLabels } from './item-details-props';

/** Typography class overrides for `Card` content. */
export interface CardTypography {
  /** Typography class applied to the item name. Default: `'dial-body-semi-text'`. */
  nameClassName?: string;
  /** Typography class applied to the version text. Default: `'dial-tiny-text'`. */
  versionClassName?: string;
  /** Typography class applied to the description text. Default: `'dial-small-paragraph-text'`. */
  descriptionClassName?: string;
  /** Typography class applied to the featured chip label. Default: `'dial-tiny-lead-semi-text'`. */
  featuredChipClassName?: string;
  /** Typography class applied to folder path separator labels. Default: `'dial-tiny-text'`. */
  folderLabelClassName?: string;
  /** Typography class applied to the leaf (last) folder path segment. Default: `'dial-tiny-semi-text'`. */
  folderLeafClassName?: string;
}

/** Color overrides applied as CSS custom properties for `Card`. */
export interface CardColors {
  /** Default card background color. Fallback: `--bg-layer-sunken`. */
  background?: string;
  /** Card border color. Fallback: `--stroke-secondary`. */
  border?: string;
  /** Version text color. Fallback: `--text-secondary`. */
  textSecondary?: string;
  /** Border color of a selected card. Fallback: `--stroke-accent`. */
  selectedBorder?: string;
  /** Background color of a selected card. Fallback: `--bg-layer-raised` (the card's regular background). */
  selectedBackground?: string;
  /** Top border color of the footer row (folder path / star button). Fallback: `--stroke-tertiary`. */
  footerBorder?: string;
  /** Keyboard focus outline of a clickable card. Fallback: `--stroke-focus`. */
  focusOutline?: string;
  /** Featured chip style override, merged over its default per-entity-type colors for every entity type, e.g. `{ backgroundColor, color, border }`. */
  featuredChipStyle?: CSSProperties;
}

/** Grouped style overrides for `Card`. */
export interface CardStyles {
  /** Color overrides applied as CSS custom properties. */
  colors?: CardColors;
  /** Typography class overrides for card text elements. */
  typography?: CardTypography;
}

/** What `Catalog`'s `renderCard` receives for one cell of the card grid. */
export interface CatalogCardRenderProps {
  /** The catalog item to draw. */
  item: CatalogItem;
  /** Active search query, for highlighting matches. */
  query: string;
  /** Whether this item is the one marked as selected in the grid. */
  isSelected: boolean;
  /** Whether the grid is read-only (no favorites, no management actions). */
  isReadonly: boolean;
  /** Active Browse tab; an item listed under it is labeled with that type. */
  activeTab?: CatalogEntityType;
  /**
   * Opens the item the way a click on the built-in card does. Absent when the
   * grid has no click handler.
   */
  onClick?: () => void;
  /** Whether the item is starred (`item.isStarred`). */
  isStarred: boolean;
  /**
   * Whether the favorite star is offered: `false` in a read-only grid or when
   * the grid's `isFavoriteVisible` rule hides it, otherwise `true`.
   */
  isFavoriteVisible: boolean;
  /**
   * Stars or unstars the item through the grid's `onToggleFavorite`. Absent
   * when `isFavoriteVisible` is `false`.
   */
  onToggleFavorite?: (isStarred: boolean) => void;
}

/** What the `renderFavoriteCard` slot of `Catalog` and `Favorites` receives for one favorite. */
export interface CatalogFavoriteCardRenderProps {
  /** The favorite item to draw. */
  item: CatalogItem;
  /** Whether this item is the one marked as selected (`selectedItemId`). */
  isSelected: boolean;
  /** Whether the item is starred: `true` until the user unstars it from this card. */
  isStarred: boolean;
  /**
   * Whether the card is fading out after an unstar. The strip removes it once
   * the fade-out ends; it takes no clicks meanwhile.
   */
  isLeaving: boolean;
  /** Whether the favorite star is offered for this item (the strip's `isFavoriteVisible` rule; `true` without one). */
  isFavoriteVisible: boolean;
  /**
   * Stars or unstars the item. `false` plays the strip's fade-out first and
   * reports the change once it ends; `true` reports it at once. Absent when
   * `isFavoriteVisible` is `false`.
   */
  onToggleFavorite?: (isStarred: boolean) => void;
  /**
   * Opens the item the way a click on the built-in favorite card does. Absent
   * when the strip has no click handler and while the card is leaving.
   */
  onClick?: () => void;
}

/** Props for `Card`. */
export interface CardProps {
  /** The catalog item to display. */
  item: CatalogItem;
  /** Optional CSS class applied to the card root element. */
  className?: string;
  /** Active search query for highlighting matches. */
  query?: string;
  /** Initial starred state. Default: false. */
  initialIsStarred?: boolean;
  /** Called when the star button is toggled. */
  onToggle?: (id: string, isStarred: boolean) => void;
  /** Rule for whether the favorite star is shown; `false` hides the star and makes the item non-favoritable. Defaults to visible when omitted. */
  isFavoriteVisible?: (item: CatalogItem) => boolean;
  /** Called when the card body is clicked (excluding the star button). */
  onClick?: (item: CatalogItem) => void;
  /** Grouped color and typography overrides. */
  styles?: CardStyles;
  /** Label for the "Featured" tag. Default: `'Featured'`. */
  featuredLabel?: string;
  /** Accessible label for the star button when the item is not yet starred. Default: `'Add to favorites'`. */
  addToFavoritesAriaLabel?: string;
  /** Accessible label for the star button when the item is already starred. Default: `'Remove from favorites'`. */
  removeFromFavoritesAriaLabel?: string;
  /** Whether this card represents the currently selected item — shows an accent border, tinted background, and a checkmark. Default: false. */
  isSelected?: boolean;
  /** Accessible label for the logged-out warning icon on the entity avatar, and the text shown in its hover tooltip. Default: `'Authorize to use this toolset.'`. */
  credentialsBadgeLoggedOutLabel?: string;
  /** Text shown in the footer when the item is in no folder. Default: `'No folder'`. */
  noFolderLabel?: string;
  /**
   * Renders the card as a read-only browsing surface: no favorite star, no
   * footer divider, and no "Featured" tag. The footer row is dropped entirely
   * when the item has no folder path left to show. Default: false.
   */
  isReadonly?: boolean;
  /** Code-block, table and formula labels forwarded to the description markdown. Defaults to the renderer's English labels. */
  markdownLabels?: CatalogMarkdownLabels;
  /** Active Browse tab; an item listed under it is labeled with that type instead of `item.type`. */
  activeTab?: CatalogEntityType;
}
