# Spec Delta

## ADDED Requirements

### Requirement: Details show the task budget

The Details section of the detail page (`ScheduledTaskDetailsSection` in `libs/scheduled-tasks`) SHALL show a "Budget" row, labelled `scheduledTasks.detail.budgetLabel` ("Budget"), after the Repeats row, when the host passes a budget value. The lib receives the prepared display only — title, optional cost object, an icon kind (`default` or a tint pair) and labels — and knows nothing of DIAL Core.

The app (`ScheduledTaskDetailPage`) SHALL build the value from the task's `budget` and `budgetFollowsDefault` (capability `scheduled-tasks-api`) and `UserBudgetsContext`:

- `budgetFollowsDefault: true`: a neutral outline package icon and `settings.budgets.defaultOption` ("Default ({{name}})"), where `{{name}}` renders the task's `budget` as its title followed by its cost object in secondary text (the raw id when not held); with `budget: null`, `settings.budgets.defaultOptionNone` ("Default");
- explicit and held: a tinted package icon (`pickAvatarColor` keyed by the budget id), the title and the cost object in secondary text;
- explicit and not held: the raw budget id, no icon and no cost object.

The row SHALL be absent when the user holds no budget (`budgets` empty) or the task DTO has no `budget` field. The detail skeleton (requirement "Detail page shows a skeleton while the task loads") SHALL include one row for it while the task loads; the row renders only on content, never as an empty state behind the skeleton. RTL: logical properties; the icon is symmetric. Accessibility: the label and value are exposed as a term/description pair like the other Details rows.

#### Scenario: Default budget row

- **WHEN** the task has `budget: "PRJ/team-a"`, `budgetFollowsDefault: true`, and `PRJ/team-a` is titled "Team A" in cost object "PRJ"
- **THEN** the Details section shows "Budget" with "Default (Team A PRJ)", the cost object in secondary text

#### Scenario: Explicit budget row

- **WHEN** the task has `budget: "ORG/personal"`, `budgetFollowsDefault: false`, and the user holds it as "Personal" in cost object "ORG"
- **THEN** the row shows "Personal" with "ORG" in secondary text

#### Scenario: Revoked budget

- **WHEN** the task holds `PRJ/old`, which the user no longer holds
- **THEN** the row shows "PRJ/old"

#### Scenario: No budgets

- **WHEN** the user holds no budget
- **THEN** no Budget row renders

#### Scenario: Loading

- **WHEN** the task is still loading
- **THEN** the detail skeleton includes a row in the Budget position, and no Budget value or empty text is shown until the task loads
