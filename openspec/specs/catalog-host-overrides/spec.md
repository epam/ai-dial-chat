# catalog-host-overrides Specification

## Purpose

Gives a host that embeds the catalog with its own design stable, accessible hooks (an empty favorite star reachable by keyboard and touch, a details padding variable, a heading row without an empty heading) in place of hashed-class selectors and prop tricks.

## Requirements

### Requirement: The grid card's empty star is reachable without a mouse

On a grid `Card` (`libs/catalog/src/components/CardGrid/Card.tsx`), the unstarred favorite star (`emptyStarHidden` in `CardGrid.module.scss`) SHALL be hidden at rest on devices with hover and SHALL become visible while the card is hovered, while keyboard focus is inside the card (`:focus-within`), and always on devices without hover (`@media (hover: none)`). A starred star SHALL stay visible in every case. The reveal SHALL keep its 150ms opacity transition, dropped under `prefers-reduced-motion: reduce`. No accessible name or role changes.

#### Scenario: Keyboard focus reveals the star

- **WHEN** keyboard focus moves into a grid card whose item is not starred
- **THEN** the card's star is visible

#### Scenario: Touch device shows the star

- **WHEN** the device matches `(hover: none)`
- **THEN** the empty star of every grid card is visible

### Requirement: The details panel's inline padding is host-adjustable

The details panel's sections that use a 24px inline padding (`Header.tsx`, `DetailsTabs.tsx`, `DetailsTabSkeleton.tsx`, `TabsContent/Content.tsx`, `TabsContent/Overview.tsx` default section container, `Credentials/CredentialsManagementPanel/CredentialsManagementPanel.tsx` and the credentials block of `DetailsPanel.tsx`) SHALL take it from `var(--cat-details-padding-inline, 1.5rem)`. The library SHALL NOT set the variable, so without a host value the panel keeps 24px. A host sets it on an ancestor of the panel, typically `.dial-catalog-details-panel`, and may do so per media query. Logical inline padding keeps the panel correct under `dir="rtl"`. Nested indents (such as the content tree's `ps-6`) are not affected.

#### Scenario: Default padding

- **WHEN** no host sets `--cat-details-padding-inline`
- **THEN** the panel's sections keep a 24px inline padding

#### Scenario: Host padding

- **WHEN** the host sets `--cat-details-padding-inline: 16px` on `.dial-catalog-details-panel`
- **THEN** the panel's sections use a 16px inline padding

### Requirement: The heading row renders no empty heading

When `pageTitle` resolves to an empty string, `Catalog` (`libs/catalog/src/components/Catalog/Catalog.tsx`) SHALL NOT render the `<h1>` of the heading row; the row SHALL still render while the inline Create button is visible, with Create at the row's inline end (`ms-auto`). With a non-empty title the row SHALL render the `<h1>` and Create as before. `hidePageTitle` keeps its meaning.

#### Scenario: Empty title keeps Create without a heading

- **WHEN** `Catalog` renders with `pageTitle=""` and a visible Create button
- **THEN** no `<h1>` is rendered and the Create button is rendered at the row's end

#### Scenario: Title renders as before

- **WHEN** `Catalog` renders with `pageTitle="Agents"`
- **THEN** an `<h1>` with "Agents" is rendered
