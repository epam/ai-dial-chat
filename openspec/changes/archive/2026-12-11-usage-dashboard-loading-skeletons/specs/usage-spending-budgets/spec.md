## MODIFIED Requirements

### Requirement: Budgets section states

In `enforce`, an empty charged list SHALL render the empty state `usage.budgets.enforceEmpty`, which
says that model requests are rejected until a budget is assigned. In `shadow`, an empty charged list
SHALL render no section. On a fetch error, the existing error notification applies and no section is
rendered.

While the initial usage fetch is in flight the effective mode is not yet known, so the page SHALL
lay out its cost sections by the operator-configured `spendingLimitsMode`: when it is `shadow` or
`enforce`, `SpendingBudgetsSection` is rendered with `isLoading` (also while `useDeployments()` is
loading, because the coverage line names models) and the label `t(UsageI18nKeys.BudgetsLoading)`
("Loading spending budgets"). In `enforce`, which always renders the section, its heading and
description stay real and the budget list is a skeleton. In `shadow`, where the section is removed
when no budget is charged, the heading, description and the not-enforced notice keep their space
while loading but are neither drawn nor exposed to assistive technology; they fade in with the
budgets once loaded, so nothing below them moves, and are never drawn when there are none. When the
response resolves the effective mode to `off` (DIAL Core reports no budgets), the section is removed
and the aggregate cards render, as in `off` mode; a configured `shadow` page keeps its aggregate
cards mounted through that fallback, so a drawn card skeleton still stays for
`SKELETON_MIN_DURATION_MS`. The model table moving up when a loading section is removed (`shadow`
without a charged budget, or a fallback to `off`) is accepted.

#### Scenario: Enforce without a charged budget

- **WHEN** the effective mode is `enforce` and no budget matches `costObject`
- **THEN** the budgets section renders its heading and the `usage.budgets.enforceEmpty` text, and no card

#### Scenario: Shadow without a charged budget

- **WHEN** the effective mode is `shadow` and no budget matches `costObject`
- **THEN** no budgets section is rendered

#### Scenario: Enforce page loading

- **WHEN** the configured mode is `enforce` and the initial usage fetch is in flight
- **THEN** the budgets section renders its heading with a budget-list skeleton, and no aggregate cost
  card skeleton is drawn

#### Scenario: Shadow page loading

- **WHEN** the configured mode is `shadow` and the initial usage fetch is in flight
- **THEN** a budgets skeleton and the aggregate card skeleton are drawn, and the budgets heading,
  its description and the not-enforced notice hold their space but are neither drawn nor exposed
  to assistive technology

#### Scenario: Shadow page loads into charged budgets

- **WHEN** the configured mode is `shadow` and the initial usage fetch resolves with a budget that
  matches `costObject`
- **THEN** the budgets heading, description and notice fade in with the budgets in the space they
  held, and nothing below them moves

#### Scenario: Shadow page falls back to off

- **GIVEN** the configured mode is `shadow` and the aggregate card skeleton is drawn
- **WHEN** the initial usage fetch resolves with no `costObject`
- **THEN** the budgets section is removed and the card skeleton stays until
  `SKELETON_MIN_DURATION_MS` has passed before the cards fade in

#### Scenario: Shadow page loads into no charged budget

- **WHEN** the configured mode is `shadow`, the initial usage fetch resolves and no budget matches `costObject`
- **THEN** no budgets heading or notice is drawn or announced at any point, and the section is
  removed once the skeleton has met its minimum display time

#### Scenario: Off page loading

- **WHEN** the configured mode is `off` and the initial usage fetch is in flight
- **THEN** no budgets section is rendered and only the aggregate card skeleton and the table skeleton
  are drawn

### Requirement: Budgets accessibility and direction

The budgets UI SHALL meet the repository's WCAG 2.1 AAA rules and SHALL mirror in right-to-left
locales through logical properties.

#### Scenario: Section is a named region

- **WHEN** the budgets section renders
- **THEN** it is a `section` labelled by its `h2` heading, and each budget is a `role="group"` named by its title

#### Scenario: Status change is announced

- **WHEN** the budgets section first renders after loading
- **THEN** the page's existing live region announces the loaded state once, and the section adds no
  live region beyond the kit skeleton's status region, which is empty once loading ends

#### Scenario: Loading is announced once the skeleton is drawn

- **WHEN** the budgets skeleton is drawn
- **THEN** "Loading spending budgets" is announced by the kit's status region, and nothing is
  announced for a load that ends before `SKELETON_DELAY_MS`

#### Scenario: RTL layout

- **WHEN** the active language is Arabic
- **THEN** the section, the cards and the coverage line mirror through logical properties, and the section has no directional icon
