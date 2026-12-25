# catalog-loading-state Specification

## Purpose

Defines how `@epam/ai-dial-catalog`'s `Catalog` shows loading: the page chrome stays rendered, a card-grid skeleton covers only the browse results, and the Favorites strip shows a skeleton of its own while favorites load; the catalog dialogs show the selector-mode catalog's own loading layout while the catalog chunk loads.

## Requirements

### Requirement: Loading never replaces the whole catalog page

While `CatalogProps.isLoading` is `true`, `Catalog` (`libs/catalog/src/components/Catalog/Catalog.tsx`) SHALL keep rendering its page heading, Create button, toolbar and tabs, and SHALL NOT return a page-wide spinner in their place. A `CardGridSkeleton` (`libs/catalog/src/components/CardGrid/CardGridSkeleton.tsx`) SHALL occupy only the content area below the toolbar and tabs, in place of the card grid, the list view, the personal empty state and any `renderEmptyState` result. Results and Favorites SHALL use `useSkeletonTiming` with the kit delay (unless `CatalogProps.isSkeletonDelayed` is `false`, see the catalog dialogs requirement) and minimum duration independently: mount placeholders invisibly during the delay, retain visible skeletons for the minimum display duration, and defer loaded, empty and error states until `showContent` is true. One always-mounted `LiveRegion` SHALL announce `titles.loadingLabel` (default `'Loading catalog'`) only while at least one skeleton is visible, with no duplicate announcement when both load.

The results SHALL crossfade from the skeleton (`useSkeletonTiming` with `crossfade`): the skeleton and the results are sibling conditionals inside one results slot that is `relative`, carries the width cap and has no padding of its own; the skeleton and the results wrapper each carry the results padding, and the reveal class sits on the results wrapper, never on the slot. While the leaving skeleton fades out over the results, the results, their counts and the real tab row are already shown.

#### Scenario: The results skeleton crossfades into the results

- **WHEN** the results arrive after their skeleton was visible and its minimum display duration ends
- **THEN** the results and their count are rendered while the skeleton fades out over them for `SKELETON_REVEAL_DURATION_MS`, and the skeleton is then removed

#### Scenario: The chrome stays while data loads

- **WHEN** `Catalog` renders with `isLoading` and no items
- **THEN** the page heading and the search field are present, invisible placeholder cards reserve the content area during the delay, and the visible skeleton is announced once after the delay

#### Scenario: Fast requests do not flash a skeleton

- **WHEN** results or Favorites finish loading before the kit delay expires
- **THEN** their content is rendered without a visible skeleton or loading announcement

#### Scenario: Visible skeletons meet their minimum display duration

- **WHEN** results or Favorites finish loading after their skeleton becomes visible
- **THEN** that skeleton remains until the kit minimum display duration ends, and neither loaded items nor an empty state appears behind it

#### Scenario: Loaded results are hidden behind the skeleton

- **WHEN** `Catalog` renders with items and `isLoading`
- **THEN** no card is rendered and the skeleton is shown

### Requirement: The first load does not announce an empty catalog

Until the results are shown (`showContent`), `Catalog` SHALL pass no `totalCount` to the toolbar and no per-tab counts, even when part of the first response (for example prompts before deployments) has already arrived, so the chrome never reads `0` or a partial count before the data settles. Because the tabs are derived from the items, `Catalog` SHALL hold the tab-row height with an invisible, inert, `aria-hidden` single-tab `Tabs` row whenever fewer than two tabs are derived during that load, so the skeleton does not shift down when the real tab row appears. A host that shows a single entity type SHALL pass `CatalogProps.isTabRowHeld` as `false`: its catalog never builds a tab row, so none is held and the results do not jump up when the load ends. `CatalogView` passes `false` for a selector-mode picker of one entity type.

#### Scenario: Counts and the tab row on the first load

- **WHEN** `Catalog` renders with `isLoading` and no items
- **THEN** no item count is shown, no tab list is exposed to assistive technology, and an invisible tab row holds its height
- **AND** once the results are revealed, the count and the real tab row are shown in its place

#### Scenario: A partial first response shows no counts

- **WHEN** `Catalog` renders with `isLoading` and items of a single tab type
- **THEN** no item count is shown, and the invisible tab row holds its height until the results are revealed

