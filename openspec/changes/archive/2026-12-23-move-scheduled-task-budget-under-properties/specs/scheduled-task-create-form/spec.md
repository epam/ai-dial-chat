## MODIFIED Requirements

### Requirement: Cancel returns to the list; valid submit calls the BFF create endpoint

The create-task page SHALL always return to the fixed list route `ROUTES.ScheduledTasks`; it reads no `returnUrl` (or other) query parameter. Cancel and the back control SHALL perform no network call and navigate to `ROUTES.ScheduledTasks`. When the form has unsaved changes, they SHALL first raise the discard confirmation owned by `ScheduledTaskCreateForm` (see "ScheduledTaskCreateForm guards unsaved changes"), and the page SHALL pass `DEFAULT_VALUES` as `initialValues` so a pristine form leaves immediately. Navigating away discards the in-progress form state.

A valid submit SHALL call `POST /api/v1/scheduled-tasks` through `apps/chat/src/server-api/scheduled-tasks.api.ts` (wrapping the generated `@epam/ai-dial-chat-api-client` method from `add-scheduled-tasks-api`) with a body matching `CreateScheduledTaskBodyDto`: `displayName`, `trigger`, `model`, `prompt` (possibly empty with a skill), optional `skillUrls`, optional `description` (trimmed; included only when non-empty, otherwise omitted from the body entirely — never sent as an empty string), and `properties: { dial: { budget } }` when the Budget field is present (see "Budget field on create and edit"): `budget: null` for Default, or the chosen budget id. The body SHALL NOT carry a top-level `budget` or `dial`. The body SHALL NOT include a `stream` field — streaming is fixed server-side and is not client-controllable. The page's client-side validator SHALL reject a `description` longer than 500 characters before submit, mirroring the BFF's `@MaxLength(500)`. On **201 Created**, the page SHALL show a success notification via `useNotification` and navigate to `ROUTES.ScheduledTasks` with `state: { refresh: true }`, which makes the list page refetch. On **4xx/5xx**, the page SHALL show an error notification, remain on the form with user-entered values (including `description`) preserved, and re-enable the Create action.

**Dependency:** requires `add-scheduled-tasks-api` (`POST /api/v1/scheduled-tasks` + `scheduled-tasks.api.ts` wrapper) to be implemented first.

#### Scenario: Cancel on an untouched form returns immediately

- **WHEN** the user has not changed any field and activates Cancel
- **THEN** the app navigates to `ROUTES.ScheduledTasks` with no confirmation, notification or network call

#### Scenario: Cancel after editing confirms before discarding

- **WHEN** the user has typed into the display name field and activates Cancel
- **THEN** a "Discard unsaved changes?" confirmation opens and the app stays on the form until the user chooses "Discard changes", after which it navigates to `ROUTES.ScheduledTasks` with no notification or network call

#### Scenario: Valid submit persists via BFF and returns

- **WHEN** all required fields pass validation and the user activates Create
- **THEN** the app sends `POST /api/v1/scheduled-tasks` with `{ displayName, trigger, model, prompt, skillUrls?, description?, properties? }` (no `stream` field), shows a success notification on 201, and navigates to `ROUTES.ScheduledTasks` with `state.refresh` set

#### Scenario: Submit failure keeps the form open

- **WHEN** the user activates Create and the BFF returns 400 or 502
- **THEN** an error notification is shown, the user remains on the create form with their input preserved, and no navigation occurs

#### Scenario: A query parameter does not change the return route

- **WHEN** the create route is opened with any query string, including `?returnUrl=/catalog`
- **THEN** Cancel and a successful submit both navigate to `ROUTES.ScheduledTasks`

#### Scenario: Non-empty description is included in the submit body

- **WHEN** the user enters a `description` and activates Create
- **THEN** the `POST` body includes `description` with the trimmed entered value

#### Scenario: Empty description is omitted from the submit body

- **WHEN** the user leaves `description` empty and activates Create
- **THEN** the `POST` body has no `description` field

