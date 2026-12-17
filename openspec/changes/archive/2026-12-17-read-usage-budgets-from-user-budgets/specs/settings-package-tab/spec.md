# Spec Delta

## MODIFIED Requirements

### Requirement: Package list and pick are app state loaded at startup

The app SHALL load the caller's packages once the user is signed in. It calls `GET /api/v1/user/budgets`
(operation `getUserBudgets`, normal non-`Raw` generated method, response `UserBudgetsResponseDto`) through an
app-level wrapper in `apps/chat/src/server-api/`. The response is held by one app context,
`apps/chat/src/context/UserBudgetsContext.tsx`, whose value is memoised. That context is the only owner of:

- `budgets` — DIAL Core's entries, in Core's order, unfiltered;
- `selectedBudget` — the response's `defaultBudget` (`null` when Core sends `null`; tested with `== null`);
- `budgetMandatory` — forwarded as received. The response's `autoBudgetSelection` is not held: no consumer
  reads it (see "Select-a-package state" in `conversation-input-usage-limit-banner`);
- `costObject` — the response's top-level `costObject` when DIAL Core sends it (epam/ai-dial-core#2523), and
  `undefined` otherwise;
- `hasLoaded` — `true` once any read has succeeded;
- `loadError` — the error of the latest read when it failed, cleared when a later read starts or succeeds.

The context SHALL reload the list:

- when the Settings dialog opens;
- when the Usage page opens, and when a window the Usage page shows resets (see "Refresh at budget window
  resets" in `usage-spending-budgets`);
- after a successful Save;
- once after each model response completes. The app has no app-wide generation event, so the surfaces that own
  a stream report its end to the context: the conversation page (`apps/chat/src/pages/Conversation/Conversation.tsx`)
  and the application editor preview (`apps/chat/src/pages/ApplicationEditor/setup/AppPreviewChat.tsx`). They
  call it when their streaming flag goes from on to off. The context coalesces requests that overlap, so one
  completed response causes at most one reload. Banners do not trigger reloads.

The BFF response is `Cache-Control: private, no-store`, and the client keeps no cache beyond the context value.
A failed load SHALL keep the last value. On the first load, a failure leaves the list empty, so the feature
stays off. `hasLoaded` and `loadError` change nothing for the Package tab, the user menu or the
`X-DIAL-BUDGET` header; only the Usage page reads them, to tell a failed read from an empty list.

#### Scenario: Pick loaded at startup

- **WHEN** a signed-in user's `GET /api/v1/user/budgets` answers `{ "defaultBudget": "PRJ/team-a", "budgets": [ ... ] }`
- **THEN** `selectedBudget` is `PRJ/team-a` before the user opens Settings

#### Scenario: No pick

- **WHEN** the response has `"defaultBudget": null`
- **THEN** `selectedBudget` is `null` and no package is shown as picked anywhere

#### Scenario: Load failure on startup

- **WHEN** the first load answers `503`
- **THEN** there is no Package tab and no package line in the user menu, no `X-DIAL-BUDGET` is sent, `hasLoaded` is `false` and `loadError` is set

#### Scenario: Failed reload keeps the list

- **WHEN** a read has succeeded with two packages and a later reload answers `502`
- **THEN** `budgets` still holds the two packages, `hasLoaded` stays `true` and `loadError` is set until the next read starts

#### Scenario: Cost object forwarded

- **WHEN** the response carries `"costObject": "ORG"`
- **THEN** the context's `costObject` is `"ORG"`; when the response carries no `costObject`, it is `undefined`

#### Scenario: Usage page open reloads

- **WHEN** the Usage page mounts while the context already holds a successful read
- **THEN** the context reads `GET /api/v1/user/budgets` once more and keeps the held value until the answer arrives
