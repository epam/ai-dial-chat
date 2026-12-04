# Tasks

The work is cut contract-first. Group 1 fixes the BFF header contract and the regenerated client. Groups 2–8 are
then vertical slices on top of it, each committable and verifiable on its own. Read `apps/chat-api/AGENTS.md`
before group 1, and `.claude/rules/libs.md` plus `.claude/rules/lib-styling.md` before groups 4 and 7. Relative
imports stay extensionless.

## 1. BFF: validate and forward `X-DIAL-BUDGET`

- [x] 1.1 Add the header helpers.
  - `BUDGET_HEADER` and `assertValidOptionalBudget` in a new `apps/chat-api/src/common/utils/budget-header.ts`,
    modelled on `apps/chat-api/src/conversations/utils/lang-header.ts`: allowlist pattern, 256-character cap,
    `BadRequestException` for an invalid or repeated value.
  - `buildBudgetHeaders(budget)` in `apps/chat-api/src/common/utils/header-value.ts`.

  **Verification:** `npm run test:file -- apps/chat-api/src/common/utils/budget-header.spec.ts` (new) and
  `npm run test:file -- apps/chat-api/src/common/utils/header-value.spec.ts`. Cover valid values, `key:` ids,
  one element, three elements, `%`, space, over 256 characters, and an array value.
- [x] 1.2 Forward the value on completions.
  - Read it with `@Headers(BUDGET_HEADER)` in `conversations/conversation-generation.controller.ts` and
    `projects/conversations/project-conversations.controller.ts`.
  - Carry it through `StreamCompletionRequest`, `ChatCompletionsRequestContext` and `BackgroundStartParams`.
  - Move the Responses adapter's per-request headers into one context object, and send the header from both
    adapters. Attach, stop and replay stay without it.

  **Verification:** `npm run test:file --` for `apps/chat-api/src/conversations/generation/chat-completions.adapter.spec.ts`,
  `apps/chat-api/src/conversations/generation/responses.adapter.spec.ts`,
  `apps/chat-api/src/conversations/generation/background-generation.service.spec.ts` and
  `apps/chat-api/src/conversations/streaming/tests/conversation-streaming.service.spec.ts`. Each asserts the
  header is present with a pick and absent without one, and absent on attach and stop.
- [x] 1.3 Forward the value on the helper paths.
  - `chat/chat.controller.ts` → `chat/chat.service.ts`;
  - `transcription/transcription.controller.ts` → its service;
  - `text-refinement/text-refinement.controller.ts` → its service;
  - the `generate-title` handler in `conversations/conversation-titles.controller.ts`, and the project one through
    `projects/conversations/project-conversations.service.ts` and the conversation service, into
    `ConversationNamingService.generateTitle`. `renameWithLlm` stays unchanged.

  **Verification:** the specs in `apps/chat-api/src/chat/tests/`, `apps/chat-api/src/transcription/tests/`,
  `apps/chat-api/src/text-refinement/tests/` and
  `apps/chat-api/src/conversations/naming/tests/conversation-naming.service.spec.ts`. The naming spec also
  asserts that the background rename carries no header.
- [x] 1.4 Forward the value on the MCP proxy calls of three handlers in `toolsets/mcp-app.controller.ts`:
  `:toolsetName/mcp-app-tool-call`, `mcp-apps/tools` and `mcp-apps/tool-names`. They reach `postMcpProxy` in
  `toolsets/mcp-app.service.ts`. The MCP App resource read stays without it.

  **Verification:** `npm run test:file -- apps/chat-api/src/toolsets/tests/mcp-app.service.spec.ts` covers
  `initialize`, `tools/list` and `tools/call` with the header, and the resource read without it.
