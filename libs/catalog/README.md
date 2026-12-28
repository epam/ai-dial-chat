# @epam/ai-dial-catalog

Marketplace/catalog component for browsing models, tools, and assistants with search, filtering, sorting, favorites, and detail views.

## Overview

`@epam/ai-dial-catalog` is a self-contained marketplace panel for browsing the AI DIAL entity catalog — models, tools, and assistants. It addresses the challenge of presenting potentially hundreds of items in a performant, filterable, and searchable UI without forcing each app to re-implement pagination, sorting, and details logic. The library supports two view modes (card grid and the ui-kit `Grid` list table), both virtualised to the rows in view so a collection of any size keeps a bounded number of DOM nodes, sidebar filters by entity type and topic tags, a favorites section, and a per-item details panel with tabs for API documentation, tool definitions, pricing rows, and usage limits. Use it when an application needs to expose the full DIAL model/tool marketplace or any subset of it, or when building a picker for a specific entity type with consistent UX.

## Installation

```json
{
  "dependencies": {
    "@epam/ai-dial-catalog": "*"
  }
}
```

Import the stylesheet once in the consuming app:

```ts
import '@epam/ai-dial-catalog/styles.css';
```

It already includes the styles of the publish flow from `@epam/ai-dial-publish-panel`, so a host that renders the catalog does not import that package's stylesheet separately.

## Peer Dependencies

- `react`
- `@epam/ai-dial-ui-kit` ^0.17.10 (requires the public `/grid` entry)
- `@epam/ai-dial-chat-shared`

`ag-grid-community` and `@epam/ai-dial-publish-panel` are normal package
dependencies and install transitively; they are not host peers.

Both `@epam/ai-dial-chat-shared` and `@epam/ai-dial-publish-panel` are kept
external by the library build — a consumer's own bundler resolves them, so
installing both is required rather than optional.

## Entry points

