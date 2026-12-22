# conversation-input-usage-limit-banner Specification

## Purpose

The default usage-limit banner shown above the conversation input while the
usage dial is off: its operator-configured warning threshold, source-row
selection, wording and reset time, in-memory dismissal, refresh behaviour, and
the generic `aboveInputSlot` it renders through.

## Requirements

### Requirement: Warning threshold operator config

`chat-api` SHALL accept an optional integer environment variable
`USAGE_LIMITS_WARNING_THRESHOLD_PERCENT`, validated at boot on
`EnvironmentVariables` in `apps/chat-api/src/config/environment.config.ts` with
`@IsInt()`, `@Min(1)`, and `@Max(99)`, defaulting to `75`. A value outside 1–99
or a non-integer SHALL fail validation at boot.

The config registry (`apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`)
SHALL expose it as `key: 'usageLimits.warningThresholdPercent'`,
`type: 'config'`, `valueType: 'number'`, `visibility: 'client'`,
`defaultValue: 75`, `envVar: 'USAGE_LIMITS_WARNING_THRESHOLD_PERCENT'`.
`apps/chat-api/src/app-config/client-config.mapper.ts` SHALL map it to
`config.usageLimitsWarningThresholdPercent`, falling back to `75` when the resolved
value is not a number. `ClientConfigResponseDto` SHALL gain a required
`usageLimitsWarningThresholdPercent: number` property with `@ApiProperty`.

No endpoint is added. `GET /api/v1/client-config` keeps its existing
operationId and SDK method, and only gains the field, so the OpenAPI document
and `libs/chat-api-client` are regenerated. Example response fragment:

```json
{ "config": { "usageLimitsWarningThresholdPercent": 75 } }
```

`apps/chat/src/context/AppConfigContext.tsx` SHALL expose
`config.usageLimitsWarningThresholdPercent`, defaulting to `75` before the config
loads and when the response omits it.

The threshold governs the banner only. The dial's running-low mark,
`CatalogLimitStatus`, and the Usage page keep their fixed 75%.

#### Scenario: Default threshold

- **WHEN** `USAGE_LIMITS_WARNING_THRESHOLD_PERCENT` is not set
- **THEN** `GET /api/v1/client-config` returns `config.usageLimitsWarningThresholdPercent: 75`

#### Scenario: Custom threshold

- **WHEN** `USAGE_LIMITS_WARNING_THRESHOLD_PERCENT=90`
- **THEN** `config.usageLimitsWarningThresholdPercent` is `90`

#### Scenario: Out-of-range value fails boot

- **WHEN** `USAGE_LIMITS_WARNING_THRESHOLD_PERCENT` is `0`, `100`, `abc`, or `80.5`
- **THEN** environment validation rejects it and the service does not start

---

### Requirement: Conversation Input above-input slot

`ConversationInput` in `@epam/ai-dial-conversation-input` SHALL accept an optional `aboveInputSlot?: ReactNode`
(component file `libs/conversation-input/src/components/ConversationInput/ConversationInput.tsx`). It SHALL render the slot
inside the same width-constrained container as `Input`, directly above it,
without adding a wrapper or margin. The host's visible content SHALL own its
spacing; an empty always-mounted LiveRegion SHALL add no gap. It SHALL render
nothing extra when the slot is `null` or `undefined`, preserving the layout. The prop SHALL be
documented with JSDoc on `ConversationInputProps` and in the lib's `README.md`.

The lib SHALL NOT know what the slot contains: no usage DTO, threshold, flag,
dismissal state, or translation enters it.

**RTL impact:** none of its own. The slot is a block-level container, and any
spacing SHALL use logical or block-axis utilities.

#### Scenario: Slot renders above the input

- **WHEN** a host passes `aboveInputSlot={<p>Notice</p>}`
- **THEN** "Notice" renders before the textarea within the composer's width

#### Scenario: Slot omitted

- **WHEN** `aboveInputSlot` is omitted or `null`
- **THEN** the rendered DOM matches the output before this change

---

#### Scenario: Empty LiveRegion adds no gap

- **WHEN** the above-input slot contains the app's always-mounted LiveRegion with no visible notice
- **THEN** the region stays mounted and neither the slot nor input adds a margin-bearing wrapper