- [x] 1.5 Scheduled tasks.
  - Type `extra_headers` as `Record<string, string>` in `scheduled-tasks/scheduled-tasks.mapper.ts`.
  - Pass the value from the create and update handlers of `scheduled-tasks.controller.ts` through
    `scheduled-tasks.service.ts` into `toUpstreamSchedulePayload`.
  - The Scheduler route call itself carries no header.

  **Verification:** `apps/chat-api/src/scheduled-tasks/tests/scheduled-tasks.mapper.spec.ts` and
  `…/scheduled-tasks.service.spec.ts` assert `{}` without a pick, the snapshot with one, a refreshed snapshot on
  update, and 400 on a malformed header before any upstream call.
- [x] 1.6 Add supertest coverage. Assert that a malformed header gives 400 with no upstream call, and that a valid
  one reaches the mocked DIAL Core call:
  - in the existing `apps/chat-api/src/conversations/tests/completions.integration.spec.ts`,
    `…/project-completions.integration.spec.ts` and `apps/chat-api/src/chat/tests/chat.controller.integration.spec.ts`;
  - in new `transcription.controller.integration.spec.ts`, `text-refinement.controller.integration.spec.ts`,
    `mcp-app.controller.integration.spec.ts` and `scheduled-tasks.controller.integration.spec.ts`, each in its
    domain's `tests/` folder.

  **Verification:** each listed integration spec passes.
- [x] 1.7 Declare `@ApiHeader({ name: 'X-DIAL-BUDGET', required: false })` on every listed handler. Then run
  `npm run openapi` and `npm run openapi:check`, build and lint `chat-api-client`, and commit the regenerated
  client.

  **Verification:** `openapi:check` reports no drift. `npm exec nx build chat-api-client` and
  `npm exec nx lint chat-api-client` pass.
- [x] 1.8 Document the inbound header, its validation and the forwarding routes in the "User budgets" section of
  `apps/chat-api/README.md`.

  **Verification:** `npm run validate:docs` passes.
- [x] 1.9 Run the slice checks: `npm exec nx test chat-api`, `npm exec nx lint chat-api` and
  `npm run verify:changed`.

## 2. Client state and transport

- [x] 2.1 Add the two server-api files:
  - `apps/chat/src/server-api/user-budgets.api.ts`: thin `getUserBudgets` and `putUserDefaultBudget` wrappers over
    `userApi`;
  - `apps/chat/src/server-api/budget-header.ts`: `getSelectedBudget` and `setSelectedBudget`.

  **Verification:** `npm run test:file -- apps/chat/src/server-api/tests/user-budgets.api.spec.ts` (new).
- [x] 2.2 Add `createBudgetHeaderMiddleware({ getBudget })` in `libs/chat-hooks/src/api-transport/`, beside
  `create-csrf-middleware.ts`.
  - Export it from `libs/chat-hooks/src/index.ts` and `libs/chat-hooks/src/entry-points/utils.ts`, as the CSRF
    factory is.
  - Add it to `createApiConfiguration` in `apps/chat/src/server-api/api-client.ts`.
  - Make the `base.ts` request helper add the same header.

  **Verification:** `npm run test:file -- libs/chat-hooks/src/api-transport/tests/create-budget-header-middleware.spec.ts`
  (new) asserts the header is present for a pick and absent for `null`.
  `apps/chat/src/server-api/tests/base.spec.ts` covers the helper.
- [x] 2.3 Add an optional `getBudget` to `CreateChatStreamApiDeps`
  (`libs/chat-hooks/src/conversation/create-chat-stream-api.ts`), read when the request starts.
  - Add it to the `stream` option type of `libs/chat-hooks/src/project/project-conversation-data-source.ts`.
  - Pass it from `apps/chat/src/server-api/chat-stream.api.ts` and
    `apps/chat/src/utils/project-conversation-data-source.ts`.

  **Verification:** `npm run test:file -- libs/chat-hooks/src/conversation/tests/create-chat-stream-api.spec.ts`
  and the project data source spec in `libs/chat-hooks/src/project/`.
