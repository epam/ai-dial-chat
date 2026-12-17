## Context

`Catalog` (`libs/catalog/src/components/Catalog/Catalog.tsx`, 1206 lines) is the root browse component of `@epam/ai-dial-catalog`. Its internals are private: hosts see only `Catalog` and `CatalogProps`. Its specs drive it through props and the DOM, with child components mocked by module path (`Toolbar`, `CardGrid`, `Favorites`, `ListView`, `DetailsPanel`).

Baseline: `src/components/Catalog` has 8 spec files and 209 tests, all passing on `development`. `Catalog.spec.tsx` holds 133 `it` and `Catalog.mobile.spec.tsx` holds 8; they are the characterization net. They already cover the details race (close and reopen, late response, retry bail-out), controlled and uncontrolled sort, filter, folder and tab, the Favorites hand-off, the deferred list mount and the loading layout.

The library-isolation rule is not at stake. The change moves code inside `libs/catalog`, and every host concern keeps arriving through the existing `CatalogProps` callbacks: `onFetchDetails`, `onLogin`, `onLogout`, `onRepair`, `onSortChange`, `onFilterTopicsChange`, `onFolderSelectionChange` and `onActiveTabChange`. The lib fetches nothing itself, and the host still owns `isLoading`/`isFavoritesLoading`.

## Goals / Non-Goals

**Goals:**

- Give each concern listed in the proposal its own module, small enough to read in one sitting.
- Keep the rendered output, callback timing and the public API byte-for-byte the same.
- Make the details state machine and the results pipeline testable without rendering `Catalog`.

**Non-Goals:**

- No change to any prop, type or export of `@epam/ai-dial-catalog`.
- No change to `CatalogPickerModal`, which has its own search and filter state, or to the app's `CatalogView`.
- No behavior fix found along the way. Anything found goes to a follow-up note in `tasks.md`.

## Decisions

### D1: Private hooks next to the component, following F8

The hooks go in `libs/catalog/src/components/Catalog/hooks/`, one hook per file. Each hook has JSDoc that says why the concern is separate. This mirrors `libs/catalog/src/components/Details/hooks/useDetailsPublish.ts` from `catalog-details-decomposition`.

`src/hooks/` stays for hooks shared across components, such as `useCatalogScrollToTop`, which `CatalogPickerModal` also uses.

The pure `resolveCatalogTitles` goes in `src/utils/catalog-titles.ts`, beside `utils/catalog-tabs.ts` and `utils/catalog-filter.ts`. It holds every English default, including the per-tab empty copy (`emptyTitle(tab)`, `emptyDescription(tab)`), `noResultsDescription` and `noFolderLabel`, so no default is repeated in a component.

None of the new modules is added to `src/index.ts` or `src/entry-points/*`.

_Alternative:_ `src/hooks/`. Rejected: that folder signals reuse across components, and these hooks serve only `Catalog`.

### D2: Hook boundaries and data flow

`Catalog` calls the hooks in this order. Each takes only what it reads.

1. `useSkeletonTiming` for Browse stays in `Catalog`. Toolbar counts, tab counts, the results slot and the `LiveRegion` all read `browseLoading`, so it stays at the top level.
2. `useCatalogBrowseState({ items, sortKey, filterTopics, folderSelection, folderRoots, activeTab, tabs, topicOptions, tabLabels, on*Change })` returns:
   - `query`, `setQuery`, `sortKey`, `filters`, `folderSelection` and `activeTab`, with their handlers;
   - `visibleItems` (today's `filteredItems`, renamed only inside the hook's return type), `topicOptions`, `tabs` and `folderTree`.
3. `useCatalogFavoritesStrip({ favorites, isFavoritesLoading, isReadonly, skeletonDelay })` returns:
   - `favorites` (non-hidden) and `favoritesLoading`;
   - `isFavoritesRendered`, `isFavoritesSkeletonHandoff` and `isFavoritesLeaving`;
   - `handleFavoritesExitComplete` and `isFavoritesVisible`.
4. `useCatalogDetails({ items, initialDetailsItemId, onFetchDetails, onLogin, onLogout, onRepair })` returns:
   - `detailsPanelItem`, `isDetailsOpen` and `isDetailsLoading`. `fetchedDetails` stays inside the hook: `isDetailsLoading` is returned as `isDetailsLoading && fetchedDetails == null`, so a post-auth refetch keeps the previous snapshot;
   - `handleOpenDetails`, `handleCloseDetails`, `handleLogin` and `handleLogout`;
   - `handleRepair`, which is `undefined` when `onRepair` is absent, as today's `onRepair ? handleRepair : undefined`.
5. `useCatalogResults({ visibleItems, sortKey, query, filters, folderSelection, folderRoots, activeTab, tabs })` returns `folderFiltered`, `tabFiltered` and `tabCounts: Record<string, number>`.
6. `useCatalogViewMode({ initialViewMode, canPrepareList })` returns `viewMode`, `listMountState`, `handleViewModeIntent` and `handleViewModeChange`. `canPrepareList` is computed in `Catalog` from `browseLoading.showContent && tabFiltered.length > 0`.
7. `useCatalogScrollToTop` is called as today.