### Requirement: Favorites load behind their own skeleton

`CatalogProps.isFavoritesLoading` (default `false`) SHALL make `Catalog` render `FavoritesSkeleton` (`libs/catalog/src/components/Favorites/FavoritesSkeleton.tsx`) in the Favorites slot instead of `Favorites`, independently of `isLoading`. Both skeletons SHALL be built from kit primitives only — `CardShell` for the card (its radius and shadow), one `SkeletonShimmer` per loading region (around every placeholder card of the results grid, and around the favorites row, not its heading), so each region has a single wave that also crosses the gaps between cards, and `Skeleton` bars and circles with `SkeletonTone` and the `SKELETON_*` sizing constants — with no hand-set colour, radius or shadow. The skeletons SHALL omit their own labels because the catalog's always-mounted live region owns the announcement. The favorites skeleton SHALL show the favorites heading (`titles.favoritesTitle`) above one row of card-shaped `Skeleton` placeholders — `useFavColumns` columns on desktop, three cards in a swipe row below the desktop breakpoint — with the whole section, heading included, hidden during the timing delay, so a fast favorites response never flashes the heading. `SkeletonShimmer` marks the placeholder content busy and hidden. A read-only catalog SHALL NOT show it, matching the strip it stands in for. When `isFavoritesLoading` turns `false`, the skeleton SHALL complete its minimum display duration before giving way to `Favorites` if there are favorites or disappearing if there are none.

With favorites to show, the skeleton SHALL crossfade into the strip: both sit in one `relative`, unpadded slot inside the padded Favorites row, the strip is wrapped in an element carrying the reveal class, and the leaving skeleton is `aria-hidden` and inert so its heading is not read twice. With no favorites the skeleton is removed at once, because there is no strip for it to fade over.

#### Scenario: The favorites skeleton crossfades into the strip

- **WHEN** favorites arrive after their skeleton was visible and its minimum display duration ends
- **THEN** the strip is rendered while the skeleton, hidden from assistive technology, fades out over it for `SKELETON_REVEAL_DURATION_MS`

#### Scenario: Skeleton while favorites load

- **WHEN** `Catalog` renders with `isFavoritesLoading` and no favorites
- **THEN** the heading `Your favorites` is held invisibly with the placeholders during the delay, and the skeleton and `Loading catalog` appear together once it becomes visible

#### Scenario: Skeleton gives way to the strip

- **WHEN** `isFavoritesLoading` becomes `false` and `favorites` holds one item
- **THEN** after the minimum skeleton duration ends, the loading announcement is cleared and the favorite card is rendered

#### Scenario: Favorites reveal does not restart a zero-height entrance

- **WHEN** the Favorites skeleton gives way to loaded favorites
- **THEN** the section keeps its natural height instead of collapsing to zero and expanding again
- **AND** its heading does not fade out and re-enter
- **AND** the toolbar and results do not make an intermediate zero-height jump

#### Scenario: Favorites that load inside the delay keep the slot

- **WHEN** `isFavoritesLoading` becomes `false` with favorites before the skeleton delay expires
- **THEN** the Favorites slot stays mounted in every render until the strip replaces the invisible placeholder

`FavoritesProps.isEnterAnimationEnabled` SHALL default to `true` for standalone consumers and be sampled on mount. `Catalog` SHALL set it to `false` only for the mount that takes over from the favorites placeholder, including a mount during the crossfade while the placeholder is still fading out; a strip that mounts later, when the user stars a first favorite, SHALL keep its entrance, matching its exit collapse. This disables only the section's height and entrance animation; card-reordering and exit behavior remain unchanged.

#### Scenario: A first favorite starred after loading animates in

- **WHEN** favorites finished loading with none, and the user then stars an item
- **THEN** the Favorites strip mounts with its entrance animation enabled

#### Scenario: Read-only catalog has no skeleton

- **WHEN** `Catalog` renders with `isFavoritesLoading` and `isReadonly`
- **THEN** no Favorites skeleton or loading announcement is shown

### Requirement: Placeholder columns match the loaded grid

