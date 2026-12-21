## Why

`Catalog` in `libs/catalog/src/components/Catalog/Catalog.tsx` is 1206 lines and the largest component left in `libs/catalog`. It is the follow-up of F20 (`split-catalog-view-publishing`) in the frontend refactoring plan.

One function body mixes seven concerns:

- default copy for `titles`, and the sort options built from it;
- the controlled/uncontrolled browse state: query, sort key, topic filters, folder selection and active tab, plus the tabs, topic options and folder tree derived from `items`;
- the five-step results pipeline (sort → search → topics → folder → tab) and the per-tab counts, which are recomputed inline in the JSX;
- the Favorites strip lifecycle: skeleton timing, the rendered/leaving flags and the skeleton hand-off;
- the details panel state machine (about 200 lines): selection, open/close animation timing, the request token, the post-auth retry loop, `initialDetailsItemId`, and the sync with corrected `items`;
- grid/list view mode, including deferred mounting of the list;
- the results slot JSX: skeleton, the custom, personal and default empty states, and the grid and list.

Any change to one concern means reading a file where most of the code is unrelated. `catalog-details-decomposition` already split `DetailsPanel` and `Header` with private hooks next to the component; `Catalog` is the one catalog component that still holds everything.

## What Changes

The code moves verbatim into private modules. The public API and the rendered output stay the same.

- `components/Catalog/hooks/useCatalogBrowseState.ts`:
  - query, sort key, topic filters, folder selection and active tab, each as `prop ?? internal`, with the change handlers that update the internal state and notify the host;
  - the non-hidden items, topic options, tabs and folder tree;
  - the first-tab default effect.
- `components/Catalog/hooks/useCatalogResults.ts`: the sort/search/topic/folder/tab pipeline, and a memoised per-tab count map (today it is recomputed inline for each tab on every render).
- `components/Catalog/hooks/useCatalogDetails.ts`:
  - selected item, open flag, fetched details and loading flag;
  - the close timeout and its unmount cleanup;
  - the request token and pending-item refs;
  - `fetchDetails`, open, close, and `retryDetailsUntil` with `POST_AUTH_REFRESH_ATTEMPTS`/`POST_AUTH_REFRESH_DELAY_MS`;
  - the login, logout and repair wrappers;
  - the `initialDetailsItemId` effect, the items-sync effect and the open-on-next-frame effect;
  - `detailsPanelItem`. `Catalog` computes the panel's starred flag from `detailsPanelItem` and the favorites.
- `components/Catalog/hooks/useCatalogFavoritesStrip.ts`: non-hidden favorites, Favorites skeleton timing, the rendered/hand-off/leaving state and the strip's visibility rule.
- `components/Catalog/hooks/useCatalogViewMode.ts`: view mode, the list mount state, the view-mode intent and change handlers. `ListMountState` moves to `src/types/view-mode.ts`.
- `components/Catalog/CatalogResults.tsx`: the results slot (skeleton, custom/personal/default empty state, `CardGrid`, `ListView`), with the choice of empty-state copy and the `cardGridTitles`/`cardMarkdownLabels` memos it alone uses.
- `src/utils/catalog-titles.ts`: `resolveCatalogTitles(titles)`, a pure function that returns every default string, including the per-tab empty copy, and the sort options that `Catalog` resolves inline today.
- `Catalog.tsx` keeps the prop destructuring, the hook calls, the heading and Create button, the Favorites row, the toolbar, the tab row and the `DetailsPanel` forwarding.
- New unit specs for every new hook and `resolveCatalogTitles`.
- The "Only the active details request may update panel state" requirement of `catalog-item-details-fetch` names `useCatalogDetails` as the owner of the request token, instead of `Catalog.tsx`.

No new user-visible strings. No i18n impact. No loading surface is added or changed: the existing Browse and Favorites skeletons move unchanged with their concerns.

## Non-goals

- No change to `CatalogProps`, `ToolbarProps` or any other export of `@epam/ai-dial-catalog`. No new prop and no new public `dial-*` class.
- `DetailsPanel` prop forwarding stays explicit. Spreading a picked prop bag would shorten `Catalog.tsx` but loosen the type check on what reaches the panel.
- `CatalogPickerModal`, `Toolbar` and `apps/chat` `CatalogView` are not touched. They do not reuse the new hooks.
- Catalog specs are not rewritten or moved: `Catalog.spec.tsx` and `Catalog.mobile.spec.tsx` serve as the characterization net.

## Capabilities

### New Capabilities

- `catalog-component-decomposition`: which private module owns each concern of `Catalog`, and the guarantee that the split preserves behavior, effect order and the public API.

### Modified Capabilities

- `catalog-item-details-fetch`: the "Only the active details request may update panel state" requirement names `useCatalogDetails` (private to `Catalog`) as the holder of the request token and the pending-item ref. The behavior is unchanged.

## Impact

- **Code:** `libs/catalog/src/components/Catalog/` (one component, one new component, five new hooks), `libs/catalog/src/utils/catalog-titles.ts`, and their specs. No other project changes.
- **Library isolation:** the change stays inside `libs/catalog` and adds no host knowledge. Every host integration still arrives through the existing `CatalogProps` callbacks (`onFetchDetails`, `onLogin`, `onLogout`, `onRepair`, `on*Change`).
- **Bundle:** none expected. The modules are imported statically by `Catalog`, as the code is today.
- **Rollback:** non-breaking. Reverting the commit restores the single file, and no consumer or stored state depends on the split.

## Alternatives considered

- **Leave it (baseline).** The cost of reading the file grows with every catalog feature. The F8 split of `DetailsPanel` showed that the same pattern pays off in this lib.
- **Private hooks next to the component (chosen).** This follows `libs/catalog/src/components/Details/hooks/useDetailsPublish.ts` from F8 and keeps each concern testable in isolation.
- **A `CatalogContext` provider.** Rejected. Only direct children read this state, and a context adds a re-render surface to the virtualised grid for no gain.
- **Move the state machine to `libs/chat-hooks` or the host.** Rejected. It would change the public API, and every host would have to re-implement the details race guard.

## Acceptance criteria

- `Catalog.tsx` has at most about 620 lines (about 190 of them are the explicit prop destructuring and the `DetailsPanel` forwarding this change keeps), and no new module has more than about 310.
- `libs/catalog/src/components/Catalog/tests/Catalog.spec.tsx` and `Catalog.mobile.spec.tsx` pass and are byte-identical to `development`.
- Every new hook, and `resolveCatalogTitles`, has its own spec. The `useCatalogDetails` spec covers the close/reopen race, a late response after close, and the post-auth retry bail-out.
- `libs/catalog` `src/index.ts` exports exactly the same names as before.
- Lint, typecheck and tests pass for `catalog`. `npm run validate:docs` and `npm run validate:specs` pass.
