# Design

## Context

See `proposal.md` (Why) for the motivation and the specs for the requirements. This section covers only the
current state that shapes the approach.

- **The endpoints already exist.** `GET /api/v1/user/budgets` and `PUT /api/v1/user/budgets/default` live in
  `apps/chat-api/src/user-budgets/` (capability `user-budgets-api`). The generated client exposes them as
  `UserApi.getUserBudgets` and `UserApi.putUserDefaultBudget`. Nothing in `apps/chat` or the libs calls them yet.
- **How DIAL Core resolves the payer** (`ai-dial-core` `docs/dynamic-settings/policies.md`, "Which budget pays a
  call"):
  1. the `X-DIAL-BUDGET` indication;
  2. otherwise the user's default, but only when it is on the call's cost object;
  3. otherwise the priority walk, when `autoBudgetSelection` is on;
  4. otherwise a refusal.
- **Which calls Core checks.** `BudgetHeaders.verifyRootCall` runs on Chat Completions, Responses, Anthropic
  Messages, `POST /openai/deployments/{id}/…` and the MCP proxy. With `budgetMandatory`, any of these without the
  header is refused with 400 in every mode. The application route, used for the Scheduler CRUD, is not checked.
- **Calls Core ignores.** Calls an application makes with its per-request key inherit the root call's
  indication. An unbound API key's calls ignore the header. A key bound to a budget refuses any other value with
  400 `budget_mismatch`, so the BFF's `DIAL_API_KEY` calls must never carry it.
- **Allowed header values.** Core accepts only `ConfigPostProcessor.ENTITY_NAME_PATTERN`
  (`[A-Za-z0-9._%:@\[\]()-]+`) without `%` for each of the two path elements. That is ASCII only.
- **The BFF already forwards per-request headers explicitly.** `X-Timezone` and `X-Lang` are read with
  `@Headers` in `apps/chat-api/src/conversations/conversation-generation.controller.ts` and
  `apps/chat-api/src/projects/conversations/project-conversations.controller.ts`, then validated by
  `assertValidOptionalLang` (`apps/chat-api/src/conversations/utils/lang-header.ts`). They reach the adapters
  through `StreamCompletionRequest` and `ChatCompletionsRequestContext`. The Responses adapter takes them as
  positional parameters. Upstream header builders live in `apps/chat-api/src/common/utils/header-value.ts`.
- **How the browser builds its BFF requests today:**
  - the generated-client configuration in `apps/chat/src/server-api/api-client.ts` runs a middleware chain
    (CSRF, unauthorized, telemetry) built from `@epam/ai-dial-chat-hooks` factories;
  - completion streams go through `createChatStreamApi`, which takes host getters such as `getTimezone` and
    `getLanguage`;
  - a few legacy helpers use `apps/chat/src/server-api/base.ts`.
- **How Core refusals reach the user today.** In the chat they land in the message's error block as Core's text
  (`streamErrorMessage`, `MessageStreamError`). REST paths go through `mapDialHttpStatus`, which withholds Core
  text for 401, 403 and 404. The usage-limit banner is proactive: it reads usage data, never errors.
- **Locales.** `apps/chat/src/i18n/locales/` holds only `en.json`, so every new key goes there.

## Goals / Non-Goals

**Goals:**
- One owner of the package list and the pick on the client; every consumer reads that owner.
- The header reaches DIAL Core only on the calls the spec lists, and from one validated value.
- The libs stay host-agnostic: no endpoint, client instance or app state inside a lib.

**Non-Goals:**
- No server-side caching of budgets, and no new environment variable or feature flag.
- No change to how Core refusal texts are rendered in the message error block.

## Decisions

### 1. The pick is the Core default, and the header always mirrors it

Save does a PUT of the default. The app sends that value as `X-DIAL-BUDGET` on every checked call.

- **Alternative: send the header only under `budgetMandatory`.** Rejected: a default on another cost object is
  skipped by Core.
- **Alternative: a browser-local pick.** Rejected: the pick would differ per device and from Core.

### 2. One client owner, `UserBudgetsContext`, with a module-level getter for transports

**Data and context.**
- `apps/chat/src/context/UserBudgetsContext.tsx` follows `OrgUnitsContext.tsx`: a memoised value, and a guard
  hook that throws outside the provider.
- It is mounted inside the authenticated provider stack, so it loads after sign-in.
- The fetch and save logic lives in a `libs/chat-hooks` hook, `useUserBudgets`. It takes the app's wrapper
  callbacks (`getUserBudgets` and `putUserDefaultBudget` from a new `apps/chat/src/server-api/user-budgets.api.ts`).
  It loads inside `useEffect` with a cancelled flag, and reloads on a token bump: on dialog open, after Save, and
  after a generation. There is no app-wide generation event: `GenerationContext` is a registry with no
  subscription, and the streaming flag lives in the page components. So the context exposes `notifyGenerationCompleted()`,
  and a small hook, `apps/chat/src/hooks/budgets/useNotifyBudgetsAfterGeneration.ts`, calls it when a streaming
  flag goes from on to off. The hook is used by `pages/Conversation/Conversation.tsx` (its `isStreaming`) and
  `pages/ApplicationEditor/setup/AppPreviewChat.tsx`. `useUserBudgets` coalesces reports that overlap into one
  reload, and a report that arrives while a read is in flight adds one more read after it; the context only passes
  `notifyGenerationCompleted` on. Banners do not trigger it.

**The getter for transports.** Transports run outside React, so the context also writes the current pick to
`apps/chat/src/server-api/budget-header.ts`, which exposes `getSelectedBudget()` and `setSelectedBudget()`. This
mirrors how `base.ts` holds the CSRF token for the middleware. The getter is read:
- by a new `createBudgetHeaderMiddleware({ getBudget })` factory in `libs/chat-hooks`, beside
  `createCsrfMiddleware` and exported from the same two places (`src/index.ts` and `src/entry-points/utils.ts`),
  added to `createApiConfiguration`;
- by `createChatStreamApi` through a new optional `getBudget` dependency. It is passed in
  `apps/chat/src/server-api/chat-stream.api.ts`. For project conversations, the stream is built in
  `libs/chat-hooks/src/project/project-conversation-data-source.ts`: its `stream` option type gains `getBudget`,
  and `apps/chat/src/utils/project-conversation-data-source.ts` passes it. The stream reads it when the request
  starts;
- by the `base.ts` request helper, which adds the header the same way it adds the CSRF token.

The middleware attaches the header to every generated-client request. Routes that do not declare it ignore it,
which keeps one rule instead of a per-call list that could miss a path.

- **Alternative: per-call parameters.** Rejected: more than ten call sites, and a missed site fails silently
  until `budgetMandatory` is on.
- **Alternative: a body field.** Rejected: every DTO would change, and GET routes have no body.

### 3. BFF: an explicit validated value, passed down each path

Each listed handler reads `X-DIAL-BUDGET` with `@Headers(BUDGET_HEADER)`, as it does for `X-Lang`; the repo has
no custom parameter decorator to follow. A shared `assertValidOptionalBudget` in
`apps/chat-api/src/common/utils/budget-header.ts` validates the value, modelled on `assertValidOptionalLang`:
the allowlist pattern, a 256-character cap, and `BadRequestException` for an invalid or repeated value. It
returns `string | undefined`. The controller passes the value explicitly to its service. `buildBudgetHeaders(budget)` in `header-value.ts` spreads it into the outbound headers.

The value needs no `encodeHeaderValue`, because the pattern is ASCII. Paths:

- **Completions.** `SendCompletionDto` is unchanged. The value joins `StreamCompletionRequest` and then
  `ChatCompletionsRequestContext`, and `BackgroundStartParams` for background starts. The Responses adapter's
  per-request headers (client channel, timezone, lang, budget) move into one context object mirroring
  `ChatCompletionsRequestContext`, instead of a fifth positional parameter. Attach, stop and replay do not get it.
- **Helpers.** `chat/chat.service.ts`, `transcription/transcription.service.ts`,
  `text-refinement/text-refinement.service.ts` and `conversations/naming/conversation-naming.service.ts`
  (`generateTitle` only, not `renameWithLlm`) take an optional `budget` argument. The project title path reaches
  naming through `projects/conversations/project-conversations.service.ts` and the conversation service, and both
  pass it on.
- **MCP.** `toolsets/mcp-app.service.ts` `postMcpProxy` takes the value from the tool-call and tool-listing
  handlers and adds it to every MCP call made for that request. The MCP App resource read goes through
  `getApplicationMcpResources`, which Core does not check, and its cache key is not per user, so it stays
  without the header.
- **Scheduled tasks.** `toUpstreamSchedulePayload` takes the value. `extra_headers` becomes
  `Record<string, string>`, `{ 'X-DIAL-BUDGET': budget }` or `{}`. An update without the header keeps the
  package the stored schedule holds, read from the GET the update already makes, so a client whose package list
  has not loaded does not erase it. The Scheduler route call itself does not carry it.
- **OpenAPI.** Each listed handler gains `@ApiHeader({ name: 'X-DIAL-BUDGET', required: false })`, then
  `npm run openapi` regenerates the client.

**Authorization.** No endpoint is added. Every route keeps its existing guard (`SessionGuard`, the feature
gates).

- **Alternative: `AsyncLocalStorage` plus `withCoreHeaders` in `DialClientService`.** Rejected: it would add the
  header to every Core call of the request, including the calls that must not carry it (attach, stop, the
  Scheduler route). Its hidden coupling also breaks the explicit pattern of `X-CONVERSATION-ID`.

### 4. Card mapping and the projection are pure `libs/chat-hooks` functions

A new `libs/chat-hooks/src/budgets/` module holds:
- `mapUserBudgetToPackageCard`: month window, worst slice, the unlimited sentinel at `2^53`, status thresholds;
- `projectMonthSpend`: the "On pace" figure;
- `selectPackageBannerRows`: the slice matching the deployment, the day and month rows.

They take the generated DTO types and return host-formatted props. They are exported from the `./usage-limits`
entry point next to the banner helpers, so the bundle split stays as it is.

**The projection.** The window start is `resetsAt` minus one calendar month, kept in the offset written in the
string. The function parses the offset, shifts to that local time, subtracts a month with UTC setters, and
shifts back. Then `projection = used × (end − start) / (now − start)`, and nothing is shown before 24 hours have
elapsed. It takes `now` as a parameter for tests.

### 5. The card component lives in `libs/settings-panel`

A `PackageSelector` (group) and `PackageCard` (item) render:
- a visually hidden native radio per card, which gives the radio-group keyboard behavior with no custom key
  handling;
- the kit `ProgressBar`, as `UsageLimitCard` does;
- `EllipsisTooltip` for long names;
- an info icon button with a kit tooltip for slices;
- a keyboard-only focus ring (`:has(:focus-visible)`) drawn outside the card border, distinct from the picked
  border. The pick is shown by the gradient border alone, as in the mockup: the user rejected an extra check-mark
  icon.

**Theming.**
- **Colors** come from `PackageSelectorColors`, as `--sp-package-*` custom properties with
  `var(--…, fallback)` defaults in the module SCSS.
- **The selected border** uses two background layers (`padding-box` fill and `border-box`
  `linear-gradient(--stroke-gradient-1, --stroke-gradient-2)`) on a transparent border.
- **The icon tint** is passed in as a colour pair; the app computes it with `pickAvatarColor`.

**Props.** Strings arrive through `PackageSelectorLabels`, with English defaults, and the app fills each one with
`t()`. The lib gets prepared values only. The kit has no selectable card (checked through the `ui-kit` MCP: only
`CardShell`, `Radio` and `RadioGroup`), which is why the lib owns this component. Each card is drawn on the kit
`CardShell`, as the catalog cards are, so the radius, resting shadow and hover lift come from the kit; the picked
card drops the shadow, at rest and on hover.

**The new tab.** `apps/chat/src/pages/SettingsPage/PackageTab/PackageTab.tsx` composes it.

### 6. `SettingsModal` owns the package draft

Following the Preferences draft, `SettingsModal` holds `packageDraft` in state, initialised from the context.
The tab receives `value` and `onChange`. `mainButtons` gains a Package branch: Cancel plus a Save that calls the
context's `saveSelectedBudget(draft)`. Save awaits the call, keeps the dialog open on failure and shows
`settings.packages.saveError` through the notification context.

`useState(SettingsTabs.Preferences)` becomes the first configured item id. The tab-config hook adds the Package
entry only when `budgets.length > 0`, following the Extensions precedent.

**Dialog-only tab.** `SettingsModal` already renders Preferences itself (`PreferencesFields` with draft props)
rather than through the prop-less `tabComponents` entry, and it renders Package the same way. The `/settings`
page renders `tabComponents` with no props and saves instantly, so it cannot host a draft tab.
`useSettingsTabConfig` therefore takes a surface option (dialog or page) and leaves the Package entry out for the
page. `SettingsTabConfigEntry.Component` becomes optional. The Package entry has none, and `tabComponents` simply
has no Package key, which neither the page (no entry) nor the modal (renders Package itself) reads. The page's existing withheld-tab redirect handles `/settings/package`.

**List changes while open.** The modal keeps `packageDraft` consistent with the context on every reload, by the
rules of the spec requirement "List changes while the dialog is open". If the Package entry disappears while it
is active, `activeId` falls back to the first remaining item.

### 7. The banner gets resolved package input, not a client

`useUsageLimitBanner` gains an optional `packageBanner` option: `{ budgets, selectedBudget, budgetMandatory }`,
the raw context values. The app passes them in `apps/chat/src/components/UsageLimitBanner/UsageLimitBanner.tsx`.
Inside the hook:

- the hook resolves the effective mode with `resolveSpendingLimitsMode(spendingLimitsMode, sources.account)`.
  Today it is resolved only inside `withholdAccountCostInEnforce`, so the hook computes it once and reuses it.
  `selectPackageBannerRows` builds the rows for the current `deploymentId` only when that mode is `enforce`;
- `selectUsageBannerSource` takes the rows as an optional third argument, ranked as the spec says;
- the select-a-package state short-circuits before row selection, only for a non-empty list, with the
  dismissal key `select-package`. Package rows add `:package` to the existing dismissal key, so they never share
  a dismissal with a token or account row;
- the new sentence joins the hook's own key table (`USAGE_BANNER_I18N_KEYS`), so the hook translates it like
  the period sentences.

The view (`UsageLimitBannerView`) is unchanged.

### 8. The user menu gets a caption

`UserMenu` gains `caption?: string`, rendered only by the `Profile` trigger, with `EllipsisTooltip`. It also gains
`UserMenuColors.captionText` and `UserMenuTypography.captionClassName` (default `dial-tiny-text`, one step below the name, as in the mockup).
`SidebarNavigation` passes the picked package's title from the context. The title rule (non-blank `displayName`,
else `budget`) lives in one exported helper, `getPackageTitle` in `libs/chat-hooks/src/budgets/`, and the card
mapper and the sidebar both use it.