`CardGridSkeleton` SHALL use the same container-width calculation as the loaded `CardGrid`, through `useScrollVirtualizer` and `getColumnCount` in `libs/catalog/src/utils/`. The results container SHALL use the same padding and width cap while loading, even when no items have arrived. A full-width catalog SHALL fit as many columns of at least 372 px (`CARD_MIN_WIDTH`), 20 px apart, as its results container holds, in both states; a capped catalog keeps the fixed 1/2/3/4-column breakpoints. Arbitrary viewport breakpoint classes SHALL NOT determine skeleton columns. Container measurements SHALL settle before the loaded cards paint so the reveal does not change the column count.

#### Scenario: A narrow results container inside a wider viewport

- **WHEN** the results container is narrower than the two-column threshold even though the viewport is wider
- **THEN** placeholders and loaded cards both use one column

#### Scenario: Full-width and capped catalogs

- **WHEN** a full-width results container is 1520px wide (a 1920px viewport with the expanded sidebar, inside the 1600px column)
- **THEN** placeholders and loaded cards both use three columns
- **AND** a capped catalog at the same viewport uses its narrower container to determine the columns

### Requirement: The host splits loading between results and favorites

`CatalogView` (`apps/chat/src/components/CatalogView/CatalogView.tsx`) SHALL pass `isLoading` as true while deployments, skills or prompts load, and `isFavoritesLoading` as true while the favorites load, or while any of those listings loads and the user has at least one favorite id, so a user with no favorites does not see a skeleton flash. Prompts count only when the prompts feature is on; without them the Prompts tab and the prompt picker showed their empty state while prompts loaded. In selector mode a listing counts only when `visibleTypes` includes a type built from it — the deployments listing for models, agents and toolsets, the skills listing for skills, the prompts listing for prompts — so a picker, its results and its Favorites strip wait only for the listings it shows: the model picker does not wait for skills or prompts, and the prompt picker does not wait for deployments or skills. Outside selector mode every listing counts. The announcement is `titles.loadingLabel` from the `catalog.loading` translation key ("Loading catalog").

#### Scenario: Favorites skeleton waits for items

- **WHEN** the favorite ids have loaded, the user has favorites, and deployments are still loading
- **THEN** `Catalog` receives `isLoading` and `isFavoritesLoading` both `true`

#### Scenario: The Prompts tab waits for the prompt listing

- **WHEN** the prompts feature is on and the prompt listing is still loading
- **THEN** `Catalog` receives `isLoading` as `true` and shows its skeleton instead of an empty Prompts tab

#### Scenario: The model picker does not wait for prompts

- **WHEN** `CatalogView` renders in selector mode for models and agents while prompts load
- **THEN** prompt loading does not set `isLoading`

#### Scenario: The model picker does not wait for skills

- **WHEN** `CatalogView` renders in selector mode for models and agents while skills load, for a user with favorites
- **THEN** `Catalog` receives `isLoading` and `isFavoritesLoading` both `false`

#### Scenario: The prompt picker does not wait for deployments or skills

- **WHEN** `CatalogView` renders in selector mode for prompts while deployments and skills load and prompts have loaded, for a user with favorites
- **THEN** `Catalog` receives `isLoading` and `isFavoritesLoading` both `false`

### Requirement: Content preview crossfades inside its sized slot

`ContentTab` (`libs/catalog/src/components/Details/TabsContent/Content.tsx`) SHALL crossfade its file preview (`useSkeletonTiming` with `crossfade`): the `ContentPreviewSkeleton` and a preview wrapper are sibling conditionals inside one preview slot that is `relative`, has no padding of its own and keeps the region role and label. The skeleton and the wrapper each carry the horizontal padding, and the reveal class sits on the wrapper, never on the slot. The wrapper carries the Markdown body classes, so Markdown blocks keep the direct-child vertical rhythm defined by `libs/catalog/src/components/Details/TabsContent/Content.module.scss` (`.body > div > * + *`). The slot is a one-column grid: with a host preview it keeps its `min-h-full` sizing basis, its single row fills that height and stretches the wrapper, so a viewport-based host viewer still gets a full tab-height surface with a definite height.

#### Scenario: Markdown block spacing survives reveal

- **WHEN** a prompt or skill body contains a heading followed by paragraphs
- **THEN** those blocks still match the preview wrapper's direct-child spacing selector after loading

#### Scenario: A host viewer fills the allocated slot

- **WHEN** a host supplies a full-height preview through `filePreviewContent`
- **THEN** its wrapper is stretched across the `min-h-full` preview slot before and after a loading reveal
- **AND** the reveal class sits on the wrapper, not on the slot

