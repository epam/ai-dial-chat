## Context

`Favorites` (`libs/catalog/src/components/Favorites/Favorites.tsx`) renders each favorite as a built-in `FavoriteCard` (`FavoriteCard.tsx`). Besides drawing the card, `FavoriteCard` carries pieces of the strip's own behaviour:

- `data-card-id` on its root, which the strip's FLIP reposition and the mobile row pager read with `querySelectorAll('[data-card-id]')`;
- the public `dial-catalog-favorite-card` class, which hosts already target (pg-chat pads the strip on mobile through `section:has(.dial-catalog-favorite-card)`);
- a local `isStarred`/`isLeaving` state: unstarring flips the star, plays `cardLeaving` (`Favorites.module.scss`) and reports `onToggle(id, false)` only on the root's `animationend`, so the strip removes the card after it has faded out.

The strip itself owns paging, keys (`${favPage}-${item.id}` in the paged grid, `item.id` in the row), the page fade-in (`.gridPage > *`), the row snap (`*:snap-start`), the height lock and the skeleton hand-off.

The grid already has a host card slot, `renderCard` (`CardRowRenderer.tsx`), where the grid keeps the cell, its size and the virtualization and the host draws the card.

## Goals / Non-Goals

**Goals:**

- Let a host draw favorite cards with its own design through one render prop, mirroring `renderCard`.
- Keep every behaviour of `catalog-favorites-strip` (paging, keys, FLIP, row pager, animations) in the library, for built-in and host cards alike.
- No change for hosts that do not pass the prop.

**Non-Goals:**

- Flags on `FavoriteCard`, a second built-in variant, or new fields on `CatalogItem`.
- A height prop: the strip measures its cards and does not virtualize them.
- Changes to `FavoritesSkeleton`, the pager or the sort order.

## Decisions

### D1. A whole-card render prop, not a narrower slot

The host's card differs in structure (no type caption, an owner line, no version), not only in one line, so a "subtitle" slot would be the first of several. A whole-card render prop is the same seam as `renderCard` and `renderToolbar`, so hosts learn one pattern.

Alternative: a `renderFavoriteMeta(item)` slot inside `AppIdentity`. Rejected: it keeps the built-in layout (52px icon, type line, version) that the host wants to change, and every next design change would need another slot.

### D2. The library keeps a cell around the host's node

A private `FavoriteCardSlot` renders a `div` with `data-card-id`, `CATALOG_CLASS.favoriteCard` and `min-w-0`, and puts the host's node inside. It sits where `FavoriteCard` sits today, with the same key, so it is the direct child of the grid: the page fade-in, the row snap and the 328px row column apply to it unchanged, and the FLIP code finds it by `data-card-id`. The cell adds no role, label or tab stop.

Alternative: ask the host to put `data-card-id` and the class on its own root. Rejected: it moves strip internals into every host and fails silently (no FLIP, broken row pager) when a host forgets.

### D3. The cell owns the unstar fade-out

`FavoriteCardSlot` holds `isLeaving`. The host's card gets `onToggleFavorite(isStarred)`; `false` sets `isLeaving`, adds `cardLeaving` to the cell and waits for the cell's own `animationend` (`event.target === event.currentTarget`, as `FavoriteCard` does) before calling the strip's `onToggleFavorite(item.id, false)`. `true` reports at once. While leaving, the card gets `isStarred: false`, `isLeaving: true` and no `onClick`. The animation and `pointer-events: none` stay in `Favorites.module.scss`.

Alternative: let the host call the strip's callback directly. Rejected: the card would vanish without the fade-out the built-in card has, and each host would re-implement the timing.

### D4. What the card receives

`CatalogFavoriteCardRenderProps` (in `src/models/card-props.ts`, next to `CatalogCardRenderProps`): `item`, `isSelected`, `isStarred`, `isLeaving`, `isFavoriteVisible` (resolved boolean, `true` without a rule), `onToggleFavorite?: (isStarred: boolean) => void` (absent when the star is not offered) and `onClick?: () => void` (absent without a handler or while leaving). No `query`: the strip is not filtered by search today and `Favorites` receives none. The selected look of the built-in card (`.selectedCard`) is not applied to a host card; the host draws its own from `isSelected`.

### D5. Threading and memoization

`Catalog` forwards `renderFavoriteCard` to `Favorites` untouched; `Favorites` is public, so its props get the field too. The strip is not memoized per row, so a new function only costs a redraw of the visible favorites; the README and the spec still ask the host to `useCallback` it, as for `renderCard`.

### Architecture guard

The library learns nothing about a host: the host passes a function and resolves any extra data (for pg-chat, the item's owner) in its own adapter (`CatalogView` there). No endpoint, client, context, storage or host name enters `libs/catalog`.

### Loading state

No new loaded surface. While favorites load, `Catalog` keeps showing `FavoritesSkeleton` (`catalog-loading-state`); the slot applies only once the strip renders its items.

## Risks / Trade-offs

- [A host card much taller than the skeleton rows makes the skeleton-to-strip hand-off jump] → The strip already measures its content after the hand-off; the README tells hosts the skeleton keeps the built-in rows. A skeleton slot can follow if a host needs it.
- [A host card that ignores `isLeaving` stays clickable during the 180ms fade-out] → The cell has `pointer-events: none` while leaving (`cardLeaving`), and `onClick` is absent.
- [A host's own animations bubble `animationend` to the cell] → The cell only reacts when the event's target is the cell itself.

## Migration Plan

Additive; ships in the next `@epam/ai-dial-catalog` release. Hosts adopt it by passing the prop. Rollback: remove the prop and `FavoriteCardSlot`; hosts fall back to `FavoriteCard`.

## Open Questions

None.