#### Scenario: Description over 500 characters blocks submit

- **WHEN** the user enters a `description` longer than 500 characters and activates Create
- **THEN** the page shows a validation error, no `POST` request is sent, and the Create action does not proceed

### Requirement: Budget field on create and edit

`ScheduledTaskCreateForm` (`libs/scheduled-tasks`) SHALL accept an optional `budget` prop group, following the optional `timezone` group precedent. When the host omits it, no Budget field renders and the submit carries no `properties`. The group carries the options, the read-only flag, labels and colors; the form value lives in the form `values` as `budget: string | null` (`null` = Default). The lib knows nothing of DIAL Core, budgets endpoints or user config.

The app (`ScheduledTaskCreatePage`, `ScheduledTaskEditPage` through their shared hooks) SHALL pass the group from `UserBudgetsContext` and `UserConfigContext`; it calls no budgets endpoint of `scheduled-tasks-api` and no DIAL Scheduler route for it. The name of the Default option is the **Scheduled tasks default**, resolved in the app by a pure helper shared with Settings: `scheduler.budget` from the user config when the user holds it, else DIAL Core's `defaultBudget` when held, else none.

- **No budgets** (the list loaded empty, or its load failed): no group; no field; the body omits `properties`. Before the list has answered, the group is a loading group with no options, so the field slot shows the skeleton described under "Loading and errors".
- **One budget**: the field renders read-only text taken from the form's value, not from the budget the user holds: the held budget the value names (tinted icon, title, cost object), else the raw id of a budget the user no longer holds (no icon, no cost object), else, for `null`, the Default wording (neutral icon, `settings.budgets.defaultOption` around the Scheduled tasks default, or `settings.budgets.defaultOptionNone`). The create value is `null` (Default), so the task follows the Scheduled tasks default when a second budget appears; an edited task pinned to a budget that is no longer held shows that id.
- **Several budgets**: a kit 2.0 `Select` labelled `scheduledTasks.form.budgetLabel` ("Budget"), required, placed in the Details column after "Date and time". Its first option is Default: a neutral outline package icon and `settings.budgets.defaultOption` ("Default ({{name}})"), where `{{name}}` renders the Scheduled tasks default as in the mockup — its title followed by its cost object in secondary text, e.g. "Default (Team A PRJ)"; with no resolved default the option reads `settings.budgets.defaultOptionNone` ("Default"). The other options are the budgets in DIAL Core's order: a tinted package icon (`pickAvatarColor` keyed by the budget id), the title (`displayName`, else the id) and the cost object in secondary text.

Initial value: Default on create. On edit, the task's `properties.dial.budget` (`null` is Default; a legacy task whose only budget is an `X-DIAL-BUDGET` header shows that budget, capability `scheduled-tasks-api`). A `budget` the user no longer holds SHALL be shown as its raw id (no icon, no cost object) and SHALL NOT be offered as an option; the user can pick another value, and saving without a change keeps it (the edit body omits `properties` when the value is unchanged).

**Loading and errors.** While the budgets list has not loaded yet (and its load has not failed), the field SHALL render a kit skeleton bar in the field slot with its label real, announced with `scheduledTasks.form.budgetLoading` ("Loading budgets") through the form's `budget.labels.loadingLabel` (English default) and timed with `useSkeletonTiming`; the other fields stay usable and submit is not blocked (an untouched field submits `properties: { dial: { budget: null } }` on create and omits `properties` on edit). When the user config failed to load, the field renders normally and the Default option is named from DIAL Core's `defaultBudget` alone, or reads `settings.budgets.defaultOptionNone` ("Default") when that is not held either.

Changing the field marks the form dirty for the unsaved-changes guard. The BFF refusal `budgetNotHeld` SHALL show the localized `scheduledTasks.form.budgetNotHeld` ("This budget is no longer available. Choose another one.") as the field error and keep the draft.

