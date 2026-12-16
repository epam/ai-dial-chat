# Tasks

Slicing strategy: vertical, one host gap per slice, each verifiable on its own. Host adoption is a separate change in each host's repository.

## 1. Grid star reveal

- [x] 1.1 In `libs/catalog/src/components/CardGrid/CardGrid.module.scss`, show `.emptyStarHidden` on `.card:has(:focus-visible)` and read its resting opacity from `--cat-card-empty-star-opacity` (default `0`), keeping the hover rule and the reduced-motion rule.
  - Verification: `npm run test:file -- libs/catalog/src/components/CardGrid/tests/CardGrid.spec.tsx`

## 2. Public classes

- [x] 2.1 Add `favorites`, `detailsPanel`, `detailsManageTrigger`, `createMenu` and `createMenuSearch` to `libs/catalog/src/constants/public-class-names.ts` and stamp them in `Favorites.tsx`, `FavoritesSkeleton.tsx`, `DetailsPanel.tsx`, `Details/Header/HeaderManageSlot.tsx` and `Catalog/CreateMenuSheet.tsx`.
- [x] 2.2 Guard tests that each class is on its element.
  - Verification: `npm run test:file -- libs/catalog/src/components/Favorites/tests/Favorites.spec.tsx libs/catalog/src/components/Details/tests/DetailsPanel.shell.spec.tsx libs/catalog/src/components/Details/Header/tests/Header.manage-menu.spec.tsx libs/catalog/src/components/Catalog/tests/CreateMenuSheet.spec.tsx`

## 3. Details inline padding variable

- [x] 3.1 Add a class-name constant for `px-[var(--cat-details-padding-inline,1.5rem)]` and use it in place of `px-6` in `Header.tsx`, `DetailsTabs.tsx`, `DetailsTabSkeleton.tsx`, `TabsContent/Content.tsx`, `TabsContent/Overview.tsx` (default `sectionContainerClassName`), `Credentials/CredentialsManagementPanel/CredentialsManagementPanel.tsx`, `ApplicationCredentials/ApplicationCredentials.tsx`, `ApplicationCredentials/ApplicationCredentialsSkeleton.tsx` and `DetailsPanel.tsx`; leave nested indents alone.
  - Verification: existing Details suites, `npm run test:file -- libs/catalog/src/components/Details`

## 4. Heading row without an empty heading

- [x] 4.1 In `libs/catalog/src/components/Catalog/Catalog.tsx`, render the `<h1>` only for a non-empty `titles.pageTitle` and give the Create wrapper `ms-auto`; test both cases in `Catalog.spec.tsx`.
  - Verification: `npm run test:file -- libs/catalog/src/components/Catalog/tests/Catalog.spec.tsx`

## 5. Favorite state for `renderCard`

- [x] 5.1 Add `isStarred`, `isFavoriteVisible` and `onToggleFavorite?` to `CatalogCardRenderProps` (`libs/catalog/src/models/card-props.ts`) and pass them from `libs/catalog/src/components/CardGrid/CardRowRenderer.tsx`; test toggling, read-only and a hiding rule in `CardGrid.spec.tsx`.
  - Verification: `npm run test:file -- libs/catalog/src/components/CardGrid/tests/CardGrid.spec.tsx`

## 6. Documentation and guards

- [x] 6.1 README: new rows in "Public class names", the `--cat-details-padding-inline` variable, the empty-title behaviour, the new `renderCard` props; `npm run validate:docs` and `npm run validate:specs` pass.
- [x] 6.2 Architecture guard and RTL check on the `libs/catalog` diff (no host knowledge, no physical-direction utilities).
- [x] 6.3 Lint, typecheck and the full `@epam/ai-dial-catalog` test target pass.
