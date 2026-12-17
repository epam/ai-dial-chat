# catalog-component-decomposition Specification

## Purpose

How the `@epam/ai-dial-catalog` `Catalog` component is split into private hooks and sub-components by concern (browse state, result pipeline, details panel, Favorites strip, view mode, results slot), while keeping its public API and rendered behavior the same.
## Requirements
### Requirement: Catalog concerns live in dedicated private modules

`Catalog` (`libs/catalog/src/components/Catalog/Catalog.tsx`) SHALL delegate:

- default copy and sort options to `resolveCatalogTitles` in `libs/catalog/src/utils/catalog-titles.ts`;
- the query, sort key, topic filters, folder selection and active tab, the
  non-hidden items, topic options, tabs and folder tree to
  `hooks/useCatalogBrowseState.ts`;
- the sort → search → topic → folder → tab pipeline and the per-tab counts to
  `hooks/useCatalogResults.ts`;
- the details panel state (selection, open/close timing, fetch request token,
  post-authentication retry, `initialDetailsItemId`, sync with corrected `items`)
  to `hooks/useCatalogDetails.ts`;
- the Favorites strip lifecycle (skeleton timing, rendered, hand-off and leaving
  state, visibility) to `hooks/useCatalogFavoritesStrip.ts`;
- grid/list view mode and the deferred list mount to `hooks/useCatalogViewMode.ts`;
- the results slot (skeleton, custom, personal and default empty states, card
  grid, list view) to `CatalogResults.tsx`.

The hook paths are relative to `libs/catalog/src/components/Catalog/`. None of
these modules SHALL be exported from `libs/catalog/src/index.ts` or any entry
point of `@epam/ai-dial-catalog`.

Each controlled value SHALL keep the `prop ?? internal` contract of
`catalog-sort-filter-persistence` and `catalog-tab-persistence`: every change
handler updates the internal fallback and then calls the host callback when one
is supplied.

The per-tab counts SHALL be memoised on the folder-filtered items and the tab
list, instead of being recomputed in the render body. Every callback a hook
returns that `Catalog` passes to a memoised child (`CardGrid`, `ListView`,
`Favorites`, `DetailsPanel`) SHALL keep a stable identity across renders that
do not change its inputs, as it does today.

#### Scenario: Catalog stays small

- **WHEN** the line counts of `Catalog.tsx` and the modules listed above are measured
- **THEN** `Catalog.tsx` is at most about 620 lines and no listed module exceeds about 310 lines

#### Scenario: Internal modules stay private

- **WHEN** the export list of `libs/catalog/src/index.ts` is compared with `development` before the split
- **THEN** it contains exactly the same names

### Requirement: The Catalog split preserves behavior and the public API

The decomposition SHALL NOT change `CatalogProps`, the rendered output, the
classes applied, the callbacks invoked, their arguments, or their timing.
`libs/catalog/src/components/Catalog/tests/Catalog.spec.tsx` and
`libs/catalog/src/components/Catalog/tests/Catalog.mobile.spec.tsx` SHALL pass
without edits.

Effects SHALL keep their relative order within each concern. In
`useCatalogDetails`, the close-timeout unmount cleanup is declared first, then
the `initialDetailsItemId` effect, then the items-sync effect, then the
open-on-next-frame effect. In `useCatalogBrowseState`, the first-tab default
effect runs before `Catalog`'s tab-row scroll effect.

#### Scenario: Characterization specs pass unedited

- **WHEN** the specs under `libs/catalog/src/components/Catalog/tests` run after the split
- **THEN** all of them pass, and `Catalog.spec.tsx` and `Catalog.mobile.spec.tsx` are byte-identical to before

#### Scenario: Uncontrolled catalog still works

- **WHEN** a host renders `Catalog` without `sortKey`, `filterTopics`, `folderSelection` or `activeTab`
- **THEN** sorting, filtering, folder selection and tab switching work from internal state, as before the split

### Requirement: New Catalog hooks have unit specs

Each new hook, and `resolveCatalogTitles`, SHALL have a co-located spec under a
`tests/` folder next to it. The specs SHALL cover:

- `useCatalogDetails`: closing and reopening the same item while a request is
  pending, a response that arrives after close, switching to another item, the
  post-authentication retry stopping when the panel closes, and the items-sync
  update of the selected item;
- `useCatalogResults`: each pipeline step, and per-tab counts taken after the
  folder step but before the tab step;
- `useCatalogBrowseState`: controlled and uncontrolled values, handlers that
  notify the host, and the first-tab default;
- `useCatalogFavoritesStrip`: the leaving state after the last favorite is
  removed, and the skeleton hand-off;
- `useCatalogViewMode`: the list mount moving from unmounted to prepared on
  intent, and to shown on the first switch to list view;
- `resolveCatalogTitles`: every default, and that a supplied title wins.

#### Scenario: Details race is covered at hook level

- **WHEN** the `useCatalogDetails` spec closes and reopens the same item before the first fetch resolves
- **THEN** it asserts that only the second response reaches `detailsPanelItem`
