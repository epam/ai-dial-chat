## Why

On wide screens the catalog's cards and list sit in a 1180 px column with empty
gutters, while the favorites strip above already spans the row. On the cards
themselves the version shares the name's line (66:34), so long names and long
versions both get cut, and the type label repeats what the active tab already
says. Favorites cards spend their meta row on a last-used time nobody reads.

## What Changes

- `/catalog` renders `CatalogView` with `isFullWidth`. Full width now means a
  centered 1600 px column for the heading and all content (favorites, toolbar,
  tabs, grid, list) — the whole screen at 1920 px, no stretching beyond.
- Columns come from a minimum card width instead of breakpoints: 372 px for
  Browse cards (full width only), 360 px for Favorites (measured on the strip,
  not the window). At 1920 px: 3 card columns, 4 Favorites columns; on the
  smallest phone one column with no minimum. Picker modals keep the 1180 px
  cap and the fixed grid breakpoints.
- `AppIdentity`: the name always takes the whole row; the version moves to the
  meta row below it in both sizes, one line, truncated with a tooltip. `type`
  becomes optional (no label when omitted). The name wraps onto two lines;
  the new `isNameOneLine` prop keeps it on one (`Highlight` with
  `maxLines={1}`). Only `FavoriteCard` passes it, so `PromptParametersPopup`
  (`libs/prompts`), which also renders `AppIdentity` at size `lg`, keeps
  wrapping long prompt names onto two lines.
- Browse `Card`: no type label (the Featured chip still follows the active
  tab); name up to two lines, version below on one.
- `FavoriteCard`: type label stays; name and version one line each; no
  last-used time; `lastUsedClassName` removed from `FavoriteCardProps`.

## Capabilities

### New Capabilities

- `catalog-browse-layout`: full-width Browse content on the catalog page and
  the name/version layout of Browse and Favorites cards.

### Modified Capabilities

- `catalog-interface-classification`: the Browse grid card no longer draws a
  type label; the list row and Featured chip still follow the active tab.
- `catalog-favorites-strip`: Favorites columns follow the strip width and a
  360 px minimum card width.
- `catalog-loading-state`: full-width placeholder columns follow the 372 px
  minimum instead of a four-column layout.
- `projects-page-ui`, `scheduled-tasks-page-ui`: 1600 px column and 372 px
  minimum card width.
- `catalog-model-selector`: the comparison with `AppIdentity` now describes
  the version-below-name layout.

- `Projects` and `Scheduled tasks` pages follow the same layout: a 1600 px
  centred column and a 372 px minimum card width (lib defaults).

## Impact

- `libs/catalog`: `AppIdentity`, `Card`, `FavoriteCard`, `Catalog` (content
  column), `getColumnCount`, `useFavColumns` (optional container ref), tests,
  README.
- `apps/chat/src/app/app.tsx`: one prop on the `/catalog` route.
- Public API: `AppIdentityProps.type` optional (non-breaking);
  `FavoriteCardProps.lastUsedClassName` removed (nothing in the repo passed it).
- No new strings, colors or server data, so no i18n, theming or skeleton change.