- [x] 2.4 Add the `useUserBudgets` hook in `libs/chat-hooks/src/budgets/`.
  - It loads with a cancelled flag, reloads on a token, keeps the last value on failure, and saves the pick.
  - `selectedBudget` follows `defaultBudget` with `== null` semantics.
  - Export it from the `./usage-limits` entry point and document it in `libs/chat-hooks/README.md`.

  **Verification:** `npm run test:file -- libs/chat-hooks/src/budgets/tests/useUserBudgets.spec.ts` covers the
  startup load, a null default, a failed first load, a failed reload keeping the value, and save success and
  failure.
- [x] 2.5 Add `apps/chat/src/context/UserBudgetsContext.tsx`, following `OrgUnitsContext.tsx`.
  - A memoised value, a guard hook, and syncing `setSelectedBudget`.
  - Mount it in the authenticated provider stack.
  - Expose `notifyGenerationCompleted()`, which coalesces overlapping reloads.
  - Add `apps/chat/src/hooks/budgets/useNotifyBudgetsAfterGeneration.ts`. It calls `notifyGenerationCompleted()`
    when the streaming flag goes from on to off, and is used in `apps/chat/src/pages/Conversation/Conversation.tsx`
    and `apps/chat/src/pages/ApplicationEditor/setup/AppPreviewChat.tsx`.
  - Add the context and the budget header flow to `docs/architecture.md`.

  **Verification:** `npm run test:file -- apps/chat/src/context/tests/UserBudgetsContext.spec.tsx` (new): two
  overlapping notifications cause one reload. `npm run test:file -- apps/chat/src/hooks/budgets/tests/useNotifyBudgetsAfterGeneration.spec.ts`
  (new) covers the on-to-off transition only. `npm run validate:docs` passes.
- [x] 2.6 Architecture guard: check that `libs/chat-hooks/src/budgets/` and the new transport factory construct
  no client, import no app module, and read no storage or env. They import only the generated budget types allowed
  by the `user-budgets-api` delta. Then run `npm run verify:changed`.

## 3. Card and banner mapping (pure functions)

- [x] 3.1 Add `getPackageTitle` (non-blank `displayName`, else `budget`) and `mapUserBudgetToPackageCard` in
  `libs/chat-hooks/src/budgets/`. The mapper covers:
  - the title, through `getPackageTitle`;
  - the month window, formatted amounts, the percent and the status thresholds;
  - the unlimited sentinel at `2^53`;
  - the worst slice, with the slice list for the tooltip, and empty `slices`;
  - the reset date parsed with its own offset.

  **Verification:** `npm run test:file -- libs/chat-hooks/src/budgets/tests/map-user-budget-to-package-card.spec.ts`,
  with the viewer time zone fixed to UTC. It covers the spec scenarios: Finite month window, Non-UTC reset offset,
  Missing display name, Unlimited month, Worst slice drives the card, No slices yet.
- [x] 3.2 Add `projectMonthSpend(window, now)`.

  **Verification:** `npm run test:file -- libs/chat-hooks/src/budgets/tests/project-month-spend.spec.ts` covers
  mid-month ($420 over 25 of 30 days → $504), the first day, unlimited, a missing `resetsAt`, and a `+01:00`
  offset.
- [x] 3.3 Add `selectPackageBannerRows(budgets, selectedBudget, deploymentId)`, returning day and month rows or
  none. The effective-mode check lives in the hook (group 6).

  **Verification:** `npm run test:file -- libs/chat-hooks/src/budgets/tests/select-package-banner-rows.spec.ts`
  covers the windows entry, matching and missing slices, an agent id, and no pick.

## 4. Settings panel lib: package selector