#### Scenario: A picked file crossfades in

- **WHEN** a picked file loads after its skeleton was visible and the minimum display duration ends
- **THEN** the preview is rendered while the skeleton fades out over it for `SKELETON_REVEAL_DURATION_MS`

### Requirement: The details panel shows a skeleton while details are fetched

While `DetailsPanelProps.isDetailsLoading` is `true`, `DetailsTabs` (`libs/catalog/src/components/Details/DetailsTabs.tsx`) SHALL keep the tab row real and reserve the body of a selected fetched-details tab — Overview, Pricing, Limits, API, Tools and Content — with `DetailsTabSkeleton` (`libs/catalog/src/components/Details/DetailsTabSkeleton.tsx`). `useSkeletonTiming` SHALL apply the kit defaults: invisible placeholders during the delay, a minimum display duration once visible, and resolved content or empty states only afterwards. Timing SHALL be scoped to the current item and start only for a selected body that actually awaits data. About SHALL stay readable without a body skeleton or loading announcement, because its content comes from the list item.

Content that is already present before a details refresh SHALL remain readable. `Catalog` SHALL pass `isDetailsLoading` only while no fetched details are held for the open item, so the post-login and post-logout re-fetches keep the shown tabs readable instead of masking them on every attempt. Content timing SHALL be independent of the other fetched tabs, so switching from a loading Overview to cached Content does not mask it. Newly fetched instructions SHALL wait for any visible Content skeleton's minimum duration. Switching items SHALL reset the timers so a previous item's placeholder cannot delay already-loaded prompt content.

The skeleton of a structured tab SHALL be one `SkeletonShimmer` of at least three label/value bar groups (`DetailsTabSkeleton`), and the Content tab waiting for its instructions SHALL use the text-line `ContentPreviewSkeleton`, both built from the kit's `SKELETON_*` constants and `SkeletonTone`. The body SHALL crossfade from the skeleton (`useSkeletonTiming` with `crossfade`): the skeleton and a body wrapper are sibling conditionals inside one body slot that is `relative` and has no padding of its own, so the skeleton's own padding is not doubled; the wrapper carries the tab's padding and the reveal class. The loading text SHALL be announced only by the tab row's always-mounted `LiveRegion` (`texts.detailsLoadingAriaLabel`, default `'Loading details'`) while the body skeleton is visible, so the skeleton carries no label of its own. `CatalogView` and `SkillDetailsPanelContainer` (`apps/chat/src/components/SkillSelector/SkillDetailsPanelContainer.tsx`) SHALL fill it with the `catalog.details.loading` translation key. `DetailsColors.skeleton` SHALL NOT exist, since skeleton colour comes from kit tones.

#### Scenario: A fetched tab shows the skeleton while loading

- **WHEN** the panel renders with `isDetailsLoading` and the Overview tab is opened
- **THEN** invisible placeholders reserve the tab body during the delay and the skeleton is shown afterwards

#### Scenario: No empty state flashes before the details arrive

- **WHEN** the panel renders with `isDetailsLoading` and an item whose details are not yet filled
- **THEN** the text `No data` is not rendered

#### Scenario: A skill shows the skeleton until its instructions arrive

- **WHEN** the panel renders a skill with `isDetailsLoading` and no `promptContent`
- **THEN** placeholders reserve the Content tab, the skeleton appears after the delay, and newly fetched instructions are revealed once its minimum display duration ends

#### Scenario: Cached Content bypasses another tab's loading timer

- **WHEN** an item already has Content and the user switches from a loading Overview to Content
- **THEN** cached Content is rendered immediately without another tab's placeholder or loading announcement

#### Scenario: A previous item's timer does not delay a loaded prompt

- **WHEN** the user switches from an item with a visible body skeleton to a prompt whose Content is already available
- **THEN** the prompt Content is shown immediately

#### Scenario: A post-login re-fetch keeps the shown tabs readable

- **WHEN** details for the open item have been fetched and the user logs in or out from the panel
- **THEN** `Catalog` keeps passing `isDetailsLoading` as `false` while it re-fetches, and the fetched tab content stays rendered

#### Scenario: The details body crossfades in

