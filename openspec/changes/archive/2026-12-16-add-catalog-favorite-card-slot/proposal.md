## Why

The Browse grid already lets a host draw its own cards (`renderCard`, `openspec/specs/catalog-card-slot/spec.md`), but the Favorites strip always renders the built-in `FavoriteCard` (`libs/catalog/src/components/Favorites/Favorites.tsx`, the `favSlice.map` that renders `<FavoriteCard>`). A host whose grid cards follow its own design therefore shows two card designs on one page: its own cards in the grid and the library's compact card, with the entity-type caption ("Agent"), the version and the last-used line, in the strip above it. pg-chat is the first such host: its design drops the type caption and shows the item's owner under the name, which `FavoriteCard` cannot do through props or colors.

The shape of a favorite card is a host decision, so it needs the same seam the grid card has rather than another flag on `FavoriteCard`.

## What Changes

- **Favorite card slot.** `CatalogProps` and `FavoritesProps` gain `renderFavoriteCard?: (props: CatalogFavoriteCardRenderProps) => ReactNode`. `Catalog` forwards it to `Favorites`. When it is supplied, every favorite is drawn by the host's function instead of `FavoriteCard`; when it is absent the strip renders exactly as before.
- **The library keeps the cell.** Each favorite still sits in a library-owned cell element that carries `data-card-id` (read by the strip's FLIP reposition and the mobile row pager), the public `dial-catalog-favorite-card` class, the fade-in of a page, the snap of the mobile row and the fade-out when the item is unstarred. The host draws only what is inside the cell.
- **Render props.** `CatalogFavoriteCardRenderProps` (exported from the package) carries `item`, `isSelected`, `isStarred`, `isLeaving`, `isFavoriteVisible`, `onToggleFavorite?` and `onClick?`. Unstarring through `onToggleFavorite(false)` plays the same fade-out the built-in card plays and then reports `onToggleFavorite(item.id, false)` to the host of `Catalog`/`Favorites`.
- README of `libs/catalog` documents the slot next to `renderCard`.
- No **BREAKING** change: a host that does not pass the prop gets the same DOM, classes and behaviour.

Non-goals:

- A second built-in favorite card variant, or flags on `FavoriteCard` (hide type, show owner, hide version).
- Adding an owner to `CatalogItem`; the host resolves its own data for its own card.
- Changing the favorites skeleton (`FavoritesSkeleton`), the pager, the paging or sorting rules.
- The pg-chat card itself (a host change, outside this repository).

## Capabilities

### New Capabilities

- `catalog-favorite-card-slot`: the `renderFavoriteCard` render prop of `Catalog` and `Favorites`, what the host's card receives, and what the library keeps owning around it (cell, keys, animations, the unstar fade-out).

### Modified Capabilities

None. `catalog-card-slot` keeps its rule that `renderCard` does not affect the Favorites strip; `catalog-favorites-strip` (layout, pager, row behaviour) is unchanged because the cell, keys and animations stay the library's.

## Alternatives considered

| Option | Verdict |
| --- | --- |
| **A. Do nothing; the host hides the strip (`favorites={[]}`) and renders its own strip.** Conservative baseline. | Rejected. The host would re-implement about 600 lines of `Favorites` (paging, height lock, FLIP, mobile row and pager, enter/exit animations, skeleton hand-off) and drift from every later fix. |
| **B. Flags on `FavoriteCard` (`isTypeHidden`, `subtitle`, `isVersionHidden`).** | Rejected. It ships one host's layout to every host and grows a flag per design request; the grid card already moved away from this with `renderCard`. |
| **C. A render prop for the whole favorite card; the library keeps the cell, keys and animations.** | Chosen. Mirrors `renderCard` (`libs/catalog/src/components/CardGrid/CardRowRenderer.tsx`), keeps the strip's behaviour in one place, and leaves the card's look to the host. |

## Impact

- `libs/catalog`: `src/models/card-props.ts` (new `CatalogFavoriteCardRenderProps`), `src/models/favorites.ts` and `src/models/catalog-props.ts` (new prop), `src/components/Favorites/Favorites.tsx` (renders the slot), a new private `src/components/Favorites/FavoriteCardSlot.tsx` (the cell with its leave state), `src/components/Catalog/Catalog.tsx` (forwards the prop), `src/index.ts` (type export), `README.md`.
- Public API of `@epam/ai-dial-catalog` grows (additive). Host integration stays outside the lib boundary: the host passes a function and resolves any extra data (such as an owner) itself; the library learns nothing about the host.
- Shared libs / global providers: only `libs/catalog`; no provider, context or shared state is added. The closest existing model is the `renderCard` path in `CardRowRenderer.tsx`.
- i18n: no new user-visible strings; the host's card brings its own labels.
- Loading: no new server-loaded surface; the strip's existing skeleton (`FavoritesSkeleton`, `catalog-loading-state`) is unchanged and still stands in while favorites load.
- `apps/chat` does not change.

## Acceptance criteria

- Without `renderFavoriteCard`, the existing `Favorites`, `FavoriteCard` and `Catalog` suites pass unchanged.
- With it, the host's node renders for every favorite on the current page (or in the mobile row) and `FavoriteCard` does not render; each cell carries `data-card-id` and `dial-catalog-favorite-card`.
- `onClick` opens the item as the built-in card does and is absent while the card leaves or when the strip has no click handler.
- `onToggleFavorite(false)` marks the card as leaving, and `onToggleFavorite(item.id, false)` reaches the host only after the cell's fade-out ends; `onToggleFavorite(true)` reports at once.
- `onToggleFavorite` is absent when `isFavoriteVisible(item)` is `false`.
- `tsc`, ESLint, Prettier, `npm run validate:docs` and `npm run validate:specs` pass.

## Rollback and compatibility

Not breaking: the prop is optional and absent by default. To revert, remove the prop from the two prop interfaces, the slot branch in `Favorites` and `FavoriteCardSlot.tsx`; hosts that adopted it fall back to the built-in `FavoriteCard`.

## Assumptions

- The first consumer is pg-chat (Agents page), which already draws its grid with `renderCard`.
- The strip's card height stays content-driven (no `favoriteCardHeight` prop): the strip measures its cards, it does not virtualize them.