RTL: logical properties only; the package icon is symmetric and not mirrored. Accessibility: the select is named by its visible label, its options expose title and cost object as text, and the read-only state is announced as read-only text rather than a disabled control. Memoisation: the option list is memoised in the app (`useMemo`) because the form is memoised. Gated by `features.scheduledTaskBudgetsEnabled` (env `SCHEDULED_TASK_BUDGETS_ENABLED`, default off, capability `scheduled-tasks-api`) on top of the existing `SCHEDULED_TASKS_ENABLED` gate: with the flag off the app passes no `budget` group, so no Budget field renders and the create and edit bodies carry no `properties`.

#### Scenario: Several budgets, create defaults to Default

- **WHEN** a user holding `ORG/personal` and `PRJ/team-a` ("Team A" in cost object "PRJ"), with `scheduler.budget: "PRJ/team-a"` in the user config and DIAL Core's `defaultBudget` `ORG/personal`, opens the create page
- **THEN** the Budget field shows "Default (Team A PRJ)" and the options are Default, then the two budgets in Core's order

#### Scenario: Explicit choice is submitted

- **WHEN** the user picks "Personal" and creates the task
- **THEN** the `POST` body carries `"properties": { "dial": { "budget": "ORG/personal" } }`

#### Scenario: Default is submitted as null

- **WHEN** the user keeps Default and creates the task
- **THEN** the `POST` body carries `"properties": { "dial": { "budget": null } }`

#### Scenario: One budget is read-only

- **WHEN** the user holds only `ORG/personal`
- **THEN** the field shows the Default wording as read-only text ("Default (Personal ORG)" when the Scheduled tasks default resolves to it, else "Default") and the `POST` body carries `"properties": { "dial": { "budget": null } }`

#### Scenario: Read-only field follows the task's value

- **WHEN** the user holds only `ORG/personal` and edits a task whose `properties.dial.budget` is `ORG/personal`, `PRJ/old` (not held) or `null`
- **THEN** the read-only field shows "Personal ORG", "PRJ/old" with no icon, and the Default wording ("Default (Personal ORG)" when the Scheduled tasks default resolves to it) respectively

#### Scenario: Budgets still loading

- **WHEN** the feature is on and `GET /api/v1/user/budgets` has not answered yet
- **THEN** the Budget field slot shows the skeleton bar with the "Budget" label; once the list loads empty, or its load fails, the field disappears

#### Scenario: No budgets, no field

- **WHEN** the user holds no budget
- **THEN** no Budget field renders and the body has no `properties`

#### Scenario: Edit hydrates the stored choice

- **WHEN** the edited task has `properties.dial.budget: "ORG/personal"`
- **THEN** the field shows "Personal"; when it has `properties.dial.budget: null`, the field shows the Default option

#### Scenario: Revoked budget on edit

- **WHEN** the edited task holds `PRJ/old`, which the user no longer holds
- **THEN** the field shows "PRJ/old", the options do not include it, and saving without touching the field sends no `properties`

#### Scenario: Default name falls back to the DIAL Core default

- **WHEN** the user config holds no `scheduler.budget`, or one the user no longer holds, and DIAL Core's `defaultBudget` is `ORG/personal` ("Personal")
- **THEN** the Default option reads "Default (Personal ORG)"; with `defaultBudget` `null` it reads "Default"

#### Scenario: Loading the Default name

- **WHEN** the user config has not loaded yet
- **THEN** the Budget field shows a skeleton announced as "Loading budgets", the label "Budget" stays visible, and the other fields are usable

#### Scenario: User config unavailable

- **WHEN** the user config failed to load and DIAL Core's `defaultBudget` is `null`
- **THEN** the Budget field renders with its Default option reading "Default"

#### Scenario: Flag off, no field

- **WHEN** `features.scheduledTaskBudgetsEnabled` is off and the user holds two budgets
- **THEN** no Budget field renders on the create or edit page, and neither the `POST` nor the `PUT` body has `properties`