#### Scenario: Only the visible banner owns spacing

- **WHEN** a usage notice appears and is then dismissed
- **THEN** only its visible view contributes the 8px gap; dismissal removes that gap without remounting the live region

### Requirement: Banner severity and source row

The app-owned `UsageLimitBanner` SHALL read its data through `useUsageLimitBanner`. The component
file is `apps/chat/src/components/UsageLimitBanner/UsageLimitBanner.tsx`, and the hook is
`libs/chat-hooks/src/usage/useUsageLimitBanner/useUsageLimitBanner.ts`.
That hook SHALL get it from `useDeploymentUsageLimits`
(`libs/chat-hooks/src/usage/useDeploymentUsageLimits/useDeploymentUsageLimits.ts`) as a
`UsageLimitsSources` pair (capability `conversation-input-usage-limits`):

- `sources.deployment`: the selected deployment's own stats from
  `GET /api/v1/deployments/{deployment}/usage`;
- `sources.account`: the account budget and spend, the top level of `GET /api/v1/user/usage`.

`useUsageLimitBanner`'s options SHALL take `getDeploymentUsage` and `getAccountUsage` in place of
the former `getDeploymentLimits`. The app SHALL pass `getDeploymentUsage` from
`apps/chat/src/server-api/deployment-limits.ts` and `getUserUsage` from
`apps/chat/src/server-api/user-limits.ts`, and SHALL NOT pass `getDeploymentLimits`.

The banner SHALL consider the day, week, and month rows of:

- the token stats `dayTokenStats`, `weekTokenStats`, `monthTokenStats`, read from
  `sources.deployment` only;
- the cost stats `dayCostStats`, `weekCostStats`, `monthCostStats`, read from `sources.account`
  only;
- the **package rows** of the requirement "Package rows as a banner source": the `day` and `month`
  windows of the picked package, or of its slice for the selected deployment.

The minute stats are excluded. No cost stat SHALL be read from `sources.deployment`. A
deployment-limits response (`GET /deployments/{id}/limits`) SHALL NOT be used as either source:
for an agent, its cost `used` counts the agent's spend twice (issue #9361).

A row is **capped** when its `total` is finite, greater than `0`, and below the
upstream unlimited sentinel (`Number.MAX_SAFE_INTEGER`). For each capped row,
`usedPercent = round(max(used, 0) / total × 100)`, clamped to 0–100.

The **source row** is the capped row with the highest ratio. A tie SHALL go to
the longer period (month > week > day). Within an equal period, the token row wins, then the package
row, then the account row.

Every row has a **kind**, the string enum `UsageLimitKind` in
`libs/chat-hooks/src/usage/usage-limit-kind.ts`, exported from `@epam/ai-dial-chat-hooks`:

| Row | `UsageLimitKind` | Value |
| --- | --- | --- |
| a token stat of `sources.deployment` | `Token` | `'token'` |
| a cost stat of `sources.account` | `Cost` | `'cost'` |
| a package row | `Package` | `'package'` |

The source row's kind SHALL be returned as `UsageBannerSource.kind`, a required field. The former
optional `UsageBannerSource.isPackage` SHALL NOT exist: `kind === UsageLimitKind.Package` carries it.
`UsageBannerSource` SHALL be a union on `kind`: a `Package` source's `period` is `Day` or `Month` only, matching
`PackageBannerRow.period`, so a package source for the week period is not representable.

Severity SHALL be:
- **Reached** when the source row's ratio is ≥ 1.
- **Warning** when its `usedPercent` is ≥ `config.usageLimitsWarningThresholdPercent` and its ratio is < 1.
- **None** otherwise. The banner then renders nothing.

The selection SHALL be the pure helper
`selectUsageBannerSource(sources: UsageLimitsSources, thresholdPercent: number, packageRows?: PackageBannerRow[])` in
`libs/chat-hooks/src/usage/usage-banner-source.ts`. `packageRows` defaults to none, so existing
callers behave as before. It SHALL NOT go through
`mapDeploymentLimitsToInput`, which drops rows below its fixed 75% ratio.

#### Scenario: Warning at the default threshold

