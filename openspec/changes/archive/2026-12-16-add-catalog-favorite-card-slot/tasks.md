# Tasks

Slicing strategy: vertical. Slice 1 delivers the slot end to end in `Favorites` (types, cell, rendering) with its spec; slice 2 forwards it through `Catalog` and exports the type; slice 3 documents it and runs the guards. Adopting the slot in a host (pg-chat) is a separate change in that repository.

## 1. Favorite card slot in `Favorites`

- [x] 1.1 Add `CatalogFavoriteCardRenderProps` to `libs/catalog/src/models/card-props.ts` (JSDoc on every field) and `renderFavoriteCard?: (props: CatalogFavoriteCardRenderProps) => ReactNode` to `FavoritesProps` in `libs/catalog/src/models/favorites.ts`.
  - Verification: `npx tsc --noEmit -p libs/catalog/tsconfig.lib.json`
- [x] 1.2 Add the private `libs/catalog/src/components/Favorites/FavoriteCardSlot.tsx`: a `div` cell with `data-card-id`, `CATALOG_CLASS.favoriteCard` and `min-w-0` that holds `isLeaving`, adds `styles.cardLeaving` while leaving, reports `onToggleFavorite(item.id, false)` on its own `animationend` and `true` at once, and calls `renderFavoriteCard` with the props of the spec.
- [x] 1.3 In `libs/catalog/src/components/Favorites/Favorites.tsx`, render `FavoriteCardSlot` with the same key in place of `FavoriteCard` when `renderFavoriteCard` is set.
- [x] 1.4 Unit tests in `libs/catalog/src/components/Favorites/tests/FavoriteCardSlot.spec.tsx` and `Favorites.spec.tsx`: the slot replaces `FavoriteCard`; the absent slot keeps it; the cell carries `data-card-id` and `dial-catalog-favorite-card`; `isSelected`; `onClick` opens the item and is absent without a handler; `onToggleFavorite` absent when `isFavoriteVisible` is false; unstar marks the card leaving and reports only after the cell's own `animationend`, not a child's; star reports at once.
  - Verification: `npm run test:file -- libs/catalog/src/components/Favorites/tests/FavoriteCardSlot.spec.tsx libs/catalog/src/components/Favorites/tests/Favorites.spec.tsx libs/catalog/src/components/Favorites/tests/FavoriteCard.spec.tsx`

## 2. Forward through `Catalog` and export

- [x] 2.1 Add `renderFavoriteCard` to `CatalogProps` in `libs/catalog/src/models/catalog-props.ts`, forward it from `libs/catalog/src/components/Catalog/Catalog.tsx` to `Favorites`, and export `CatalogFavoriteCardRenderProps` from `libs/catalog/src/index.ts`.
- [x] 2.2 Test in `libs/catalog/src/components/Catalog/tests/Catalog.spec.tsx` that `Catalog` with favorites and `renderFavoriteCard` draws the strip's cards with it.
  - Verification: `npm run test:file -- libs/catalog/src/components/Catalog/tests/Catalog.spec.tsx`
- [x] 2.3 Run `npm run verify:changed` for the slice.
  - Result (2026-12-16): affected typecheck and lint pass; the only test failures are the three `/bin/sh` cases in `libs/chat-hooks/src/catalog/tests/deployment-endpoint-url.spec.ts`, which cannot spawn a POSIX shell on Windows and are unrelated to this change.

## 3. Documentation and guards

- [x] 3.1 Document `renderFavoriteCard` in `libs/catalog/README.md` next to `renderCard` (props, the cell the library keeps, the unstar fade-out, `useCallback`, a compiling example), and verify `npm run validate:docs` and `npm run validate:specs` pass.
- [x] 3.2 Architecture guard: verify by search that the diff under `libs/catalog` adds no `/api` path, generated-client or server-api import, app context, auth or storage access, feature flag, route knowledge or host name (no mention of pg-chat in library code).
- [x] 3.3 RTL check: verify the diff adds no physical-direction utility in `libs/**` (`git diff origin/development -- libs | grep -E '^\+.*\b(ml|mr|pl|pr|left|right)-'` returns nothing). No i18n keys are added, so `en.json` is untouched.
- [x] 3.4 Close the change with one `npm run verify:full`.
  - Result (2026-12-16): stopped at `@epam/chat-api:typecheck` with errors in `apps/chat-api` that this branch does not touch; `@epam/ai-dial-catalog` typecheck, lint and tests pass, and the format check flags only two untouched `.github/instructions` files.
