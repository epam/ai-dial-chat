## MODIFIED Requirements

### Requirement: Details show the task budget

The Details section of the detail page (`ScheduledTaskDetailsSection` in `libs/scheduled-tasks`) SHALL show a "Budget" row, labelled `scheduledTasks.form.budgetLabel` ("Budget", the one key the task form and the detail page share), after the Repeats row, when the host passes a budget value. The lib receives the prepared display only — title, optional cost object, an icon kind (`default` or a tint pair) and labels — and knows nothing of DIAL Core.

The app (`ScheduledTaskDetailPage`) SHALL build the value from the task's `properties.dial.budget` (capability `scheduled-tasks-api`), `UserBudgetsContext` and `UserConfigContext`, with no budgets endpoint call:

- `properties.dial.budget: null` (Default): a neutral outline package icon and `settings.budgets.defaultOption` ("Default ({{name}})"), where `{{name}}` renders the Scheduled tasks default — `scheduler.budget` from the user config when the user holds it, else DIAL Core's `defaultBudget` when held — as its title followed by its cost object in secondary text, resolved by the same helper as the task form; when neither resolves, `settings.budgets.defaultOptionNone` ("Default");
- explicit and held: a tinted package icon (`pickAvatarColor` keyed by the budget id), the title and the cost object in secondary text;
- explicit and not held: the raw budget id, no icon and no cost object.

The row SHALL be absent when `features.scheduledTaskBudgetsEnabled` is off (capability `scheduled-tasks-api`), when the user holds no budget (`budgets` empty), or when the task DTO has no `properties` field. The Budget row is known before the task loads, so `ScheduledTaskDetailView` takes a host prop `showBudgetRow` (default `false`) and its Details skeleton (requirement "Detail page shows a skeleton while the task loads") SHALL hold 4 placeholder fields without it and 5 with it; the app passes `true` when `features.scheduledTaskBudgetsEnabled` is on and the user holds at least one budget, or the budgets have not answered yet and their load has not failed (the same assumption the task form's Budget field makes); after a failed load, or a load that finds no budget, it passes `false`. The row renders only on content, never as an empty state behind the skeleton. RTL: logical properties; the icon is symmetric. Accessibility: the label and value are exposed as a term/description pair like the other Details rows.

#### Scenario: Default budget row

- **WHEN** the task has `properties.dial.budget: null`, the user config has `scheduler.budget: "PRJ/team-a"`, and the user holds `PRJ/team-a` titled "Team A" in cost object "PRJ"
- **THEN** the Details section shows "Budget" with "Default (Team A PRJ)", the cost object in secondary text

#### Scenario: Default budget row without a resolvable name

- **WHEN** the task follows Default, the user config holds no `scheduler.budget` and DIAL Core's `defaultBudget` is `null`
- **THEN** the row shows "Default"

#### Scenario: Explicit budget row

- **WHEN** the task has `properties.dial.budget: "ORG/personal"` and the user holds it as "Personal" in cost object "ORG"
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

#### Scenario: Flag off

- **WHEN** `features.scheduledTaskBudgetsEnabled` is off and the task has `properties.dial.budget: "ORG/personal"`
- **THEN** no Budget row renders
