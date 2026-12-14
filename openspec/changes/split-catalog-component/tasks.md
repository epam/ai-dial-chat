Per-slice check:

- run `vitest run src/components/Catalog` in `libs/catalog`, with `Catalog.spec.tsx` and `Catalog.mobile.spec.tsx` unedited;
- run the new spec of the slice;
- run ESLint and Prettier on the touched files.

Architecture guard for every slice: the moved code stays inside `libs/catalog`. It adds no import of `@epam/ai-dial-chat-api-client`, `apps/*`, routing, storage, env or i18n. Every host value keeps arriving through an existing `CatalogProps` field, and no new module is exported from `src/index.ts` or `src/entry-points/*`.

## 1. Baseline

- [x] 1.1 Record the baseline:
  - `Catalog.tsx`: 1206 lines;
  - `Catalog.spec.tsx`: 133 `it`, and `Catalog.mobile.spec.tsx`: 8 `it`;
  - `src/components/Catalog`: 209 tests in 8 files;
  - the SHA-1 of both Catalog specs;
  - the export list of `src/index.ts`.

## 2. Titles

- [x] 2.1 Add `resolveCatalogTitles(titles)` to `src/utils/catalog-titles.ts`. It returns every default string and the `sortOptions` that `Catalog` resolves inline (design D2). Switch `Catalog` to it.
- [x] 2.2 Add `src/utils/tests/catalog-titles.spec.ts`: each default, a supplied title winning, `browseTitle`'s `||` fallback for an empty string, and the three sort options.

## 3. Browse state and results pipeline

- [x] 3.1 Extract `components/Catalog/hooks/useCatalogBrowseState.ts`: query, sort, filters, folder selection, active tab with the first-tab effect, visible items, topic options, tabs and folder tree (design D2, D3). Keep the tab-row scroll effect in `Catalog`, after the hook call (design D5).
- [x] 3.2 Extract `components/Catalog/hooks/useCatalogResults.ts`: the five-step pipeline and the memoised `tabCounts` (design D4). Switch the `Tabs` `count` to `tabCounts[tab.id]`.
- [x] 3.3 Unit specs `hooks/tests/useCatalogBrowseState.spec.ts` and `hooks/tests/useCatalogResults.spec.ts`, covering the cases in the `catalog-component-decomposition` spec.

## 4. Favorites strip and view mode

- [x] 4.1 Extract `components/Catalog/hooks/useCatalogFavoritesStrip.ts`: non-hidden favorites, `useSkeletonTiming` for Favorites, rendered/hand-off/leaving state, `handleFavoritesExitComplete` and `isFavoritesVisible` (design D3).
- [x] 4.2 Extract `components/Catalog/hooks/useCatalogViewMode.ts`, with `ListMountState` moved to `src/types/view-mode.ts` as a string enum.
- [x] 4.3 Unit specs `hooks/tests/useCatalogFavoritesStrip.spec.ts` (leaving after the last favorite is removed, skeleton hand-off, read-only hides the strip) and `hooks/tests/useCatalogViewMode.spec.ts` (intent prepares the list only when `canPrepareList`, first list switch shows it, initial list view starts shown).

## 5. Details state

- [x] 5.1 Extract `components/Catalog/hooks/useCatalogDetails.ts`. Move the `POST_AUTH_REFRESH_*` constants with their comment, keep the effect order of design D5, and return `handleRepair` as `undefined` when `onRepair` is absent.
- [x] 5.2 Unit spec `hooks/tests/useCatalogDetails.spec.ts`. It covers close-and-reopen of the same item while pending, a late response after close, switching items, the post-auth retry stopping on close, items-sync replacing the selected item, `initialDetailsItemId` applied once and re-applied after reset, and `detailsPanelItem` merging fetched credentials.

## 6. Results slot

- [x] 6.1 Extract `components/Catalog/CatalogResults.tsx` with a `CatalogResultsProps` interface. It owns the skeleton, the custom, personal and default empty states, `CardGrid` and `ListView`, plus the empty-state copy, `cardMarkdownLabels` and `cardGridTitles` (design D2). Do not wrap it in `React.memo` (design D6).
- [x] 6.2 Confirm the size targets. The 550-line target was not reached, and the targets in the proposal and spec are now about 620 and about 310. No code beyond the design's list was moved to hit the old number.

  Line counts:
  - `Catalog.tsx`: 616 (was 1206). 107 lines are the prop destructuring and 80 are the explicit `DetailsPanel` forwarding, both kept by the proposal's non-goals.
  - `CatalogResults.tsx`: 307.
  - Hooks: `useCatalogDetails` 276, `useCatalogBrowseState` 145, `useCatalogFavoritesStrip` 89, `useCatalogResults` 89, `useCatalogViewMode` 61.
  - `utils/catalog-titles.ts`: 68.

## 7. Close

- [x] 7.1 Confirm that both Catalog specs are byte-identical to the baseline (SHA-1), that `src/components/Catalog` still passes 209 of 209 tests plus the new specs, and that the `src/index.ts` export list is unchanged.

  Both specs match the baseline SHA-1 (`cd49766…`, `f51b0c9…`). `src/components/Catalog` passes 209 of 209. The new specs pass 41 of 41 (titles 5, browse state 7, results 7, favorites strip 6, view mode 5, details 11). `src/index.ts` and `src/entry-points` have no diff. A mutation that dropped the request-token guard failed 3 `useCatalogDetails` cases.
- [x] 7.2 Run the whole `libs/catalog` Vitest suite, `tsc` on the lib's tsconfig and ESLint on `libs/catalog/src`. Then run `npm run validate:docs`, `npm run validate:specs` and `openspec validate split-catalog-component`.

  Results:
  - `libs/catalog` Vitest: 1332 tests in 88 files pass.
  - `tsc -p tsconfig.lib.json`: 0 errors. `tsc -b tsconfig.spec.json`: 0 errors. Build mode is required because the spec config references the lib config. A plain `-p` run buried errors under TS6305 noise, which is how CI caught what the first push missed: two new specs built `CatalogItem` from a `Partial` spread without the `as CatalogItem` cast the other specs use.
  - ESLint: 0 problems. Prettier: clean.
  - `validate:docs` and `validate:specs` (0 errors) pass, and `openspec validate --strict` passes.
  - CI on the PR head ran the Nx targets green: `Workspace lint and typecheck (all projects)`, the four `Unit tests` shards and `Packed library checks`.
- [x] 7.3 Follow-up note, not done in this change: the component-level cases in `Catalog.spec.tsx` that duplicate the new hook specs (details race, controlled and uncontrolled sort, filter and tab) are candidates for the next test-cleanup pass. That pass also adds a `Catalog.spec.tsx` case for the details panel's `isStarred`, which `Catalog` now computes (8.2) and this change cannot add without editing the characterization spec.

## 8. Review follow-ups

- [x] 8.1 Resolve the per-tab empty copy, `noResultsDescription` and `noFolderLabel` in `resolveCatalogTitles`, and drop the raw `titles` prop from `CatalogResults`.
- [x] 8.2 Drop the `favorites` parameter of `useCatalogDetails`; `Catalog` computes the details panel's `isStarred`.
- [x] 8.3 Run the post-login retry bail-out case of `useCatalogDetails.spec.ts` on fake timers.
- [x] 8.4 Move `ListMountState` to `src/types/view-mode.ts`.
- [x] 8.5 Make D2 and D5 of `design.md` state the returned API and the unchanged effect order.
