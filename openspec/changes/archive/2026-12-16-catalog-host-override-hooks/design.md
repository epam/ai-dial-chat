## Context

`libs/catalog` already offers hosts render slots (`renderCard`, `renderToolbar`, `renderDetailsIdentity`, …), `--cat-*` CSS variables through `*Colors` props, and five public classes (`CATALOG_CLASS`, contract in `openspec/specs/lib-public-class-names/spec.md` and `openspec/lib-styling-guide.md`). An audit of an embedding host's overrides found it still reaching for hashed module classes, Tailwind utilities, class-less markup and an empty `titles.pageTitle` where those hooks stop. This change closes the gaps that are small and additive; the proposal lists what it leaves out.

## Goals / Non-Goals

**Goals:**

- Remove the need for hashed-class and utility-class selectors in a host for the strip, the details panel, the Manage trigger and the phone Create sheet.
- Fix two accessibility defects every host inherits: the empty star that keyboard users cannot see and the empty `<h1>`.
- Let a host card drawn with `renderCard` show the star without host-side wiring of the favorites rule.
- No visible change for `apps/chat`.

**Non-Goals:**

- Restyling props for the Manage trigger, controlled query/view mode, `hideFavorites`/`hideTabs`, external filters in the empty state, list-row selection variables.

## Decisions

### D1. Star reveal in CSS, not a prop

Keyboard focus reveals the star for every host: `.card:has(:focus-visible) .emptyStarHidden` joins the existing hover rule in `CardGrid.module.scss`. `:focus-visible` rather than `:focus-within`, so a mouse click (which also moves focus) leaves the look exactly as before. Showing the star at rest on touch devices is a design choice, not a defect fix, so it is opt-in: the resting opacity reads `--cat-card-empty-star-opacity` (default `0`), which a host sets to `1` under `@media (hover: none)`. Alternatives: always showing it under `(hover: none)` in the library — rejected, it changes `apps/chat` on phones and tablets; an `isStarAlwaysVisible` prop — rejected, a CSS variable can follow a media query without the host reading the viewport.

### D2. Public classes on the existing elements

The classes go on the elements hosts already target: the strip's `<section>` (and the skeleton's, so spacing survives the hand-off), the `SideDrawer` panel (`className` beside `styles.panel`), the Manage `NeutralIconButton`, and the Create sheet's `role="menu"` and search row. They follow the `dial-catalog-*` naming, carry no declarations, and are guarded by tests as the existing five are. Alternative: a single class on the sheet root — rejected, the host needs the menu and the search row separately (different paddings) and would descend through kit markup again.

### D3. One CSS variable for the panel's inline padding

The 24px section padding becomes `px-[var(--cat-details-padding-inline,1.5rem)]` (a shared class-name constant in `src/constants/details.ts` or the nearest existing constants module, so the 13 sites cannot drift). The library never sets the variable, so there is no specificity contest with a host rule; the host sets it on `.dial-catalog-details-panel`, per media query when it wants a phone value. Alternatives: `px-4 desktop:px-6` in the library — rejected, it changes `apps/chat`'s phone layout without a design decision; a `detailsPaddingInline` prop — rejected, cannot be responsive without the host reading the viewport.

### D4. No `<h1>` for an empty title

`Catalog` renders the `<h1>` only when `titles.pageTitle` is non-empty and gives the Create wrapper `ms-auto`, so Create stays at the inline end with or without a heading. Hosts that relied on the empty heading for layout keep the same layout.

### D5. Favorite state in `CatalogCardRenderProps`

`CardRowRenderer` already holds `onToggleFavorite`, `isFavoriteVisible` and `isReadonly`; it passes `isStarred: item.isStarred === true`, `isFavoriteVisible` (false when read-only) and `onToggleFavorite` bound to the item (absent when not visible). The built-in card's optimistic local star state stays where it is; a host card renders from `item.isStarred`, which the host updates through its own favorites state. The callbacks are created per render inside the memoized row, which redraws only when its row props change, so no extra memoisation is needed.

### Architecture guard

All additions are presentation hooks. No endpoint, client, app context, storage, feature flag, route or host name enters `libs/catalog`.

### Loading state

No new loaded surface. `FavoritesSkeleton` gets the same public class as the strip; the grid and details skeletons are unchanged apart from the padding variable in `DetailsTabSkeleton`.

## Risks / Trade-offs

- [A host selector `[role="menu"]:not([class])` stops matching once the menu carries its class] → Documented in the README; the new class replaces it. It was never a contract.
- [Arbitrary-value Tailwind class missing from the built stylesheet] → The class is a static string in source, which the lib's Tailwind build scans; a test asserts the class on a section, and the package build is checked.
- [A host that never sets the variable keeps a star touch users cannot see] → Unchanged from today and documented in the README next to the variable; the keyboard fix applies regardless.

## Migration Plan

Additive; ships with the next `@epam/ai-dial-catalog` release. Hosts switch their hashed-class rules to the new classes and variable. Rollback per the proposal.

## Open Questions

None.
