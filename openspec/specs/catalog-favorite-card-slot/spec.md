# catalog-favorite-card-slot Specification

## Purpose

Lets a host draw the Favorites strip's cards with its own design through one render prop, while the library keeps owning each favorite's cell, its animations and its public class.

## Requirements

### Requirement: `Catalog` and `Favorites` accept an optional favorite card renderer

`CatalogProps` (`libs/catalog/src/models/catalog-props.ts`) and `FavoritesProps` (`libs/catalog/src/models/favorites.ts`) SHALL declare `renderFavoriteCard?: (props: CatalogFavoriteCardRenderProps) => ReactNode`. `CatalogFavoriteCardRenderProps` (`libs/catalog/src/models/card-props.ts`, exported from the package) SHALL carry `item`, `isSelected`, `isStarred`, `isLeaving`, `isFavoriteVisible`, `onToggleFavorite?` and `onClick?`. `Catalog` (`libs/catalog/src/components/Catalog/Catalog.tsx`) SHALL forward the prop to `Favorites`. When it is supplied, `Favorites` (`libs/catalog/src/components/Favorites/Favorites.tsx`) SHALL call it for every favorite it renders and place the result in that favorite's cell, in place of the built-in `FavoriteCard`; when it is absent the strip SHALL render `FavoriteCard` exactly as before. The Browse grid, the list view and the details panel SHALL NOT be affected.

There is no feature flag; the slot is opt-in by passing the prop. The library adds no user-visible strings and no i18n keys; the host's card brings its own labels.

#### Scenario: Slot replaces the built-in favorite card

- **WHEN** `Favorites` renders three favorites with `renderFavoriteCard` returning a node
- **THEN** that node is rendered once per favorite and no built-in `FavoriteCard` is rendered

#### Scenario: Absent slot keeps the built-in favorite card

- **WHEN** `Favorites` renders without `renderFavoriteCard`
- **THEN** the built-in `FavoriteCard`s render unchanged

#### Scenario: Catalog forwards the slot to the strip

- **WHEN** `Catalog` renders with favorites and `renderFavoriteCard`
- **THEN** the Favorites strip draws its cards with that function

### Requirement: The library keeps owning the favorite's cell

For a slot-drawn favorite, `Favorites` SHALL render a library-owned cell element (`FavoriteCardSlot`, `libs/catalog/src/components/Favorites/FavoriteCardSlot.tsx`) around the host's node. The cell SHALL carry `data-card-id` set to the item id (read by the strip's FLIP reposition and the mobile row pager), the public `dial-catalog-favorite-card` class (`CATALOG_CLASS.favoriteCard`), and `min-w-0` so it fits a grid column. The cell SHALL keep the keys the built-in cards use (remounted per page in the paged grid, stable in the mobile row), so the page fade-in, the row snap and the FLIP animation of `catalog-favorites-strip` apply unchanged. The cell SHALL add no role, label or focus stop of its own: the host's card owns its accessibility (name, keyboard activation, focus ring, the star's `aria-pressed`). The cell uses no direction-specific styles, so it has no RTL impact.

#### Scenario: Cell carries the strip's hooks

- **WHEN** a favorite with id `agent-1` is drawn through the slot
- **THEN** its cell has `data-card-id="agent-1"` and the class `dial-catalog-favorite-card`, and contains the host's node

### Requirement: The favorite card receives its state and actions

`renderFavoriteCard` SHALL receive `isSelected` (the item is `selectedItemId`), `isStarred` (`true` until the user unstars it), `isLeaving` (the card is fading out after an unstar) and `isFavoriteVisible` (the result of the strip's `isFavoriteVisible(item)`, `true` when no rule is given). `onClick` SHALL open the item the way a click on the built-in favorite card does, by calling the strip's item-click handler with the item, and SHALL be absent when the strip has no such handler or while the card is leaving. `onToggleFavorite` SHALL be absent when `isFavoriteVisible` is `false`.

#### Scenario: Card opens the item

- **WHEN** the supplied card calls `onClick`
- **THEN** `onItemClick` of `Favorites` (in `Catalog`, `onCardClick` or the details panel) receives that item

#### Scenario: Selected favorite

- **WHEN** `selectedItemId` equals the favorite's id
- **THEN** its card receives `isSelected: true`

#### Scenario: Star hidden by the host's rule

- **WHEN** `isFavoriteVisible` returns `false` for the item
- **THEN** its card receives `isFavoriteVisible: false` and no `onToggleFavorite`

### Requirement: Unstarring a slot-drawn favorite plays the strip's fade-out

When the card calls `onToggleFavorite(false)`, the cell SHALL mark the card as leaving (`isStarred: false`, `isLeaving: true`, no `onClick`), play the same fade-out the built-in favorite card plays, and only after that animation ends on the cell itself SHALL it call the strip's `onToggleFavorite(item.id, false)`. A call with `true` SHALL call `onToggleFavorite(item.id, true)` at once.

#### Scenario: Unstar waits for the fade-out

- **WHEN** the supplied card calls `onToggleFavorite(false)`
- **THEN** the card is re-rendered with `isLeaving: true` and `isStarred: false`, and the strip's `onToggleFavorite` is called with `(item.id, false)` only after the cell's `animationend`

#### Scenario: Animation of a child does not complete the unstar

- **WHEN** an animation inside the host's card ends while the cell is leaving
- **THEN** the strip's `onToggleFavorite` is not called

### Requirement: The host keeps `renderFavoriteCard` stable

The host SHALL pass a memoized `renderFavoriteCard` (`useCallback`) and keep the components it renders memoized, so a parent render does not redraw every favorite card.

#### Scenario: Stable renderer

- **WHEN** the host re-renders without changing what the card shows
- **THEN** it passes the same `renderFavoriteCard` function as before