- **WHEN** `sources.deployment.dayTokenStats` is `{ used: 80, total: 100 }`, every other row is below 75%, and the threshold is 75
- **THEN** the banner shows the Warning severity for the Daily period at 80%, and the source row's kind is `Token`

#### Scenario: Below threshold

- **WHEN** the worst capped row is at 70% and the threshold is 75
- **THEN** the banner renders nothing

#### Scenario: Custom threshold raises the bar

- **WHEN** the threshold is 90 and the worst row is at 80%
- **THEN** the banner renders nothing

#### Scenario: Reached outranks warning

- **WHEN** `sources.account.weekCostStats` is at 100% and `sources.deployment.dayTokenStats` is at 95%
- **THEN** the banner shows the Reached severity for the Weekly period, and the source row's kind is `Cost`

#### Scenario: Tie goes to the longer period

- **WHEN** `dayTokenStats` and `monthTokenStats` are both at 100%
- **THEN** the source row is the Monthly one

#### Scenario: Unlimited rows ignored

- **WHEN** every row has `total ≥ Number.MAX_SAFE_INTEGER` or `total ≤ 0`
- **THEN** the banner renders nothing

#### Scenario: An agent's spend is not counted twice

- **WHEN** an agent is selected, the threshold is 75, `sources.account.weekCostStats` is
  `{ used: 132.24, total: 200 }`, every token row is below 75%, and the agent's `/limits` would
  report `{ used: 263.22, total: 200 }`
- **THEN** the banner renders nothing

#### Scenario: Deployment cost stats are ignored

- **WHEN** `sources.account` is `undefined` and `sources.deployment.monthCostStats` is
  `{ used: 100, total: 100 }`
- **THEN** that row is not a candidate and the banner renders nothing on its account

#### Scenario: Package row ties a token row

- **WHEN** the selected deployment's `monthTokenStats` and the picked package's month window are both at 90%
- **THEN** the source row is the token row, and its kind is `Token`

#### Scenario: Package row wins on a higher ratio

- **WHEN** the picked package's month window is at 95% and the selected deployment's `monthTokenStats` is at 90%
- **THEN** the source row is the package row, and its kind is `Package`

### Requirement: Banner rendering and wording

The banner SHALL render the presentational `UsageLimitBannerView` from
`@epam/ai-dial-conversation-input`. The banner's own component file stays
`apps/chat/src/components/UsageLimitBanner/UsageLimitBanner.tsx` (see capability
`conversation-input-usage-banner-view`). It SHALL NOT render the kit
`Notification` itself. It passes:
- `severity`: `UsageLimitBannerSeverity.Warning` for Warning, `UsageLimitBannerSeverity.Reached` for Reached. The view maps these to `NotificationVariant.Warning` and `NotificationVariant.Error`, as a `SectionMessage`;
- `limitText`: the translated period sentence below;
- `reset`: the result of `formatUsageResetShort` (`libs/chat-hooks/src/usage/usage-reset-time.ts`) when it is defined, otherwise nothing;
- `onClose`: the handler that records the dismissal, so the banner is always closable.

The period sentence renders in semibold, followed by the reset sentence in
regular weight, on one line where width allows.

`UsageLimitBannerSeverity` from `@epam/ai-dial-conversation-input` is the single
severity enum. `selectUsageBannerSource` (`libs/chat-hooks/src/usage/usage-banner-source.ts`)
SHALL return it, and the app SHALL NOT declare its own severity enum. Its values
(`'warning'`, `'reached'`) keep the dismissal keys unchanged.

