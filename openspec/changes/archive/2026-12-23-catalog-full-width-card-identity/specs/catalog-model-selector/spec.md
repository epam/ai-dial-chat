## MODIFIED Requirements

### Requirement: The version label gets the row width the name leaves

A selector row renders the entity name followed by its version label. Because favorited agents routinely repeat a name (`DIAL ChatHub`, `DIAL ChatHub v2`), the version is often the only part of the row that tells two entries apart, so it SHALL NOT be capped at a fixed fraction of the row width.

`DeploymentSelectorPanel.tsx` SHALL lay the pair out in a wrapping flex line: the name keeps its natural width and truncates with its overflow tooltip when it alone exceeds the row, and the version takes the width the name leaves. When the pair no longer fits on one line, the version SHALL move onto a line of its own at full width rather than truncate — the row grows, and nothing is hidden behind a hover.

The version SHALL therefore carry no `max-w-*` cap and no `truncate`. This is a deliberate departure from the fixed-height rules used for cards and headers: `ItemHeader` caps the version at 30% of the row, and `AppIdentity` (catalog and Favorites cards) gives the name the whole row and puts the version on the meta row below it, on one line and truncated with its overflow tooltip. In Browse cards (`AppIdentity` size `sm`) the name wraps onto at most two lines (`line-clamp-2`, via the lib's `ClampedName`) and no type label is drawn above it; in Favorites cards (size `lg`) the type label stays, the name stays on one line (the kit `Highlight` with `maxLines={1}`), the version shares its row with the favorite star only, and no last-used time is shown. Either shows the full name in a tooltip only once it is clipped. The catalog list's Name cell (`NameCellRenderer`) wraps a long name the same way within its 60px row instead of truncating it to one line ([#9121](https://github.com/epam/ai-dial-chat/issues/9121)). A selector row is `h-auto` and can spend a second line instead.

#### Scenario: A version that fits is shown in full

- **WHEN** a row's name and version together fit the row width
- **THEN** both render on one line in full, with no ellipsis on the version, whatever fraction of the row the version occupies

#### Scenario: A version that does not fit wraps instead of truncating

- **WHEN** a row's name and version together exceed the row width
- **THEN** the version wraps onto its own line and stays fully readable without hovering, which is the only behaviour available on a touch device

#### Scenario: An empty version renders no element

- **WHEN** an item's `version` is an empty string
- **THEN** no version element is rendered, and the row is the name alone
