# catalog-loading-state Specification

## Purpose

Defines how `@epam/ai-dial-catalog`'s `Catalog` shows loading: the page chrome stays rendered, a card-grid skeleton covers only the browse results, and the Favorites strip shows a skeleton of its own while favorites load.

## Requirements

### Requirement: Loading never replaces the whole catalog page

While `CatalogProps.isLoading` is `true`, `Catalog` (`libs/catalog/src/components/Catalog/Catalog.tsx`) SHALL keep rendering its page heading, Create button, toolbar and tabs, and SHALL NOT return a page-wide spinner in their place. A `CardGridSkeleton` (`libs/catalog/src/components/CardGrid/CardGridSkeleton.tsx`), announced as `titles.loadingLabel` (default `'Loading…'`), SHALL occupy only the content area below the toolbar and tabs, in place of the card grid, the list view, the personal empty state and any `renderEmptyState` result.

#### Scenario: The chrome stays while data loads

- **WHEN** `Catalog` renders with `isLoading` and no items
- **THEN** the page heading and the search field are present and the skeleton cards are shown in the content area with one status named `Loading…`

#### Scenario: Loaded results are hidden behind the skeleton

- **WHEN** `Catalog` renders with items and `isLoading`
- **THEN** no card is rendered and the skeleton is shown

### Requirement: Favorites load behind their own skeleton

`CatalogProps.isFavoritesLoading` (default `false`) SHALL make `Catalog` render `FavoritesSkeleton` (`libs/catalog/src/components/Favorites/FavoritesSkeleton.tsx`) in the Favorites slot instead of `Favorites`, independently of `isLoading`. Both skeletons SHALL be built from kit primitives only — `CardShell` for the card (its radius and shadow), one `SkeletonShimmer` inside each card, so the wave covers only the placeholders and never the gaps or padding between cards, with the label on the first card only, and `Skeleton` bars and circles with `SkeletonTone` and the `SKELETON_*` sizing constants — with no hand-set colour, radius or shadow. The favorites skeleton SHALL show the favorites heading (`titles.favoritesTitle`) above one row of card-shaped `Skeleton` placeholders — `useFavColumns` columns on desktop, three cards in a swipe row below the desktop breakpoint — and SHALL announce `titles.loadingLabel` through `SkeletonShimmer`, which marks the container busy and the placeholders hidden. A read-only catalog SHALL NOT show it, matching the strip it stands in for. When `isFavoritesLoading` turns `false`, the skeleton SHALL give way to `Favorites` if there are favorites and disappear if there are none.

#### Scenario: Skeleton while favorites load

- **WHEN** `Catalog` renders with `isFavoritesLoading` and no favorites
- **THEN** a status named `Loading…` and the heading `Your favorites` are shown

#### Scenario: Skeleton gives way to the strip

- **WHEN** `isFavoritesLoading` becomes `false` and `favorites` holds one item
- **THEN** the status is gone and the favorite card is rendered

#### Scenario: Read-only catalog has no skeleton

- **WHEN** `Catalog` renders with `isFavoritesLoading` and `isReadonly`
- **THEN** no status is rendered

### Requirement: The host splits loading between results and favorites

`CatalogView` (`apps/chat/src/components/CatalogView/CatalogView.tsx`) SHALL pass `isLoading` as true while deployments or skills load, and `isFavoritesLoading` as true while the favorites load, or while deployments load and the user has at least one favorite id, so a user with no favorites does not see a skeleton flash.

#### Scenario: Favorites skeleton waits for items

- **WHEN** the favorite ids have loaded, the user has favorites, and deployments are still loading
- **THEN** `Catalog` receives `isLoading` and `isFavoritesLoading` both `true`

### Requirement: The details panel shows a skeleton while details are fetched

While `DetailsPanelProps.isDetailsLoading` is `true`, `DetailsTabs` (`libs/catalog/src/components/Details/DetailsTabs.tsx`) SHALL keep the tab row real and replace the body of every tab drawn from the fetched details — Overview, Pricing, Limits, API, Tools and Content — with `DetailsTabSkeleton` (`libs/catalog/src/components/Details/DetailsTabSkeleton.tsx`), and SHALL NOT show that tab's empty state behind it. The Content tab — the default for prompts and skills, whose instructions come from the fetched details — SHALL show the skeleton until `item.details.promptContent` is present, and its own content afterwards. The About tab SHALL stay as it is, because it comes from the list item. The skeleton SHALL be one `SkeletonShimmer` of at least three label/value bar groups built from the kit's `SKELETON_*` constants and `SkeletonTone`. The loading text SHALL be announced only by the tab row's always-mounted `LiveRegion` (`texts.detailsLoadingAriaLabel`), so the skeleton carries no label of its own. `DetailsColors.skeleton` SHALL NOT exist, since skeleton colour comes from kit tones.

#### Scenario: A fetched tab shows the skeleton while loading

- **WHEN** the panel renders with `isDetailsLoading` and the Overview tab is opened
- **THEN** the skeleton is shown in the tab body

#### Scenario: No empty state flashes before the details arrive

- **WHEN** the panel renders with `isDetailsLoading` and an item whose details are not yet filled
- **THEN** the text `No data` is not rendered

#### Scenario: A skill shows the skeleton until its instructions arrive

- **WHEN** the panel renders a skill with `isDetailsLoading` and no `promptContent`
- **THEN** the skeleton is shown in the Content tab, and once `promptContent` is present the skeleton is gone

#### Scenario: About is not masked

- **WHEN** the panel renders with `isDetailsLoading` on the About tab
- **THEN** the About content is shown and no skeleton is rendered
