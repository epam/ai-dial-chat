# Proposal

## Why

DIAL Core makes `GET /v1/user/budgets` the only source of a user's budgets. It deprecates `budgets[]` in
`GET /v1/user/limits` and `GET /v1/user/usage`, and removes it in a later release (epam/ai-dial-core#2523).
The chat still reads `budgets[]` from the usage body in three places. Once DIAL Core stops sending it, the
Usage page loses its budgets, and a chat configured for `enforce` silently falls back to `off`. In that state
the page and the composer present the role cost limit as the limit for model calls, although DIAL Core no
longer applies it to them (epam/ai-dial-chat#10343). Moving the chat first lets DIAL Core remove the field
safely.

## Problem

- `mapBudgetsToDashboard` (`libs/chat-hooks/src/usage/map-usage-data-to-dashboard.ts:227`) builds the Usage
  page's budgets from `usage.budgets`.
- `resolveSpendingLimitsMode` (`libs/chat-hooks/src/usage/spending-limits-mode.ts:54`) returns `off` when the
  body has no `budgets` array. The Usage page, `UsageLimitsControl` (through `withholdAccountCostInEnforce`)
  and `useUsageLimitBanner` all depend on it.
- `hasConfiguredCostLimits` (`libs/chat-hooks/src/usage/has-configured-cost-limits.ts:13`), a public helper
  of `@epam/ai-dial-chat-hooks/usage`, counts the windows of `usage.budgets` as configured limits. No caller
  in `apps/chat` uses it.
- `useUserBudgets` (`libs/chat-hooks/src/budgets/useUserBudgets.ts:73`) already loads `/user/budgets` for the
  whole app through `UserBudgetsProvider` (`apps/chat/src/context/UserBudgetsContext.tsx:42`). It swallows a
  failed read and reports no error. A page that reads budgets from it therefore cannot tell
  "no budgets" from "the read failed".

## Solution

- **Usage page budgets** come from `GET /api/v1/user/budgets` through the existing `UserBudgetsProvider`, so
  the page sends no second request. The mapping keeps today's output: only the budgets of the charged cost
  object, in DIAL Core's order, each with a Today and a This month card, and one item per object for a
  budget kept per object (`slices[]`). Title, coverage and key come from the new shape (`budget`,
  `displayName`, `packages`).
- **Effective mode** is decided from `costObject` alone. DIAL Core omits it exactly when spending limits are
  off, so the `budgets` check adds nothing. The change applies to the page, the usage control and the banner.
- **Charged `costObject`** is the top-level `costObject` of `/user/budgets` when DIAL Core sends it, and
  otherwise the one in `/user/usage`. epam/ai-dial-core#2523 adds it to `/user/budgets`, and no Core release
  is needed before this change ships. The BFF `UserBudgetsResponseDto` declares it as an optional field, so
  the generated client types it. The BFF already passes DIAL Core's body through unchanged, and no route
  changes.
- **`hasConfiguredCostLimits`** takes the budgets of `/user/budgets` as a second argument, and no longer
  reads `usage.budgets`.
- **`useUserBudgets`** additionally reports whether a read has succeeded and the error of the latest read.
  What it already does stays the same: the last value is kept after a failed read.
- **Freshness.** The Usage page reloads the budgets when it opens, and together with the usage when a window
  resets.
- **Failures.** A failed budgets read shows the page's existing load-error notification and renders no
  budgets section. It never shows the `enforce` "no budgets" state, and never hides the model limits table.
- **Loading skeleton.** The budgets section of the Usage page now waits on two sources: the usage fetch
  (for the mode and the fallback `costObject`) and the first budgets read of the provider. Its existing
  skeleton covers both, and is shown on the first load only. A reload on open or at a reset keeps the
  figures on screen.

## Alternatives considered

- **Do nothing (baseline).** This breaks as soon as DIAL Core drops `budgets[]`: the budgets disappear and
  `enforce` becomes `off`. Rejected.
- **Page-local `getUserBudgets` call.** It duplicates the provider's request and state, and the page and the
  package selector could show different spend. Rejected in favour of the provider.
- **`costObject` from `/user/usage` only.** No BFF DTO change is needed, and epam/ai-dial-core#2523 keeps
  `costObject` in limits and usage. Rejected: once `costObject` is duplicated in `/user/budgets`, DIAL Core may
  later remove it from usage, and preferring `/user/budgets` is a cheap hedge against that. This also follows
  epam/ai-dial-chat#10343 as written.

## Non-goals

- Removing `budgets[]` from the BFF's limits and usage DTOs, or marking it deprecated there.
- Typing `policy` or `priority` of `/user/budgets` entries.
- Showing caps, slice names or anything else the Usage page does not show today.
- Taking `costObject` from `/user/budgets` in the banner or the usage control. Both keep their account
  response, as today (see design.md, Open questions).
- Any DIAL Core change. The history and sessions routes.

## Acceptance criteria

- With today's DIAL Core, the Usage page shows the same budgets, figures and order as before, including
  budgets kept per object, and the same coverage order (DIAL Core sorts `packages` as it sorted `object`).
  The one difference: a policy whose object is a single `@<package>` reference now shows its coverage line.
- With `budgets[]` absent from usage and limits, the Usage page still shows the budgets. The effective mode
  stays as configured on the Usage page, in the usage control and in the composer banner.
- With spending limits off in DIAL Core (no `costObject`), the page shows the role cost limits, as today.
- `costObject` from `/user/budgets` is used when present, and the one from `/user/usage` otherwise.
- When a window resets, the page refreshes both the usage and the budgets. Opening the page reloads the
  budgets without drawing the skeleton again.
- A failed budgets read shows the existing load-error notification. It renders no budgets section and no
  `enforce` empty state, and the model limits table still renders.
- The budgets skeleton is drawn while the first usage fetch or the provider's first budgets read is in
  flight, and is not drawn again on later reloads.
- `npm run openapi:check` passes with the optional `costObject` in `UserBudgetsResponseDto`.

## What Changes

- **BREAKING** (`@epam/ai-dial-chat-hooks/usage`): `mapBudgetsToDashboard` takes the budgets of
  `/user/budgets` and the charged `costObject` instead of a usage body.
- **BREAKING** (`@epam/ai-dial-chat-hooks/usage`): `hasConfiguredCostLimits(usage, budgets?)` no longer reads
  `usage.budgets`. A host passes the `/user/budgets` list as the second argument.
- **BREAKING** (`@epam/ai-dial-chat-hooks/usage-limits`): `resolveSpendingLimitsMode` decides from `costObject`
  alone, and `SpendingLimitsEvidence` drops `budgets`.
- New pure helper in `chat-hooks` that resolves the charged `costObject` from the budgets body, falling back to
  the usage body.
- `useUserBudgets` (additive): `hasLoaded` and `loadError`. `UserBudgetsContext` exposes them.
- `UsageTab`: budgets from the context, reload on open and at a reset, failure and loading handling as above.
- BFF: optional `costObject` in `UserBudgetsResponseDto`, a regenerated OpenAPI document and client.
- Docs: `libs/chat-hooks/README.md` (a BREAKING migration section and the updated helper sections) and
  `docs/architecture.md` (where budgets come from).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `usage-spending-budgets`: budgets come from `/user/budgets`; the effective mode comes from `costObject`
  alone; the title, coverage, per-object items, failure state, loading and refresh change.
- `usage-model-limits`: the `hasConfiguredCostLimits` signature and its budget source.
- `settings-package-tab`: the context also reloads when the Usage page opens and at its window resets, and
  reports whether the list has loaded and the error of the latest read.
- `user-budgets-api`: the response's optional top-level `costObject`.

## Impact

- `libs/chat-hooks`: `src/usage/map-usage-data-to-dashboard.ts`, `src/usage/spending-limits-mode.ts`,
  `src/usage/has-configured-cost-limits.ts`, `src/budgets/useUserBudgets.ts` and their tests, plus the README.
  Host knowledge stays out: the lib receives the budgets body, the usage body and the callbacks as parameters,
  and `apps/chat` owns the requests (`server-api/user-budgets.api.ts`, `server-api/user-limits`) and the
  context. This is the existing `chat-hooks` exception for DIAL Core response adapters.
- `apps/chat`: `pages/SettingsPage/UsageTab/UsageTab.tsx`, `context/UserBudgetsContext.tsx` and their tests.
  `UsageLimitsControl` and `useUsageLimitBanner` change only through the mode helper. This touches a global
  provider, `UserBudgetsProvider`, but the change there is additive.
- `apps/chat-api`: `user-budgets/dto/user-budgets-response.dto.ts`, the OpenAPI document and the generated
  `libs/chat-api-client`.
- i18n: no new strings. A failed budgets read reuses `usage.fullLoadError`.
- Rollback: revert the change. The BFF field is optional, and today's DIAL Core still sends `budgets[]`, so a
  revert restores the previous behaviour as long as DIAL Core has not removed the field.
