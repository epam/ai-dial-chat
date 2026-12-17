# usage-spending-budgets Specification

## Purpose

Shows the caller's DIAL Core spending budgets on the Usage page. An operator-set mode, which mirrors
DIAL Core's `spendingLimits.mode`, decides how budgets and the legacy role cost limit are presented
on the Usage page, in the composer usage banner and in the usage dial.

## Requirements

### Requirement: Spending limits mode operator setting

`chat-api` SHALL accept an optional environment variable `SPENDING_LIMITS_MODE` with the values `off`,
`shadow` and `enforce`, defaulting to `off`. Any other value SHALL fail environment validation at
boot. The value SHALL reach the client as `config.spendingLimitsMode` on `GET /api/v1/client-config`.
The key SHALL be settable through managed config only in a schema version that manages
`usageLimits.spendingLimitsMode`; schema 1.0.0 does not, so there it is environment-only.

#### Scenario: Default mode

- **WHEN** `SPENDING_LIMITS_MODE` is not set and no managed value exists
- **THEN** `GET /api/v1/client-config` returns `"config": { "spendingLimitsMode": "off" }`

#### Scenario: Configured mode

- **WHEN** `SPENDING_LIMITS_MODE=enforce`
- **THEN** `config.spendingLimitsMode` is `"enforce"`

#### Scenario: Invalid value fails boot

- **WHEN** `SPENDING_LIMITS_MODE` is `ENFORCE `, `on` or `true`
- **THEN** environment validation rejects it and the service does not start

#### Scenario: Managed value applies when the environment is unset

- **WHEN** the current schema version manages `usageLimits.spendingLimitsMode`, the key is active, `SPENDING_LIMITS_MODE` is not set, and the published managed config sets it to `enforce`
- **THEN** `config.spendingLimitsMode` is `"enforce"`

#### Scenario: Schema 1.0.0 keeps the mode environment-only

- **WHEN** the current schema version is 1.0.0 and a deployment lists `usageLimits.spendingLimitsMode` in `MANAGED_CONFIG_ACTIVE_KEYS` with the mode `active`
- **THEN** environment validation fails and names the key

#### Scenario: Explicit environment value wins over managed config

- **WHEN** the current schema version manages the key, `SPENDING_LIMITS_MODE=shadow`, and the published managed config sets `enforce`
- **THEN** `config.spendingLimitsMode` is `"shadow"`, following the existing provider order (environment, then managed, then default)

### Requirement: Spending limits mode registry entry

The config registry SHALL declare the key `usageLimits.spendingLimitsMode` with `type: 'config'`,
`visibility: 'client'`, `defaultValue: 'off'` and `envVar: 'SPENDING_LIMITS_MODE'`. It SHALL be
eligible but unmanaged in schema 1.0.0. The schema version that manages it SHALL export a value
schema that enumerates `off`, `shadow` and `enforce`, as a MINOR bump with the artifact regenerated
and pinned.

#### Scenario: Managed schema enumerates the modes

- **WHEN** the managed-config schema artifact of a version that manages the key is generated
- **THEN** it contains `usageLimits.spendingLimitsMode` as a string with `enum: ["off", "shadow", "enforce"]`, and every payload valid under the previous version still validates

#### Scenario: Schema 1.0.0 does not export the mode

- **WHEN** the 1.0.0 artifact is generated
- **THEN** it has no `usageLimits.spendingLimitsMode` property, and the registry entry has no `management`

### Requirement: Spending limits mode client config field

`ClientConfigDto` SHALL gain a required `spendingLimitsMode` property, a string enum named
`SpendingLimitsMode`, and the mapper SHALL fall back to `off` for any value outside it.
`GET /api/v1/client-config` keeps operationId `getClientConfig`, and the OpenAPI document and
generated client are regenerated. Example fragment: `{ "config": { "spendingLimitsMode": "shadow" } }`.

#### Scenario: Generated client types the field

- **WHEN** a consumer reads `getClientConfig()`'s result
- **THEN** `config.spendingLimitsMode` is typed as the generated `SpendingLimitsMode` union of the three values

#### Scenario: Unknown resolved value falls back

- **WHEN** a managed value outside `off`/`shadow`/`enforce` reaches the mapper
- **THEN** `config.spendingLimitsMode` is `"off"` and a warning is logged

#### Scenario: AppConfigContext default before load

- **WHEN** `AppConfigContext` has not yet received the client config, or the response omits `spendingLimitsMode`
- **THEN** `useAppConfig().config.spendingLimitsMode` is `off`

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

