# Spec Delta

## MODIFIED Requirements

### Requirement: Effective spending limits mode

The chat SHALL present budgets according to an effective mode. The effective mode is the configured
mode when the charged `costObject` is a non-empty string, and `off` otherwise. DIAL Core omits
`costObject` exactly when its spending limits are off, so the presence of a `budgets` array in a
usage or limits body SHALL NOT be read. The resolution SHALL be a pure function of the configured
mode and the charged `costObject`. It lives in `libs/chat-hooks/src/usage` and reads no config or
context itself.

The charged `costObject` SHALL be the top-level `costObject` of the `GET /api/v1/user/budgets`
response when that is a non-empty string (DIAL Core sends it from epam/ai-dial-core#2523), and the
top-level `costObject` of the `GET /api/v1/user/usage` response otherwise. The composer usage banner
and the usage dial control SHALL keep resolving the mode from the `costObject` of their own account
response.

#### Scenario: Core reports budgets

- **WHEN** the configured mode is `enforce` and the usage response has `costObject: "ORG"`
- **THEN** the effective mode is `enforce`

#### Scenario: Older Core without budgets

- **WHEN** the configured mode is `shadow`, and neither response carries a `costObject` (DIAL Core older than epam/ai-dial-core#2284)
- **THEN** the effective mode is `off`

#### Scenario: Usage body without budgets

- **WHEN** the configured mode is `enforce` and the usage response has `costObject: "ORG"` and no `budgets` key
- **THEN** the effective mode is `enforce` on the Usage page, in the usage dial control and in the composer banner

#### Scenario: Core has spending limits off

- **WHEN** the configured mode is `enforce`, the usage response has no `costObject`, and the budgets response has no `costObject` and `budgets: []`
- **THEN** the effective mode is `off`

#### Scenario: Cost object from the budgets response

- **WHEN** the budgets response has `costObject: "ORG"` and the usage response has no `costObject`
- **THEN** the charged `costObject` is `"ORG"` and the effective mode is the configured mode

#### Scenario: Budgets response without a cost object

- **WHEN** the budgets response has no `costObject` (DIAL Core before epam/ai-dial-core#2523) and the usage response has `costObject: "ORG"`
- **THEN** the charged `costObject` is `"ORG"`

#### Scenario: Configured off ignores budgets

- **WHEN** the configured mode is `off` and a `costObject` and budgets are present
- **THEN** the effective mode is `off`, and no budget is rendered anywhere

#### Scenario: Usage not loaded yet

- **WHEN** neither the usage response nor the budgets response carries a `costObject` yet
- **THEN** the effective mode is `off`

### Requirement: Charged budgets

The Usage page SHALL list only the budgets charged for the caller's model calls: the entries of
`budgets` of the `GET /api/v1/user/budgets` response whose `costObject` equals the charged
`costObject`. The page SHALL NOT read `budgets` of the usage or limits response, which DIAL Core
deprecates (epam/ai-dial-core#2523). It SHALL keep DIAL Core's order, which is the priority order in
which a model call picks its payer, and SHALL NOT re-sort, merge or de-duplicate entries. The budgets
come from the app-wide user-budgets context (`apps/chat/src/context/UserBudgetsContext.tsx`), so the
page sends no budgets request of its own beyond asking that context to reload.

#### Scenario: Budgets of another cost object are left out

- **WHEN** the charged `costObject` is `"ORG"` and `budgets` has entries for `"ORG"`, `"project-a"` and `"ORG"`, in that order
- **THEN** the budgets section lists the two `"ORG"` entries in their response order, and nothing from `"project-a"`

#### Scenario: Same order as before

- **WHEN** today's DIAL Core answers both `GET /api/v1/user/usage` (with `budgets[]`) and `GET /api/v1/user/budgets` for the same user
- **THEN** the page lists the same budgets, with the same figures, in the same order as it did from the usage body

#### Scenario: Usage body without budgets

- **WHEN** the usage response has no `budgets` key and the budgets response holds a charged budget
- **THEN** the budgets section lists it

#### Scenario: Same policy twice

- **WHEN** two charged entries share a policy and a `displayName` but have different `budget` ids
- **THEN** both are listed, each with a distinct stable key taken from its `budget` id

### Requirement: Budget item cards

Each listed budget SHALL show a Today card built from its `day` window and a This month card built
from its `month` window, with the same status, sentinel, reset-time and formatting rules as the
aggregate period cost cards (`usage-model-limits`). Budgets have no week card. A budget with
`windows` is one item. A budget kept per object, which has `slices[]` instead of `windows`, SHALL be
listed as one item per slice, in the order of `slices`, each built from that slice's `windows` and
keyed by its `budget` id and `slice`. The slice name is not shown; every item of the budget carries
the budget's title and coverage, as before this change.

#### Scenario: Two cards per budget

- **WHEN** a charged budget is listed
- **THEN** it shows exactly a Today card and a This month card, in that order

#### Scenario: Budget kept per object

- **WHEN** a charged budget has `slices` for `gpt-4o` and `claude`, in that order, and no `windows`
- **THEN** the section lists two items with the budget's title, the first built from the `gpt-4o` slice's windows and the second from the `claude` slice's windows

### Requirement: Budget item title

A budget's title SHALL be its `displayName` when that is non-blank, and its `budget` id otherwise.

#### Scenario: Display name used

- **WHEN** a budget has `displayName: "Organization-wide"`
- **THEN** its title is `Organization-wide`

#### Scenario: Display name fallback

- **WHEN** a budget has `displayName: "  "` and `budget: "ORG/team"`
- **THEN** its title is `ORG/team`

### Requirement: Budget item model coverage

A budget whose `packages` is `["*"]` SHALL show `usage.budgets.allModels` ("All models"). A budget
with another non-empty `packages` list SHALL show `usage.budgets.coveredModels` (`Models: {{models}}`),
in the order of `packages`, with each term resolved to its localized deployment display name and an
unknown term (including a `@<package>` term) shown as is. A budget without `packages`, or with an
empty list, SHALL show no coverage line. DIAL Core sends `packages` in the same sorted order as the
former `object` of the usage body, so the order of a coverage line does not change; the chat SHALL
NOT re-sort it. A policy whose object is a single `@<package>` reference, which the former `object`
sent as a bare string and the page showed without a coverage line, now arrives as `["@<package>"]`
and shows `Models: @<package>`.

#### Scenario: All models

- **WHEN** a budget has `packages: ["*"]`
- **THEN** its coverage line reads `All models`

#### Scenario: Unlimited day window

- **WHEN** a budget's `windows.day.total` is `9223372036854775807` and `windows.month.total` is `200`
- **THEN** the Today card shows the spend only (`isUnlimited`), and the This month card shows used of the `formatCost`-formatted 200, a progress bar, the remaining amount and a status badge

#### Scenario: Model list coverage

- **WHEN** `packages` is `["gpt-4o", "unknown-model"]` and only `gpt-4o` is a known deployment with display name `GPT-4o`
- **THEN** the coverage line reads `Models: GPT-4o, unknown-model`

#### Scenario: Package term shown as is

- **WHEN** `packages` is `["@premium", "gpt-4o"]`
- **THEN** the coverage line reads `Models: @premium, GPT-4o`

#### Scenario: Single package reference

- **WHEN** `packages` is `["@premium"]`
- **THEN** the coverage line reads `Models: @premium`

#### Scenario: Over-budget window

- **WHEN** a budget's `windows.month.used` is `210` and `windows.month.total` is `200`
- **THEN** the This month card has status `LimitReached` and an unclamped used percent of 105

### Requirement: Budgets section states

In `enforce`, an empty charged list SHALL render the empty state `usage.budgets.enforceEmpty`, which
says that model requests are rejected until a budget is assigned. In `shadow`, an empty charged list
SHALL render no section. On a usage fetch error, the existing error notification applies and no
section is rendered.

When no budgets read has succeeded and the latest one failed, the page SHALL show the existing
error notification `usage.fullLoadError` and SHALL render no budgets section, in `shadow` and in
`enforce`; it SHALL NOT render `usage.budgets.enforceEmpty`, because the list is unknown, not empty.
The notification is shown only for a budgets read that started while the page is open. A failed
budgets read SHALL NOT hide or delay the aggregate cards or the model limits table. When an earlier
read succeeded, a failed reload keeps the last listed budgets and shows the same notification.

While the initial usage fetch is in flight the effective mode is not yet known, so the page SHALL
lay out its cost sections by the operator-configured `spendingLimitsMode`: when it is `shadow` or
`enforce`, `SpendingBudgetsSection` is rendered with `isLoading` (while the initial usage fetch is in
flight, while the user-budgets context has not settled its first read, and while `useDeployments()`
is loading, because the coverage line names models) and the label `t(UsageI18nKeys.BudgetsLoading)`
("Loading spending budgets"). A later budgets reload (on opening the page, after a generation, or at
a window reset) SHALL NOT draw the skeleton again; the listed figures stay until the new ones arrive.
The model limits table's loading state SHALL NOT wait on the budgets read. In `enforce`, which always
renders the section, its heading and description stay real and the budget list is a skeleton. In
`shadow`, where the section is removed when no budget is charged, the heading, description and the
not-enforced notice keep their space while loading but are neither drawn nor exposed to assistive
technology; they fade in with the budgets once loaded, so nothing below them moves, and are never
drawn when there are none. When the response resolves the effective mode to `off` (DIAL Core reports
no `costObject`), the section is removed and the aggregate cards render, as in `off` mode; a
configured `shadow` page keeps its aggregate cards mounted through that fallback, so a drawn card
skeleton still stays for `SKELETON_MIN_DURATION_MS`. The model table moving up when a loading section
is removed (`shadow` without a charged budget, a fallback to `off`, or a failed first budgets read) is
accepted. Timing and anatomy follow `openspec/specs/loading-skeletons/spec.md`.

#### Scenario: Enforce without a charged budget

- **WHEN** the effective mode is `enforce`, the budgets read succeeded, and no budget matches the charged `costObject`
- **THEN** the budgets section renders its heading and the `usage.budgets.enforceEmpty` text, and no card

#### Scenario: Shadow without a charged budget

- **WHEN** the effective mode is `shadow` and no budget matches the charged `costObject`
- **THEN** no budgets section is rendered

#### Scenario: Failed first budgets read in enforce

- **WHEN** the effective mode is `enforce`, the usage fetch succeeded, and the page's budgets read fails before any read has succeeded
- **THEN** the page shows the `usage.fullLoadError` notification, renders no budgets section and no `usage.budgets.enforceEmpty` text, and renders the model limits table

#### Scenario: Failed budgets reload keeps the list

- **WHEN** a charged budget is listed and a later budgets reload fails
- **THEN** the budget stays listed with its last figures and the `usage.fullLoadError` notification is shown

#### Scenario: Enforce page loading

- **WHEN** the configured mode is `enforce` and the initial usage fetch is in flight
- **THEN** the budgets section renders its heading with a budget-list skeleton, and no aggregate cost
  card skeleton is drawn

#### Scenario: Budgets read still in flight

- **WHEN** the configured mode is `enforce`, the initial usage fetch has resolved with a `costObject`, and the user-budgets context has not settled its first read
- **THEN** the budgets section still shows its budget-list skeleton, and the model limits table renders without waiting for it

#### Scenario: Reload on open draws no skeleton

- **WHEN** the user-budgets context already holds a successful read and the Usage page opens
- **THEN** the listed budgets render from that read at once, the page asks for a reload, and no budgets skeleton is drawn while it runs

#### Scenario: Shadow page loading

- **WHEN** the configured mode is `shadow` and the initial usage fetch is in flight
- **THEN** a budgets skeleton and the aggregate card skeleton are drawn, and the budgets heading,
  its description and the not-enforced notice hold their space but are neither drawn nor exposed
  to assistive technology

#### Scenario: Shadow page loads into charged budgets

- **WHEN** the configured mode is `shadow` and the initial loads resolve with a budget that
  matches the charged `costObject`
- **THEN** the budgets heading, description and notice fade in with the budgets in the space they
  held, and nothing below them moves

#### Scenario: Shadow page falls back to off

- **GIVEN** the configured mode is `shadow` and the aggregate card skeleton is drawn
- **WHEN** the initial usage fetch resolves with no `costObject` and the budgets response carries none
- **THEN** the budgets section is removed and the card skeleton stays until
  `SKELETON_MIN_DURATION_MS` has passed before the cards fade in

#### Scenario: Shadow page loads into no charged budget

- **WHEN** the configured mode is `shadow`, the initial loads resolve and no budget matches the charged `costObject`
- **THEN** no budgets heading or notice is drawn or announced at any point, and the section is
  removed once the skeleton has met its minimum display time

#### Scenario: Off page loading

- **WHEN** the configured mode is `off` and the initial usage fetch is in flight
- **THEN** no budgets section is rendered and only the aggregate card skeleton and the table skeleton
  are drawn

### Requirement: Refresh at budget window resets

The Usage page SHALL include every listed budget window's `resetsAt` in the reset boundaries it
already arms a refresh timer for. A boundary that elapses SHALL trigger one usage re-fetch and one
reload of the user-budgets context, and no figure is zeroed client-side. Opening the Usage page
SHALL also ask the user-budgets context to reload once, as the usage is re-fetched on every open.

#### Scenario: Budget day window resets first

- **WHEN** a charged budget's `windows.day.resetsAt` is earlier than every displayed aggregate card's reset
- **THEN** the page re-fetches usage once and reloads the budgets once, shortly after that instant

#### Scenario: Aggregate window resets

- **WHEN** an aggregate card's reset elapses in `shadow`
- **THEN** both the usage and the budgets are read again

#### Scenario: Page open reloads the budgets

- **WHEN** the Usage page mounts
- **THEN** the user-budgets context reloads once, in addition to the page's usage fetch

### Requirement: Library isolation for budgets

The budget mapping, cost-object and mode helpers in `libs/chat-hooks` SHALL receive the budgets
response's entries, the charged `costObject` or the responses it is resolved from, the configured
mode, the translate callback, `formatResetTime` and a model display-name resolver as parameters, and
SHALL NOT import config, context or i18n. `SpendingBudgetsSection` SHALL know nothing about modes.
The state is owned by `UsageTab` (memoised derivations of `useUsageData`'s `usage` and of the
user-budgets context value), by `UserBudgetsContext` (the budgets response, its load state and its
reload), and by `AppConfigContext` (the mode). The derived budget list, the charged `costObject` and
the effective mode SHALL be memoised in `UsageTab`, and the callbacks passed into the mappers SHALL be
`useCallback`-stable. The budgets UI adds no `ENABLED_FEATURES` gate and no new string; its RTL and
accessibility behaviour is unchanged.

#### Scenario: Mapper is pure

- **WHEN** `mapBudgetsToDashboard` is called twice with the same arguments
- **THEN** it returns deep-equal results, and reads no clock, storage or context

#### Scenario: Cost object resolution is pure

- **WHEN** the charged `costObject` is resolved twice from the same budgets and usage responses
- **THEN** both calls return the same value, and neither reads config or context
