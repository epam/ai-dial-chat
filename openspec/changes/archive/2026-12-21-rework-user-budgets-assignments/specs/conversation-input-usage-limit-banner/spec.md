# Spec Delta

## MODIFIED Requirements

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

### Requirement: Package rows as a banner source

The package rows SHALL come from the user-budgets context of capability `settings-package-tab`.
`useUsageLimitBanner` takes them as a resolved option, `packageBanner`, carrying `budgets`, `selectedBudget` and
`budgetMandatory`. The hook takes no client and no endpoint for them. The hook itself decides which rows exist,
using the effective spending limits mode it already resolves from the account usage response.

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

#### Scenario: Pick made

- **WHEN** the user then saves a Chats budget in Settings (stored as `chat.budget`)
- **THEN** the select-a-package banner disappears without a reload

#### Scenario: Not mandatory

- **WHEN** `budgetMandatory` is `false` and nothing is picked
- **THEN** no select-a-package banner is shown

## ADDED Requirements

### Requirement: Budget wording in the banner

The banner's user-visible sentences SHALL say "budget" where they said "package", matching the Settings tab: the
English values of `conversationInput.usageBanner.warningPackageDay`, `warningPackageMonth`, `reachedPackageDay`,
`reachedPackageMonth` and `selectPackage` change; the keys, enum members, thresholds and logic stay unchanged.

#### Scenario: Select-a-budget sentence

- **WHEN** budget selection is mandatory and nothing is picked
- **THEN** the banner reads "Select a budget in Settings to send messages."
