## Context

`Catalog` already supports `isFullWidth` (cap removal plus a matching first-paint
column guess in `useScrollVirtualizer`); only the `/catalog` route did not pass
it. `AppIdentity` is the identity block shared by the Browse `Card` and
`FavoriteCard`.

## Decisions

1. **Turn on the existing prop at the route** rather than changing the lib
   default: other hosts and the picker modals keep today's layout.
2. **One layout in `AppIdentity` for both sizes** — name row, then meta row
   (version, last-used, trailing). The 66:34 split goes away, so a long version
   no longer squeezes the name.
3. **Single-line name via the kit `Highlight` (`maxLines={1}`)**, whose
   `EllipsisTooltip` already shows the tooltip on overflow; the two-line case
   keeps `ClampedName`, which measures vertical clipping. The caller chooses
   the line count with `isNameOneLine` rather than deriving it from `size`:
   `PromptParametersPopup` (`libs/prompts`) also renders `AppIdentity` at
   `lg` and keeps wrapping long prompt names onto two lines; only
   `FavoriteCard` asks for one.
4. **`type` optional instead of a visibility flag**: the card simply omits it;
   `AppIdentityTypography.typeClassName` still applies when a type is passed.
5. **`lastUsed` stays on `AppIdentity` and `CatalogItem`** (hosts may still use
   them); only `FavoriteCard` stops passing it, and its now-unused
   `lastUsedClassName` prop is dropped (`libs.md`: every declared prop must be
   read).

## Risks

- Height: removing the type line (≈20 px) offsets the version line, so a
  two-line name plus version fits the old identity height and `CARD_HEIGHT`
  stays 248.
- Above 1920 px the 1600 px cap leaves side gutters by design, so cards never
  stretch.

## Follow-up: 1600 px column and minimum card widths

6. **Cap the content column, not the scroller.** `Catalog` wraps the scroll
   body's children in a column (`CONTENT_COLUMN_CLASS`) that takes
   `FULL_WIDTH_CONTENT_CAP_CLASS` (`mx-auto max-w-[1600px]`) when full width,
   and the heading row takes the same cap; the scrollbar stays at the edge.
7. **Columns from a minimum width**: `floor((w + gap) / (min + gap))`, at least
   one. 372 px for Browse cards and 360 px for Favorites give 3 and 4 columns
   at 1920 px (content 1520–1536 px). A single column below the minimum is the
   designer's "no min width on mobile".
8. **Pickers keep the breakpoints for the grid.** At ≤1200 px modal width a
   372 px minimum would drop them from 3 to 2 columns; the min-width rule is
   tied to `isFullWidth`. Favorites use 360 px everywhere — their one-line
   name needs the width, and the old window-based 4 columns were too narrow
   inside a modal.
9. **`useFavColumns` measures the strip** through an optional ref and a
   `ResizeObserver` (window width without one), so the sidebar state and the
   1600 px cap are taken into account.

## Follow-up: other card pages

10. **Projects and Scheduled tasks follow the catalog**: one centred 1600 px
    column for heading, toolbar and cards, and a 372 px minimum card width.
    Both are lib defaults (`Projects` had a hardcoded 1116 px cap and three
    columns; `ScheduledTaskCardGrid` already took `gridLayout`, so only its
    defaults change and a host can still override them). There is no
    standalone artifacts page in this repo: project outputs render inside the
    748 px project view column, not a card grid, so nothing changes there.