- [x] 4.1 Add `PackageSelector` and `PackageCard` in `libs/settings-panel/src/components/PackageSelector/`, per
  design decision 5:
  - a visually hidden native radio per card;
  - the kit `ProgressBar`, `EllipsisTooltip` and an info button with a tooltip;
  - the gradient selected border on `--stroke-gradient-1/2`, plus a keyboard-only focus ring outside the border, and no check mark;
  - `PackageSelectorLabels`, `PackageSelectorColors` and typography props with defaults.

  Export them from `src/index.ts`, and update `libs/settings-panel/README.md`, including its class table.

  **Verification:** `npm run test:file -- libs/settings-panel/src/components/PackageSelector/tests/PackageSelector.spec.tsx`
  covers the radio-group roles and names, arrow-key picking, no unselect, no pick icon on the picked card, the
  unlimited card without a bar, and the slice tooltip on focus. `npm run validate:docs` passes.
- [x] 4.2 Run the `lib-theming` check on the new component: no hardcoded colors, and type classes come from props.
- [x] 4.3 Architecture guard: the lib imports no client, endpoint or app module, and receives every value as a
  prop.
- [x] 4.4 RTL: logical classes only, the bar fills from the start, the trending-up icon is mirrored with
  `rtl:scale-x-[-1]`, and the reset icon is not.

  **Verification:** an RTL test in `PackageSelector.spec.tsx` renders under `dir="rtl"` and asserts the mirrored
  icon class.
- [x] 4.5 Phone layout: cards stack and lines wrap through CSS (`mobile:` variants), with no JS branch.

  **Verification:** a `PackageSelector.spec.tsx` case asserts the wrapping classes on the month, On pace and reset
  lines, and no truncation classes.

## 5. Package tab in Settings

- [x] 5.1 Add the en.json keys, with their enum members in `apps/chat/src/constants/i18n-keys/settings.ts` and
  `apps/chat/src/constants/i18n-keys/conversation-input-usage-banner.ts`:
  - `settings.package`;
  - `settings.packages.listLabel`, `usedOfTotal`, `usedPercent`, `spentThisMonth`, `onPace`, `resets`,
    `perModel`, `perModelInfo`, `sliceLine`, `noSpendPerModel`, `progressLabel` and `saveError`;
  - `conversationInput.usageBanner.selectPackage`.

  **Verification:** every key resolves in `en.json` with an enum member. The tests of 5.2, 5.3 and 6.1 assert the
  translated texts.
- [x] 5.2 Add `apps/chat/src/pages/SettingsPage/PackageTab/PackageTab.tsx`, taking `value` and `onChange`. It maps
  the context entries with 3.1 and 3.2 and the `pickAvatarColor` tint, and fills every label with `t()`. It has no
  loading state.

  **Verification:** `npm run test:file -- apps/chat/src/pages/SettingsPage/PackageTab/tests/PackageTab.spec.tsx`
  (new).
- [x] 5.3 Make the Settings dialog changes:
  - `SettingsTabs.Package` in `apps/chat/src/types/settings-tabs.ts`;
  - in `apps/chat/src/hooks/useSettingsTabConfig.tsx`: a surface option, an optional
    `SettingsTabConfigEntry.Component`, and the first, conditional, dialog-only entry with no `Component`;
  - in `apps/chat/src/components/SettingsModal/SettingsModal.tsx`:
    - the first configured tab as the initial one;
    - `packageDraft`, rendering Package itself as it does Preferences;
    - the Package Cancel/Save branch, with an awaited save, an error notification and no request for an unchanged
      draft;
    - the list-change rules;
    - a context reload on open;
  - `apps/chat/src/pages/SettingsPage/SettingsPage.tsx` asks for the page surface.

  **Verification:** `npm run test:file -- apps/chat/src/components/SettingsModal/tests/SettingsModal.spec.tsx`
  covers the spec scenarios: opens on first configured tab, each tab saves only its draft, change and save, save
  fails, nothing picked yet, drafted package withdrawn, all packages withdrawn. Two more specs:
  - `apps/chat/src/hooks/tests/useSettingsTabConfig.spec.tsx` (new): no packages means no tab, and the page
    surface has no Package;
  - `apps/chat/src/pages/SettingsPage/tests/SettingsPage.spec.tsx`: `/settings/package` redirects.