The period sentence SHALL name the kind of the source row (requirement "Banner severity and source
row"), so a user can tell a token limit from a cost limit or a package limit. The sentence is chosen by
kind, then severity, then period, through the `USAGE_BANNER_I18N_KEYS` table in
`libs/chat-hooks/src/usage/useUsageLimitBanner/useUsageLimitBanner.ts`. Each is a full sentence, not a
composed fragment, so translators can inflect it, and receives `{ percent: number }`. The keys are listed
in `ConversationInputUsageBannerI18nKeys` in `apps/chat/src/constants/translation-keys.ts` and defined in
`apps/chat/src/i18n/locales/en.json`, under `conversationInput.usageBanner`:

| Kind | Severity | Day | Week | Month |
| --- | --- | --- | --- | --- |
| Token | Warning | `warningTokenDay` — "Daily token limit {{percent}}% used." | `warningTokenWeek` — "Weekly token limit {{percent}}% used." | `warningTokenMonth` — "Monthly token limit {{percent}}% used." |
| Token | Reached | `reachedTokenDay` — "Daily token limit reached." | `reachedTokenWeek` — "Weekly token limit reached." | `reachedTokenMonth` — "Monthly token limit reached." |
| Cost | Warning | `warningCostDay` — "Daily cost limit {{percent}}% used." | `warningCostWeek` — "Weekly cost limit {{percent}}% used." | `warningCostMonth` — "Monthly cost limit {{percent}}% used." |
| Cost | Reached | `reachedCostDay` — "Daily cost limit reached." | `reachedCostWeek` — "Weekly cost limit reached." | `reachedCostMonth` — "Monthly cost limit reached." |
| Package | Warning | `warningPackageDay` — "Daily budget limit {{percent}}% used." | none: a package has no week window | `warningPackageMonth` — "Monthly budget limit {{percent}}% used." |
| Package | Reached | `reachedPackageDay` — "Daily budget limit reached." | none: a package has no week window | `reachedPackageMonth` — "Monthly budget limit reached." |

Every key in the table is prefixed `conversationInput.usageBanner.`. The unqualified keys
`warningDay`, `warningWeek`, `warningMonth`, `reachedDay`, `reachedWeek` and `reachedMonth` SHALL NOT
exist, nor `warningPackageWeek` and `reachedPackageWeek`, in the key table, the enum or `en.json`. A host that
renders through `useUsageLimitBanner` SHALL define the 16 keys above in its translation bundle.

The select-a-package state (requirement "Select-a-package state") uses one more full sentence,
`conversationInput.usageBanner.selectPackage` — "Select a budget in Settings to send messages." —
listed in `ConversationInputUsageBannerI18nKeys` and `USAGE_BANNER_I18N_KEYS`. It renders with the
`Reached` severity and no reset sentence.

Reset sentence, from the source row's `resetsAt`, formatted in the viewer's
locale and timezone:
- **Day:** time with zone offset, through `conversationInput.usageBanner.resetsAtTime`, "Resets at {{time}}." (e.g. "Resets at 3:00 AM GMT+3.").
- **Week and month:** date, through `conversationInput.usageBanner.resetsOnDate`, "Resets on {{date}}." (e.g. "Resets on Oct 19."). The year is included when it differs from the current year.
- The value SHALL be wrapped in `<time dateTime={iso}>` and carry the full accessible expansion that `formatUsageResetTime` (`libs/chat-hooks/src/usage/usage-reset-time.ts`) already produces.
- When `resetsAt` is absent or unparseable, the reset sentence is omitted and the period sentence renders alone.

The kind affects the wording only: it changes neither the severity, nor the source row, nor the reset
sentence, nor the live region of requirement "Banner accessibility, direction, and memoisation".

#### Scenario: Daily token warning wording

- **WHEN** the source row is `dayTokenStats` at 80% with `resetsAt` `2026-10-13T00:00:00Z` and the viewer is in GMT+3, locale `en`
- **THEN** the banner reads "Daily token limit 80% used. Resets at 3:00 AM GMT+3."

#### Scenario: Daily cost warning wording

- **WHEN** the source row is `sources.account.dayCostStats` at 88% with `resetsAt` `2026-10-13T00:00:00Z` and the viewer is in GMT+3, locale `en`
- **THEN** the banner reads "Daily cost limit 88% used. Resets at 3:00 AM GMT+3."

#### Scenario: Monthly cost reached wording

- **WHEN** the source row is `monthCostStats` at 100% with `resetsAt` `2026-11-01T00:00:00Z`, viewer in UTC
- **THEN** the banner reads "Monthly cost limit reached. Resets on Nov 1." with the error variant

#### Scenario: Package wording

- **WHEN** the source row is the picked package's `windows.month` at 90%
- **THEN** the banner reads "Monthly budget limit 90% used." followed by the reset sentence

#### Scenario: Token and cost limits are told apart

- **WHEN** the selected deployment's `dayTokenStats` is at 100% and the account's `dayCostStats` is at 88%
- **THEN** the banner shows the token row, "Daily token limit reached.", and never the unqualified "Daily limit"

#### Scenario: Missing reset time

- **WHEN** the source row has no `resetsAt`
- **THEN** only the period sentence renders

#### Scenario: Composes the lib view

- **WHEN** the banner renders a Warning
- **THEN** it renders `UsageLimitBannerView` with `severity={UsageLimitBannerSeverity.Warning}`, the translated `limitText`, and an `onClose`

#### Scenario: Old keys are gone

- **WHEN** the key table, `ConversationInputUsageBannerI18nKeys` and `en.json` are read
- **THEN** none of `warningDay`, `warningWeek`, `warningMonth`, `reachedDay`, `reachedWeek`, `reachedMonth`, `warningPackageWeek`, `reachedPackageWeek` is defined, and each of the 16 keys of the table is

### Requirement: Dismissal until the situation worsens

Pressing the banner's close button SHALL hide it. The dismissal SHALL be
recorded under the key `${deploymentId}:${kind}:${period}:${severity}`, where kind is
`token`/`cost`/`package` (the `UsageLimitKind` value of the source row), period is
`day`/`week`/`month` and severity is `warning`/`reached`. The kind is part of the key, so dismissing a
token warning does not hide a cost or a package warning of the same period and severity, and the
reverse. The former `:package` suffix SHALL NOT exist. The select-a-package state is recorded
under the single key `select-package`, independent of the deployment: once closed, it stays hidden
until the page reloads. The banner SHALL stay
hidden while the current source row produces the same key. It SHALL reappear
when the key changes: another deployment is selected, another kind or period becomes the
source row, or the severity rises from Warning to Reached. A Reached → Warning
drop (after a reset) produces a new key and therefore also shows.

Dismissals SHALL be held in memory for the lifetime of the browser tab, shared
by both composers so that moving between the new-chat screen and a
conversation does not resurrect a dismissed banner. They are owned by the hook
`useUsageLimitBannerDismissal` in
`libs/chat-hooks/src/usage/useUsageLimitBannerDismissal/useUsageLimitBannerDismissal.ts`, a module-scoped store
read through `useSyncExternalStore`. They SHALL NOT be written to
`localStorage`, `sessionStorage`, or the user config. A page reload clears them.

#### Scenario: Stays dismissed as usage creeps up

- **WHEN** the user dismisses a Daily 80% warning and usage then rises to 85% on the same row
- **THEN** the banner stays hidden

#### Scenario: Reappears on escalation

- **WHEN** a dismissed Daily warning becomes Daily reached
- **THEN** the banner shows again with the error variant

#### Scenario: Dismissal survives navigation

- **WHEN** the user dismisses the banner on the new-chat screen, sends a message, and lands in the conversation
- **THEN** the conversation composer does not show the banner for the same key

#### Scenario: Another deployment

- **WHEN** the user switches to a deployment whose source row is over the threshold
- **THEN** that deployment's banner shows, regardless of the earlier dismissal

#### Scenario: Token and cost warnings are dismissed apart

- **WHEN** the user closes a Daily token warning, and later the source row becomes the account's cost row with the same period and severity
- **THEN** the cost warning is shown

#### Scenario: Package and token warnings are dismissed apart

- **WHEN** the user closes a Monthly warning whose source row is a token row, and later the source row becomes a package row with the same period and severity
- **THEN** the package warning is shown

#### Scenario: Select-a-package dismissal is global

- **WHEN** the user closes the select-a-package banner and selects another deployment
- **THEN** the banner stays hidden until the page reloads

### Requirement: Data freshness, loading, and error states

The banner SHALL fetch both sources through `useDeploymentUsageLimits` when it mounts and
whenever `deploymentId` changes. It SHALL refresh both once after a response finishes
streaming (`isGenerationInProgress` `true` → `false`). That effect is
`useRefreshUsageAfterGeneration`
(`libs/chat-hooks/src/usage/useRefreshUsageAfterGeneration/useRefreshUsageAfterGeneration.ts`),
which both `UsageLimitBanner` (through `useUsageLimitBanner`) and `UsageLimitsControl` call, so
their behaviour cannot drift. `ConversationView` SHALL pass
`isGenerationInProgress={isAssistantTyping}` to the banner.

- **Before the first response, or with no `deploymentId`:** the banner renders nothing. There is no skeleton, so the layout does not jump on every page load.
- **Fetch failure:** each source keeps its last successful value. The banner renders from whatever
  candidates the available sources provide, or renders nothing if neither has loaded. It shows no
  error text; the Usage page owns error reporting.
- **Deployment change:** the previous deployment's token candidates are dropped at once, and the
  account cost candidates stay until the next account response replaces them.
- **Caching:** none beyond the hook's in-memory last value per source. There is no cache key or TTL.

#### Scenario: Refresh after a response

- **WHEN** a response finishes streaming in a conversation
- **THEN** the deployment usage and the account usage are each fetched once more and the banner's severity updates

#### Scenario: Failure keeps last value

- **WHEN** a refresh rejects after a successful fetch showing a warning
- **THEN** the warning stays visible unchanged

#### Scenario: Account cost still warns when deployment usage fails

- **WHEN** `getDeploymentUsage` rejects (for example, a DIAL Core older than 0.49.0 answers `404`)
  and `sources.account.dayCostStats` is at 90% with the threshold at 75
- **THEN** the banner shows the Daily Warning from the cost row

---

### Requirement: Banner accessibility, direction, and memoisation

- **Live region:** the app SHALL keep one polite `LiveRegion` mounted before and after any visible notice, including loading and dismissal. `UsageLimitBannerView` receives `isLiveRegion={false}` inside it, so the host region is the only announcement source and no assertive alert is introduced. The banner appears on page load and after streaming, not in response to a user action, so it SHALL NOT interrupt the screen reader.
- **Close button:** the view's kit `CloseButton` is reachable by Tab and named through the host-provided close label. Dismissal removes the visible notice and its margin, not the host LiveRegion.
- **Contrast and icons:** text contrast comes from the kit's Notification tokens. The warning and error icons are symmetric, so nothing is mirrored for RTL. Layout uses only logical properties.
- **Memoisation:** the component SHALL be exported as `memo(UsageLimitBanner)`. Source-row selection and the formatted strings SHALL be computed with `useMemo` keyed on the DTO, threshold, locale, and `t`. The close handler SHALL be a `useCallback`.
- **Observability:** none. No telemetry or metrics events are added.

#### Scenario: Polite announcement

- **WHEN** the banner first renders with the warning variant
- **THEN** its container has `role="status"`

#### Scenario: Keyboard dismissal

- **WHEN** a keyboard user tabs to the close button and presses Enter
- **THEN** the banner is dismissed

### Requirement: Package rows as a banner source

The package rows SHALL come from the user-budgets context of capability `settings-package-tab`.
`useUsageLimitBanner` takes them as a resolved option, `packageBanner`, carrying `budgets`, `selectedBudget` and
`budgetMandatory`. The hook takes no client and no endpoint for them. The hook itself decides which rows exist,
using the effective spending limits mode it already resolves from the account usage response.

While the user's assignments are pending (`isAssignmentsPending` of `UserBudgetsContext`: the budget list has not loaded, or the user config is still loading), the app passes no `packageBanner` at all, because the Chats budget is not known yet and `selectedBudget` is `null` only for lack of an answer. So neither package rows nor the select-a-budget state can show before the assignments are known; no `X-DIAL-BUDGET` header is sent in that window either.

- **Only in effective enforce mode.** The rows count only when the effective mode (requirement "Effective
  spending limits mode" of `usage-spending-budgets`) is `enforce`. In `shadow` and `off` there are none, because
  DIAL Core does not refuse calls there.
- **Only for the picked package.** The picked package is the entry of `budgets` whose `budget` equals
  `selectedBudget`. With no pick, or a pick not in the list, there are none.
- **Day and month windows.** For an entry with `windows`, the rows are its `day` and `month` windows.
- **Slices.** For an entry with `slices`, the rows are the `day` and `month` windows of the slice whose `slice`
  equals the selected deployment id. There are none when no slice matches: an agent or application whose own id
  is not a slice, or a model with nothing spent yet. An agent whose id the package's policy names as an object
  does get the rows of its slice.

A package row is capped, scored and ranked with the rules of "Banner severity and source row", using the same
threshold (`config.usageLimitsWarningThresholdPercent`), and its kind is `UsageLimitKind.Package`. A day row maps
to the Day period and a month row to the Month period. The hook renders the existing reset sentences, and the
package kind's period sentences of "Banner rendering and wording" (`warningPackageDay`, `reachedPackageMonth`
and so on), and the dismissal rules of "Dismissal until the situation worsens" apply with kind `package`.

#### Scenario: Picked package near its month limit

- **WHEN** the effective mode is `enforce`, the picked package's `windows.month` is `{ "used": 450, "total": 500 }`, every other row is lower, and the threshold is 75
- **THEN** the banner shows the Warning severity for the Monthly period at 90%, with "Monthly budget limit 90% used."

#### Scenario: Day limit reached

- **WHEN** the effective mode is `enforce` and the picked package's `windows.day` is `{ "used": 20, "total": 20 }`
- **THEN** the banner shows "Daily budget limit reached." with the day reset sentence

#### Scenario: Slice of the selected model

- **WHEN** the picked package has slices `gpt-4o` at $61 of $300 and `claude` at $290 of $300 for the month, and the selected deployment is `gpt-4o`
- **THEN** no package row raises the banner; after the user selects `claude`, the banner shows "Monthly budget limit 97% used."

#### Scenario: Agent selected on a per-model package

- **WHEN** the picked package has slices and the selected deployment is an agent whose id is not a slice
- **THEN** the package contributes no row

#### Scenario: Shadow mode

- **WHEN** the effective mode is `shadow` and the picked package's month is used up
- **THEN** the package contributes no row

### Requirement: Select-a-package state

The banner SHALL show the Reached severity with the sentence `conversationInput.usageBanner.selectPackage`
("Select a budget in Settings to send messages."), and no reset sentence, when all of these hold:

- `budgetMandatory` is `true`;
- `budgets` is not empty;
- `selectedBudget` is `null`, or names no entry of `budgets`.

It applies in every spending limits mode, because DIAL Core refuses such calls in every mode. It does not
depend on `autoBudgetSelection`: with `budgetMandatory` DIAL Core answers a call that indicates no budget with
400 `budget_indication_required` before it would pick a budget itself. With an empty
`budgets` list the state SHALL NOT show: there is nothing to pick, and DIAL Core's refusal text appears in the
message's error block. The hook translates the sentence through its key table.

This state SHALL outrank every row-based state. Like every banner state, it renders only while a deployment is
selected (requirement "Data freshness, loading, and error states"). It SHALL be closable, with the
`select-package` dismissal key of "Dismissal until the situation worsens", and it reappears after a page reload
while the condition holds. The banner SHALL never render DIAL Core's own error text.

#### Scenario: Mandatory without a pick

- **WHEN** `GET /api/v1/user/budgets` answers `budgetMandatory: true`, two packages, and `defaultBudget: null`, and the user config holds no `chat.budget`
- **THEN** the composer shows "Select a budget in Settings to send messages." as an error banner, whatever the selected model

#### Scenario: Mandatory with no packages at all

- **WHEN** the answer is `budgetMandatory: true` with `budgets: []`
- **THEN** no select-a-package banner is shown

#### Scenario: Assignments still pending

- **WHEN** the budget list has loaded with `budgetMandatory: true` and two budgets, but the user config is still loading
- **THEN** no select-a-budget banner is shown; once the user config has loaded and the user holds no pick, the banner shows

#### Scenario: Pick made

- **WHEN** the user then saves a Chats budget in Settings (stored as `chat.budget`)
- **THEN** the select-a-package banner disappears without a reload

#### Scenario: Not mandatory

- **WHEN** `budgetMandatory` is `false` and nothing is picked
- **THEN** no select-a-package banner is shown

### Requirement: Budget wording in the banner

The banner's user-visible sentences SHALL say "budget" where they said "package", matching the Settings tab: the
English values of `conversationInput.usageBanner.warningPackageDay`, `warningPackageMonth`, `reachedPackageDay`,
`reachedPackageMonth` and `selectPackage` change; the keys, enum members, thresholds and logic stay unchanged.

#### Scenario: Select-a-budget sentence

- **WHEN** budget selection is mandatory and nothing is picked
- **THEN** the banner reads "Select a budget in Settings to send messages."
