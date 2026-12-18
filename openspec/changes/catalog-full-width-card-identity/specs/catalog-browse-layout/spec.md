## ADDED Requirements

### Requirement: The catalog page renders Browse content at full width

The `/catalog` route in `apps/chat/src/app/app.tsx` SHALL render `CatalogView` with `isFullWidth`, so the Browse card grid and list view span the content area instead of the centered column capped at 1180 px (`RESULTS_WIDTH_CAP_CLASS` in `libs/catalog/src/constants/catalog-layout.ts`). The 32 px side padding stays. The column count keeps following the container width through `getColumnCount`, so a wide screen shows four card columns once the grid area reaches the four-column threshold. The catalog picker modals (`CatalogPicker`, the skill selector overlay) SHALL keep the cap: the modal is at most 1200 px wide.

#### Scenario: A wide screen fills the row

- **GIVEN** a desktop viewport 1920 px wide
- **WHEN** the user opens `/catalog`
- **THEN** the card grid spans the content area beside the navigation sidebar with four columns and no empty gutters
- **AND** the list view spans the same width

#### Scenario: Pickers keep the cap

- **WHEN** the model picker or the prompt picker opens
- **THEN** its Browse content keeps the 1180 px cap

### Requirement: Browse cards put the version under a two-line name

The Browse grid `Card` (`libs/catalog/src/components/CardGrid/Card.tsx`) SHALL render no type label in its identity block. The name SHALL take the whole row and wrap onto at most two lines, showing the full name in a tooltip once clipped. The version SHALL sit on its own line directly below the name, on one line, truncated with an overflow tooltip when it does not fit. The card height (`CARD_HEIGHT`) does not change.

#### Scenario: Long name and long version

- **WHEN** a card renders the name "Anthropic Claude Haiku 4.5" and the version "20251001-v1:0"
- **THEN** the name wraps onto at most two lines across the full row
- **AND** the version is on the line below it, on one line
- **AND** no type label is shown

### Requirement: Favorites cards show the name and version on one line each

`FavoriteCard` (`libs/catalog/src/components/Favorites/FavoriteCard.tsx`) SHALL keep the type label above the name, render the name on one line with an ellipsis and a tooltip once clipped, and render the version on one line below it with the favorite star at the end of that row. It SHALL NOT render the last-used time, and `FavoriteCardProps` SHALL NOT declare `lastUsedClassName`.

#### Scenario: A favorite card

- **WHEN** a favorite with type Agent, name "DIAL ChatHub", version "Gemini 3.5 Flash" and `lastUsed` "2 days ago" renders
- **THEN** it shows "Agent" above "DIAL ChatHub", the version below on one line, and the star at the end of the version row
- **AND** "2 days ago" is not shown