- [x] 5.4 Run `npm run verify:changed`.

## 6. Composer banner

- [x] 6.1 Extend `useUsageLimitBanner` and `selectUsageBannerSource` (`libs/chat-hooks/src/usage/`) with the
  optional `packageBanner` input, `{ budgets, selectedBudget, budgetMandatory }`.
  - The hook builds package rows with 3.3, only in effective `enforce`.
  - `selectUsageBannerSource` takes them as an optional third argument, with the spec's tie order.
  - The hook resolves the effective mode once with `resolveSpendingLimitsMode(spendingLimitsMode, sources.account)`.
  - The select-a-package state (non-empty list only, deployment selected) uses the dismissal key `select-package`
    and outranks row states.
  - Package rows add `:package` to the dismissal key.
  - `selectPackage` joins `USAGE_BANNER_I18N_KEYS`.

  Document the option in `libs/chat-hooks/README.md`.

  **Verification:** `npm run test:file -- libs/chat-hooks/src/usage/tests/usage-banner-source.spec.ts` and
  `npm run test:file -- libs/chat-hooks/src/usage/useUsageLimitBanner/tests/useUsageLimitBanner.spec.ts` cover
  the scenarios of `conversation-input-usage-limit-banner`, including the tie with a token row, an empty list
  under mandatory, separate package and token dismissals, and the global select-a-package dismissal. The
  `useUsageLimitBannerDismissal` spec covers the new keys.
- [x] 6.2 Pass `packageBanner` from the context in `apps/chat/src/components/UsageLimitBanner/UsageLimitBanner.tsx`.

  **Verification:** `npm run test:file -- apps/chat/src/components/UsageLimitBanner/tests/UsageLimitBanner.spec.tsx`
  covers mandatory without a pick, a pick made, a slice switch with the model, and shadow mode.

## 7. User menu caption

- [ ] 7.1 Add the caption to `libs/navigation-panel/src/models/user-menu-props.ts`: `caption?: string` on
  `UserMenuProps`, `captionText` on `UserMenuColors`, and `captionClassName` on `UserMenuTypography` (default
  `dial-small-text`).
  - Render it in the `Profile` trigger with `EllipsisTooltip`, in the accessible-name order of the spec.
  - Update `libs/navigation-panel/README.md`.

  **Verification:** `npm run test:file -- libs/navigation-panel/src/components/UserMenu/tests/UserMenuProfile.spec.tsx`
  covers the caption, an empty caption, a long caption tooltip and the RTL order.
  `npm run test:file -- libs/navigation-panel/src/components/UserMenu/tests/UserMenu.spec.tsx` covers Compact
  ignoring the caption.
- [ ] 7.2 Pass the picked package's title, through `getPackageTitle`, from
  `apps/chat/src/components/Navigation/SidebarNavigation.tsx`.

  **Verification:** `npm run test:file -- apps/chat/src/components/Navigation/tests/SidebarNavigation.spec.tsx`
  covers a pick shown, a missing display name, no pick, and a pick not in the list.

## 8. Integration checks

- [ ] 8.1 Run the `i18n-strings` skill audit on the branch: no lib literal strings, and every new `*Labels` field
  filled by the app.
- [ ] 8.2 Run `npm run validate:docs`, `npm run validate:specs` and `npm run spec:impact`. Address every spec it
  lists as touched.
- [ ] 8.3 Run `npm run build:quiet`: a new provider and a lib component can affect the bundle split.
- [ ] 8.4 Run `npm run verify:full` once, to close the change.

## Follow-ups (not in this change)

- Banner and card: an average or other aggregate across slices instead of the worst slice.
- Translated texts per DIAL Core refusal code in the message error block.
- A hint when a scheduled task's stored package differs from the current pick.
- The Package tab on the legacy `/settings` page. That page saves instantly and has no Save, so it needs a second
  save mode. Do it only if a reviewer asks for it.
