# Proposal

## Why

DIAL Core lets a user hold several spending budgets — shown to users as **packages** — and pays each model call
from exactly one of them. Core leaves the choice to the client: per its docs the payer of a call "is declared,
not chosen by Core", through the `X-DIAL-BUDGET` header, and `GET /v1/user/budgets` lists what a client may declare.
The BFF already proxies that list and the default-budget write (capability `user-budgets-api`), but the chat has
no UI to pick a package and sends `X-DIAL-BUDGET` on no call. As a result:

- a user cannot choose who pays;
- with `spendingLimits.budgetMandatory: true` every model call from the chat is refused with 400
  `budget_indication_required`;
- a default set on a package of another cost object is silently skipped by Core.

This change finishes the feature end to end, with no follow-up PR planned.

## What Changes

- **Package tab in the Settings dialog.** It lists the packages the user holds, one card each, and saves the
  pick with Cancel/Save. The tab is first in the rail and opens by default. It is hidden when the user holds no
  package, and the legacy `/settings` page, which saves instantly and has no Save, does not list it. Each card follows the mockup: name, cost object, the month spend, its used percent with a progress
  bar, "On pace for about $X by <date>" and "Resets <date>". The selected card has a gradient border.
- **The pick is stored as the user's DIAL Core default budget.** Save calls `PUT /api/v1/user/budgets/default`.
  The app loads the list and the pick once at startup, from `GET /api/v1/user/budgets`.
- **The pick is sent as `X-DIAL-BUDGET` on every call that reaches a deployment.** The browser attaches it to its
  BFF requests, and the BFF validates it and forwards it to DIAL Core. The covered calls are:
  - Chat Completions, Responses and background generation, including project conversations;
  - the direct `/chat/completions` proxy, `/transcription`, `/text-refinement` and title generation;
  - MCP calls.
  With nothing picked, no header is sent and Core's own rules apply, as today.
- **Scheduled tasks** store the pick in the schedule's `properties.extra_headers` when a task is created or
  updated. The pick is a snapshot, like the task's model and skills.
- **Composer banner.** The existing usage-limit banner gains three package states:
  - "select a package", while Core requires a declared package, the user holds packages, and none is picked;
  - a warning, when the picked package's day or month spend crosses the existing threshold;
  - "limit reached", when that spend reaches the limit.
  For a package with per-model slices, the banner uses the slice of the selected deployment; with no such slice
  it shows no package state.
- **User menu.** The expanded sidebar footer shows the picked package's name under the user's name, truncated
  with a tooltip.
- **No new feature flag.** The feature turns itself on from Core data: no packages means no tab, no header, no
  package banner.

## Capabilities

### New Capabilities

- `settings-package-tab`: the Package tab of the Settings dialog and its card, which shows the month window,
  slices, the unlimited state and "On pace". It also covers loading the package list and the pick, saving the
  pick, and the package name in the user menu.
- `user-budget-header-forwarding`: how the browser carries the picked package to the BFF, how the BFF
  validates it, and which DIAL Core calls carry `X-DIAL-BUDGET`.

### Modified Capabilities

- `conversation-input-usage-limit-banner`: "Banner severity and source row" gains package rows and their tie
  order, and new requirements add the package rows and the select-a-package state.
- `user-budgets-api`: "Budgets API contract artifacts" lets `libs/chat-hooks` import the generated budget types
  under its AGENTS.md exception. It previously forbade every hand-authored lib.
- `scheduled-tasks-api`: `properties.extra_headers` carries `X-DIAL-BUDGET` when a package is picked; it is no
  longer fixed to `{}`.
- `user-menu`: the `Profile` trigger renders an optional caption line under the display name.
- `settings-page-shell`: the Settings dialog opens on the first configured tab instead of a hardcoded
  Preferences, each tab saves only its own draft, and the legacy page omits the Package tab.

## Non-goals

- Changes to DIAL Core. Core behavior is taken as documented; anything broken there becomes a Core issue.
- A per-conversation or per-tab pick, and an "Automatic" or unselect option: the mockups have none.
- The separate "Change package" dialog: the designer confirmed it is not needed.
- The Package tab on the legacy `/settings` page. That page is kept only for old links, saves instantly and has
  no Save, so it would need a second save mode. It is a known follow-up, done only if a reviewer asks for it.
