## MODIFIED Requirements

### Requirement: On desktop the favorites are a paginated grid

`Favorites` (`libs/catalog/src/components/Favorites/Favorites.tsx`) SHALL, at or above the desktop breakpoint (`useIsMobile` from `@epam/ai-dial-chat-shared` is `false`), render the favorites sorted by `updatedAt` (newest first) as a grid whose page holds two rows and whose column count comes from `useFavColumns` (`libs/catalog/src/utils/use-fav-columns.ts`): as many cards of at least 360 px (`FAVORITE_CARD_MIN_WIDTH`), 20 px apart, as fit in the width of the strip itself, measured with a `ResizeObserver`, not the window width. Within the full-width catalog at a 1920px viewport that is four columns. When the favorites outnumber one page, the strip header SHALL show a pager — previous and next `GhostIconButton`s with RTL-mirrored chevrons and a `page / total` counter — and each page change SHALL remount the page's cards so their fade-in replays. The grid and section heights SHALL be locked to the first page's size so a shorter last page does not shift the layout.

#### Scenario: The desktop grid pages through the favorites

- **WHEN** ten favorites render in a 1520px-wide strip (four columns, eight cards per page)
- **THEN** the first page shows eight cards and the counter reads `1 / 2`, and pressing next shows the remaining two cards with the counter at `2 / 2`

#### Scenario: A narrower strip drops columns

- **WHEN** the strip is 1040px wide
- **THEN** it shows two columns, each card at least 360px wide
