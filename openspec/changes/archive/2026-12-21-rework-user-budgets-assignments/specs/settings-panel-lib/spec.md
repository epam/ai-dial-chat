# Spec Delta

## MODIFIED Requirements

### Requirement: Presentational package selector component

`libs/settings-panel` SHALL export the presentational budget components of the Budget Assignments tab, replacing
the former `PackageSelector`/`PackageCard` pick group:

- `BudgetCardList` (with the `BudgetCard` it renders): the read-only budget cards;
- `BudgetAssignments`: the Assignments rows (Chats, Scheduled tasks), their compact selectors (each with a Default
  option the host names) or read-only text, and the "Change for each task" link; it has no loading skeleton of its own;
- `TaskBudgetList`: the "Budget for each task" subview, with a read-only mode and a banner slot the host fills with
  its access banner;

with their prop types (`*Props`, `*Labels`, `*Colors`, `*Typography`/`*ClassName`), the item types (card item,
progress, icon tint, budget option, task row), the `BudgetStatus` enum (renamed from `PackageStatus`, same members)
and a `BUDGET_ASSIGNMENTS_CLASS` public class-name map replacing `PACKAGE_SELECTOR_CLASS`. The requirements of the
capability `settings-package-tab` describe what they render. The rename is a breaking change of the lib's public
API and SHALL be called out in `libs/settings-panel/README.md`.

The components SHALL take only props: prepared and formatted values (amounts, percent, dates, projection, tint
pairs, slice lines, options, task rows with their `taskHref`, loading and access flags), drafted values and typed
callbacks (`onChatsChange`, `onScheduledTasksChange`, `onTaskChange`, `onResetToDefault`, `onOpenTaskList`,
`onBack`, `onRetry`). They SHALL NOT import `@epam/ai-dial-chat-hooks`, the generated API client or
`react-i18next`, and SHALL NOT know DIAL Core, DIAL Scheduler, routes or any endpoint. Every string comes from a
`*Labels` prop with an English default, and every colour from a `*Colors` prop as a `--sp-budget-*` custom property
(replacing `--sp-package-*`) with a `var(--…, fallback)` default.

#### Scenario: The lib knows no budgets endpoint

- **WHEN** the sources of `libs/settings-panel` are inspected
- **THEN** they import nothing from `@epam/ai-dial-chat-hooks` or `@epam/ai-dial-chat-api-client`, build no URL, and report every change only through their callbacks

#### Scenario: Read-only subview takes the host banner

- **WHEN** the host renders `TaskBudgetList` with its read-only flag set and a banner element
- **THEN** the banner renders above the rows, every task value renders as text, and no selector or "Reset to default" action renders
