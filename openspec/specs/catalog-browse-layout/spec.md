# catalog-browse-layout Specification

## Purpose

Defines the full-width Browse content column on the catalog page and the name and version layout of `@epam/ai-dial-catalog` Browse and Favorites cards.

## Requirements

### Requirement: The catalog page renders its content in a 1600 px column

The `/catalog` route in `apps/chat/src/app/app.tsx` SHALL render `CatalogView` with `isFullWidth`. With `isFullWidth`, `Catalog` SHALL cap its heading row and the whole content column inside the scroll body — Favorites, toolbar, tabs, card grid and list view — at a centered 1600 px (`FULL_WIDTH_CONTENT_CAP_CLASS` in `libs/catalog/src/constants/catalog-layout.ts`) instead of capping only the Browse results at 1180 px (`RESULTS_WIDTH_CAP_CLASS`). The scroll container itself stays full width, so its scrollbar stays at the page edge. The 32 px side padding stays.

The card grid SHALL show as many columns of at least 372 px (`CARD_MIN_WIDTH`), 20 px apart, as fit (`getColumnCount` with `isFullWidth`), and the Favorites grid as many columns of at least 360 px, 20 px apart, as fit in the strip. Below one minimum width a single column takes the whole width, so the smallest phone shows one card per row. At a 1920 px viewport the content fills the area beside the navigation sidebar with three card columns and four Favorites columns; wider viewports keep the 1600 px column centered.

The catalog picker modals (`CatalogPicker`, the skill selector overlay) SHALL keep the 1180 px results cap and the fixed grid breakpoints: the modal is at most 1200 px wide.

#### Scenario: A 1920 px screen

- **GIVEN** a desktop viewport 1920 px wide with the navigation sidebar expanded
- **WHEN** the user opens `/catalog`
- **THEN** the content spans the area beside the sidebar, with four Favorites columns and three card columns
- **AND** the list view spans the same width

#### Scenario: A wider screen keeps a centered column

- **GIVEN** a desktop viewport 2560 px wide
- **WHEN** the user opens `/catalog`
- **THEN** the heading, Favorites, toolbar, tabs and results sit in a centered column at most 1600 px wide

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
