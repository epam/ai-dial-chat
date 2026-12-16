## MODIFIED Requirements

### Requirement: The card receives the cell's state and an open action

`renderCard` SHALL receive `query` (the active search query), `isSelected` (whether the item is the grid's selected item), `isReadonly` (the grid's read-only flag) and `activeTab`. `onClick` SHALL open the item the way a click on the built-in card does, by calling the grid's item-click handler with the item, and SHALL be absent when the grid has no such handler.

`renderCard` SHALL also receive the item's favorite state, wired in `CardRowRenderer` (`libs/catalog/src/components/CardGrid/CardRowRenderer.tsx`) to the grid's existing props: `isStarred` (`item.isStarred === true`), `isFavoriteVisible` (`false` in a read-only grid, otherwise the result of the grid's `isFavoriteVisible(item)`, `true` without a rule) and `onToggleFavorite?: (isStarred: boolean) => void`, which calls the grid's `onToggleFavorite(item.id, isStarred)` and SHALL be absent when `isFavoriteVisible` is `false`. The host's card owns the star's look, its accessible name and its `aria-pressed` state.

#### Scenario: Card opens the item

- **WHEN** the supplied card calls `onClick`
- **THEN** `onCardClick` (or the details panel when none is set) receives that item

#### Scenario: Card toggles the favorite

- **WHEN** the supplied card of a starred item calls `onToggleFavorite(false)`
- **THEN** the grid's `onToggleFavorite` receives `(item.id, false)`

#### Scenario: Read-only grid offers no star

- **WHEN** the grid is read-only
- **THEN** `renderCard` receives `isFavoriteVisible: false` and no `onToggleFavorite`

#### Scenario: Host rule hides the star

- **WHEN** `isFavoriteVisible` returns `false` for an item
- **THEN** its card receives `isFavoriteVisible: false` and no `onToggleFavorite`