The budgets section therefore requires DIAL Core 0.51.0 or later, the first release with
`GET /v1/user/budgets` (epam/ai-dial-core#2370). With an older DIAL Core the budgets read fails, so
in `shadow` and `enforce` the page follows "Budgets section states" for a failed read: the error
notification and no budgets section. Operators of an older DIAL Core keep the mode `off`.

#### Scenario: DIAL Core without the budgets route

- **WHEN** the effective mode is `enforce` and DIAL Core 0.50 answers the usage request with `costObject` and `budgets[]` but has no budgets route
- **THEN** the page shows the `usage.fullLoadError` notification and no budgets section, and does not list the usage body's `budgets[]`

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

### Requirement: Usage page in off mode

When the effective mode is `off`, `UsageTab` (`apps/chat/src/pages/SettingsPage/UsageTab/UsageTab.tsx`) SHALL render exactly as before this change, and SHALL render no budget.

#### Scenario: Off renders today's page

- **WHEN** the effective mode is `off`
- **THEN** the Usage page DOM is the same as before this change for the same response

### Requirement: Usage page in shadow mode

When the effective mode is `shadow`, the page SHALL keep the aggregate cards, the Overall Cost
header indicators and the model limits table as today, and SHALL add the budgets section between
the aggregate cards and the model limits table, with the notice `usage.budgets.shadowNotice`.

#### Scenario: Shadow adds the section

- **WHEN** the effective mode is `shadow` and one budget is charged
- **THEN** the page shows the aggregate cards, then the budgets section with the not-enforced notice, then the model limits table

### Requirement: Usage page in enforce mode

When the effective mode is `enforce`, the cost part of the page SHALL be the budgets section only:
no legacy aggregate card SHALL render, whatever the top-level `*CostStats` carry. The Overall Cost
header indicators SHALL show no legacy cost status, and the model limits table SHALL render after
the budgets section.

#### Scenario: Enforce with a finite role limit

- **WHEN** the effective mode is `enforce` and `monthCostStats.total` is `100`
- **THEN** the page shows the budgets section and the model limits table, and no aggregate cost card

#### Scenario: Enforce with unlimited role limit

- **WHEN** the effective mode is `enforce` and every top-level `*CostStats` total is the sentinel
- **THEN** no aggregate cost card is rendered, and no Overall Cost header shows a running-low or limit-reached indicator

### Requirement: Budgets section states

In `enforce`, an empty charged list SHALL render the empty state `usage.budgets.enforceEmpty`, which
says that model requests are rejected until a budget is assigned. In `shadow`, an empty charged list
SHALL render no section. On a usage fetch error, the existing error notification applies and no
section is rendered.

When no budgets read has succeeded and the latest one failed, the page SHALL show the existing
error notification `usage.fullLoadError` and SHALL render no budgets section, in `shadow` and in
`enforce`; it SHALL NOT render `usage.budgets.enforceEmpty`, because the list is unknown, not empty.
The notification is shown only for a budgets read that failed while the page is open, only once the
initial usage fetch has settled, and only when the effective mode is `shadow` or `enforce`: in `off`
no budgets are shown, so a failed budgets read (for example a DIAL Core that has no budgets route)
raises no notification. The usage and budgets load errors share one fixed notification id, so a
failure of both shows a single notification, and a later failure replaces it instead of stacking
another. A failed budgets read SHALL NOT hide or delay the aggregate cards or the model limits table.
While no read has succeeded and the latest one failed, a reload that is in flight (on opening the
page or at a window reset) neither draws the skeleton nor shows the section; the section stays hidden
until a read succeeds. When an earlier read succeeded, a failed reload keeps the last listed budgets
and shows the same notification.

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

#### Scenario: Failed budgets read in off mode

- **WHEN** the effective mode is `off` and the page's budgets read fails
- **THEN** no notification is shown and the page renders as in `off` mode

#### Scenario: Budgets and usage reads both fail

- **WHEN** the usage fetch and the budgets read both fail, in either order
- **THEN** one `usage.fullLoadError` notification is on screen

#### Scenario: Reload after a failed first read

- **WHEN** no budgets read has succeeded, the latest one failed, and a reload is in flight
- **THEN** no budgets skeleton and no budgets section is rendered until a read succeeds, and then the budgets are listed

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

### Requirement: Legacy account cost is withheld in enforce

When the effective mode is `enforce`, the composer usage banner, the usage dial popover, the Overall Cost header indicators and the Overall Cost status folded into each model row SHALL NOT read the top-level `dayCostStats`/`weekCostStats`/`monthCostStats`. One pure `libs/chat-hooks` helper removes them when the data is mapped, not fetched, so a mode change needs no re-fetch. Token and per-deployment stats are kept; `off` and `shadow` map the data unchanged.

#### Scenario: Banner ignores the role cost limit in enforce

- **WHEN** the effective mode is `enforce`, `monthCostStats` is 95% used, and every token stat is below the threshold
- **THEN** the composer renders no usage banner

#### Scenario: Banner keeps token limits in enforce

- **WHEN** the effective mode is `enforce` and the selected deployment's `monthTokenStats` is 100% used
- **THEN** the banner shows the reached state for the token limit, as today

#### Scenario: Dial lists no account cost group in enforce

- **WHEN** the effective mode is `enforce` and the usage dial popover opens
- **THEN** it lists no Cost limits group

#### Scenario: Model row status ignores the role cost limit in enforce

- **WHEN** the effective mode is `enforce`, `monthCostStats` is 100% used, and a model row's own token stats are within limits
- **THEN** that row's status is within limits, not limit reached

#### Scenario: Shadow keeps the role cost limit

- **WHEN** the effective mode is `shadow` and `monthCostStats` is 95% used
- **THEN** the banner and the dial behave as they did before this change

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

#### Scenario: Budgets arrive inside the settle window

- **WHEN** a window boundary has elapsed and the refresh has not yet fired, and a budgets response lands before the settle time ends
- **THEN** the refresh still fires once, at the end of the settle time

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

### Requirement: Budgets i18n, gating and observability

Every new string SHALL be a `t()` key in `apps/chat`: `usage.budgets.heading`, `.description`,
`.shadowNotice`, `.enforceEmpty`, `.allModels` and `.coveredModels`. The feature has no `ENABLED_FEATURES` gate: the mode is the gate. It emits no
telemetry and adds no cache.

#### Scenario: Strings are translated

- **WHEN** the Usage page renders in a non-English locale that defines the keys
- **THEN** every budgets heading, notice, empty state and coverage text is in that locale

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
