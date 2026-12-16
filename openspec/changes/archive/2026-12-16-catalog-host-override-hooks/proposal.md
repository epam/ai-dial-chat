## Why

A host that embeds `@epam/ai-dial-catalog` with its own design today reaches several catalog elements only through hashed CSS-module classes (`[class*="_card_"]`, `[class*="_panel_"]`), Tailwind utilities the library happens to use (`.px-6`), class-less markup (`[role="menu"]:not([class])`) or prop tricks (an empty `titles.pageTitle`). Each of those breaks silently on the next package release. An audit of such a host's catalog overrides found the gaps below; each has a small, additive fix in `libs/catalog`:

- The empty favorite star on a grid card appears only under `@media (hover: hover)` on `:hover` (`libs/catalog/src/components/CardGrid/CardGrid.module.scss`), so keyboard users never see the star they focus and touch users never see it at all. This is an accessibility bug every host inherits.
- The Favorites strip, the details panel, its Manage trigger and the phone Create sheet have no public class (`libs/catalog/src/constants/public-class-names.ts` lists five elements), so a host cannot adjust the strip's top padding, the panel or the trigger without hashed or kit-internal selectors.
- The details panel's sections hardcode a 24px inline padding (`px-6` in `Header.tsx`, `DetailsTabs.tsx`, `Content.tsx`, …); a host that wants 16px on phones has to override a Tailwind class.
- With an empty `titles.pageTitle` the heading row still renders an empty `<h1>` (`Catalog.tsx`), which a host keeps only so that `justify-between` pushes Create to the end. An empty heading is an accessibility defect.
- `CatalogCardRenderProps` carries no favorite state, so a host card drawn with `renderCard` cannot render the star without wiring the host's own favorites rule and toggle into it.

## What Changes

- **Star reveal.** The empty star of a grid card is also shown while keyboard focus is inside the card (`:has(:focus-visible)`; pointer focus does not count, so a click changes nothing). Its resting opacity reads `--cat-card-empty-star-opacity` (default `0`), so a host can show it at rest on touch devices; the library sets no value, so the default look stays as it is.
- **Public classes.** `CATALOG_CLASS` gains `favorites` (`dial-catalog-favorites`, the strip's `section` and the skeleton strip's `section`), `detailsPanel` (`dial-catalog-details-panel`, the details `SideDrawer` panel), `detailsManageTrigger` (`dial-catalog-details-manage-trigger`, the Manage menu button), `createMenu` (`dial-catalog-create-menu`, the phone Create sheet's `role="menu"`) and `createMenuSearch` (`dial-catalog-create-menu-search`, the sheet's search row).
- **Details inline padding.** The details panel's section padding reads `var(--cat-details-padding-inline, 1.5rem)` instead of a fixed `px-6`; a host sets the variable (for example on `.dial-catalog-details-panel` in a media query). Unset, the panel looks as before.
- **No empty heading.** With an empty `titles.pageTitle` the heading row renders no `<h1>`; Create keeps its place at the row's end (`ms-auto`).
- **Favorite state for `renderCard`.** `CatalogCardRenderProps` gains `isStarred`, `isFavoriteVisible` and `onToggleFavorite?: (isStarred: boolean) => void`, wired to the grid's existing `onToggleFavorite` and `isFavoriteVisible` (absent in a read-only grid or when the rule hides the star).
- README of `libs/catalog` documents the new classes, the variable and the new render props.
- No **BREAKING** change. A host that matched class-less markup (`[role="menu"]:not([class])`) stops matching once the menu carries its class and moves to the new class; that selector was never a contract.

Non-goals:

- New props to restyle the Manage trigger (variant, icon); the public class is the hook for now.
- Controlled search query or view mode, a `hideFavorites`/`hideTabs` prop, external filters in the empty state, and list-row selection variables (other audit items; not needed once the hacks above go, or cosmetic).
- The Favorites StrictMode height fix: already in the library (`Favorites.spec.tsx`, "releases the wrapper height under StrictMode"); hosts drop their override on upgrade.
- Host adoption, which happens in each host's repository after release.