`Catalog` computes the details panel's `isStarred` itself, from `detailsPanelItem?.id` and the non-hidden `favorites`. The details hook owns no favorites state, so it takes no `favorites` parameter and the call order does not tie it to `useCatalogFavoritesStrip`.

The tab-row scroll effect and its `tabsRowRef` stay in `Catalog` because they touch the DOM. They are declared after `useCatalogBrowseState`, so the first-tab default effect still commits first.

`CatalogResults` receives:

- the browse loading state;
- `tabFiltered`, `query`, `filters`, `activeTab`, `folderSelection` and `viewMode`;
- `listMountState`, `listViewRef` and `handleRowsScroll`;
- the open-details handler (`onCardClick ?? handleOpenDetails`);
- the resolved titles (no raw `titles`), the create-button props, and the props it forwards to `CardGrid` and `ListView`.

`CatalogResults` owns:

- the choice between the no-results copy and the empty-tab copy, both read from the resolved titles;
- `customEmptyState` and `isPersonalEmptyStateVisible`;
- `emptyStateCreateButton`;
- `cardMarkdownLabels` and `cardGridTitles`.

`createButtonProps` stays in `Catalog` because the header button also uses it, and is passed down.

_Alternative:_ one `useCatalogState` hook. Rejected: it would move the god object instead of splitting it.

### D3: Verbatim moves, unchanged dependency arrays

Every moved `useState`, `useRef`, `useCallback`, `useMemo` and `useEffect` keeps its body and dependency array. Where a value now arrives as a hook parameter, the parameter's name stands in for it.

`setState`-during-render in the Favorites hand-off (`wasFavoritesPlaceholder`) moves as is, inside `useCatalogFavoritesStrip`. React allows it in the hook that owns the state.

`POST_AUTH_REFRESH_ATTEMPTS`, `POST_AUTH_REFRESH_DELAY_MS` and their comment move into `useCatalogDetails.ts`.

`ListMountState` moves to `src/types/view-mode.ts`, next to `CatalogViewMode`, still a string enum. `useCatalogViewMode` and `CatalogResults` import it from there. `src/index.ts` exports `CatalogViewMode` by name, so `ListMountState` stays private.

### D4: Per-tab counts become a memo

Today the `Tabs` `count` for each tab is `folderFiltered.filter(...).length`, recomputed for every tab on every render of `Catalog`.

`useCatalogResults` builds `tabCounts` once per `[folderFiltered, tabs]` change, with the same predicate (`getCatalogItemTabs(item).includes(tab.id)`). `Catalog` keeps passing `undefined` while `isInitialBrowseLoad` is true. The values are identical; only the recomputation frequency drops.

This is the only change that is not a verbatim move. It is safe because the predicate and inputs are the same, and the tab-count tests in `Catalog.spec.tsx` (`tab membership`) pin it.

### D5: Effect order

- Inside `useCatalogDetails`, effects keep their declaration order: close-timeout cleanup, `initialDetailsItemId`, items sync, then open on the next frame.
- Across hooks, the declaration order of all effects is unchanged from the base `Catalog.tsx`, because the hooks are called in the order their effects were declared.
- The one cross-concern dependency, the first-tab default effect before the tab-row scroll, is preserved by the call order in D2.

### D6: Memoisation

Returned callbacks keep their `useCallback` wrappers, and returned derived values keep their `useMemo`, so the identities passed to `CardGrid`, `ListView`, `Favorites` and `DetailsPanel` change exactly when they do today.

Hook return objects are not memoised. `Catalog` destructures them immediately and never passes a whole return object as a prop.

`CatalogResults` is not wrapped in `React.memo`. Today its JSX re-renders with `Catalog`, and memoising it would be an unrequested behavior change.

### D7: Tests

Each hook gets a `renderHook` spec under `components/Catalog/hooks/tests/`, and `resolveCatalogTitles` gets a spec under `src/utils/tests/`, with the cases listed in the `catalog-component-decomposition` spec.

`Catalog.spec.tsx` and `Catalog.mobile.spec.tsx` stay byte-identical. They prove the composition, while the hook specs prove each concern in isolation.

Some cases will then exist at both levels, for example the details race. Removing the component-level duplicates is left to a later test-cleanup pass, because an unedited characterization net is the safety argument for this change.

## Risks / Trade-offs

- **A behavior slip in a verbatim move.** Mitigation: every slice runs the 8 specs in `src/components/Catalog` unedited (baseline 209 passing) plus `tsc`. The final slice runs the whole `catalog` project test target.
- **Effect-order drift across hooks.** Mitigation: D5 lists the only cross-concern order. The race and Favorites hand-off tests in `Catalog.spec.tsx` exercise the sensitive paths.
- **A wide prop surface on `CatalogResults` (about 25 props).** Accepted: it is private, and spreading `CatalogProps` would hide what the slot depends on, as `DetailsTabs` decided in F8.
- **Duplicate coverage until a test-cleanup pass.** Accepted, as noted in D7.

## Migration Plan

This is an internal refactor and needs no migration. The PR is one branch with a commit per slice. Rollback means reverting the PR, and no consumer, stored state or published API depends on the split.

## Open Questions

None.