- The day window, caps and per-slice detail on the Settings card beyond the info tooltip: the tab stays as
  minimal as the mockup. Charts and extended limits belong to the Usage page.
- Localizing DIAL Core's refusal texts by error code. Core's text keeps appearing in the message error block, as
  for every Core refusal today.
- Hints that a scheduled task holds an outdated package. Verifying that DIAL Scheduler forwards
  `extra_headers` is out of scope too.

## Alternatives considered

- **Send the header only when `budgetMandatory` is on, and rely on the Core default otherwise.** Rejected: Core
  skips a default that is on another cost object, and the mockup shows packages on two cost objects, so the
  pick would silently not apply.
- **Keep the pick in browser storage, as the Preferences settings do** (`apps/chat/src/hooks/default-agent/useDefaultAgentPreference.ts`).
  Rejected: the pick would differ per device and from the Core default, which other clients and Core itself
  rely on.
- **Have the BFF read the default from Core on every call.** Rejected: it adds one Core round trip per model
  call, while the browser already holds the value.
- **Scheduled tasks:** a live lookup of the default at run time was rejected because it fails under
  `budgetMandatory`. Rewriting every task on Save was rejected because it costs N Scheduler calls per Save and
  can fail part-way.

## Acceptance criteria

- With packages held, Settings opens on the Package tab. Save sets the Core default, and every later model call
  made from the chat carries `X-DIAL-BUDGET` with that value. This is verified per call path in BFF tests.
- With no package picked, no call carries the header and behavior is unchanged.
- With limits off in Core (empty list), there is no Package tab, no header, no package banner and no package
  line in the user menu.
- With `budgetMandatory` on, packages held and nothing picked, the composer shows the translated "select a
  package" banner. With an empty list it shows none.
- A picked package at or over the threshold shows the existing translated warning or reached sentences, for the
  day or month period.
- A new or edited scheduled task carries the pick in `extra_headers`.
- The tab, banner and user-menu line pass the RTL, a11y (WCAG 2.1 AAA), mobile and i18n rules for all locales.
  READMEs, `docs/architecture.md` and specs are updated, and `npm run validate:docs` and
  `npm run validate:specs` pass.

## Impact

- **BFF (`apps/chat-api`):**
  - header helpers next to `buildConversationIdHeaders` in `apps/chat-api/src/common/utils/header-value.ts`;
  - the controllers of the paths listed above (for example `conversations/conversation-generation.controller.ts`,
    which already reads `X-Timezone` and `X-Lang`);
  - the adapters `conversations/generation/chat-completions.adapter.ts` and `conversations/generation/responses.adapter.ts`;
  - `toolsets/mcp-app.service.ts` and `scheduled-tasks/scheduled-tasks.mapper.ts`.
  The OpenAPI document gains the optional request header, so the client is regenerated. `apps/chat-api/README.md`
  documents the inbound header and where it is forwarded.
- **`libs/chat-hooks`:**
  - a budgets data hook and a package-to-card mapper (month window, worst slice, unlimited, "On pace");
  - the package banner source, plus a header middleware factory beside `createCsrfMiddleware`;
  - a `getBudget` dependency on `createChatStreamApi`.
  The libs stay host-agnostic: the generated client instance, the getter of the picked package and every label
  arrive as parameters or props.
- **`libs/settings-panel`:** the selectable package card, with `*Labels`/`*Colors` props, the gradient border on
  the `--stroke-gradient-1/2` tokens and the icon tint from `pickAvatarColor`.
- **`libs/navigation-panel`:** the optional caption on the `UserMenu` `Profile` trigger, with new `captionText`
  color and `captionClassName` typography fields.
- **`apps/chat`:**
  - a new app context holding the list and the pick, following `apps/chat/src/context/OrgUnitsContext.tsx`;
  - the Package tab and the `SettingsModal` footer branch;
  - the banner and sidebar wiring.
  This adds a global provider, so `docs/architecture.md` is updated.
- **i18n:** new user-visible strings for the tab label, card texts, the "On pace" sentence, the "select a
  package" banner sentence and the slice tooltip, added in `en.json` and every other locale. The warning and
  reached sentences are reused.
- **Rollback:** nothing is breaking. Reverting the change removes the tab and stops sending the header. A
  default set in Core meanwhile stays in Core and keeps paying unindicated calls, which is Core's documented
  behavior.
