# catalog-host-overrides Specification

## Purpose

Gives a host that embeds the catalog with its own design stable, accessible hooks (an empty favorite star reachable by keyboard and showable at rest, a details padding variable, a heading row without an empty heading) in place of hashed-class selectors and prop tricks.

## Requirements

### Requirement: The grid card's empty star is reachable without a mouse

On a grid `Card` (`libs/catalog/src/components/CardGrid/Card.tsx`), the unstarred favorite star (`emptyStarHidden` in `CardGrid.module.scss`) SHALL be hidden at rest and SHALL become visible while the card is hovered on a hover device and while keyboard focus is inside the card (`.card:has(:focus-visible)`). Pointer focus SHALL NOT reveal it, so a click leaves the card looking as it did. The star's resting opacity SHALL read `--cat-card-empty-star-opacity` (default `0`); the library SHALL NOT set the variable, so without a host value the look is unchanged on every device. A host that wants the star shown at rest, for example under `@media (hover: none)` where nothing else reveals it, sets the variable to `1` on `.dial-catalog-card` or an ancestor. A starred star SHALL stay visible in every case. The reveal SHALL keep its 150ms opacity transition, dropped under `prefers-reduced-motion: reduce`. No accessible name or role changes; the rule is direction-agnostic.

#### Scenario: Keyboard focus reveals the star

- **WHEN** keyboard focus moves into a grid card whose item is not starred
- **THEN** the card's star is visible

#### Scenario: Pointer focus leaves the look unchanged

- **WHEN** a mouse click moves focus into an unstarred grid card and the pointer then leaves the card
- **THEN** the card's star is hidden again

#### Scenario: Without a host value nothing changes

- **WHEN** no host sets `--cat-card-empty-star-opacity`
- **THEN** the empty star is hidden at rest on every device, including `(hover: none)` devices

#### Scenario: Host shows the star at rest

- **WHEN** a host sets `--cat-card-empty-star-opacity: 1` on `.dial-catalog-card` inside `@media (hover: none)`
- **THEN** the empty star of every grid card is visible on touch devices

### Requirement: The details panel's inline padding is host-adjustable

The details panel's sections that use a 24px inline padding (`Header.tsx`, `DetailsTabs.tsx`, `DetailsTabSkeleton.tsx`, `TabsContent/Content.tsx`, `TabsContent/Overview.tsx` default section container, `Credentials/CredentialsManagementPanel/CredentialsManagementPanel.tsx`, the credentials block of `DetailsPanel.tsx`, and the application credentials section the host renders between the header and the tabs through `renderCredentials` (`ApplicationCredentials/ApplicationCredentials.tsx` in its error, empty and loaded states, and `ApplicationCredentials/ApplicationCredentialsSkeleton.tsx`)) SHALL take it from `var(--cat-details-padding-inline, 1.5rem)`. The library SHALL NOT set the variable, so without a host value the panel keeps 24px. A host sets it on an ancestor of the panel, typically `.dial-catalog-details-panel`, and may do so per media query. Logical inline padding keeps the panel correct under `dir="rtl"`. Nested indents (such as the content tree's `ps-6`) are not affected.

#### Scenario: Default padding

- **WHEN** no host sets `--cat-details-padding-inline`
- **THEN** the panel's sections keep a 24px inline padding

#### Scenario: Host padding

- **WHEN** the host sets `--cat-details-padding-inline: 16px` on `.dial-catalog-details-panel`
- **THEN** the panel's sections use a 16px inline padding

#### Scenario: Application credentials follow the panel padding

- **WHEN** a host sets `--cat-details-padding-inline: 1rem` on `.dial-catalog-details-panel` and the panel renders `ApplicationCredentials` through `renderCredentials`
- **THEN** the credentials section, its skeleton and its error and empty states use the same 16px inline padding as the header and the tabs

### Requirement: The heading row renders no empty heading

When `titles.pageTitle` resolves to an empty string, `Catalog` (`libs/catalog/src/components/Catalog/Catalog.tsx`) SHALL NOT render the `<h1>` of the heading row; the row SHALL still render while the inline Create button is visible, with Create at the row's inline end (`ms-auto`). With a non-empty title the row SHALL render the `<h1>` and Create as before. `hidePageTitle` keeps its meaning.

#### Scenario: Empty title keeps Create without a heading

- **WHEN** `Catalog` renders with `titles={{ pageTitle: '' }}` and a visible Create button
- **THEN** no `<h1>` is rendered and the Create button is rendered at the row's end

#### Scenario: Title renders as before

- **WHEN** `Catalog` renders with `titles={{ pageTitle: 'Agents' }}`
- **THEN** an `<h1>` with "Agents" is rendered