- **WHEN** fetched details arrive after the body skeleton was visible and its minimum display duration ends
- **THEN** the tab body is rendered while the skeleton fades out over it for `SKELETON_REVEAL_DURATION_MS`

#### Scenario: Instructions wait behind text lines

- **WHEN** a skill's Content tab waits for its instructions
- **THEN** the body shows the text-line `ContentPreviewSkeleton`, not label/value groups

#### Scenario: About is not masked

- **WHEN** the panel renders with `isDetailsLoading` on the About tab
- **THEN** the About content is shown and no skeleton is rendered

### Requirement: The catalog dialogs show the catalog's loading layout while the catalog chunk loads

`CatalogModal` (`apps/chat/src/components/DeploymentSelector/CatalogModal.tsx`) and `PromptCatalogModal` (`apps/chat/src/components/PromptSelector/PromptCatalogModal.tsx`) lazy-load `CatalogView` inside a `Popup` that is already open, through `CatalogPicker` (`apps/chat/src/components/CatalogPicker/CatalogPicker.tsx`). Its `Suspense` boundary around `CatalogView` SHALL fall back to `CatalogViewSkeleton` (`apps/chat/src/components/CatalogView/CatalogViewSkeleton.tsx`), so the open dialog never shows a blank body. It renders the catalog's exported `CatalogSelectorSkeleton` (`libs/catalog/src/components/Catalog/CatalogSelectorSkeleton.tsx`), the loading layout of a selector-mode `Catalog`, built from the layout classes `Catalog` itself uses (`libs/catalog/src/constants/catalog-layout.ts`): the toolbar row and, for a picker of several entity types, the tab row held at their height, invisible, inert and hidden from assistive technology (a single-type picker's catalog builds no tab row, so the fallback passes `isTabRowHeld={false}`), above the results slot with its width cap and the padded `CardGridSkeleton`, one `SkeletonShimmer` around every placeholder card. It draws the Favorites skeleton above the toolbar, headed by the `favorites.title` translation key, while the favorites load or the user has at least one favorite of an entity type the picker shows (`hasFavoritesOfTypes` over `favoriteIdsByType`, so a prompt picker ignores model favourites), as `CatalogView` does while its listings load; outside the favorites provider it draws none rather than fail. It takes its timing from `useSkeletonTiming(true, { delay: 0 })` and announces the `catalog.loading` translation key only while `showSkeleton` is true. As a `Suspense` fallback it unmounts as soon as the chunk resolves, so the minimum display duration cannot apply; the component states that trade-off. The outer boundary that lazy-loads a dialog itself keeps `fallback={null}`, because nothing is on screen until the dialog mounts.

`CatalogViewSkeleton` SHALL report through `onDrawn` once it has drawn its skeleton, and `CatalogPicker` SHALL then pass `isFallbackSkeletonDrawn` to `CatalogView`, which passes `isSkeletonDelayed` as `false` only in that case, so `Catalog` draws its results and Favorites skeletons without the kit's show delay (`delay: 0`) and the chunk wait and a data wait read as one skeleton, instead of the fallback's skeleton, a blank delay and a second skeleton. A skeleton drawn that way SHALL still keep the kit's minimum display duration. An open whose chunk is already loaded draws no fallback, so `isSkeletonDelayed` stays `true` and a fast listing never flashes a skeleton; closing the dialog resets the flag for the next open. Outside a picker `isSkeletonDelayed` stays `true`.

#### Scenario: A catalog dialog opens before its chunk has loaded

- **WHEN** a catalog dialog opens while the `CatalogView` chunk is still loading
- **THEN** the dialog body shows the card-grid skeleton at once as one busy region below the held toolbar and tab rows, and the catalog replaces it when the chunk resolves

#### Scenario: The catalog carries on the fallback's skeleton

- **WHEN** the `CatalogView` chunk resolves while the picker's listings are still loading
- **THEN** `Catalog` draws its results skeleton at once, without leaving the results blank for `SKELETON_DELAY_MS`, and keeps it for `SKELETON_MIN_DURATION_MS`

#### Scenario: A user with favorites sees the Favorites skeleton in the fallback

- **WHEN** a catalog dialog opens before its chunk has loaded for a user with at least one favorite id
- **THEN** the fallback draws the Favorites skeleton above the held toolbar as a second busy region, and announces loading once
