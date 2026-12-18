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
   no longer squeezes the name. Only the name's line count differs by size.
3. **Single-line name via the kit `Highlight` (`maxLines={1}`)**, whose
   `EllipsisTooltip` already shows the tooltip on overflow; the two-line case
   keeps `ClampedName`, which measures vertical clipping.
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
- Very wide screens get four wide cards; adding a fifth column is out of scope.
