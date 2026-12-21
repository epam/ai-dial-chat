Slicing strategy: one vertical slice — lib layout, then the app route, then docs.

## 1. Card identity (`libs/catalog`)

- [x] 1.1 `AppIdentity`: optional `type`, name on its own row (`ClampedName` for `sm`, `Highlight maxLines={1}` for `lg`), version on the meta row in both sizes; JSDoc updated.
  - Verification: `npm exec nx typecheck @epam/ai-dial-catalog`
- [x] 1.2 `Card`: stop passing `type`; `FavoriteCard`: stop passing `lastUsed`, drop `lastUsedClassName`.
- [x] 1.3 Tests: `Card.spec.tsx` (no type label, version below the name), `FavoriteCard.spec.tsx` (name/version rows, no last-used, type label kept).
  - Verification: `npm exec nx test @epam/ai-dial-catalog`

## 2. Full width (`apps/chat`)

- [x] 2.1 `/catalog` route renders `<CatalogView isFullWidth />` in `apps/chat/src/app/app.tsx`.
  - Verification: browser check at 1920 px and 390 px (column counts in section 4).

## 3. Docs and verification

- [x] 3.1 `libs/catalog/README.md`: `AppIdentity` and `FavoriteCard` layout, `/catalog` full width.
  - Verification: `npm run validate:docs`
- [x] 3.2 Delta specs for `catalog-interface-classification` and `catalog-model-selector`; new `catalog-browse-layout`.
  - Verification: `npm run validate:specs`

## 4. 1600 px column and minimum card widths

- [x] 4.1 `Catalog`: content column + heading capped at 1600 px with `isFullWidth`; constants in `catalog-layout.ts` and `virtual-grid.ts`.
- [x] 4.2 `getColumnCount(width, isFullWidth)` with the 372 px minimum; `useScrollVirtualizer` passes `isFullWidth`.
- [x] 4.3 `useFavColumns(containerRef?)` with the 360 px minimum; `Favorites` and `FavoritesSkeleton` pass their section ref.
- [x] 4.4 Tests: `utils/tests/card-grid.spec.ts`, `utils/tests/use-fav-columns.spec.tsx`, updated `CardGridSkeleton.spec.tsx` and `Favorites.spec.tsx`.
  - Verification: `npm exec nx test @epam/ai-dial-catalog`; browser at 390, 1440, 1920, 2560 px.
- [x] 4.5 README and delta specs (`catalog-favorites-strip`, `catalog-loading-state`, `catalog-browse-layout`).

## 5. Other card pages

- [x] 5.1 `Projects`: content column capped at 1600 px, grid `auto-fill` with a 372 px minimum.
- [x] 5.2 `ScheduledTasks`: page column capped at `gridLayout.maxWidth`; defaults 1600 px and 372 px.
- [x] 5.3 READMEs and delta specs (`projects-page-ui`, `scheduled-tasks-page-ui`).
  - Verification: `npm exec nx run-many -t test,typecheck,lint -p @epam/ai-dial-projects @epam/ai-dial-scheduled-tasks`; browser at 1920 and 2560 px.

- [ ] 3.3 Slice check: `npm run verify:changed`