### 9. Strings

New keys go in `apps/chat/src/i18n/locales/en.json`. The enum members go in the namespace modules behind the
`apps/chat/src/constants/translation-keys.ts` barrel: `apps/chat/src/constants/i18n-keys/settings.ts` and
`apps/chat/src/constants/i18n-keys/conversation-input-usage-banner.ts`. The keys are:

- the tab label: `settings.package`;
- the card and tab texts: `settings.packages.*`;
- the banner sentence: `conversationInput.usageBanner.selectPackage`.

Core error text is never put in a banner or a notification.

## Risks / Trade-offs

- **[The picked package does not cover the chat's model]** The model call gets 403 `budget_not_applicable`, and
  Core's text appears in the message error block. Without the header, the priority walk could have found another
  package that covers it. → This is the accepted cost of the "always send" decision. Core answers the same way
  (`default_budget_not_applicable`) when that package is the default on the call's cost object, so the change
  only differs from Core's own default handling for a default on another cost object.
- **[The picked package does not cover a helper model]** Title generation, text refinement or transcription can
  get 403 `budget_not_applicable`. → Core already behaves the same with a default
  (`default_budget_not_applicable`). The REST mapper withholds Core text for 403, so the user gets the existing
  generic error. This is recorded as known behavior, not fixed here.
- **[A pick on another cost object, held only through a "TRUE" subject]** Where the identity provider sets no
  `costObjectPath`, the header names the cost object, and Core lets such a budget pay only through a subject rule
  that names the caller. Discovery still lists the budget, so the pick saves but calls get 403 `no_budget`, with
  Core's text in the message error block. → This is documented Core behavior, out of scope; recorded so it is not
  mistaken for a chat bug.
- **[A long-open tab holds a revoked pick]** Calls get 403 `no_budget` until the list reloads. → The list
  reloads on dialog open and after every generation, so the pick self-corrects.
- **[`costObjectPath` is set and the pick is on another cost object]** Core answers 400 `cost_object_mismatch`,
  and its text shows in the message error block. → This is Core configuration and documented Core behavior.
- **[DIAL Scheduler ignores `extra_headers`]** Scheduled runs then fall back to Core's default rules. → Accepted
  without verification, per the scope decision.
- **[The chat's `SPENDING_LIMITS_MODE` disagrees with Core]** Package rows may show or hide wrongly. → This is
  the existing usage-page precedent. The select-a-package state does not depend on the mode.
- **[OpenAPI regeneration adds an optional header parameter to many generated methods]** → Callers ignore it.
  `openapi:check` guards drift.
- **[The middleware sends the header on routes that do not use it]** → It is harmless, as those routes neither
  read nor forward it. The BFF tests assert that non-listed DIAL Core calls carry no header.

## Migration Plan

No data migration and no flag. Deploy as one change.

**Rollback:** revert. A default saved in Core meanwhile stays and keeps paying calls without the header, which is
Core's documented behavior.

**Docs updated in the same change:**
- `docs/architecture.md`: the new context and the budget header flow;
- the READMEs of `libs/settings-panel`, `libs/navigation-panel` and `libs/chat-hooks`;
- `apps/chat-api/README.md` "User budgets": the inbound `X-DIAL-BUDGET` header, its validation and the routes
  that forward it.