## Capabilities

### New Capabilities

- `catalog-host-overrides`: the grid star's keyboard reveal and resting-opacity variable, the details panel's inline padding variable, and the heading row without an empty `<h1>`.

### Modified Capabilities

- `catalog-card-slot`: the card receives favorite state and a toggle besides the cell state and the open action.
- `lib-public-class-names`: the catalog stamps five more public classes (strip, details panel, Manage trigger, Create sheet menu and search).

## Alternatives considered

| Option | Verdict |
| --- | --- |
| **A. Do nothing; hosts keep their hashed/utility selectors.** Baseline. | Rejected: the selectors break on any internal refactor and two of the gaps are accessibility defects every host ships. |
| **B. Props per override (`favoritesPaddingTop`, `detailsPaddingInline`, `manageTriggerVariant`, …).** | Rejected: grows the API per host request and cannot express responsive values without the host reading the viewport. |
| **C. Fix the two accessibility defects in place, stamp public classes, expose one CSS variable for the panel padding, and pass favorite state to `renderCard`.** | Chosen: follows the existing public-class contract (`openspec/lib-styling-guide.md`) and the `--cat-*` variable convention, each item is small and additive. |

## Impact

- `libs/catalog`: `src/constants/public-class-names.ts`, `src/components/CardGrid/CardGrid.module.scss`, `src/components/CardGrid/CardRowRenderer.tsx`, `src/models/card-props.ts`, `src/components/Favorites/Favorites.tsx`, `src/components/Favorites/FavoritesSkeleton.tsx`, `src/components/Details/DetailsPanel.tsx` and the section files that hardcode `px-6` (`Header.tsx`, `DetailsTabs.tsx`, `DetailsTabSkeleton.tsx`, `TabsContent/Content.tsx`, `TabsContent/Overview.tsx`, `Credentials/CredentialsManagementPanel/CredentialsManagementPanel.tsx`), `src/components/Details/Header/HeaderManageSlot.tsx`, `src/components/Catalog/CreateMenuSheet.tsx`, `src/components/Catalog/Catalog.tsx`, `README.md`.
- Shared libs: `libs/catalog` only; no provider, context, state, i18n string, feature flag or endpoint. Host integration stays outside the lib: the host writes CSS against the public classes and variable, and passes its own card.
- Loading: the Favorites skeleton strip carries the same `dial-catalog-favorites` class, so a host's padding applies to both and the hand-off does not jump. No new loaded surface.
- `apps/chat`: no visible change (it passes a non-empty `titles.pageTitle`, sets no padding variable and draws no host card).

## Acceptance criteria

- A grid card's empty star is visible while keyboard focus is inside the card; at rest it stays hidden on every device unless the host sets `--cat-card-empty-star-opacity`.
- Each new class is on exactly the element named, in every state, with guard tests.
- With `--cat-details-padding-inline` unset the panel's sections keep 24px inline padding; with it set they use it.
- `Catalog` with `titles={{ pageTitle: '' }}` renders no `<h1>` and keeps Create at the row's end; with a title it renders as before.
- `renderCard` receives `isStarred`, `isFavoriteVisible` and an `onToggleFavorite` that reports `(item.id, isStarred)`; it is absent in a read-only grid or when the rule hides the star.
- Existing `@epam/ai-dial-catalog` suites pass; `tsc`, ESLint, Prettier, `npm run validate:docs` and `npm run validate:specs` pass.

## Rollback and compatibility

Additive. To revert, drop the new classes, the variable (back to `px-6`), the empty-title branch and the three render props; restore the star CSS. Hosts that adopted the classes or the variables fall back to the old look; the star revert only re-hides the star for keyboard users and for hosts that set the resting opacity.