`@epam/ai-dial-catalog` publishes a `./mapping` subpath alongside the root
(`.`) entry: `CredentialsLevel`, `CredentialsBadgeState`, `CredentialStatus`,
`CredentialsUiState`, `ToolsetAuthenticationType`, `CatalogSortKey`,
`CatalogItem`, `CatalogItemCredentials`, `filterCatalogItems`,
`filterCatalogItemsByQuery`, `CatalogItemsQuery`, `getTopicOptions`, `sortCatalogItems`, `buildCatalogTabs`, `CATALOG_TAB_ORDER`, `getCatalogItemTabs`,
`CatalogFolderRootKind`, `CatalogFolderRoot`, `CatalogFolderSelection`, `CatalogFolderLabels`, `CatalogFolderNode`, `CatalogItemFolderPath`,
`DEFAULT_CATALOG_FOLDER_ROOTS`, `DEFAULT_CATALOG_FOLDER_LABELS`, `buildCatalogFolderTree`, `filterByFolder`, `getCatalogItemFolderPath`, `isFolderSelectionValid`,
`applyCatalogSelection`,
`getCredentialsBadgeState`, `getCredentialsUiState`, `getDirectCredentialsLevel`, and `getSignedInLevel` —
the headless enums and pure item-mapping functions a host can use (e.g. to
sort/filter/tab a catalog item list, or read a toolset's credential state)
without resolving `@epam/ai-dial-publish-panel`, `@epam/ai-dial-react-file-manager`,
or any catalog editor/publish UI:

```tsx
import {
  CredentialsLevel,
  filterCatalogItems,
} from '@epam/ai-dial-catalog/mapping';
```

The root entry keeps re-exporting every one of these names for backward
compatibility — importing them from `@epam/ai-dial-catalog` directly still
works exactly as before, and (unlike a monolithic pre-bundled root) a
production bundler tree-shakes a root import of only these mapping names down
to the same graph `./mapping` produces, since `package.json#sideEffects` marks
every JS module side-effect free; importing `Catalog` from the root still
pulls in the full publish/editor UI as before.

## Components

### DeploymentSelectorField

`DeploymentSelectorField` is a controlled, provider-free deployment picker
for hosts that already resolved their display records. It does not fetch,
persist favorites, open a catalog modal, or mutate a conversation. Supply
those behaviours through callbacks or `renderOverlay` / `renderPanel` slots.

```tsx
import { DeploymentSelectorField } from '@epam/ai-dial-catalog';

<DeploymentSelectorField
  selectedId={selectedId}
  records={[{ id: 'model-a', label: 'Model A' }]}
  placeholder="Choose a model"
  labels={{
    searchPlaceholder: 'Search models',
    searchAriaLabel: 'Search models',
    emptyLabel: 'No models',
    errorLabel: 'Could not load models',
    browseLabel: 'Browse',
    panelAriaLabel: 'Select model',
  }}
  labelledById="model-label"
  onSelect={setSelectedId}
  onBrowse={openCatalog}
/>;
```

Omit `open` for local popup state, or provide `open` and `onOpenChange` for a
controlled overlay. Enter, Space, and pointer activation open the picker;
selection and Escape close it, restoring focus to the combobox. Result labels
use the UI Kit `Highlight` component for the current search query. Records can
also supply a decorative `icon` and a `description`, both rendered in the row.

`renderPanel(onClose)` replaces the default searchable list. The resulting panel
is passed to `renderOverlay(panel, open, onClose)` when a host supplies a sheet;
otherwise it appears in the default dropdown. These slots compose together.
The default dropdown is a `dialog` named by `labels.panelAriaLabel` (default
`'Select model'`), and its trigger reports `aria-haspopup="dialog"`.
`ariaHasPopup` applies to a `renderOverlay` sheet only: pass `"dialog"` for a
sheet (the default is `"listbox"`). The same
field handles selection display, disabled state and keyboard/pointer activation
in both layouts; favorites and catalog integration remain host-owned panel content.

The list view imports Grid through `@epam/ai-dial-ui-kit/grid`. Library builds
keep UI Kit root and subpath imports external. JavaScript is tree-shakeable;
CSS/SCSS imports remain side effects. Load catalog UI through a host lazy boundary.

### DeploymentSelectorPanel

`DeploymentSelectorPanel` is the searchable model/agent picker a host renders
inside its own popover or bottom sheet: a search header, the selected row, the
favourites with star toggles, and a footer button that hands off to the full
catalog. Picking a row or the footer button calls `onSelect` / `onBrowseCatalog`
and then `onClose`; a star toggle plays the row's exit animation and then calls
`onToggleFavorite(id, isFavorite)`. Items whose `isHidden` is set stay out of
the list; a hidden selection is shown disabled with `labels.unavailableLabel`.

```tsx
import {
  DeploymentSelectorLayout,
  DeploymentSelectorPanel,
  type CatalogItem,
} from '@epam/ai-dial-catalog';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';

<DeploymentSelectorPanel
  favorites={favorites}
  pinnedItem={operatorDefault}
  selectedId={selectedId}
  selectedItem={selectedItem}
  onSelect={handleSelect}
  onToggleFavorite={handleToggleFavorite}
  onBrowseCatalog={openCatalog}
  onClose={closePopover}
  labels={{ searchPlaceholder: 'Search agents…', browseCatalogLabel: 'Browse' }}
  /* An agents-only host with one flat list and a fixed default row. */
  layout={DeploymentSelectorLayout.Flat}
  isSelectableItem={(item: CatalogItem) =>
    item.type === CatalogEntityType.Agent
  }
  canFavoritePinnedItem={false}
/>;
```

- `layout` — `DeploymentSelectorLayout.Sectioned` (default) shows a
  "Currently selected" section above a headed Favorites section;
  `DeploymentSelectorLayout.Flat` shows one list without headings: the pinned
  row, then the selection when it is not a favourite, then the favourites.
- `searchQuery` / `onSearchQueryChange` — optional controlled search, allowing
  the host to retain the query when switching between a sheet and a popover.
  Without `searchQuery`, the panel manages its own query. Search receives focus
  on open from 768px; phone sheets leave focus unchanged.
- `isSelectableItem` — which items belong in the picker. Defaults to items
  listed under the Model or Agent catalog tab.
- `pinnedItem` / `canFavoritePinnedItem` — an operator-default row placed
  ahead of the favourites; `canFavoritePinnedItem={false}` drops its star.
- `extraOptions` — non-deployment rows (`DeploymentSelectorExtraOption`) above
  every section, such as "Default agent" modes.
- `isLoading` — replaces only the deployment rows with a timed skeleton. The
  kit's default delay and minimum duration apply; search, extra options and the
  Catalog button stay real. `labels.loadingLabel` (default `'Loading models…'`)
  is announced by a persistent panel live region only once the skeleton is
  visible. Empty hints and loaded rows wait until the skeleton has met its
  minimum duration, then fade in while the skeleton fades out over them (the
  kit's crossfade).
- `labels` (`DeploymentSelectorPanelLabels`) — every string, English defaults,
  including `useWithLabel` (default `'Use with'`) and `backLabel` (default
  `'Back'`) for the "Use with" submenu described below.
- `colors` (`DeploymentSelectorPanelColors`) — `surface`, `sectionHeading`,
  `emptyHint`, `footerBorder`, `starFilled`, `submenuDivider`, `submenuChevron`,
  set as `--ds-*` custom properties; `submenuChevron` defaults to
  `--text-primary`.
- `sectionHeadingClassName` (default `'dial-tiny-lead-semi-text'`),
  `itemNameClassName` and `emptyHintClassName` (both `'dial-small-text'`) —
  typography classes.
- `className` — merged over the root; set `[--ds-search-inline:<length>]` there
  to change the search header's inline padding (default `4px`).
- A row whose `CatalogItem` carries two or more `orchestratorModelOptions`
  (`{ const, title }[]`) renders a divider and a "Use with" chevron. Clicking
  the row itself selects and runs it with `item.selectedOrchestratorModelId`
  (the current pick); opening the chevron (hover or click on desktop, a tap on
  phones) lists every option via `EntityIdentity`, with the current pick
  marked. Choosing an option calls `onSelectOrchestratorModel?.(itemId,
modelId)` and closes both the submenu and parent panel. The active option is
  announced as a `menuitemradio` with `aria-checked`. On phones the submenu
  replaces the row list with a stacked view with a back control; focus moves to
  Back when it opens and returns to the originating row's chevron.

```tsx
<DeploymentSelectorPanel
  favorites={favorites}
  selectedId={selectedId}
  selectedItem={selectedItem}
  onSelect={handleSelect}
  onSelectOrchestratorModel={(itemId, modelId) =>
    pickOrchestratorModel(itemId, modelId)
  }
  onToggleFavorite={handleToggleFavorite}
  onBrowseCatalog={openCatalog}
  onClose={closePopover}
/>
```

### Catalog

The card view renders first by default. The hidden list table is not mounted
during page load: `Catalog` prepares it in a React transition when the user
shows intent to switch views — the pointer enters or focus reaches the view
toggle, or the phone browse-settings sheet opens (`Toolbar`'s
`onViewModeIntent`). The first list-view click then reuses that instance.
Clicking without prior intent opens the list immediately. Hidden views are
inert, and nothing is prepared while loading or when the results are empty.
During preparation the table keeps its real width inside an invisible,
zero-height wrapper, so AG Grid can lay out its columns without extending the
page. After the first visit, the inactive table uses `display: none`.

Root component. Manages all state internally (search, filters, view mode, selected item) and renders the toolbar and content area.

`items` and `favorites` are both required — the Browse section and the Favorites
section take separate lists.

```tsx
import { Catalog } from '@epam/ai-dial-catalog';

<Catalog
  items={catalogItems}
  favorites={favoriteItems}
  onToggleFavorite={handleToggleFavorite}
  onUseInChat={handleUseInChat}
/>;
```

Sharing-related details-panel actions are opt-in callbacks — the panel owns the
confirmation step and calls them only once the user confirms:

```tsx
<Catalog
  items={catalogItems}
  favorites={favoriteItems}
  // Owner-side: revokes every recipient's access to an `isMyApp` item.
  // The item stays in the owner's catalog, so the panel stays open.
  onRevokeShare={handleRevokeShare}
  // Resolves the current recipient count when the Manage menu opens. `0`
  // hides "Revoke access"; `undefined` or a rejection leaves it reachable
  // without a count. Omit to offer it for every owned item.
  onFetchRecipientsCount={fetchRecipientsCount}
  // Recipient-side: drops the caller's own access to a `sharedWithMe` item.
  // The item leaves the caller's catalog, so the panel closes.
  onUnshare={handleUnshare}
/>
```

An empty `titles.pageTitle` renders no heading at all, so a host that wants
the Create button alone on the title row passes `titles={{ pageTitle: '' }}`
and gets no empty `<h1>`; Create stays at the row's inline end.
`hidePageTitle` drops the whole title row instead.

#### Read-only mode

`isReadonly` turns the whole catalog into a pure browsing surface. It is a
single switch — the host does not have to withhold each callback by hand:

- Browse cards drop the favorite star, the footer divider, and the "Featured"
  tag. The footer row goes away entirely for an item with no folder path, since
  the path is the only thing left in it.
- The list view drops its "Favorite" column.
- The "Create" button and the favorites strip are not rendered.
- The details panel withholds its favorite star and every action that mutates
  the item or the caller's relationship to it: Share, Publish, Unpublish, Edit,
  Delete, "Remove from My List", "Revoke access", and the credentials
  Log in / Log out / manage button.

The non-mutating actions stay: the primary "Use in chat" and Download still
render, as do search, sort, filters, tabs, and the details tabs.

```tsx
<Catalog items={catalogItems} favorites={[]} isReadonly />
```

`Card`, `CardGrid`, `ListView`, and `DetailsPanel` each accept `isReadonly`
directly too, for hosts composing their own layout instead of using `Catalog`.

#### Full-width layout

By default the Browse content — the card grid and the list view — sits in a
centered column capped at 1180 px, while the title, favorites strip, toolbar,
and tabs above it span the full width. `isFullWidth` switches to the
full-width layout:

```tsx
<Catalog items={catalogItems} favorites={favoriteItems} isFullWidth />
```

- The heading and the whole content column (favorites, toolbar, tabs, grid and
  list) take the container's width up to a centered 1600 px; the scroll
  container stays full width, so its scrollbar stays at the edge.
- The card grid shows as many columns of at least 372 px, 20 px apart, as fit,
  instead of the fixed 1/2/3/4-column breakpoints. The favorites grid always
  fits as many cards of at least 360 px as its own width holds. Below one
  minimum width a single column takes the whole width.
- At a 1920 px viewport that gives four favorites columns and three card
  columns; wider screens keep the 1600 px column centered.

`apps/chat` sets it on the `/catalog` page; the catalog picker modals keep the
1180 px cap and the fixed breakpoints, since the modal itself is at most
1200 px wide. The 32 px side padding stays either way.

#### Controlling tabs and Topics options independently of `items`

An item's tab is its `type` unless it sets `catalogTabs`. `type` is the entity
kind and drives the item's actions and details; `catalogTabs` only says which
Browse tabs list it. An item with `type: Agent` and
`catalogTabs: [Agent, Toolset]` appears once in each of those tabs — the same
item, so its favorite state and details panel are shared — and counts toward
both tabs. An absent or empty `catalogTabs` means `[type]`. In the Browse grid
and list, the type label (and the Featured chip) shows the active tab when the
item is listed under it, so an MCP agent reads "Toolset" in the Toolsets tab;
the details panel and the Favorites strip keep showing `type`. `CardGrid` and
`Card` take this as an optional `activeTab` prop; `ListView` reads its `type`.

The entity-type tab row appears only when `items` span **two or more** tabs: a
single tab is not a choice, so a catalog restricted to one entity type (an
agent picker, a prompt picker) renders no tab row at all. The active tab still
resolves to that one type, so the grid is unaffected.

By default the entity-type tabs and the Topics filter's option list are both
derived from `items` — the same list the grid renders. A host that narrows
`items` for the grid (e.g. filtering by a selected category-tree node) would
otherwise lose a tab, or a Topics option, for any entity type with zero
matches in that narrowed set. Pass `tabs` and/or `topicOptions`, computed from
a wider item set via the exported `buildCatalogTabs`/`getTopicOptions`
helpers, to keep them stable while `items` stays narrowed:

```tsx
import {
  buildCatalogTabs,
  Catalog,
  getTopicOptions,
} from '@epam/ai-dial-catalog';

<Catalog
  items={itemsNarrowedByCategory}
  tabs={buildCatalogTabs(allCatalogItems)}
  topicOptions={getTopicOptions(allCatalogItems)}
  favorites={favoriteItems}
/>;
```

#### Folders and breadcrumbs

The Browse heading reads `titles.browseTitle` (default `'All entities'`, also
used when it is an empty string)
next to the item count, followed by a Folders control. The control lists a
folder tree: "All entities", then one node per `folderRoots` entry
(default `DEFAULT_CATALOG_FOLDER_ROOTS`: Personal, Shared with me,
Organization), with the subfolders of the items below. An item's root follows
its flags (`isMyApp` → Personal, else `sharedWithMe` → Shared, else
Organization); its subfolders are `folder` without a leading root label. Every
root is listed, even with no items under it. From 768px the control is a
"Folders" button opening a popover of at most 700px; below it, a round button
opening a bottom sheet.

Once a folder is picked, the heading becomes the kit `Breadcrumbs` trail
(All entities › root › …path) with the count after it; every segment but the
last steps back up. Below 768px the trail collapses its middle once it has four
or more segments. The listing narrows to the folder and its subfolders, after
search and topics and before the tab.

The selection is `folderSelection` / `onFolderSelectionChange` when the host
controls it, otherwise internal state starting at All entities (`{ path: [] }`).
Its texts are `titles.folders` (`Partial<CatalogFolderLabels>`, defaults in
`DEFAULT_CATALOG_FOLDER_LABELS`); a non-empty `browseTitle` also sets
`allEntities`.

```tsx
import {
  Catalog,
  CatalogFolderRootKind,
  type CatalogFolderRoot,
  type CatalogFolderSelection,
} from '@epam/ai-dial-catalog';

const folderRoots: CatalogFolderRoot[] = [
  { kind: CatalogFolderRootKind.Shared, label: 'Shared with me' },
  { kind: CatalogFolderRootKind.Organization, label: 'Organization' },
];
const [folder, setFolder] = useState<CatalogFolderSelection>({ path: [] });

<Catalog
  items={items}
  favorites={favoriteItems}
  folderRoots={folderRoots}
  folderSelection={folder}
  onFolderSelectionChange={setFolder}
  titles={{ browseTitle: 'All entities', folders: { button: 'Folders' } }}
/>;
```

#### Overriding the Browse heading

Pass `browseHeaderRenderer` to replace the heading — the "All entities" label
or the breadcrumb trail — with any node. When supplied, the item count is not
rendered alongside it, so include it in the node if needed. The Folders control
still follows it.

```tsx
<Catalog
  items={itemsNarrowedByCategory}
  favorites={favoriteItems}
  browseHeaderRenderer={
    <Breadcrumb segments={selectedPath} onSegmentClick={handleJumpToSegment} />
  }
/>
```

#### Replacing the Browse toolbar

The toolbar — heading, search, view toggle, sort and filters — is built in. A
host that needs a different design passes `renderToolbar`, which renders in its
place. It receives the same props the built-in `Toolbar` gets (`ToolbarProps`),
so the host reads values and calls the `on*Change` callbacks while `Catalog`
keeps owning the state: search, view mode, sort, topic and "My" filters, and
the results they produce.

The node is placed in the toolbar's own wrapper, above the entity-type tabs.
Without `renderToolbar` nothing changes.

Because the built-in toolbar is gone, the host takes on what it did:

- attach `searchInputRef` to its search `<input>` — the "Scroll to top" control
  focuses it;
- call `onViewModeIntent` when the view toggle is about to be used, so the list
  view is prepared ahead of the click;
- lay out its own controls below the phone breakpoint (the built-in
  browse-settings sheet is part of the replaced toolbar);
- add `CATALOG_CLASS.toolbar` to its root if it wants to keep that selector.

```tsx
import { Catalog, type ToolbarProps } from '@epam/ai-dial-catalog';

const renderToolbar = ({
  query,
  onQueryChange,
  searchInputRef,
  filters,
  filterValues,
  onFiltersChange,
}: ToolbarProps) => (
  <MyToolbar
    query={query}
    onQueryChange={onQueryChange}
    searchInputRef={searchInputRef}
    selectedTopics={filters}
    topicOptions={filterValues}
    onTopicsChange={onFiltersChange}
  />
);

<Catalog
  items={items}
  favorites={favoriteItems}
  renderToolbar={renderToolbar}
/>;
```

#### The grid card's favorite star

An unstarred grid card hides its outline star until the card is hovered or
keyboard focus is inside it; a mouse click does not reveal it. Devices without
hover have no way to reveal it, so the star stays hidden there unless the host
shows it at rest through `--cat-card-empty-star-opacity` (default `0`):

```css
@media (hover: none) {
  .dial-catalog-card {
    --cat-card-empty-star-opacity: 1;
  }
}
```

#### Replacing the Browse cards

The cards of the Browse grid are built in. A host that needs a different card
design passes `renderCard`, which draws each card in its place, together with
`cardHeight`. It is called for every visible cell with the item, the search
`query`, `isSelected`, `isReadonly`, the `activeTab` and an `onClick` that opens
the item as the built-in card does (absent when the grid has no click handler).

It also receives the favorite state the built-in card's star uses, so a custom
card can draw its own star without a second favorites lookup:

- `isStarred` is the item's `isStarred`;
- `isFavoriteVisible` is `false` when the catalog is read-only or
  `isFavoriteVisible(item)` returns `false`;
- `onToggleFavorite(isStarred)` reports the new state to the catalog's
  `onToggleFavorite(id, isStarred)`; it is absent when the star is not visible.

The grid keeps owning the cell, its size and the virtualization, so:

- set `cardHeight` (px, default 248, the built-in card's height) to the real
  height of the host's cards. The grid positions and virtualizes its rows from
  it; a card taller than `cardHeight` overlaps the next row;
- keep `renderCard` stable (`useCallback`): the rows are memoized on it, and a
  new function on every render redraws every visible card;
- the list view and the Favorites strip are not affected.

Without `renderCard` the built-in cards render and nothing changes.

```tsx
import { Catalog, type CatalogCardRenderProps } from '@epam/ai-dial-catalog';

const renderCard = ({ item, onClick }: CatalogCardRenderProps) => (
  <MyCard item={item} onClick={onClick} />
);

<Catalog
  items={items}
  favorites={favoriteItems}
  renderCard={renderCard}
  cardHeight={180}
/>;
```

#### Drawing the favorite cards

The Favorites strip draws each favorite with the built-in `FavoriteCard`
(logo, entity type, name, version, last used and star). A host whose design
differs passes `renderFavoriteCard` (on `Catalog`, which forwards it, or on
`Favorites` directly). It is called for every favorite the strip renders with
`{ item, isSelected, isStarred, isLeaving, isFavoriteVisible, onToggleFavorite, onClick }`:

- `onClick` opens the item as the built-in card does; it is absent when the
  strip has no click handler and while the card is leaving;
- `onToggleFavorite(isStarred)` stars or unstars the item. `false` plays the
  strip's fade-out first (`isLeaving` turns `true`, `isStarred` `false`) and
  reports `onToggleFavorite(item.id, false)` to the host once it ends; `true`
  reports at once. It is absent when `isFavoriteVisible` is `false`;
- the strip keeps owning each card's cell: `data-card-id`, the public
  `dial-catalog-favorite-card` class, keys, the page fade-in, the mobile row
  snap and the fade-out. Draw only the card inside it, including its own
  accessible name, keyboard activation, focus ring and selected look;
- the strip sizes itself from its cards, so there is no height to set; the
  loading skeleton keeps the built-in rows;
- keep `renderFavoriteCard` stable (`useCallback`).

Without `renderFavoriteCard` the built-in favorite cards render and nothing
changes. `renderCard` does not affect the strip, and this slot does not affect
the Browse grid.

```tsx
import {
  Catalog,
  type CatalogFavoriteCardRenderProps,
} from '@epam/ai-dial-catalog';

const renderFavoriteCard = ({
  item,
  isStarred,
  onToggleFavorite,
  onClick,
}: CatalogFavoriteCardRenderProps) => (
  <MyFavoriteCard
    item={item}
    isStarred={isStarred}
    onToggleFavorite={onToggleFavorite}
    onClick={onClick}
  />
);

<Catalog
  items={items}
  favorites={favoriteItems}
  renderFavoriteCard={renderFavoriteCard}
/>;
```

#### Drawing the details header and the About footer

The details panel's header identity block and the About tab's footer are built
in. A host that needs a different design passes either of two slots:

- `renderDetailsIdentity` draws the identity block (icon, caption, name,
  version, Featured chip, limit-status badge and folder path) in place of the
  built-in one. It receives `{ item, statusBadge, footer }`: `statusBadge` is
  the panel's "Running low" / "Limit reached" node (absent without a limit
  status) and `footer` the folder-path node (absent outside a folder). Place
  them where the host's design wants them; the Featured chip is the host's to
  draw from `item.isFeatured`. The action row under the identity (primary
  action, Share, Manage, credentials) stays the panel's own and still starts at
  the 60px text inset of a 52px icon plus its gap;
- `renderAboutFooter` draws the footer under the description on the About tab
  in place of the topic tags. It receives `{ item }`. Return `null` to show
  nothing; the tab shows its empty state when the item has no description and
  the slot returns nothing. The slot is called only while About is the active
  tab.

Without a slot the built-in block renders and nothing changes.

```tsx
import {
  Catalog,
  type CatalogAboutFooterRenderProps,
  type CatalogDetailsIdentityRenderProps,
} from '@epam/ai-dial-catalog';

const renderDetailsIdentity = ({
  item,
  statusBadge,
  footer,
}: CatalogDetailsIdentityRenderProps) => (
  <MyIdentity item={item} statusBadge={statusBadge} footer={footer} />
);

const renderAboutFooter = ({ item }: CatalogAboutFooterRenderProps) => (
  <CapabilityTags item={item} />
);

<Catalog
  items={items}
  favorites={favoriteItems}
  renderDetailsIdentity={renderDetailsIdentity}
  renderAboutFooter={renderAboutFooter}
/>;
```

`DetailsPanel` accepts the same two props, so a host that mounts the panel
itself can pass them there.

#### Mobile browse settings

Below 768px (`useIsPhone` from `@epam/ai-dial-chat-shared`)
the Browse toolbar drops the view toggle, the sort button and the filter
dropdown. In their place, next to the search field, it shows one settings
button that opens a bottom sheet with View, Sorting and Filtering pages.
From 768px the title row holds the folder heading and the Folders button, and
the search row reads search, view toggle, sort button, filter. The sort and
filter buttons are icon-only: the sort (`SortMenuButton` from
`@epam/ai-dial-chat-shared`) is named by `sortLabel` whichever order is
applied, the filter by `titles.filterLabel` (default `'Filter by topic'`).

- View and sort apply as soon as they are picked, and close the sheet.
- Topics apply as soon as they are toggled, on the sheet's Filtering page as in
  the desktop dropdown. Both have a "Clear all" header button and no footer.
- The settings button shows a dot while a topic is applied.
- On every breakpoint, applied topics render as removable tags below the
  search, with a "Clear all" button from three tags.

Each sheet string is an optional entry of `titles.browseSettings`
(`BrowseSettingsSheetLabels`). `topics` and `clearAll` fall back to
`titles.filterTopicsLabel` and `titles.filterClearAllLabel`. The tag group and
the remove buttons are named by `titles.appliedTopicsLabel` (default
`'Applied topics'`) and `titles.formatRemoveTopicLabel` (default
``(topic) => `Remove ${topic}` ``).

```tsx
import type { BrowseSettingsSheetLabels } from '@epam/ai-dial-catalog';

const browseSettings: Partial<BrowseSettingsSheetLabels> = {
  title: 'Browse settings',
  formatFilterCount: (selected, total) => `${selected} of ${total}`,
};

<Catalog items={items} titles={{ browseSettings }} />;
```

#### Create button: plain or dropdown, icon

Without `createOptions` and `createSearch` the header Create button is a plain
button that calls `onCreateClick`, so a host that offers one entity type omits
the options and passes only `onCreateClick` and `titles.createLabel`. The plain
button shows a `+` icon before the label; dropdown and searchable buttons show
none. Set `createIcon` to put an icon before the label of any variant (for
example a `+` icon on a dropdown), or to `null` to remove the plain button's
icon; the floating mobile button always shows its own `+`.

#### Create menu sections

`createOptions` may contain `DropdownItemType.Divider` and
`DropdownItemType.PlainText` items to split the Create menu into sections, for
example a divider plus a section header. Search highlighting leaves them alone.
The anchored dropdown renders them with the kit's own styles from 768px. Below
768px, the bottom sheet renders the divider as `role="separator"` and the
header as a non-interactive caption, neither of them a `menuitem`. Restyle them
through `styles.colors.createMenu` (`CreateMenuColors`) and
`styles.typography.createMenuSectionHeaderClassName` (defaults to
`'dial-caption-text'`).

```tsx
import type { CreateMenuColors } from '@epam/ai-dial-catalog';

const createMenu: CreateMenuColors = {
  divider: 'var(--stroke-secondary)',
  sectionHeaderText: 'var(--text-primary)',
};

<Catalog items={items} styles={{ colors: { createMenu } }} />;
```

#### Custom empty state

By default, the Browse section renders a `PanelEmptyState` (the kit's
empty-state illustration, a title and a description) when the active tab shows
nothing. After a search or a topic filter it shows
`titles.noResultsTitle(query, activeTab)` with `titles.noResultsDescription`;
with neither applied it shows `titles.emptyTitle` with `titles.emptyDescription`.
Each of those two is either a string or a `(activeTab) => string` callback, so
a host can name the tab's entity ("No models yet"). While the Personal folder (at any depth) is selected with no search query and no
topic filter, it instead renders a personal empty state: the heading from
`titles.myAppsEmptyTitle(activeTab)`, the `titles.myAppsEmptyDescription` line
and — unless the catalog is read-only or `hideCreateButton` is set — the same
Create button as the page header, in its secondary variant. Pass
`createMenuByTab` to narrow that button to the active tab's type: a single
option runs directly, several open a menu, and a tab with no entry (e.g. models,
which are never personal) keeps the default empty state instead:

```tsx
<Catalog
  items={catalogItems}
  favorites={favoriteItems}
  titles={{
    myAppsEmptyTitle: (activeTab) => `No personal ${activeTab}s yet`,
    myAppsEmptyDescription: "Create your first one, it'll show up right here.",
  }}
/>
```

Pass `renderEmptyState` to replace either default with any node — e.g. a
richer illustration, description, and a scoped "Create" call to action:

```tsx
import { Catalog, type CatalogEmptyStateContext } from '@epam/ai-dial-catalog';

<Catalog
  items={catalogItems}
  favorites={favoriteItems}
  renderEmptyState={({
    query,
    activeTab,
    hasTopicFilters,
    folderSelection,
  }: CatalogEmptyStateContext) =>
    query ? (
      <NoResultsIllustration query={query} />
    ) : (
      <EmptyCollectionIllustration
        activeTab={activeTab}
        folderRoot={folderSelection.root}
        hasTopicFilters={hasTopicFilters}
      />
    )
  }
/>;
```

`renderEmptyState` is called only once the result set that would otherwise be
handed to the active view (Grid or List) is actually empty — never while
`isLoading` is `true`, and never while there are items to show — and it
replaces both views' default empty state in the one content area they share,
so only one instance of the returned node is ever mounted regardless of the
current view mode. The context reflects `Catalog`'s live, resolved state,
whether each field is managed internally or via the corresponding controlled
prop (`activeTab`, `filterTopics`, `folderSelection`). Returning `null` or
`undefined` — or omitting the prop entirely — keeps the default empty state,
including `titles.noResultsTitle`. Like `titles.noResultsTitle`, the callback
runs on every render while the result set stays empty (e.g. on every
keystroke of a query that keeps matching nothing), so keep it cheap.

This prop only exists on `Catalog` — `CardGrid` and `ListView` keep their own
built-in default empty state and gain no new prop, so a host composing its
own layout from those exported components directly does not get the custom
empty state for free.

#### Scroll to top

Once the user has scrolled the catalog down by at least one screen — the page
plus, in list view, the table's own rows — a floating `FabButton` appears in the
bottom inline-end corner (above the floating Create button below 768px).
Activating it scrolls the page and the list rows back to the top and moves focus
to the search field. The scroll is instant under
`prefers-reduced-motion: reduce`. Pass a translated accessible name through
`titles.scrollToTopLabel` (default `'Scroll to top'`):

```tsx
<Catalog
  items={catalogItems}
  favorites={favoriteItems}
  titles={{ scrollToTopLabel: t('catalog.scrollToTop') }}
/>
```

A host that composes `Toolbar` itself can reach its search `<input>` the same
way `Catalog` does, through `searchInputRef`:

```tsx
import { Toolbar } from '@epam/ai-dial-catalog';

const searchInputRef = useRef<HTMLInputElement>(null);

<Toolbar
  viewMode={viewMode}
  onViewModeChange={setViewMode}
  query={query}
  onQueryChange={setQuery}
  searchInputRef={searchInputRef}
/>;
```

#### Loading

While `isLoading` is set, `Catalog` keeps its heading, toolbar and tabs and reserves the results slot with an invisible card-grid skeleton. `useSkeletonTiming` applies the kit's delay and minimum display duration, then crossfades into the results: the leaving skeleton fades out over them while they fade in, inside one results slot. Fast responses never flash a skeleton. On the first load, while the results placeholder is up, the toolbar and tabs show no counts, even for a partial response, and an invisible tab row holds the tab-row height while fewer than two tabs are known. Pass `isTabRowHeld={false}` (default `true`) when the host shows a single entity type: its catalog never builds a tab row, so none is held. `isFavoritesLoading` independently applies the same timing to the Favorites strip; its heading is hidden together with the placeholders during the delay, and the skeleton crossfades into the strip when there are favorites. Each skeleton is one shimmering region, not one per card. Empty states are deferred until the results are shown.

An always-mounted `LiveRegion` announces `titles.loadingLabel` (default `'Loading catalog'`) only once a skeleton is visible, and only once when results and favorites load together. Browse placeholders use the loaded grid's container-width column calculation and the same width cap, including the full-width layout's 372 px minimum card width.

`isSkeletonDelayed` (default `true`) makes both skeletons wait for the kit's show delay. Pass `false` only for a catalog inside an already-open dialog whose `Suspense` fallback, [`CatalogSelectorSkeleton`](#catalogselectorskeleton), was actually drawn before the catalog mounted: the catalog then draws its skeletons at once, carrying on the fallback's, instead of leaving the slots blank for the delay and drawing them a second time. When the chunk was already loaded and no fallback was drawn, keep the delay, or a fast load flashes the skeleton. A drawn skeleton still keeps its minimum display duration.

The Favorites handoff does not replay the section's zero-height entrance or
fade its heading. `Catalog` disables that mount animation only when the strip
takes over from the skeleton, keeping the strip's existing card, pagination and
exit animations; a strip that appears when the user stars a first favorite
still animates in.

Fetched details-tab bodies use the same kit timing. About stays readable,
and Content that was already available before the details refresh is not
masked. `Catalog` sets `isDetailsLoading` only for a fetch with nothing fetched
yet, so the re-fetches after a login or logout keep the shown tabs readable.
A visible body skeleton completes its minimum duration before new
content or empty states appear, then crossfades into them. A structured tab
waits behind label and value bars, the Content tab behind text lines. Loading
is announced, through `texts.detailsLoadingAriaLabel` (default
`'Loading details'`), only while that body skeleton is visible; switching to
another item resets its timing.

### CardGrid

Virtualized grid view of catalog cards. Switching views preserves the hidden
grid's measured layout and mounted cards. Hidden views ignore scroll/resize
measurements until they become visible; unchanged visible rows are reused.
With `isLoading`, `CardGrid` keeps the container mounted and measured, applies
the kit's skeleton timing, and announces `titles.loadingLabel` (default
`'Loading…'`) through an always-mounted live region. Loaded cards and empty
states stay hidden until the minimum placeholder duration ends. The region is
mounted only while `isLoading` is passed (`false` included), so pass
`isLoading={false}` from the first render when the grid should announce later
loads, and leave it unset when your host announces loading itself, as `Catalog`
does.

```tsx
import { CardGrid } from '@epam/ai-dial-catalog';

<CardGrid
  items={filteredItems}
  query={searchQuery}
  onItemClick={handleItemClick}
  onToggleFavorite={handleToggleFavorite}
  selectedItemId={selectedItemId}
/>;
```

Pass `query` so each card highlights the matched text — the grid forwards it to
`Card`, which renders the match through the shared `Highlight` component.

Set `isFullWidth` when the grid is rendered in the full-width layout: columns
are then as many 372 px cards as fit in the measured container, and the
first-paint guess assumes the 1600 px column.

### CardGridSkeleton

The card-shaped placeholder `Catalog` and `CardGrid` draw while the results
load: rows of `CardShell` cards under one `SkeletonShimmer`, with as many
columns as the loaded grid would measure. Export it for a loading state the
catalog cannot draw itself, so the chunk wait and the data wait read as one
skeleton; for the `Suspense` fallback of a dialog that lazy-loads a
selector-mode catalog, use `CatalogSelectorSkeleton`, which also holds the
toolbar and tab rows above it. The caller owns the timing and the padding through `className`, and
passes `loadingLabel` only while the skeleton is visible; omit it when the
host already announces loading.

```tsx
import { CardGridSkeleton } from '@epam/ai-dial-catalog';
import { useSkeletonTiming } from '@epam/ai-dial-ui-kit';

const { showSkeleton, placeholderClassName } = useSkeletonTiming(true, {
  delay: 0,
});

<CardGridSkeleton
  loadingLabel={showSkeleton ? 'Loading catalog' : undefined}
  className={`px-4 py-6 ${placeholderClassName}`}
/>;
```

`columnCount` skips the measurement when the caller already knows the columns;
`isFullWidth` and `cardHeight` match the grid it stands in for.

### CatalogSelectorSkeleton

The loading layout of a selector-mode `Catalog` (`hidePageTitle` and
`hideCreateButton`, as in a model or prompt picker) for the `Suspense` fallback
of a dialog that lazy-loads the catalog. It stacks the rows the catalog draws
while it loads, from the same layout classes: the Favorites skeleton when
`isFavoritesLoading` is set, the toolbar row and the tab row held at their
height (invisible, inert and hidden from assistive technology, because their
controls work only once the catalog is there), then `CardGridSkeleton` with the
results padding and width cap. When the catalog takes over with
`isSkeletonDelayed={false}`, nothing moves and the skeleton is not drawn twice.

The caller owns the timing: pass `useSkeletonTiming`'s `placeholderClassName`
and `showSkeleton` (as `isLoadingAnnounced`). The results region announces
`labels.loadingLabel` (default `'Loading catalog'`) only while
`isLoadingAnnounced` is `true`; `labels.favoritesTitle` (default
`'Your favorites'`) heads the Favorites skeleton. `isFullWidth`,
`cardHeight` and `isTabRowHeld` (default `true`; pass `false` for a
single-type picker) match the catalog it stands in for.

```tsx
import { CatalogSelectorSkeleton } from '@epam/ai-dial-catalog';
import { useSkeletonTiming } from '@epam/ai-dial-ui-kit';

const { showSkeleton, placeholderClassName } = useSkeletonTiming(true, {
  delay: 0,
});

<CatalogSelectorSkeleton
  labels={{ loadingLabel: 'Loading catalog', favoritesTitle: 'Your favorites' }}
  isLoadingAnnounced={showSkeleton}
  placeholderClassName={placeholderClassName}
  isFavoritesLoading={hasFavorites}
/>;
```

### Card

Single catalog item card, exported for hosts composing their own grid or list.

```tsx
import { Card } from '@epam/ai-dial-catalog';

<Card
  item={item}
  query={searchQuery}
  onClick={handleItemClick}
  onToggle={handleToggleFavorite}
  initialIsStarred={isFavorited}
/>;
```

The card's `description` is rendered as sanitized Markdown using the same rendering pipeline as the About tab's details view (sanitization via `rehypeSanitize`). Markdown syntax (e.g. `**bold**`, lists, links), HTML-like snippets, and plain text all render correctly. Inline images are suppressed to keep the description within the card's 2-line description clamp; they appear normally in the About tab. Links render as real `<a>` elements and activate independently without triggering the card's own `onClick` handler; clicks on other description content still open the card details. An item with no folder path shows `noFolderLabel` (default `'No folder'`) in the footer instead of an empty row; a read-only card drops that footer instead.

The "Featured" chip's colors follow the item's entity type by default. Override
it for every entity type with `styles.colors.featuredChipStyle` (merged over
the chip's own style, e.g. `{ backgroundColor, color, border }`); `Catalog`
forwards its own `styles.colors.featuredChipStyle` to both the browse-grid card
and the details-panel header.

### ListView

Table view rendered by the ui-kit 2.0 `Grid` (`@epam/ai-dial-ui-kit/grid`) with
column sorting and row selection. `type` and `items` are required.

```tsx
import { ListView } from '@epam/ai-dial-catalog';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';

<ListView
  type={CatalogEntityType.Model}
  items={filteredItems}
  query={searchQuery}
  onItemClick={handleItemClick}
  onToggleFavorite={handleToggleFavorite}
/>;
```

The grid gets every item and virtualises the rows itself, so `ListView` fills
the height of its parent and scrolls its rows inside that box, with the column
header staying in view. Give the parent a definite height (a flex child with
`min-h-0` works). Rows are a fixed 60 px.

The table frame, header and row dividers come from the `Grid` theme: the list
renders the kit's `GridAppearance.Chat`, a borderless 12px card with the MD
shadow and inset row dividers. Outside multi-select, the selected row keeps its
regular background and is framed with a 1.5px border, the same outline-only
look as a selected card. `styles.colors` (`ListViewColors`) covers cell content
and that frame: `starFilled`, `folderIcon`, `nameText`, `versionText` and
`selectedRowBorder` (default `--stroke-accent`). With no items, the grid
shows its own empty state from `emptyStateTitle` (default `'No results'`) and
`emptyStateDescription`. The message is announced only with `isEmptyStateLive`
(default `false`); `Catalog` sets it when a search or topic filter left the tab
empty.

Name, Folder and Tags share the spare width (Name takes twice the share of the
other two), so widening the table widens the columns that carry variable-length
values rather than only the name.

The Favorite header is end-aligned with the star button below it; the star
renderer fills the cell width.

The Folder cell shows the deepest folder and keeps the full path in a tooltip
and in the accessible name — a breadcrumb of the whole path collapses into
unreadable per-segment stubs at this width. `styles.typography.folderClassName`
styles that tooltip path, `folderLastSegmentClassName` the folder on screen, and
`styles.colors.folderIcon` the leading folder icon.

#### Scrolling the rows from outside

The rows scroll inside the list's own box, so a caller that needs to reset or
track them uses the `ref` handle (`ListViewHandle`) and `onRowsScroll`, which
reports the rows' vertical offset in pixels:

```tsx
import { ListView, type ListViewHandle } from '@epam/ai-dial-catalog';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';

const listRef = useRef<ListViewHandle>(null);

<ListView
  ref={listRef}
  type={CatalogEntityType.Skill}
  items={skills}
  onRowsScroll={(top) => setRowsTop(top)}
/>;

// Later, e.g. from a "Scroll to top" button:
listRef.current?.scrollToTop();
```

#### Multiple selection

`selectionMode={CatalogSelectionMode.Multiple}` turns on the `Grid`'s own leading
checkbox column, with a select-all checkbox in its header. The selection is controlled: pass the
selected ids and update them from `onSelectionChange`.

```tsx
import { CatalogSelectionMode, ListView } from '@epam/ai-dial-catalog';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';

const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

<ListView
  type={CatalogEntityType.Skill}
  items={filteredItems}
  selectionMode={CatalogSelectionMode.Multiple}
  selectedItemIds={selectedIds}
  onSelectionChange={setSelectedIds}
  selectRowAriaLabel={(item) => t('catalog.selectItem', { name: item.name })}
  selectAllAriaLabel={t('catalog.selectAll')}
/>;
```

- A row toggles from its checkbox, a click on any other cell except the
  Favorite star, or Space on one of its focused cells. `onItemClick` still
  fires on a row click.
- `onSelectionChange` receives a new `Set` with newly selected ids appended, so
  its iteration order is the order the user selected items in.
- Select-all covers every entry of `items` and keeps selected ids that are not
  in `items` (e.g. filtered out by the host). Its checkbox is mixed while only some listed items are selected.
- `selectedItemId`'s single-row highlight is not drawn in this mode.
- The label props default to `Select <item name>` and `'Select all'`.

In the default single mode, `selectedItemId` marks its row through the grid's
row selection and a check mark in the Name cell. The arrow keys move between
cells, and Enter or Space on a focused cell calls `onItemClick` with that row,
as a click does. A control inside the cell (the
Favorite star) keeps its own keys.

### CatalogPickerModal

The shell of a picker dialog over catalog items (Add toolset, Change model):
the header with the folder trail and Folders control, sort, search, the topic
filter and its applied-topic tags, and the loading, failure and empty states. The list is a `ListView` of the searched, filtered and sorted
items, given `listProps` (everything but `items` and `query`; `ariaLabel`
defaults to `labels.catalog`). It fills the body below the search and filters
and scrolls its own rows, with its column header fixed at the top. Mount it
only while open, so search, filter and sort
start fresh each time.

```tsx
import { CatalogLoadStatus, CatalogPickerModal } from '@epam/ai-dial-catalog';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';

<CatalogPickerModal
  items={items}
  labels={{ title: t('Change model'), catalog: t('Models catalog') }}
  status={isLoading ? CatalogLoadStatus.Loading : CatalogLoadStatus.Ready}
  isConfirmDisabled={selectedId == null}
  onConfirm={handleConfirm}
  onClose={handleClose}
  listProps={{
    type: CatalogEntityType.Model,
    selectedItemId: selectedId,
    onItemClick: (item) => setSelectedId(item.id),
  }}
/>;
```

A list of the host's own goes in `renderList` instead of `listProps`: it
receives the searched, filtered and sorted items and the search query.

- `status={CatalogLoadStatus.Error}` shows `labels.failedToLoad` and `error`,
  with a Retry button only when `onRetry` is given.
- `footerStart` puts the choice's own options (a model's effort, say) at the
  footer's start, before Cancel and Add.
- Every other string in `labels` has an English default. The library does no
  i18n.
- The dialog fills the screen below 768px, the kit `Popup`'s own breakpoint,
  and is a centred dialog from there up. The footer rule drawn with
  `footerStart` takes its color from `colors.footerBorder`
  (`CatalogPickerModalColors`), falling back to `--stroke-tertiary`.
- `headingClassName` sets the type of the heading above the list, defaulting to
  `'dial-body-semi-text'`, and `countClassName` the type of the item count
  beside it, defaulting to `'dial-tiny-text'`.
- The topic filter applies on toggle; `labels.topics`, `labels.filter`,
  `labels.clearAll`, `labels.appliedTopics` and `labels.formatRemoveTopic` name
  it and its tags. The folder selection is local, starts at All entities and is
  listed from `folderRoots` (default `DEFAULT_CATALOG_FOLDER_ROOTS`); while a
  folder is picked the heading is a trail headed by `labels.catalog`.
  `labels.folders` overrides the folder texts.
- Once the default list's rows are scrolled down by the list's own height, a
  floating "Scroll to top" button appears at the list's bottom inline-end
  corner. It returns the rows to the first row and focuses search. It is named
  by `labels.scrollToTop` (default `'Scroll to top'`). A `ref` or
  `onRowsScroll` passed in `listProps` still receives the handle and every row
  offset. A list from `renderList` gets no button.

### AddOnCatalogModal

A picker over `CatalogPickerModal` for several items at once (Add skill, Add toolset, Add agent): the
same header, search, topic filter, Folders control and states, and forwards `folderRoots`, with a `ListView` in `CatalogSelectionMode.Multiple`. It
opens with the ids in `attachedIds` checked; Add calls `onConfirm` with the new full id list, Cancel
calls only `onClose`. Mount it only while open.

```tsx
import { AddOnCatalogModal, CatalogLoadStatus } from '@epam/ai-dial-catalog';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';

<AddOnCatalogModal
  type={CatalogEntityType.Toolset}
  items={toolsetItems}
  attachedIds={attachedIds}
  labels={{
    title: t('Add toolset'),
    catalog: t('Toolsets catalog'),
    selectAll: t('Select all toolsets'),
    selectRow: (name) => t('Select {{name}}', { name }),
  }}
  status={CatalogLoadStatus.Ready}
  listProps={{ columnVisibility: { favorite: () => false } }}
  onConfirm={(ids) => saveToolsets(ids)}
  onClose={close}
/>;
```

- The committed list follows `applyCatalogSelection`: attached ids that stay checked keep their order,
  newly checked ones follow in the order they were checked, unchecked ones are dropped, and attached ids
  that are not among `items` stay where they are — so two pickers can edit one shared list.
- `renderFooterStart(checkedIds)` puts a note built from the checked set before Cancel and Add.
- `listProps` passes further `ListView` props (`columnVisibility`, `isFavoriteVisible`,
  `credentialsBadgeLoggedOutLabel`, …); the selection props are the picker's own.
- `labels.selectAll` and `labels.selectRow` default to `'Select all'` and `Select <name>`.
- `headingClassName` and `countClassName` are forwarded to `CatalogPickerModal` (defaults `'dial-body-semi-text'` and `'dial-tiny-text'`).
- The list gets `CatalogPickerModal`'s "Scroll to top" button, named by `labels.scrollToTop`.

### AddOnListItem

One attached add-on in a host's list, drawn the way the list view's Name cell draws it, so the row and
the picker read alike. The whole row is the button that opens the item, named by its name and version and
described by `description`; a trash beside it shows on hover or focus and stays in the tab order.

```tsx
import { AddOnListItem } from '@epam/ai-dial-catalog';

<ul>
  <li>
    <AddOnListItem
      name={toolset.name}
      version={toolset.version}
      iconUrl={toolset.iconUrl}
      description={t('Logged out toolset.')}
      credentials={toolset.credentials}
      labels={{ remove: t('Remove {{name}}', { name: toolset.name }) }}
      onOpen={() => openDetails(toolset.id)}
      onRemove={() => remove(toolset.id)}
    />
  </li>
</ul>;
```

- `fileType` draws a `FileIcon` instead of the avatar; `path` replaces the name with a plain-text
  `Breadcrumbs` trail named `labels.location` (default `'Location'`), the button then covering the row.
- `credentials` draws the `CredentialsBadge` over the icon while signed out.
- `trailing` adds content after the text (status badges, say).
- `titleClassName`, `versionClassName` and `descriptionClassName` default to
  `'dial-small-semi-text'`, `'dial-tiny-text'` and `'dial-tiny-text'`.
- `colors` (`AddOnListItemColors`) overrides `rowHoverBackground`, `focusOutline`, `title`, `version` and
  `description`, falling back to `--bg-control-accent-alpha`, `--stroke-accent-focus`, `--text-primary` and
  `--text-secondary`.

### useListRemoveFocus

Returns a ref for a list's container. When the list's `count` drops and focus has fallen to the body —
the removed row took its buttons with it — it focuses the list's first button, or the container's first
button once the list is empty. It reacts to the count, so a removal after a confirm or a save is covered too.

```tsx
import { AddOnListItem, useListRemoveFocus } from '@epam/ai-dial-catalog';

const ref = useListRemoveFocus<HTMLElement>(items.length);

<section ref={ref}>
  <NeutralButton label={t('Add')} onClick={openPicker} />
  <ul>{items.map(renderItem)}</ul>
</section>;
```

### Favorites

Renders the user's favorited items in a dedicated, paginated section. On
desktop it is a grid of up to two rows per page, with as many columns of at
least 360 px as fit in the section's own width — the exported
`useFavColumns(containerRef?)` hook computes that count; with no container it
keeps the window breakpoints (≥1024 px → 4, ≥640 px → 2, else 1); below the desktop breakpoint
every favorite sits in a single row the user swipes through, and the pager
steps that row one card at a time. Pass `isPaginationHidden` to drop the pager:
the desktop grid then shows every favorite at once and the mobile row is only
swiped. `Catalog` forwards its own `isFavoritesPaginationHidden` prop here.

`isEnterAnimationEnabled` defaults to `true` and is sampled on mount. Set it to
`false` when the section replaces a loading placeholder: the wrapper keeps its
natural height and the heading does not play an entrance fade. `Catalog` passes
`false` so its reserved Favorites slot does not collapse on reveal. Exit and
card-reordering animations are unaffected.

```tsx
import { Favorites } from '@epam/ai-dial-catalog';

<Favorites
  items={favoriteItems}
  totalCount={totalFavoritesCount}
  onItemClick={handleItemClick}
  onToggleFavorite={handleToggleFavorite}
/>;
```

### FavoriteCard

A single favorite tile, exported for hosts composing their own favorites layout.
It shows the entity type, the name on one line and the version on one line
below it, with the star at the end of the version row. It does not render
`item.lastUsed`.

### AppIdentity

The logo + name block shared by `Card` and `FavoriteCard`. The name always takes
the full row; the version, `lastUsed` and `lastUsedTrailing` share the meta row
below it, the version on one line and truncated with a tooltip. The name wraps
onto at most two lines; `isNameOneLine` (default `false`) keeps it on one, as
`FavoriteCard` does. Either way the full name shows in a tooltip once it is
clipped, and `size` sets only the logo size. `type` is optional: without it no type label is drawn, which is
how the Browse `Card` renders (the Featured chip still follows the active tab).

A clickable `FavoriteCard` (and the browse-grid `Card`) stays an unroled
`<article>`: the pointer clicks the card itself, and keyboard and
screen-reader users reach it through a visually hidden native `<button>`
named after the item, placed before the star. Its focus draws a ring around
the card — `focusOutlineColor` on `FavoriteCard`, `styles.colors.focusOutline`
on `Card` (vars `--fc-focus-outline` / `--cg-focus-outline`, default
`--stroke-focus`).

### Filter / AppliedTopicTags / TopicTag

`Filter` is the icon-only topic filter: a `GhostIconButton` named by
`triggerLabel` (default `'Filter by topic'`) with a dot while a topic is
applied, opening a dropdown whose rows apply on toggle, with a "Clear all"
(`clearAllLabel`) header button. `AppliedTopicTags` renders the applied topics
as closable tags, with "Clear all" from three tags, and moves focus to the next
tag, the previous one or `fallbackFocusRef` on removal. `FilterColors` has
`buttonFunnel`, `activeDot`, `overlayBackground`, `overlayBorder`,
`overlayShadow`, `rowLabel` and `sectionLabel`.

```tsx
import { AppliedTopicTags, Filter, TopicTag } from '@epam/ai-dial-catalog';

const triggerRef = useRef<HTMLButtonElement>(null);

<Filter
  checked={topics}
  onChange={setTopics}
  values={topicOptions}
  triggerRef={triggerRef}
/>
<AppliedTopicTags
  topics={topics}
  onChange={setTopics}
  fallbackFocusRef={triggerRef}
/>
<TopicTag label="Vision" />
```

### CatalogFolderTree / FoldersButton

`CatalogFolderTree` is the accessible folder tree (`role="tree"`, one roving
tab stop, arrow keys follow the reading direction) with "All entities" as its
first row. `FoldersButton` opens it in a popover from 768px and in a bottom
sheet below it. Colors: `FolderTreeColors` (`rowHoverBackground`,
`rowSelectedBackground`) and `FoldersButtonColors` (`label`,
`overlayBackground`, `overlayBorder`, `overlayShadow`). `rowClassName`
defaults to `'dial-small-text'` and the button's `labelClassName` to
`'dial-small-semi-text'`.

```tsx
import {
  buildCatalogFolderTree,
  DEFAULT_CATALOG_FOLDER_ROOTS,
  FoldersButton,
} from '@epam/ai-dial-catalog';

const tree = useMemo(
  () => buildCatalogFolderTree(items, DEFAULT_CATALOG_FOLDER_ROOTS),
  [items],
);

<FoldersButton tree={tree} selection={folder} onChange={setFolder} />;
```

For the entity-type badge itself, use `EntityTypeLabel` from
`@epam/ai-dial-chat-shared` — that is where the type enum and its color map live.

```tsx
import { EntityTypeLabel, CatalogEntityType } from '@epam/ai-dial-chat-shared';

<EntityTypeLabel type={CatalogEntityType.Model} />;
```

### Item identity card

The tinted card that anchors a confirmation to the item it is about is
`ConfirmationIdentityCard` from `@epam/ai-dial-chat-shared` — the catalog does
not re-export it. It accepts any `EntityHeaderItem`, of which `CatalogItem` is
one, and defaults to the `Info` surface; pass `Danger` for destructive
messaging.

```tsx
import { ConfirmationIdentityCard } from '@epam/ai-dial-chat-shared';
import { ConfirmationPopupVariant } from '@epam/ai-dial-ui-kit';

<ConfirmationIdentityCard item={item} />
<ConfirmationIdentityCard item={item} variant={ConfirmationPopupVariant.Danger} />
```

### DetailsPanel

The right-anchored details panel `Catalog` opens internally, exported for
hosts composing it into other surfaces (e.g. a chat route's skill details side
panel). Only `item`, `isOpen`, and `onClose` are required; every action is
opt-in and hidden when its prop is absent, and mounting it never mounts the
catalog page chrome — the host owns the item, the details fetch, and the
action handlers. Skills open on the content-first tab; prompts and deployments
open on their usual first tab.

```tsx
import { DetailsPanel } from '@epam/ai-dial-catalog';
import type { CatalogItem } from '@epam/ai-dial-catalog';

<DetailsPanel
  item={item}
  isOpen={isDetailsOpen}
  onClose={closeDetails}
  isStarred={item.isUserFavorite}
  onToggleFavorite={(id, isStarred) => toggleFavorite(id, isStarred)}
  onUseInChat={(item: CatalogItem) => attachToChat(item)}
  texts={{ primaryActionLabel: 'Use in chat' }}
/>;
```

See `DetailsPanelProps` (and its `texts` / `styles` overrides) in the Types
section below; a skills-scoped wrapper lives in `@epam/ai-dial-skills`.

The panel's inline padding — header, tabs, tab content, the credentials block,
the credentials management view and an `ApplicationCredentials` section drawn
through `renderCredentials` (its skeleton included) — reads `--cat-details-padding-inline`
(default `1.5rem`). Set it on the panel's public class to change every edge at
once:

```css
.dial-catalog-details-panel {
  --cat-details-padding-inline: 1rem;
}
```

#### The Manage menu, and the last action standing

Secondary actions collect behind the header's `...` trigger: Share where
`isSharePrimary` returns `false`, then Edit, Download, Publish/Unpublish,
Repair, "Revoke access", "Remove from My List", and Delete. Delete comes last by
design — the destructive entry closes the menu rather than sitting between
two recoverable ones. When filtering leaves exactly one of
them, it renders as a button in the action row instead and the trigger goes
away — a menu of one costs a click for nothing and leaves the header looking
empty until it is opened. A destructive action keeps its danger styling on
the way across.

Two entries resolve lazily off that trigger, so an item that could produce
either keeps its menu whatever the lookup eventually says: `Unpublish` (an
item with `onOpenUnpublish` that `isUnpublishVisible` does not reject) and
"Revoke access" (an owned item with both `onRevokeShare` and
`onFetchRecipientsCount`). Gating on the pending state instead would let the
hover that starts a lookup turn the button back into the trigger under the
pointer that was reaching for it. The menu likewise stays put while it is
open.

`Unpublish` is released from that hold for an item `isUnpublishVisible`
returns `true` for: `DetailsPanel` requests that item's publish history as
soon as it shows it, and once the history has resolved the lone `Unpublish`
of a published copy renders as a button like any other last action. An item
the rule is absent for keeps the hold.

### LimitsTab

The usage-limits list `DetailsPanel` renders on its `Limits` tab, exported so
a host can render the same rows on another surface — the conversation input's
usage popover in AI DIAL Chat is one. It takes a `CatalogItemLimits` value and
renders `null` when `limits` is absent or every group has no rows.

It is presentation-only: it parses and formats nothing, and it never sees a
locale, a timezone, a raw timestamp, or a backend DTO. Every visible string on
a row — the used/total figures, the value label, the spent caption, the reset
line, and the `aria-valuetext` of each progress bar — is preformatted by the
host. Capped rows get a progress bar whose fill turns warning at 75% of the
limit and danger at 100%; a row with `isUnlimited` gets its `noteLabel`
instead.

```tsx
import { LimitsTab } from '@epam/ai-dial-catalog';

<LimitsTab
  limits={{
    groups: [
      {
        label: 'Token limits',
        rows: [
          {
            label: 'Today',
            used: 2500,
            total: 10000,
            usedLabel: '2.5K',
            totalLabel: '10K',
            valueLabel: '2.5K / 10K',
            captionLabel: '$1.20 spent',
            ariaLabel: 'Today: 2,500 of 10,000 used',
            resetLabel: 'Resets Sep 16, 2026, 2:00 AM GMT+2',
            resetIsoValue: '2026-09-16T00:00:00Z',
            resetAriaLabel:
              'Usage resets Sep 16, 2026, 2:00 AM Central European Summer Time',
          },
        ],
      },
    ],
  }}
  footerNote="View full usage limits"
/>;
```

`resetLabel`, `resetIsoValue`, and `resetAriaLabel` are optional and behave as
one trio: supply all three or none. When present the row renders a
`<time dateTime={resetIsoValue}>` line under its label, hidden from the
accessibility tree in favour of a visually-hidden sibling carrying
`resetAriaLabel` — `<time>` has no implicit ARIA role, so `aria-label` on it is
not reliably supported. Omit `resetAriaLabel` and the visible line stays its
own accessible name. A row with none of the three renders exactly as it did
before reset lines existed.

`layout` (`LimitRowLayout`) picks the row arrangement and defaults to
`LimitRowLayout.Inline`, which is what the catalog details panel renders: the
label column sits beside a fixed-width column holding the used/total pair above
a narrow progress bar. `LimitRowLayout.Stacked` puts the label and the value on
one line, with a full-width progress bar and the reset caption beneath it, and
colors the value with `valueDanger` once the row has reached its limit — the
arrangement the AI DIAL Chat conversation-input popover uses in its narrow
panel.

```tsx
import { LimitRowLayout, LimitsTab } from '@epam/ai-dial-catalog';

<LimitsTab limits={limits} layout={LimitRowLayout.Stacked} />;
```

Typography and colors are overridable: `labelClassName`, `captionClassName`,
`valueClassName`, `noteValueClassName`, `noteClassName`, `sectionClassName`,
and `footerClassName` each default to a `dial-*-text` scale class, and
`colors` (`LimitsTabColors`) maps to the CSS custom properties the stylesheet
reads. See `LimitsTabProps` in the Types section.

### Embedding the other details tabs

`AboutTab`, `OverviewTab`, `PricingTab` and `ToolsTab` are the components
`DetailsPanel` renders on its About, Overview, Pricing and Tools tabs. Together
with `ContentTab` and `LimitsTab` they let a host show a catalog item's details
inside its own surface (a popup, a side sheet) without the panel. They are
presentation-only: they render the `CatalogItem` fields and `details` they are
given, and every visible string comes from their props, with English defaults
where one exists. `OverviewTab` also takes an optional
`sectionContainerClassName` for the wrapper around each section's table
(default `'px-6'`), so a host surface with its own padding can pass `''`.

`getCatalogDetailsTabs` (also on `@epam/ai-dial-catalog/mapping`) returns the
tabs the panel would show for an item, in order: About unless the item is
content-first, Content, then Overview, Pricing, Limits and Tools when their data
is present, and Connect last when the item has a connectable endpoint. Pass
`{ isConnectHidden: true }` to leave Connect out.

```tsx
import {
  AboutTab,
  CatalogDetailsTab,
  OverviewTab,
  ToolsTab,
  type CatalogItem,
} from '@epam/ai-dial-catalog';
import { getCatalogDetailsTabs } from '@epam/ai-dial-catalog/mapping';

const renderPanel = (item: CatalogItem, tab: CatalogDetailsTab) => {
  switch (tab) {
    case CatalogDetailsTab.About:
      return <AboutTab content={item.description} topics={item.topics} />;
    case CatalogDetailsTab.Overview:
      return (
        <OverviewTab
          sections={item.details?.overview?.sections}
          sectionClassName="dial-caption-text"
          labelClassName="dial-small-text"
          valueClassName="dial-small-text"
          valueTrueClassName="dial-small-semi-text"
          yesLabel="Yes"
          noLabel="No"
        />
      );
    case CatalogDetailsTab.Tools:
      return (
        <ToolsTab tools={item.details?.tools} labels={{ inputName: 'Name' }} />
      );
    default:
      return null;
  }
};

const tabs = getCatalogDetailsTabs(item, { isConnectHidden: true });
```

`ToolsTab` opens with a search field that narrows the list by tool name or
description (case-insensitive), and a count of the tools shown. Its `labels`
(`ToolsLabels`) sets the grid column headings (`inputName`, `inputType`,
`inputRequired`, `annotationKey` and `annotationValue`), defaulting to
`'Name'`, `'Type'`, `'Required'`, `'Key'` and `'Value'`, plus
`searchPlaceholder` (`'Search...'`), `searchClearLabel` (`'Clear search'`),
`toolCount` (``(count) => `${count} tools` ``) and `noResults`
(`'No results found'`). In `DetailsPanel` the same strings come from
`ItemDetailsTexts`' `toolsSearchPlaceholder`, `toolsSearchClearLabel`,
`toolsCountLabel` and `toolsNoResultsLabel`.

`PricingTab` takes `pricing` plus the optional `pricesSectionLabel` and
`limitsSectionLabel`.

### Embedding the header, Connect tab and credentials

The rest of the details view is public for the same hosts:

- `DetailsHeader` is the panel's identity block and action row (`DetailsHeaderProps`). Every action is opt-in and hidden when its prop is absent; with `onLogin` / `onLogout` it renders the toolset credentials action exactly as the panel does, including the API-key popover, which acts on the level `getDirectCredentialsLevel` resolves.
- `ApiTab` is the Connect tab (`ApiTabProps`), rendering `details.api`.
- `CredentialsBanner` is the note under the header about which credentials are active. `getCredentialsBannerState` (also on `@epam/ai-dial-catalog/mapping`) returns its `CredentialsBannerState`, or `undefined` when no banner applies.
- `CredentialsApiKeyOverlay` is the API-key popover on its own (pass `level` from `getDirectCredentialsLevel`), and `CredentialsManagementPanel` the admin view of personal and organization credentials.

`details.api.endpoints` is an arbitrary list of resolved `EndpointOption` values, not a two-API limit. A host can supply Chat Completions, Responses and Anthropic Messages together, or a single Messages endpoint. Multiple entries render a selector, keyed by position, so entries that share a URL (GET and POST on one path) stay separately selectable; a single entry renders a plain title. Each entry carries its own URL, display label and optional snippets, which remain copy-only and use the existing accessible copy feedback. A nonempty endpoint list keeps Connect visible. The host owns support metadata, endpoint construction and translated option labels; the catalog never infers APIs from a model ID or provider.

`texts.entityTypeLabels` (shared with `DetailsPanel`) sets the visible type in the
header per entity type, e.g. translated names; a type without an entry keeps the raw
value (`TOOLSET`, …).

The host owns the confirmation steps: `DetailsHeader` calls `onRequestLogout` and `CredentialsManagementPanel` calls `onRequestLogout` / `onRequestDeleteApiKey` instead of signing out directly.

```tsx
import {
  ApiTab,
  CredentialsBanner,
  CredentialsLevel,
  DetailsHeader,
  type CatalogItem,
} from '@epam/ai-dial-catalog';
import { getCredentialsBannerState } from '@epam/ai-dial-catalog/mapping';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';

const ToolsetDetails = ({ item }: { item: CatalogItem }) => {
  const bannerState =
    item.credentials != null
      ? getCredentialsBannerState(item.credentials)
      : undefined;

  return (
    <>
      <DetailsHeader
        item={item}
        onLogin={(_, { level, apiKey }) => signIn(item.id, level, apiKey)}
        onLogout={(_, { level }) => signOut(item.id, level)}
        texts={{
          hasPrimaryAction: false,
          entityTypeLabels: { [CatalogEntityType.Toolset]: 'Toolset' },
        }}
      />
      {item.credentials != null && bannerState != null && (
        <CredentialsBanner
          state={bannerState}
          authenticationType={item.credentials.authenticationType}
        />
      )}
      {item.details?.api != null && <ApiTab api={item.details.api} />}
    </>
  );
};

declare const signIn: (
  id: string,
  level: CredentialsLevel,
  apiKey?: string,
) => Promise<void>;
declare const signOut: (id: string, level: CredentialsLevel) => Promise<void>;
```

## Enums

```tsx
import {
  CatalogLoadStatus,
  CatalogSortKey,
  CatalogViewMode,
  CatalogDetailsTab,
  CodeLanguage,
  CredentialsLevel,
  CredentialStatus,
  CredentialsBadgeState,
  CredentialsUiState,
  DeploymentSelectorLayout,
  DeploymentSize,
  DetailsConfirmationKind,
  LimitRowLayout,
  ListViewColumnKey,
  CatalogPricingUnit,
  ToolsetAuthenticationType,
  UnpublishOutcome,
} from '@epam/ai-dial-catalog';

/*
 * CatalogEntityType is owned by @epam/ai-dial-chat-shared, not this lib, and
 * confirmation variants use the kit's ConfirmationPopupVariant directly.
 */
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';

CatalogEntityType.Model; // 'MODEL'
CatalogEntityType.Agent; // 'AGENT'
CatalogEntityType.Toolset; // 'TOOLSET'
CatalogEntityType.Prompt; // 'PROMPT'
CatalogEntityType.Skill; // 'SKILL'

CatalogViewMode.Grid; // 'grid' — card grid, the `initialViewMode` default
CatalogViewMode.Cards; // 'cards' — list view

CatalogDetailsTab.About; // 'about'
CatalogDetailsTab.Content; // 'content' — long-form text body (prompts)

DetailsConfirmationKind.Delete; // 'delete'
DetailsConfirmationKind.Logout; // 'logout'
DetailsConfirmationKind.Unshare; // 'unshare'
DetailsConfirmationKind.RevokeAccess; // 'revokeAccess'
DetailsConfirmationKind.DeleteApiKey; // 'deleteApiKey'
DetailsConfirmationKind.Unpublish; // 'unpublish'
DetailsConfirmationKind.Repair; // 'repair'

UnpublishOutcome.Requested; // 'requested' — a removal request awaits approval
UnpublishOutcome.Removed; // 'removed' — the published copy is gone

/*
 * `CatalogItemPricing.unit` picks the Pricing tab's price heading:
 * `ItemDetailsTexts.pricingPricesSectionLabel` for tokens (the default),
 * `pricingCharacterPricesSectionLabel` for characters.
 */
CatalogPricingUnit.Token; // 'token'
CatalogPricingUnit.Character; // 'character'

// The list view's optional columns — the keys of `columnVisibility`.
ListViewColumnKey.Folder; // 'folder'
ListViewColumnKey.Tags; // 'tags'
ListViewColumnKey.Favorite; // 'favorite'
```

### Details-panel confirmations

Every confirmation replaces the panel's details content in place - there is
no modal. `DetailsConfirmationKind` names the active step, and each kind
resolves its title, copy, consequence bullets, confirm label, loading status
text, and palette from `detailsTexts`.

The step itself is rendered by `ConfirmationView` and `ConfirmationFooter` from
`@epam/ai-dial-chat-shared`, so a confirmation shown outside this panel can
reuse the same content and action row.

`Delete`, `RevokeAccess`, and `Unpublish` render with the danger palette;
`Unshare`, `Logout` and `Repair` with the info one. `DeleteApiKey` is the only kind
whose card and button diverge - a danger confirm button above an info
identity card, because removing one credential leaves the item untouched.

`Unpublish` is the only kind that needs an input before it can be confirmed.
It appears in the Manage menu only once the panel has resolved
`getPublishHistory` to at least one folder - and when it does, it takes
`Publish`'s place rather than joining it. The menu carries exactly one of the
two: an item with no published copy offers `Publish`, an item with a published
folder offers `Unpublish`, so publishing an already-published item a second
time means unpublishing it first. Because the history lookup is lazy, the entry
may start as `Publish` and swap once the response lands.

Supplying `isUnpublishVisible` does one more thing: for an item it returns
`true` for, the Manage trigger renders while the history lookup is still
outstanding, even when that leaves the menu momentarily empty. Without this an
item whose only entry would be `Unpublish` could never show one, because the
lookup that produces it is started by hovering, focusing or opening that same
trigger. A host that supplies no rule keeps the plain "hidden while empty"
behaviour.

Its body depends on how many folders history resolved to: one folder is named in static copy with confirm enabled
immediately, while several render as a single-select radio group with confirm
disabled until the user picks one. Confirming calls
`onUnpublish(item, folderPath)` with that folder's path segments - the same
`string[]` shape `onPublish` receives. `onUnpublish` may resolve with an
`UnpublishOutcome`. With nothing or `UnpublishOutcome.Requested` the panel stays
open: removal is a request an administrator must approve, so the folder still
reads as published afterwards. With `UnpublishOutcome.Removed` the published
copy is gone, so the confirmation closes and the panel closes with `onClose`.
The panel only reads the returned value; the host decides it.

`isUnpublishDirect(item, folderPath)` (`DetailsPanel` and `Catalog`) chooses the
confirmation copy. For an item published to one folder, `true` swaps "The
request is submitted for admin approval." for the direct copy and the status
for `texts.unpublishingDirectStatusLabel` (default `'Unpublishing…'`). For
several folders the direct select-folder copy needs `true` for every folder,
and the direct status needs `true` for the chosen one. `folderPath` is the
segment array `onUnpublish` receives. The direct copy comes from
`texts.unpublishConfirmMessageDirect(name, folder)` (default: Unpublish **name**
from "folder"? It is removed for everyone right away.) and
`texts.unpublishSelectFolderMessageDirect(name)` (default: Choose which folder
to unpublish **name** from.). When `true` for some, but not all, of several
folders, the select-folder copy comes from
`texts.unpublishSelectFolderMessageMixed(name)` (default: Choose which folder to
unpublish **name** from. Removal from a folder you approve takes effect right
away; other folders get an admin approval request.). Without the callback, or on
`false` for every folder, the request copy is used. The lib knows nothing about who may remove a copy: the host
passes the resolved answer.

`onPublish(item, folderPath, author, publishCredentials)` receives the
publication's display author as its third argument — the value the publish
panel's Author field holds, already trimmed. Seed that field with
`publishDefaultAuthor`: the library has no access to the signed-in user, so
the host resolves its own display name and passes it in. An empty `author` is
a valid state that never blocks submit; what it means is the host's decision
(`apps/chat` omits the field from the request so the backend attributes the
publication to the caller's own session name).

Two optional props shape the publish panel's folder tree, both called with a
`FolderDestination` whose `rootKey` is `''`.
`getPublishDisabledReason(destination)` returns a reason for a folder that is
unavailable as a destination; that row is disabled with the reason and no
folder is created under it. `canCreatePublishFolderIn(destination)` keeps a
folder selectable but, when it returns `false`, offers no "Create new folder"
or "Add child" for it and no "Add sibling" on its children. Use it for a folder
where the host would not list a newly created child. Both are forwarded to
`PublishPanel` as `getDisabledReason` and `canCreateFolderIn`. Without them,
every folder is usable and accepts new folders.

Publication access rules are on only when the host passes
`onFetchExistingRules(folderPath)`, which resolves a folder's existing rules
(`PublicationRule[]` from `@epam/ai-dial-publish-panel`). The publish panel then
shows the "Allow access if all match" section, pre-filled from the selected
folder, with the sources in `ruleSourceOptions`, and `onPublish` receives the
rules as an appended fifth argument. Without `onFetchExistingRules` there is no
section and no lookup, and the fifth argument is `undefined`; a callback that
declares only four parameters keeps working. The library never decides whether
rules apply — `apps/chat` passes both props only while its org-units feature is
off. `hidePublishAccessRules` from earlier releases is not available: leaving
out `onFetchExistingRules` hides the section.

The fourth argument is the credentials opt-in. The panel renders that checkbox
only for a `Toolset` whose `credentials.authenticationType` is set and is not
`ToolsetAuthenticationType.None`, and whose `credentials.globalStatus` is
`CredentialStatus.SignedIn` — DIAL Core copies only the global credential to
the published copy, so a user-level sign-in alone has nothing to pass on. The
details header's own "Log in" and API-key popover sign a private toolset in at
that global level (`getDirectCredentialsLevel`: `CredentialsLevel.User` when
`credentials.isPublic`, otherwise `CredentialsLevel.Global`), so an owner who
signs in there is offered the checkbox. No host prop controls this; the
decision is derived from the item the panel already has, and there is no role
gate. For every other item the argument is always `false`. It is cleared on
every open, including immediately after a publication that carried it.

Its copy travels through the existing `publishLabels` prop as
`credentialsLabel` and `credentialsHint`. The publish sub-view shows no
versions history; `getPublishHistory` is still called, because its result
drives the Unpublish action.

```tsx
<DetailsPanel
  item={toolset}
  isOpen
  onClose={handleClose}
  onPublish={async (item, folderPath, author, publishCredentials, rules) => {
    await publishEntity(item, {
      folderPath,
      author,
      publishCredentials,
      rules,
    });
  }}
  onFetchExistingRules={(folderPath) => fetchFolderRules(folderPath)}
  ruleSourceOptions={['title', 'role', 'dial_roles']}
  publishLabels={{
    credentialsLabel: t('catalog.publish.credentialsLabel'),
    credentialsHint: t('catalog.publish.credentialsHint'),
  }}
/>
```

```tsx
<DetailsPanel
  item={item}
  isOpen
  onClose={handleClose}
  getPublishHistory={fetchPublishHistory}
  onUnpublish={async (unpublishedItem, folderPath) => {
    const result = await requestUnpublish(
      unpublishedItem.id,
      folderPath.join('/'),
    );
    return result.isRemoved
      ? UnpublishOutcome.Removed
      : UnpublishOutcome.Requested;
  }}
  isUnpublishVisible={(candidate) => candidate.isMyApp === true}
  isUnpublishDirect={(candidate, folderPath) => canRemoveFrom(folderPath)}
  texts={{
    unpublishLabel: t('buttons.unpublish'),
    unpublishFolderGroupAriaLabel: t('catalog.unpublishFolderGroupAriaLabel'),
  }}
/>
```

Through `Catalog`, the same callbacks are `onUnpublish`, `isUnpublishVisible`
and `isUnpublishDirect`, and the texts arrive as `detailsTexts`:

```tsx
<Catalog
  items={items}
  getPublishHistory={fetchPublishHistory}
  onUnpublish={handleUnpublish}
  isUnpublishVisible={(candidate) => candidate.isMyApp === true}
  isUnpublishDirect={(candidate, folderPath) => canRemoveFrom(folderPath)}
  detailsTexts={{ unpublishLabel: t('buttons.unpublish') }}
/>
```

### Private dependencies in the publish panel

`getPublishDependencies(item)` (on `DetailsPanel` and `Catalog`) resolves the
resources the item refers to that are not in the public bucket, as the publish
panel's `PublishDependency[]`. The details panel calls it each time its publish
sub-view opens and lists the result read-only under the summary row; a rejected
lookup shows an empty list and no error, a response that arrives after the panel
closed or the item changed is ignored, and omitting the prop renders the panel as
before. Its text arrives through the existing `publishLabels` (as
`dependenciesLabels`). The optional `resolvePublishDependenciesLabels(item)`
(on `DetailsPanel` and `Catalog`) returns dependency labels for the item being
published, merged over `publishLabels.dependenciesLabels`, so a host can name
the item's kind in the warning; omitting it uses `publishLabels` as is.
Likewise `resolvePublishApprovalLabels(item)` returns the `adminApprovalTitle` and
`adminApprovalMessage` of the publish panel's admin-approval banner for the item,
merged over `publishLabels`. The request, its endpoint
and its mapping to `PublishDependency` stay with the host (see
`usePublishDependencies` and `mapResourceDependencyDto` in
`@epam/ai-dial-chat-hooks`).

```tsx
<DetailsPanel
  item={item}
  isOpen
  onClose={handleClose}
  getPublishDependencies={async (candidate) =>
    (await fetchPublishDependencies(candidate.id)).map(mapResourceDependencyDto)
  }
  publishLabels={{
    dependenciesLabels: { title: t('catalog.publish.dependencies.title') },
  }}
/>
```

### Direct publish

`canPublishDirectlyTo(item, folderPath, dependencies)`, `onPublishDirectly(item, folderPath)`
and `getPublishDirectUnavailableNote(item, folderPath, dependencies)` (on
`DetailsPanel` and `Catalog`, all optional) let a host write the item straight
into a folder instead of filing a publication request. When the predicate holds
for the selected folder, submit calls `onPublishDirectly` instead of `onPublish`
(with the same `onPublishSuccess`, whose third argument says the write was
direct, `onPublishError` and `isTargetTakenError` handling) and the publish panel hides the access rules, author and credentials
controls. The predicate is asked only once the dependency list has settled (with
no `getPublishDependencies` there is nothing to wait for): the panel shows the
request layout while the list loads and switches at most once, to direct, after
it settles. A failed lookup leaves the list empty, so direct is offered and the
server's namespace check is the backstop. The predicate receives that list so
the host can decide on it. When the predicate is `false`,
`getPublishDirectUnavailableNote` may return a finished sentence that the panel
shows as an information callout (a request is filed). Omit `canPublishDirectlyTo`
or `onPublishDirectly` and the panel behaves exactly as before. The line a direct
destination shows in place of the credentials opt-in is `publishLabels.directWriteNote`;
the panel passes it on only for an item that would otherwise offer the
credentials opt-in (a toolset the publisher holds a global credential for). The library knows
nothing about rights, endpoints or the copy operation: the host decides and
writes.

```tsx
<DetailsPanel
  item={item}
  isOpen
  onClose={handleClose}
  canPublishDirectlyTo={(candidate, folderPath, dependencies) =>
    mayWriteDirectly(candidate, folderPath, dependencies)
  }
  onPublishDirectly={(candidate, folderPath) =>
    copyIntoFolder(candidate, folderPath)
  }
  getPublishDirectUnavailableNote={(candidate, folderPath, dependencies) =>
    describeMissingRights(candidate, folderPath, dependencies)
  }
/>
```

### Blocking publish

`getPublishBlockedReason(item, dependencies)` (on `DetailsPanel` and `Catalog`, optional)
lets a host refuse a publication until something else is done, for example when the item
refers to a resource that has to be published first. It is asked once the dependency list
has settled, with that list, and returns a `PublishBlockedReason` (`{ title, message }`, from
`@epam/ai-dial-publish-panel`) or `undefined` to allow publishing. A reason is shown in the
publish panel as a warning with `title` as its heading and `message` as its body, and Publish
stays disabled for every folder, including before one is selected.

While the list is loading Publish is off as well: the host cannot have judged it yet, so
the panel is told the host's check is still running (`isTargetChecking`) and submit
does nothing. A failed lookup leaves the list empty, which the host then judges like any other
list. A host that passes no `getPublishBlockedReason` never waits and the panel behaves exactly as
before. The library holds no rule about what blocks: the host decides and words the text.

```tsx
<DetailsPanel
  item={item}
  isOpen
  onClose={handleClose}
  getPublishDependencies={loadPrivateDependencies}
  getPublishBlockedReason={(candidate, dependencies) => {
    const skills = dependencies.filter(
      ({ type }) => type === PublishDependencyType.Skill,
    );
    return skills.length === 0
      ? undefined
      : {
          title: `Publish ${skills.map(({ name }) => name).join(', ')} first`,
          message:
            'Others could not use the personal skills this agent refers to.',
        };
  }}
/>
```

### Versions history in the publish panel

`publishVersionHistory` (on `DetailsPanel`) is the `VersionHistorySectionProps`
object of `@epam/ai-dial-publish-panel` for the open item: rows, loading and error
state, retry, labels and styles, already resolved by the host. The details panel
forwards it to the publish panel unchanged, so the Versions history section is the
last section of the panel; omitting it renders the panel as before. The panel adds no
version input. `onPublishOpenChange(isOpen, item)` is called with `true` and the open item when
the publish sub-view opens and with `false` when it closes or the panel unmounts, so
the host can build the history for that item and load its statuses only while the
sub-view is open. `Catalog` takes and forwards both props. The library builds no rows and
calls no API; `useVersionHistory` in `@epam/ai-dial-chat-hooks` does both on the
host side.

```tsx
<DetailsPanel
  item={item}
  isOpen
  onClose={handleClose}
  publishVersionHistory={history}
  onPublishOpenChange={(isOpen) => setIsPublishOpen(isOpen)}
/>
```

### Markdown code-block labels

Item descriptions (on cards and in the About tab) and the Content tab body are
rendered as markdown, so they can contain fenced code blocks, tables and block
formulas. Five `ItemDetailsTexts` fields name those controls, on
`DetailsPanel`'s `texts` and on `Catalog`'s `detailsTexts` (which also reaches
the cards):

| Field                        | Names                                      | Default on markdown    |
| ---------------------------- | ------------------------------------------ | ---------------------- |
| `copyCodeAriaLabel`          | The copy button (also on API snippets)     | `'Copy code'`          |
| `copiedCodeStatusLabel`      | The copied announcement (also on snippets) | `'Copied!'`            |
| `downloadCodeAriaLabel`      | The download button                        | `'Download code'`      |
| `tableScrollRegionAriaLabel` | A wide table's scroll region               | `'Scrollable table'`   |
| `mathScrollRegionAriaLabel`  | A wide block formula's scroll region       | `'Scrollable formula'` |

```tsx
<Catalog
  items={items}
  favorites={favorites}
  detailsTexts={{
    copyCodeAriaLabel: t('buttons.copy'),
    copiedCodeStatusLabel: t('buttons.copied'),
    downloadCodeAriaLabel: t('buttons.download'),
    tableScrollRegionAriaLabel: t('chat.scrollableTable'),
    mathScrollRegionAriaLabel: t('chat.scrollableFormula'),
  }}
/>
```

A plain-text file preview in the Content tab uses the copy and copied labels
too; it has no download control.

### Repairing a toolset's OAuth client

"Repair" re-registers a toolset's dynamically registered OAuth client with its
Authorization Server; the backend issues a new client and clears the caller's
own and the item's global credentials. Other users keep theirs until they stop
working, then sign in again. The Manage-menu entry shows for an
item whose `credentials.authenticationType` is `OAUTH` and whose
`credentials.isRepairable` is `true`, when the host passes `onRepair` and the
panel is not read-only. The library does not decide who may repair: the host
resolves `isRepairable` (`@epam/ai-dial-chat-hooks` does it in
`mapToolsetToCatalogItem` and `mapToolsetCredentials` through
`canRepairToolset`).

Clicking the entry opens the `Repair` confirmation. Its message is
`repairConfirmMessage` for an item the user owns (`isMyApp`) and
`repairForAllUsersConfirmMessage` otherwise, since every other user of the
item then has to sign in again. Confirming calls `onRepair(item)`; `Catalog`
then refreshes the details through `onFetchDetails` until no credentials level
reads as signed in; a rejected `onRepair` skips that refresh. The host reports
success and failure itself.

| Field                             | Used for                                       | Default                                                                                                                                                    |
| --------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `repairActionLabel`               | Menu entry, confirmation title and button      | `'Repair'`                                                                                                                                                 |
| `repairConfirmMessage`            | Confirmation message for an own item           | `'Repair will re-register this toolset with the Authorization Server. Continue?'`                                                                          |
| `repairForAllUsersConfirmMessage` | Confirmation message for any other item        | `'Repair will re-register this toolset with the Authorization Server. All users will need to sign in again once their current session expires. Continue?'` |
| `repairingStatusLabel`            | Status announced while the repair is in flight | `'Repairing'`                                                                                                                                              |

```tsx
<Catalog
  items={items}
  favorites={favorites}
  onRepair={(item) => repairToolset(item.id)}
  detailsTexts={{
    repairActionLabel: t('catalog.details.repair.actionLabel'),
    repairConfirmMessage: t('catalog.details.repair.confirmMessage'),
    repairForAllUsersConfirmMessage: t(
      'catalog.details.repair.confirmMessageAllUsers',
    ),
    repairingStatusLabel: t('catalog.details.repair.repairingStatus'),
  }}
/>
```

### API key header hint

For an `API_KEY` toolset whose `credentials.apiKeyHeader` is set, every API key
input the details panel renders — the header's personal API-key popover and
both `Personal credentials` / `Organization credentials` rows of the
credentials-management sub-view — shows a hint naming that header under the
input and links it to the field with `aria-describedby`. Without
`apiKeyHeader` no hint is rendered. The text comes from
`ItemDetailsTexts.apiKeyHeaderHint`, a function of the header name that
defaults to `` (header) => `Enter your API key value for "${header}" header` ``:

```tsx
<Catalog
  items={items}
  favorites={favorites}
  detailsTexts={{
    apiKeyHeaderHint: (header) =>
      t('catalog.details.credentials.apiKeyHeaderHint', { header }),
  }}
/>
```

`ApplicationCredentials` rows show no header hint: `ApplicationCredential`
carries no header name.

### Prompt entities

`CatalogEntityType.Prompt` is a display category for reusable text prompts.
Prompt items carry a body rather than a runtime, so the host supplies the text
through `details.promptContent`. The details panel renders it read-only in the
`Content` tab — labelled **Details** by default, overridable through
`detailsTexts.tabContentLabel` — with the item's `description` above it. The
body is selectable text and carries no copy control of its own.

A prompt shows exactly two tabs, `Content` then `Overview`, and never `About`:
its description is already in the Content tab, and its storage metadata belongs
in `overview`, so an About tab would only repeat them. Every other entity type
keeps `About` as its first tab. Omit `promptContent` and the Content tab is
hidden, exactly as with `overview`, `pricing`, `limits`, `api`, and `tools`.

The body is rendered as markdown, and each `{{placeholder}}` token is wrapped in
a `span.cat-prompt-variable` so a template can read apart from its prose.
Placeholders inside fenced code are left alone, since there they are being shown
as literal syntax. The lib colours the class itself, from
`--cat-details-variable-text` with a `--text-prompt-parameter` theme fallback.
Override it through `DetailsPanel`'s `styles.colors.variableText`:

```tsx
<DetailsPanel
  item={promptItem}
  isOpen
  onClose={handleClose}
  styles={{ colors: { variableText: '#7c3aed' } }}
/>
```

Note that `Catalog` forwards only `detailsTexts` and `styles.colors.featuredChipStyle`
to the panel — every other `ItemDetailsColors` field, this one included, is
reachable only when a host renders `DetailsPanel` itself.

```tsx
const promptItem: CatalogItem = {
  id: 'Work/AI/summarize',
  type: CatalogEntityType.Prompt,
  name: 'summarize',
  version: '',
  lastUsed: '2 days ago',
  description: 'Summarize a document',
  folder: ['Personal', 'Work', 'AI'],
  topics: [],
  details: {
    promptContent: { content: '## Original\n\n{{original_email}}' },
    overview: {
      sections: [
        { title: 'Prompt', specs: [{ label: 'Folder', value: 'Work / AI' }] },
      ],
    },
  },
};
```

The lib never learns where a prompt comes from: the body arrives already
resolved, and the host decides every prompt-specific action through the
existing `onFetchDetails` / `onEdit` / `onUseInChat` props.

`promptContent.description` is an optional summary that takes precedence over
the item's own `description` when rendering the line above the body. It exists
for hosts whose summary is only known once details resolve — an entity whose
list metadata carries no description can still show one, without the tab row
changing shape mid-interaction.

### Multi-file content

An item whose body is one of several files supplies `promptContent.files` as
a `CatalogContentTreeNode[]` — a folder/file union, folders nesting further
`items` — and the `selectedFileId` the body belongs to. The Content tab then
renders a hierarchical file selector below the description and above the body (a `Dropdown` trigger
showing the open file's basename, its overlay a folder/file tree the lib owns
and draws itself), alongside a file count. **The selector appears only when
the tree contains two or more file nodes, at any depth** — a single file,
however deep it sits, is the body itself, so a selector with one option is
noise.

The description, selector and file content share one scroll area below the
tabs. When the description scrolls away, the selector sticks to the top of
that area on the panel's themed background. Built-in text and Markdown flow
with the tab; a host-rendered preview gets at least one tab-height surface so
viewport-based viewers are not squeezed by a long description.

Every node's `id` is opaque to the lib: a file's `id` round-trips to
`onLoadContentFile` unchanged, and a folder's `id` only keys the selector's
own expand/collapse state. Two files may share a `name` as long as they sit
under different parents — only `id` needs to be unique among a node's
siblings' descendants.

Picking a file calls `onLoadContentFile` with that file's `id` verbatim — the
lib never parses it — and renders whatever text it resolves as Markdown.
Reselecting the file named by `selectedFileId` restores the original `content`
without a request. A rejection, or a resolved `undefined`, renders
`texts.contentFileErrorLabel`. The picked file, the expanded folders, and the
selector's open state are all dropped whenever the panel switches item or the
body is re-fetched.

```tsx
<DetailsPanel
  item={{
    ...skillItem,
    details: {
      promptContent: {
        content: '# Instructions',
        selectedFileId: 'SKILL.md',
        files: [
          {
            type: CatalogContentNodeType.File,
            id: 'SKILL.md',
            name: 'SKILL.md',
          },
          {
            type: CatalogContentNodeType.Folder,
            id: 'scripts',
            name: 'scripts',
            items: [
              {
                type: CatalogContentNodeType.File,
                id: 'scripts/run.py',
                name: 'run.py',
              },
            ],
          },
        ],
      },
    },
  }}
  isOpen
  onClose={handleClose}
  onLoadContentFile={handleLoadContentFile}
  texts={{ contentFileCountLabel: (count) => `${count} files` }}
/>
```

#### Typed previews

For hosts that already own a complete file-preview surface,
`renderContentFilePreview(fileId, fileName)` supplies that surface directly.
It takes precedence over both loading callbacks. The catalog still owns the
tree and selection, and exposes only the opaque id plus the tree node's
basename; fetching, MIME handling, state, and rendering remain host-owned.
The resolved renderer sits in a preview wrapper that carries the reveal, so a
picked file's skeleton can crossfade into it inside the preview slot. The slot
is a one-column grid that keeps its full tab height for a host preview and
stretches the wrapper across it, so a full-height host viewer still gets a
definite height; ordinary prompt and skill bodies keep their direct-child
Markdown spacing.

```tsx
<DetailsPanel
  item={skillItem}
  isOpen
  onClose={handleClose}
  renderContentFilePreview={(fileId, fileName) => (
    <HostFilePreview fileId={fileId} fileName={fileName} />
  )}
/>
```

#### Custom file tree

`renderContentFileTree(props)` replaces the built-in tree inside the file
selector overlay — e.g. with a file-manager tree, which is how
`@epam/ai-dial-skills`' `SkillDetailsSidePanel` matches the skill editor. The
catalog itself never imports a file manager. The panel keeps owning the
trigger, the file count, expansion, selection and the overlay's open state;
the renderer receives `CatalogContentFileTreeRenderProps` — `nodes`,
`selectedFileId`, `expandedFolderIds`, `onToggleFolder`, `onSelectFile`
(which also closes the overlay), `onClose` (for Escape), `ariaLabel`, and
`rowNameClassName` — and is expected to keep the tree contract: `role="tree"`,
`aria-selected` on the displayed file, focus on it when mounted, and Escape
calling `onClose`. Omitted, the built-in tree renders. `Catalog` forwards the
same prop to its details panel.

```tsx
import type { CatalogContentFileTreeRenderProps } from '@epam/ai-dial-catalog';

<DetailsPanel
  item={skillItem}
  isOpen
  onClose={handleClose}
  renderContentFileTree={(props: CatalogContentFileTreeRenderProps) => (
    <HostFileTree {...props} />
  )}
/>;
```

`onLoadContentFilePreview` is an additive, richer alternative to
`onLoadContentFile`: instead of a plain string always rendered as Markdown, it
resolves a `CatalogContentFilePreview` — `{ type: 'markdown', text }`,
`{ type: 'text', text, language? }` (rendered read-only with syntax
highlighting), `{ type: 'image', url }`, or `{ type: 'unsupported' }`. When
both callbacks are supplied, `onLoadContentFilePreview` takes precedence for
every pick and `onLoadContentFile` is not called. The lib never fetches,
classifies, or decodes bytes itself — it only renders the shape it is handed.

An `image` preview's `url` may be a `blob:` URL the host created for that
call; the panel revokes it (and only a `blob:` URL, never a host-supplied
permanent one) when a different file or item is displayed, and on unmount.

```tsx
<DetailsPanel
  item={skillItem}
  isOpen
  onClose={handleClose}
  onLoadContentFilePreview={handleLoadContentFilePreview}
/>
```

### Download

`onDownload` is the item's download action. Where it renders depends on
`isDownloadPrimary`:

- **Manage-menu entry (default for every type but `Skill`).** The call is
  fire-and-forget: the panel does not await the result or show a pending
  state, so failures are the host's to surface.
- **Primary action (default for `CatalogEntityType.Skill`).** Rendered in the
  same prominent slot as "Use in chat", never duplicated in the Manage menu.
  The panel awaits the call, disables the button and marks it `aria-busy`
  while pending, ignores a second click while one is already in flight, and
  announces progress through an `aria-live` region. The pending state clears
  whether the call resolves or rejects; failures are still the host's to
  surface.

Scope visibility with `isDownloadVisible`, which defaults to **visible for
every item** whenever `onDownload` is supplied. Scope placement with
`isDownloadPrimary`, which defaults to `item.type === CatalogEntityType.Skill`.

```tsx
<Catalog
  items={items}
  favorites={favorites}
  // Prompts and skills both carry a downloadable body.
  isDownloadVisible={(item) =>
    item.type === CatalogEntityType.Prompt ||
    item.type === CatalogEntityType.Skill
  }
  // Only skills get the prominent, primary-slot placement — this is already
  // the default and is shown here only for clarity.
  isDownloadPrimary={(item) => item.type === CatalogEntityType.Skill}
  onDownload={handleDownload}
/>
```

### Direct link

`getDirectLink` resolves an item's stable direct link — for example a URL that
opens a new chat with that agent selected. When it returns a string, the
details header shows a "Copy link" button (label from
`detailsTexts.copyLinkLabel`) right after "Use in chat" that copies the link to
the clipboard, swaps its icon to a check mark and announces "Link copied" (or the failure) through an always-mounted `aria-live` region. The
action does not mutate the item, so it stays in a read-only header too.

Omitted, or returning `undefined` for an item, the button is not rendered. The
lib never builds the URL: the host owns its shape, its stability across
versions, and the sign-in redirect and access checks when it is opened.

```tsx
<Catalog
  items={items}
  favorites={favorites}
  // The host returns `undefined` for anything that has no stable link
  // (an unpublished or personal item, a non-agent type).
  getDirectLink={(item) =>
    item.type === CatalogEntityType.Agent
      ? publishedAgentLinks.get(item.id)
      : undefined
  }
  detailsTexts={{
    copyLinkLabel: 'Copy link',
    linkCopiedLabel: 'Link copied',
    copyLinkFailedLabel: 'Could not copy the link',
  }}
/>
```

### Declaring unsupported per-item capabilities

`isUnshareVisible`, `isRevokeShareVisible`, and `isUnpublishVisible` let a host
hide the recipient-side "Remove from My List", the owner-side "Revoke access",
and "Unpublish" for items whose backing capability does not exist, without the
lib knowing why. All three default to **visible** when omitted.

`isFavoriteVisible` is the same family for the favorite star: returning `false`
for an item hides the star in the browse grid, the list view, the favorites
strip, and the details panel, and makes that item non-favoritable. It defaults
to **visible** when omitted, so a predicate can only narrow visibility. It
only ever gates the star on individual rows — it has no effect on whether the
list view's "Favorite" column itself is shown; see `columnVisibility` below
for that.

### Overriding which list-view columns show per tab

The list view's optional columns — `ListViewColumnKey.Folder`, `Tags` and
`Favorite` — each have a built-in default rule (`Folder` hides for
`CatalogEntityType.Model`; `Tags` and `Favorite` are always shown). `columnVisibility` replaces any of
these per column, given the active tab's `type`; columns left out of the map
keep their default. `Favorite`'s resolved visibility is additionally combined
(AND) with `isReadonly`.

```tsx
<Catalog
  items={items}
  favorites={favorites}
  // The star itself is still gated per-row by isFavoriteVisible — this only
  // decides whether the list view's "Favorite" column exists at all.
  columnVisibility={{
    [ListViewColumnKey.Favorite]: (type) => type !== CatalogEntityType.Model,
    // Also drop Tags for Skills — this app's skills carry no topics.
    [ListViewColumnKey.Tags]: (type) => type !== CatalogEntityType.Skill,
  }}
/>
```

This only affects the list view's table — the Browse grid's cards are
unaffected, since they don't render these as columns.

```tsx
<Catalog
  items={items}
  favorites={favorites}
  // Hide both on prompts — the host's API rejects prompt paths.
  isUnshareVisible={(item) => item.type !== CatalogEntityType.Prompt}
  isRevokeShareVisible={(item) => item.type !== CatalogEntityType.Prompt}
  isUnpublishVisible={(item) => item.type !== CatalogEntityType.Prompt}
  // Models are platform-managed, not user-owned apps — suppress the star.
  isFavoriteVisible={(item) => item.type !== CatalogEntityType.Model}
  onUnshare={handleUnshare}
  onRevokeShare={handleRevokeShare}
  onUnpublish={handleUnpublish}
/>
```

Each is combined (AND) with its built-in rule — `sharedWithMe`/`isMyApp` for
unshare, `isMyApp` plus the recipient count resolved by
`onFetchRecipientsCount` for revoke, and at least one resolved
`getPublishHistory` folder for unpublish — so a predicate can only ever narrow
visibility, never widen it. `isFavoriteVisible` has no built-in rule beyond
"visible by default", so it gates the star on its own.

## Types

```tsx
import type {
  CatalogItem,
  ApiResource,
  CatalogItemApiDetails,
  CatalogItemPromptContent,
  DetailsPanelProps,
  ItemDetailsStyles,
  ItemDetailsTexts,
  ToolDefinition,
  PricingRow,
  UsageLimitRow,
  UsageLimitGroup,
  UsageLimitProgressRow,
  CatalogItemLimits,
  LimitsTabProps,
  LimitsTabColors,
} from '@epam/ai-dial-catalog';
```

`UsageLimitProgressRow` is one row of a `LimitsTab` group: `label`, `used`, and
`total` are required, and everything else is an optional preformatted display
string — `valueLabel`, `usedLabel`, `totalLabel`, `ariaLabel`, `noteLabel`,
`captionLabel`, plus the `resetLabel` / `resetIsoValue` / `resetAriaLabel`
trio described under `LimitsTab`. `isUnlimited` marks a row whose `total` is a
sentinel rather than a cap, so it renders its note instead of a progress bar.

## Utilities

```tsx
import {
  applyCatalogSelection,
  buildCatalogTabs,
  CATALOG_TAB_ORDER,
  filterCatalogItems,
  buildCatalogFolderTree,
  CatalogFolderRootKind,
  DEFAULT_CATALOG_FOLDER_ROOTS,
  filterByFolder,
  filterCatalogItemsByQuery,
  getCatalogItemFolderPath,
  getCatalogItemTabs,
  getTopicOptions,
  isFolderSelectionValid,
  sortCatalogItems,
} from '@epam/ai-dial-catalog';

/*
 * Matches an item's `name` only — case-insensitive, whitespace-trimmed. An
 * item's `description`, `type`, and a prompt's body are not searched: the name
 * is the only text the card and list row highlight.
 */
const filtered = filterCatalogItems(items, 'gpt');
const sorted = sortCatalogItems(filtered, CatalogSortKey.NameAZ);

/*
 * A toolbar's search, topics, folder and sort at once, in the catalog
 * toolbar's order — what `CatalogPickerModal` applies to its items.
 */
const rows = filterCatalogItemsByQuery(items, {
  search: 'gpt',
  topics: new Set(['Code']),
  folder: { root: CatalogFolderRootKind.Personal, path: [] },
  sortKey: CatalogSortKey.NameAZ,
});

/*
 * The folder model: an item's root and subpath, the tree under the roots, the
 * items inside a folder, and whether a stored selection still exists.
 */
const roots = DEFAULT_CATALOG_FOLDER_ROOTS;
const place = getCatalogItemFolderPath(items[0], roots);
const tree = buildCatalogFolderTree(items, roots);
const inFolder = filterByFolder(items, { root: place.root, path: [] }, roots);
const isStillThere = isFolderSelectionValid(storedSelection, tree);

/*
 * The ids a picker commits — what `AddOnCatalogModal` hands `onConfirm`:
 * attached ids still checked or not listed, then newly checked ones.
 */
const ids = applyCatalogSelection(attachedIds, checkedIds, listedIds);

/*
 * Derives the entity-type tabs / Topics filter options that `Catalog` would
 * compute internally from `items`. Use these to feed `Catalog`'s `tabs` /
 * `topicOptions` props from a wider item set — see "Controlling tabs and
 * Topics options independently of `items`" above.
 */
const tabs = buildCatalogTabs(items);
const topicOptions = getTopicOptions(items);

// The tabs one item is listed under: its non-empty `catalogTabs`, else `[type]`.
const itemTabs = getCatalogItemTabs(items[0]);

// The order `buildCatalogTabs` sorts tabs in: Model, Agent, Toolset, Skill, Prompt.
const firstTab = CATALOG_TAB_ORDER.find((type) =>
  items.some((item) => getCatalogItemTabs(item).includes(type)),
);
```

## Rollback

`catalog` is published by `tools/publish-lib.mjs`, which reads the version from this package's
`package.json` and writes it into `dist/package.json` before `npm publish`. To roll a consuming
host back to a previous `@epam/ai-dial-catalog` release:

1. Pin the host's dependency back to the previous version (e.g.
   `"@epam/ai-dial-catalog": "1.1.0-dev.410"` instead of `"1.1.0-dev.412"`).
2. `catalog` declares `@epam/ai-dial-chat-shared` and `@epam/ai-dial-publish-panel` as peers
   and is published from the same repository revision as both — revert those packages to their
   own matching previous versions in the same host update, rather than leaving a newer sibling
   installed against an older `catalog` (or vice versa).
3. Reinstall (`npm install`) so the host's lockfile records every reverted package's previous
   resolved version and integrity hash, rather than a partial mix of pre- and post-change
   versions.

## Public class names

A host embedding this package cannot style it through its CSS-module locals —
they are hashed at build time — nor through DOM order or ARIA attributes, which
are structure and accessibility contracts rather than styling ones. A card's
`aria-label` is the item's own name, so it was never usable as a selector
either. Ten elements carry a stable public class:

| Key                    | Class                                 | Element                                                              |
| ---------------------- | ------------------------------------- | -------------------------------------------------------------------- |
| `root`                 | `dial-catalog-root`                   | The catalog's `section` root, which carries the themed CSS variables |
| `toolbar`              | `dial-catalog-toolbar`                | The toolbar above the results: title row, search, sort, view toggle  |
| `card`                 | `dial-catalog-card`                   | One grid card, in every state — featured and selected are additive   |
| `favorites`            | `dial-catalog-favorites`              | The Favorites strip's `section`, and its loading skeleton            |
| `favoriteCard`         | `dial-catalog-favorite-card`          | One favorites card, built-in or drawn by `renderFavoriteCard`        |
| `listView`             | `dial-catalog-list-view`              | The list view's root: the grid card, or its empty state              |
| `detailsPanel`         | `dial-catalog-details-panel`          | The details side drawer                                              |
| `detailsManageTrigger` | `dial-catalog-details-manage-trigger` | The details header's Manage button                                   |
| `createMenu`           | `dial-catalog-create-menu`            | The mobile Create sheet's `role="menu"` list                         |
| `createMenuSearch`     | `dial-catalog-create-menu-search`     | The mobile Create sheet's search row                                 |

The Create sheet's menu now has a class, so a host selector such as
`[role="menu"]:not([class])` stops matching it; select
`.dial-catalog-create-menu` instead.

```tsx
import { CATALOG_CLASS } from '@epam/ai-dial-catalog';

CATALOG_CLASS.card; // 'dial-catalog-card'
```

```css
.dial-catalog-card {
  border-radius: 12px;
}

/* Everything inside a card is reached by descending from it. */
.dial-catalog-card .dial-kit-tag {
  text-transform: none;
}
```

Both card kinds are a `CardShell` from
[`@epam/ai-dial-ui-kit`](https://www.npmjs.com/package/@epam/ai-dial-ui-kit), so
`dial-kit-card-shell` is on the same element — these classes are what tell a
catalog card apart from any other card in the same host.

### What has no class, and why

The set is the catalog's layout skeleton, not one class per component. Card
internals — the icon, the name, the topic tags, the featured chip — are reached
by descending from the card's class, which keeps the contract small enough to
stay accurate as the catalog's internals change.

The virtualised grid box inside `CardGrid` is left out on purpose: its height is
recomputed every scroll frame, so a host styling it would be fighting the
virtualizer rather than the design.

The classes carry no declarations of their own: nothing in `styles.css`
selects on them, so they change nothing until a host writes a rule. Renaming
one, or moving it to a different element, is a breaking change. The convention
is in [`openspec/lib-styling-guide.md`](../../openspec/lib-styling-guide.md).

Write host overrides with CSS logical properties (`margin-inline-start`,
`inset-inline-end`) so they keep working under `dir="rtl"`.

### ApplicationCredentials

`ApplicationCredentials` renders application service credentials with the same
`CredentialsRow`, identity/status icon and configured-key card used by toolset
credentials management. It owns only form drafts, pending state, validation,
offline-use checkbox state and removal confirmation. The host supplies normalized
`ApplicationCredential[]`, localized `ApplicationCredentialsTexts`, and callbacks.
It imports no API client, application DTO, i18n, routing, or authentication provider.

```tsx
import {
  ApplicationCredentials,
  CredentialStatus,
  ToolsetAuthenticationType,
} from '@epam/ai-dial-catalog';

<ApplicationCredentials
  services={[
    {
      id: 'finance',
      name: 'Finance',
      authenticationType: ToolsetAuthenticationType.ApiKey,
      status: CredentialStatus.SignedOut,
      canLogout: true,
      canConsentToOfflineUsage: true,
    },
  ]}
  onRetry={reloadCredentials}
  onLogin={async (serviceId, { apiKey, offlineUsageConsent }) => {
    const success = await login(serviceId, { apiKey, offlineUsageConsent });
    if (success) await reloadCredentials();
    return success;
  }}
  onLogout={async (serviceId) => {
    await logout(serviceId);
    await reloadCredentials();
  }}
/>;
```

The callback names in the example are host implementations. `onLogin` resolves
`true` on success or `false` on cancellation; a rejection displays its user-facing
error message and keeps the draft. `onLogout` runs only after confirmation.
`canLogout` and `canConsentToOfflineUsage` default to false; a host can represent a
non-removable redirect-based connection without exposing provider details. A
`hasSharedCredentials` banner is informational. Status changes belong to the host:
callbacks refresh and supply new service data. Key the component by application
identity to reset drafts when switching applications.

`isLoading` and `hasError` expose metadata loading/retry states. The initial
metadata request shows the section title above one service-row skeleton, with
the kit's delay and minimum display duration, then crossfades into the forms,
the retry error or the empty message; with nothing to show it goes at once. One
row keeps the change small both when an agent has more services and when it has
none. `texts.loading` (default `'Loading credentials'`) is announced through an
always-mounted live region only when that skeleton becomes visible. Loaded service forms remain
mounted during background refreshes, preserving drafts and usable controls.
With no services, the default is no content; `showEmptyState` enables an explicit
empty message after loading and any minimum skeleton duration end.
`ApplicationCredentialLoginParams` and `ApplicationCredentialsProps` are exported
alongside the service and text models. Text overrides use English defaults and the
same credentials CSS variables as the toolset rows.

`typography` (`ApplicationCredentialsTypography`) sets the type classes:
`titleClassName` (`'dial-h3-text'`), `rowLabelClassName` (`'dial-small-semi-text'`),
`rowDescriptionClassName` (`'dial-small-text'`, also the hint line), `errorClassName`
(`'dial-caption-text'`), `keyCardTitleClassName` (`'dial-tiny-semi-text'`) and
`keyCardDescriptionClassName` (`'dial-tiny-text'`).

`Catalog` and `DetailsPanel` accept `renderCredentials?: (item: CatalogItem) => ReactNode`.
The slot appears below the item header in the open, editable, normal details view.
A host adapter can render `ApplicationCredentials` here and reuse it in another
surface. The host decides which items qualify and supplies API/authentication
behavior and translations; `useApplicationCredentials` from
`@epam/ai-dial-chat-hooks` can own metadata loading with host-configured clients,
and its `useApplicationCredentialActions` the `onLogin` / `onLogout` callbacks.
Existing toolset `onLogin` / `onLogout` contracts are unchanged.

The public `DeploymentSelectorField` restores focus through the input's
supported `onFocus` event and never requires a private input ref or DOM query.
Its keyboard and Browse behavior is exercised by the packed scheduler consumer.

### SigninInterruptDialog

`SigninInterruptDialog` is the non-dismissible popup a host shows while a running
application or toolset waits for the user to sign in mid-flow. It has no close
icon and ignores Escape and outside clicks; declining is the way out. The popup
closes when both `rows` and `consentRows` are empty; its hidden announcement
region stays mounted so the final decision is still announced.

`ResourceConsentOrigin` remains exported for host-side origin classification:
`Own` (`'own'`), `Published` (`'published'`), `Administrators`
(`'administrators'`) and `Shared` (`'shared'`). The consent card does not display
the origin or look up the current user or the application's bucket.

**Resource consent.** `consentRows` defaults to `[]`. Each exported
`SigninConsentRow` model holds `id`, `displayName`, optional `iconUrl`, `isLoading`, optional
`loadErrorMessage`, `isProcessing`, `isReportRetry` and optional `errorMessage`.
The internal memoized row receives only resolved values and callbacks; it never
fetches data. One consent alone uses `consentTitle(name)` and Decline/Allow in the
footer. Mixed lists and multiple consents use `multipleRequestsTitle(total)`
and list consents after sign-ins. Sign-in-only titles and actions are unchanged.
Each consent card centers the avatar and application name in a horizontal row,
without the resource path or origin label. A horizontal divider separates that
identity from the secondary permission introduction and two outlined-icon rows:
files and conversations (folder) and prompts and applications (chat bubble).
Permission icons share the avatar's inline-start edge, with the
same token-based icon-to-label spacing. All content stays inside the existing
card; the popup title, size, footer and consent actions are unchanged.

Bind `onAllowConsent`, `onRefuseConsent`, `onRetryConsentLoad` and
`onRetryConsentReport` to the host's headless actions. Load errors retry only
the access read; confirmation errors retry only the already-made decision.
Allow is disabled until details load; Decline stays usable while they load.
Processing disables both actions. A report retry cannot reverse the decision.
"Skip the rest" calls `onDeclineAll`; the host denies both request kinds without
remembering consent refusals. It is disabled while a consent is processing or
awaiting a report retry, so it cannot reverse an in-flight grant.

The consent status check reserves no description space and draws no skeleton:
it controls action availability rather than loading visible row content.
Name, avatar, permission copy and Decline remain real. Slow checks are announced
using the kit's `useSkeletonTiming` delay without rendering a placeholder.
It sets `minDuration: 0`, so an immediate retry starts its own announcement delay
and a fast retry never inherits the previous check's loading announcement.
Errors and Retry appear only after the check ends, without a minimum skeleton wait.
The dialog's always-mounted `LiveRegion` sits
outside the popup and announces timed loading, errors and the host's
`statusMessage`, including after the last row closes. Actions stack on phones
and use an inline row from 768px; identity and actions follow document direction.

Consent labels and their English defaults are:

| Label                              | Default                                                                         |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| `consentTitle(name)`               | `{{name}} wants access to your data`                                            |
| `multipleRequestsTitle(count)`     | `{{count}} requests need your answer`                                           |
| `permissionsDescription`           | The application will have access to your data with your permissions, including: |
| `filesAndConversationsPermission`  | Files and conversations                                                         |
| `promptsAndApplicationsPermission` | Prompts and applications                                                        |
| `allow`, `refuse`                  | Allow, Decline                                                                  |
| `loadingLabel(name)`               | `Loading access details for {{name}}`                                           |
| `loadFailed`                       | Could not load access details. Try again.                                       |
| `reportFailed`                     | Could not confirm your answer. Try again.                                       |
| `grantFailed(name)`                | `Could not allow access for {{name}}. The request was refused.`                 |
| `statusAllowed(name)`              | `Access allowed for {{name}}.`                                                  |
| `statusRefused(name)`              | `Access refused for {{name}}.`                                                  |
| `statusExpired(name)`              | `The request from {{name}} expired.`                                            |

Retry reuses `labels.retry`. Outcome label functions let hosts build
`statusMessage` from their consent announcements.

**One request.** With a single row, no `resolvedRows` and no `run`, the dialog
is tailored to the row's `authenticationType` (`ToolsetAuthenticationType`):

- The heading is `connectTitle(name)` for an API-key or no-credential request and
  `signInTitle(name)` for an OAuth request, followed by a why-line
  (`apiKeyDescription` / `oauthDescription(provider)`).
- A resource card shows the icon (`iconUrl`, initials without it), name,
  `displayVersion` and an outlined badge: `apiKeyBadge`, or
  `oauthBadge(oauthProviderName)`.
- An API-key request shows a `PasswordInput` with a reveal toggle in its own
  `<form>`; Enter submits only while the primary action is enabled. An OAuth
  request lists `whatHappensNext` with the `oauthScopes` it asks for, and while
  `isLoggingIn` and `isProcessing` are both set it shows a waiting panel naming
  the provider window instead.
- A privacy note (`apiKeyPrivacy` / `oauthPrivacy`) and, with
  `isOfflineUsageConsentShown`, the offline-use consent checkbox follow.
- The footer holds a ghost `skip` that calls `onDecline` and the primary action:
  `saveAndContinue` for an API key, `signInWith(provider)` (or `signIn`) for
  OAuth, `retry` while `errorMessage` or `isPopupBlocked` is set, and
  `retryReport` on an `isReportRetry` row when `onRetryReport` is passed. A row
  with `requiresNoCredentials` shows `noCredentialsRequired` and no actions.

**Several requests.** Otherwise the heading is `multipleTitle(total)`, where
`total` counts `rows` and `resolvedRows`, followed by `multipleDescription` and a
progress bar with `progress(done, total)`. Each `SigninInterruptDialogResolvedRow`
is listed first with `connected` or `skipped` (`SigninInterruptResolution`). Each
pending row is a card with its name, version, badge (or `noCredentialsRequired`),
its field, a compact waiting line while it logs in through OAuth, a ghost
`skipRow` and its primary action (`connect` for an API key). While more than one
row is pending the footer holds `skipRest` (calling `onDeclineAll`) at its start.

In both layouts a blocked OAuth window (`isPopupBlocked`) is a warning section
message (`popupBlockedTitle`, `popupBlockedHint`) and any other `errorMessage` is
shown inline, both in an always-mounted assertive region; a row with
`showDialNativeHint` adds `dialNativeHint`. A processing row is `aria-busy`, its controls are disabled and
its primary action shows a spinner named `processing`. A processing row with
`canStopLogin` keeps its skip action (`skip` / `skipRow`) enabled, so the user
can leave a sign-in whose provider window never reports back; `onDecline` then
has to stop that login. `statusMessage` is
announced in a visually hidden polite region. When a second request turns the
single layout into the list while the user types a key, the listed field takes
the focus and caret back.

The component keeps no React state and knows no DIAL Core data: the host
resolves the rows, translates errors and the status message, and supplies the
callbacks. `useSigninInterrupt` from `@epam/ai-dial-chat-hooks` produces
everything it needs from pending client-channel events.

```tsx
import {
  SigninInterruptDialog,
  SigninInterruptResolution,
  ToolsetAuthenticationType,
} from '@epam/ai-dial-catalog';

<SigninInterruptDialog
  rows={[
    {
      id: 'evt-1',
      displayName: 'Notion',
      displayVersion: '1.0',
      authenticationType: ToolsetAuthenticationType.ApiKey,
      apiKey,
      isProcessing: false,
      canSubmitLogin: apiKey.trim().length > 0,
      requiresApiKey: true,
      requiresNoCredentials: false,
      showDialNativeHint: false,
    },
    {
      id: 'evt-2',
      displayName: 'Jira',
      authenticationType: ToolsetAuthenticationType.OAuth,
      oauthProviderName: 'Atlassian',
      oauthScopes: ['read:jira-work'],
      apiKey: '',
      isProcessing: isJiraLoggingIn,
      isLoggingIn: isJiraLoggingIn,
      canSubmitLogin: true,
      requiresApiKey: false,
      requiresNoCredentials: false,
      showDialNativeHint: false,
    },
  ]}
  resolvedRows={[
    {
      id: '1',
      displayName: 'Confluence',
      resolution: SigninInterruptResolution.Connected,
    },
  ]}
  statusMessage={statusMessage}
  isOfflineUsageConsentShown
  offlineUsageConsent={offlineUsageConsent}
  onOfflineUsageConsentChange={setOfflineUsageConsent}
  onApiKeyChange={(rowId, value) => setApiKey(value)}
  onLogin={(rowId) => login(rowId)}
  onDecline={(rowId) => decline(rowId)}
  onDeclineAll={declineAll}
/>;
```

**Log in all.** When the host passes `onLogInAll`, the list footer offers
`logInAll` at its end while `canLogInAll` is set; `onLogInAll` must open the
run's window synchronously. While `run` (`SigninInterruptDialogRun`: `isPaused`,
`name`, `position`, `total`) is set, the dialog uses the list layout and shows
the run's progress above the rows with `stopQueue` (`onStopRun`), plus
`continueWith(name)` (`onContinueRun`) while the run is paused; `logInAll` is
hidden, the polite region announces the progress instead of `statusMessage`,
and the offline-use consent is locked. Focus moves to Stop when a run starts,
to Continue when it pauses, and to the first actionable row control when it
ends. A row with `isLoginDisabled` keeps its skip action but disables its
primary action. `apiKeyFocusRequest` (`SigninInterruptDialogFocusRequest`:
`rowId`, `requestId`) moves focus to that row's API key field whenever
`requestId` changes.

```tsx
<SigninInterruptDialog
  rows={rows}
  resolvedRows={resolvedRows}
  offlineUsageConsent={offlineUsageConsent}
  onOfflineUsageConsentChange={setOfflineUsageConsent}
  onApiKeyChange={changeApiKey}
  onLogin={login}
  onDecline={decline}
  onDeclineAll={declineAll}
  onRetryReport={retryReport}
  onLogInAll={logInAll}
  canLogInAll={canLogInAll}
  run={
    run && {
      isPaused,
      name: run.name,
      position: run.position,
      total: run.total,
    }
  }
  onContinueRun={continueRun}
  onStopRun={stopRun}
  apiKeyFocusRequest={apiKeyFocusRequest}
/>
```

`labels` (`SigninInterruptDialogLabels`) overrides every string named above:
`connectTitle`, `signInTitle` and `multipleTitle` (functions of the name or the
count), `apiKeyDescription`, `oauthDescription`, `multipleDescription`,
`progress` (a function of the done count and the total, defaulting to
`` (done, total) => `${done} of ${total} done` ``), `apiKeyBadge`, `oauthBadge`,
`apiKeyLabel`, `apiKeyPlaceholder`, `showApiKey`, `hideApiKey`,
`whatHappensNext`, `oauthStepOpen`, `oauthStepAllow`, `oauthStepAllowAccount`,
`oauthStepReturn`, `waitingTitle`, `waitingHint`, `popupBlockedTitle`,
`popupBlockedHint`, `apiKeyPrivacy`, `oauthPrivacy`, `saveAndContinue`,
`connect`, `signIn`, `signInWith`, `processing`, `skip`, `skipRow`, `skipRest`,
`retry`, `connected`, `skipped`, `dialNativeHint`, `noCredentialsRequired`,
`offlineUsageConsent`, `offlineUsageConsentHint`, `logInAll`, `queueProgress`
(a function of the name, position and total, defaulting to
`` (name, position, total) => `Signing in to ${name} (${position} of ${total})` ``),
`continueWith` (a function of the name, defaulting to
`` (name) => `Continue with ${name}` ``), `stopQueue` and `retryReport`. The
provider-dependent labels take the provider as an optional argument and fall
back to generic text without it; each label defaults to its English text.
`colors` (`SigninInterruptDialogColors`) sets
`rowHoverBackground` (`--bg-control-neutral-hover-muted`), `nameText`
(`--text-primary`), `errorText` (`--text-error`), `hintText` and `descriptionText`
(both `--text-secondary`), `cardBorder` (`--stroke-tertiary`), `cardBackground`
(`--bg-layer-base`), `successText` (`--text-success`), `waitingBackground`
(`--bg-layer-sunken`), `progressTrackBackground` (`--stroke-tertiary`) and
`progressBarBackground` (`--text-success`) as `--cat-signin-*` custom properties
inside the popup. Consent rows reuse the existing card, identity, hint and error
color channels. `consentDividerBorder` overrides `--cat-signin-consent-divider-border`
(default: inherited card border), and `consentPermissionText` overrides
`--cat-signin-consent-permission-text` (default: `--text-primary`). The consent
introduction uses `hintText`, preserving the secondary text styling.
Typography props: `descriptionClassName` (`'dial-small-text'`), `nameClassName`
(`'dial-body-semi-text'`), `errorClassName` (`'dial-small-text'`),
`hintClassName` (`'dial-small-text'`, also used for the version),
`stepsHeadingClassName` (`'dial-small-semi-text'`, the What happens next
heading), `waitingTitleClassName` (`'dial-body-semi-text'`, the waiting panel
heading), `privacyClassName` (`'dial-tiny-text'`, the privacy note) and
`progressClassName` (`'dial-tiny-text'`, the done count of the list).
`consentAvatarClassName` and `consentActionClassName` default to
`'dial-small-semi-text'` for avatar initials and actions respectively.
`consentPermissionClassName` defaults to `'dial-small-text'` for the permission
rows. `hintClassName` also styles the consent introduction.

## Responsive menus and details

Create and browse view/sort/filter menus use phone sheets below 768px and existing anchored menus from 768px. Catalog shows a floating icon-only Create button below 768px and the normal labeled header button from 768px. Open Create menus and their search query survive this placement change; hidden/read-only rules still apply. Only the phone presentation reserves bottom content padding and stacks Scroll to top above Create. Catalog grids, gutters and catalog dialogs retain the existing 1280px layout boundary. DetailsPanel (also composed by SkillDetailsSidePanel) keeps its SideDrawer focus/scroll lifecycle; at 768-1279px the drawer uses its 540px preferred width capped to available width minus 32px.
