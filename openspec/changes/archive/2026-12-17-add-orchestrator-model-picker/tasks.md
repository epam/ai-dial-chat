# Tasks

Slicing strategy: **vertical** — the data/persistence path (schema extraction → hook → wired into
both conversation surfaces → sent on the wire) lands and is independently verifiable end to end
before any new UI is built on top of it (pill, then each selector surface's submenu, then mobile).

## 1. Shared type and schema extraction

- [x] 1.1 Add `OrchestratorModelOption` to `libs/chat-shared/src/models/deployment-configuration.ts`
      (JSDoc on `const`/`title`), widen `DeploymentConfigurationSchemaProperty.oneOf` to include it,
      and re-export it from `libs/chat-shared/src/index.ts`. Verify:
      `npm run test:file -- libs/chat-shared/src/models/tests/deployment-configuration.spec.ts`
      (extend or add this file to assert a backend-shaped `oneOf` entry is assignable without
      casting) and `npm exec nx typecheck chat-shared`.
- [x] 1.2 Add `getOrchestratorModelOptions(schema: DeploymentConfigurationSchema | null):
      OrchestratorModelOption[]` and `getOrchestratorModelDefault(schema): string | undefined` to
      `libs/chat-hooks/src/conversation/` (next to `starter-option.ts`, same module per the
      one-module-per-domain-concept convention), reading `properties.orchestrator_model.oneOf` only
      when it has two or more valid `{const: string, title: string}` entries, and `default`
      matching one of them. Re-export from `libs/chat-hooks/src/index.ts`. Verify:
      `npm run test:file -- libs/chat-hooks/src/conversation/tests/starter-option.spec.ts` (or a
      sibling `orchestrator-model-option.spec.ts` if split into its own file) covering: a valid
      two-option schema, a missing property, a malformed `oneOf`, and a single-option schema all
      per `orchestrator-model-selection`'s first four scenarios.
- [x] 1.3 Update `libs/chat-shared/README.md`'s type-export list to mention
      `OrchestratorModelOption` alongside the existing `StarterOption` entry. Verify:
      `npm run validate:docs`.

## 2. Orchestrator model picker hook (persistence, no UI yet)

- [x] 2.1 Add `useOrchestratorModelPicker` to
      `libs/chat-hooks/src/useOrchestratorModelPicker/useOrchestratorModelPicker.ts`, modeled on
      `libs/chat-hooks/src/useToolsMenu/useToolsMenu.ts`: derives options via
      `getOrchestratorModelOptions`/`getOrchestratorModelDefault` from
      `selectedDeploymentConfiguration`, holds the current pick in local state initialized to the
      default, resets on `selectedItemId` change, exposes a memoized
      `orchestratorModelConfigurationValue: Record<'orchestrator_model', string> | undefined`
      (undefined when the deployment has no options, per the "No options means no key" scenario),
      and a `restoreOrchestratorModelSelection(configurationValue: Record<string, unknown> |
      undefined)` callback. Re-export from `libs/chat-hooks/src/index.ts`. Verify:
      `npm run test:file -- libs/chat-hooks/src/useOrchestratorModelPicker/tests/useOrchestratorModelPicker.spec.ts`
      covering default-on-select, reset-on-deployment-change, restore, and the no-options → no-key
      case (mirrors `useToolsMenu.spec.ts`'s structure).
- [x] 2.2 Add `getLatestOrchestratorModelSelection(messages: Message[]): Record<string, unknown> |
      undefined` to `libs/chat-hooks/src/conversation/` (next to `getLatestToolConfiguration`),
      returning the `orchestrator_model` key read off the last user message's `configuration_value`.
      Re-export from `libs/chat-hooks/src/index.ts`. Verify:
      `npm run test:file -- libs/chat-hooks/src/conversation/tests/message-utils.spec.ts` (or
      wherever `getLatestToolConfiguration` is tested) with an added case for
      `getLatestOrchestratorModelSelection`.
- [x] 2.3 Library isolation guard: confirm `useOrchestratorModelPicker` and the new extraction
      utilities import nothing beyond `@epam/ai-dial-chat-shared` types, React, and sibling
      `chat-hooks` modules — no `server-api`, app context, routing, or generated API-client import.
      Verify: `npm exec nx lint chat-hooks`.

## 3. Wire the pick into both conversation surfaces (data path complete, still no new UI)

- [x] 3.1 In `apps/chat/src/pages/Conversation/Conversation.tsx`, call
      `useOrchestratorModelPicker` alongside the existing `useToolsMenu` call, merge
      `orchestratorModelConfigurationValue` into the object sent as
      `custom_content.configuration_value` wherever `toolConfigurationValue` is spread into it, and
      add a sibling sync hook (`useOrchestratorModelSync.ts` in `apps/chat/src/hooks/conversation/`,
      modeled on `useFormSchemaToolSync.ts` but calling `getLatestOrchestratorModelSelection` and
      `restoreOrchestratorModelSelection` instead) that restores the pick once per loaded
      conversation id. Verify:
      `npm run test:file -- apps/chat/src/pages/Conversation/tests/Conversation.spec.tsx` plus a new
      `npm run test:file -- apps/chat/src/hooks/conversation/tests/useOrchestratorModelSync.spec.ts`
      and `npm run test:file -- apps/chat/src/hooks/conversation/tests/useConversationLoader.spec.ts`
      (including empty `assistantModelId` falling back to `model.id`).
- [x] 3.2 In `apps/chat/src/pages/ConversationRoute/ConversationRoute.tsx`, call
      `useOrchestratorModelPicker` alongside `useToolsMenu`, and merge
      `orchestratorModelConfigurationValue` into both `handleCreateConversation`'s configuration
      value and `handleStarterSelect`'s `mergedConfigurationValue`. Verify:
      `npm run test:file -- apps/chat/src/pages/ConversationRoute/tests/ConversationRoute.spec.tsx` and
      `npm run test:file -- apps/chat/src/pages/ConversationRoute/tests/ConversationRoute.integration.spec.tsx`, each extended
      with a case asserting `configuration_value.orchestrator_model` is sent when a pick is active
      and omitted when the deployment has no options.
- [x] 3.3 Repeat the same wiring in `apps/chat/src/components/ProjectConversationsSection/ProjectConversationsSection.tsx`
      (which already calls `useToolsMenu` the same way). Verify:
      `npm run test:file -- apps/chat/src/components/ProjectConversationsSection/tests/ProjectConversationsSection.spec.tsx`.
- [x] 3.4 Verify the full data-path slice end to end:
      `npm run verify:changed`.
- [x] 3.5 Replace a stored agent model on regenerate/edit with the active deployment's
      configuration while retaining stored tool values when the active deployment has no model
      pick. Verify `npm run test:file -- libs/chat-hooks/src/conversation/useConversationHandlers/tests/message-utils.spec.ts`,
      `npm run test:file -- libs/chat-hooks/src/conversation/useConversationHandlers/tests/useConversationHandlers.spec.ts`,
      `npm run test:file -- apps/chat-api/src/conversations/utils/conversation-history-builder.spec.ts`
      and `npm run test:file -- apps/chat-api/src/conversations/streaming/tests/conversation-streaming.payload.spec.ts`.

## 4. Pill: second line and extended tooltip

- [x] 4.1 Add an optional `pickedModelLabel?: string` input to `ModelSelectorControl`'s props
      (`libs/conversation-input/src/components/Input/ModelSelectorControl.tsx`) and its backing
      `useModelSelector` (`libs/conversation-input/src/hooks/useModelSelector.tsx`), rendered as a
      second line under the name/version in the `modelPickerOverlay` chip branch, and used to build
      the tooltip (`"Agent: <name> / Model: <pickedModelLabel>"` when present, `"name · version"`
      otherwise — the host supplies the already-translated template string, since the lib does no
      i18n). Verify:
      `npm run test:file -- libs/conversation-input/src/components/Input/tests/ModelSelectorControl.spec.tsx`
      covering both `catalog-model-selector` pill scenarios (second line + extended tooltip when a
      pick exists; accessible name includes the picked model; unchanged single-line chip otherwise).
- [x] 4.2 Add `deploymentSelector.useWithLabel` and `deploymentSelector.agentModelTooltip` to
      `apps/chat/src/i18n/locales/en.json` and the matching `DeploymentSelectorI18nKeys` enum
      member in `apps/chat/src/constants/i18n-keys/`. Wire `apps/chat/src/hooks/conversation/useModelSelectorLabels.ts`
      (or the call site that builds `ModelSelectorLabels`) to format `agentModelTooltip` with the
      selected deployment's name and the current `useOrchestratorModelPicker` pick's title, passing
      the result as `pickedModelLabel`/the tooltip template from 4.1. Verify:
      `npm run test:file -- apps/chat/src/hooks/conversation/tests/useModelSelectorLabels.spec.ts`.
- [x] 4.3 Library isolation guard: confirm `ModelSelectorControl`/`useModelSelector` still take the
      tooltip/label strings as props with English defaults and perform no `useTranslation`/`t()`
      call. Verify: `npm exec nx lint conversation-input`.

## 5. "Use with" submenu — built-in compact dropdown

- [x] 5.1 In `libs/conversation-input/src/hooks/useModelSelector.tsx`, for a `DeploymentItem` whose
      (new, host-supplied) `orchestratorModelOptions` has two or more entries, add a divider
      (`DropdownItemType.Divider` row or `className` divider, matching the kit's existing divider
      convention) and set `children`/`renderSubMenu` on that `DropdownItem` to render one row per
      option via the kit `EntityIdentity` component, marking the current pick with
      `MenuItemMark.Check` (same convention the menu already uses for the selected deployment row).
      Add `orchestratorModelOptions?: OrchestratorModelOption[]` and
      `selectedOrchestratorModelId?: string` to `DeploymentItem`
      (`libs/chat-shared/src/models/deployment.ts`) and an `onOrchestratorModelChange?: (
      deploymentId: string, modelId: string) => void` callback on `UseModelSelectorOptions`. Verify:
      `npm run test:file -- libs/conversation-input/src/hooks/tests/useModelSelector.spec.tsx`
      covering `catalog-model-selector`'s four desktop submenu requirements ("...shows a divider and
      a chevron", "Clicking a multi-model row runs...", "The chevron opens a 'Use with' submenu",
      "Picking a model in the submenu...").
- [x] 5.2 Accessibility: `aria-haspopup="menu"`/`aria-expanded` on the chevron trigger (kit-provided
      by `renderSubMenu`'s wiring — verify, don't reimplement), arrow-key/Enter/Space/Escape
      behavior inherited from the kit submenu. Verify:
      `npm run test:file -- libs/conversation-input/src/hooks/tests/useModelSelector.spec.tsx`
      (keyboard-pick and Escape cases).
- [x] 5.3 RTL: confirm the chevron icon added in 5.1 uses `rtl:scale-x-[-1]` and any new spacing
      uses logical classes (`ms-*`/`me-*`). Verify: a snapshot/class-assertion case in
      `libs/conversation-input/src/components/Input/tests/ModelSelectorControl.classes.spec.tsx`
      asserting the mirrored class is present.
- [x] 5.4 Add `deploymentSelector.useWithLabel` usage as the submenu's `menuHeader`/accessible name
      in this surface too (the key itself already added in 4.2). Verify: covered by 5.1's test file.
- [x] 5.5 Keep the desktop chip's agent name, version, and picked-model line on the compact
      `dial-tiny-text` scale while only the picked chip uses the larger icon/caret presentation.
      Verify picked and unpicked chips in
      `libs/conversation-input/src/components/Input/tests/ModelSelectorControl.classes.spec.tsx`.
- [x] 5.5 Keep the desktop chip's agent name, version, and picked-model line on the compact
      `dial-tiny-text` scale while only the picked chip uses the larger icon/caret presentation.
      Verify picked and unpicked chips in
      `libs/conversation-input/src/components/Input/tests/ModelSelectorControl.classes.spec.tsx`.

## 6. "Use with" submenu — production overlay panel (`DeploymentSelectorPanel`)

- [x] 6.1 Add `orchestratorModelOptions?: OrchestratorModelOption[]` and
      `selectedOrchestratorModelId?: string` to `CatalogItem`
      (`libs/catalog/src/models/catalog-item.ts`), and an
      `onSelectOrchestratorModel?: (itemId: string, modelId: string) => void` prop on
      `DeploymentSelectorPanelProps`. In `DeploymentSelectorPanel.tsx`'s `renderRow`, render the
      divider/chevron and a nested `<Dropdown trigger={[Hover, Click]} renderOverlay={...}>` per
      D3, listing each option via `EntityIdentity`, marked with `MenuItemMark.Tint` matching this
      panel's own row-selection convention, only when `item.orchestratorModelOptions.length > 1`.
      Verify:
      `npm run test:file -- libs/catalog/src/components/DeploymentSelectorPanel/tests/DeploymentSelectorPanel.spec.tsx`
      covering the same four desktop submenu requirements as 5.1, for this surface.
- [x] 6.2 Populate the new `CatalogItem` fields: update `mapDeploymentToCatalogItem` in both
      `libs/chat-hooks/src/catalog/map-deployment-to-catalog-item.ts` and
      `apps/chat/src/utils/map-deployment-to-catalog-item.ts` to accept an options parameter sourced
      from a configuration-schema lookup. Verify:
      `npm run test:file -- libs/chat-hooks/src/catalog/tests/map-deployment-to-catalog-item.spec.ts`
      and `apps/chat/src/utils/tests/map-deployment-to-catalog-item.spec.ts`.
- [x] 6.3 In `apps/chat/src/components/DeploymentSelector/useDeploymentSelectorOverlay.tsx`, when
      the selector opens, fetch
      `getDeploymentConfiguration` (existing `apps/chat/src/server-api/deployments.ts` helper, no
      new endpoint) for every row about to be rendered (the filtered favorites/pinned set, per
      design.md D4), extract `orchestratorModelOptions` via `getOrchestratorModelOptions`, and pass
      them through `mapDeploymentToCatalogItem`. Verify:
      `npm run test:file -- apps/chat/src/components/DeploymentSelector/tests/useDeploymentSelectorOverlay.spec.tsx`
      covering: options populated for a multi-model favorite, no divider/chevron when the fetch
      fails or returns no property (the panel's own two scenarios), and no duplicate fetch within
      the existing 60s cache window.
- [x] 6.4 Wire `onSelectOrchestratorModel` from `useDeploymentSelectorOverlay` through to
      `useOrchestratorModelPicker`'s setter at the call sites from Task Group 3, so picking a model
      in the overlay's submenu both selects the deployment (existing `onSelect`) and sets the
      orchestrator model pick. Verify:
      `npm run test:file -- apps/chat/src/components/DeploymentSelector/tests/useDeploymentSelectorOverlay.spec.tsx`.
- [x] 6.5 Library isolation guard: confirm `DeploymentSelectorPanel.tsx` (`libs/catalog`) still
      takes options/selection purely as props, with the configuration fetch living in the
      app-level `useDeploymentSelectorOverlay.tsx` adapter, not in the lib. Verify:
      `npm exec nx lint catalog`.
- [x] 6.6 Update `libs/catalog/README.md`'s `CatalogItem`/`DeploymentSelectorPanel` usage example to
      show the new fields. Verify: `npm run validate:docs`.

## 7. Mobile: stacked "Use with" view

- [x] 7.1 In `libs/conversation-input/src/components/ModelSelectorBottomSheet/ModelSelectorBottomSheet.tsx`,
      add a stacked sub-view (same back-navigation pattern as the Tools bottom sheet in
      `AddAttachmentButton`'s mobile path) listing a tapped multi-model row's options via
      `EntityIdentity`, with a back control. Wire the equivalent stacked view into the
      `modelPickerOverlay` content rendered inside `BottomSheetShell` for hosts that supply it
      (`DeploymentSelectorPanel`'s mobile rendering path). Verify:
      `npm run test:file -- libs/conversation-input/src/components/ModelSelectorBottomSheet/tests/ModelSelectorBottomSheet.spec.tsx`
      covering `catalog-model-selector`'s two mobile requirements ("...chevron opens a stacked 'Use
      with' view" and "Tapping a multi-model row (mobile) runs it with its current pick").
- [x] 7.2 RTL: confirm the stacked view's back control and chevron use logical spacing and mirrored
      icons. Verify: covered by 7.1's test file (class assertions).

## 8. Final integration

- [x] 8.1 Run the full non-mutating verification once: `npm run verify:full` (typecheck/lint/format)
      plus `npm run test:full:quiet` directly. `typecheck:full` and `lint:check` (nx lint across
      every project) both passed clean. `format:check` fails only on 5 untracked
      `.agents/skills/source-command-opsx-*` scaffold files — not part of this change, not touched
      by it, and already untracked before this change started. The full test run (4615 tests) had 3
      failures, all pre-existing and unrelated, confirmed by re-running each standalone on a
      `git stash`-cleaned tree: `@epam/ai-dial-conversation-input`'s `AddAttachmentButton.prompts.spec.tsx`
      ("renders the overlay content in the desktop flyout on keyboard open" — fails identically with
      no changes applied) and `@epam/ai-dial-chat-hooks`'s `src/oauth/tests/batch-channel.spec.ts`
      (2 tests, order-dependent — passes standalone) and
      `src/oauth/useOAuthCallbackCompletion/tests/useOAuthCallbackCompletion.spec.tsx` (1 test, fails
      identically with no changes applied). None of the `oauth/` files were touched by this change.
      Nx also auto-flagged `@epam/ai-dial-conversation-messages:test` as flaky.
- [x] 8.2 Validate the OpenSpec change is internally consistent:
      `openspec validate add-orchestrator-model-picker --strict`. Passes.

## Workflow follow-up

- Archive the change once review is complete, syncing these three delta specs
  (`orchestrator-model-selection`, `deployment-configuration`, `catalog-model-selector`) into
  `openspec/specs/`.
- Follow up on design.md's two Open Questions (mobile "Use with" heading placement,
  `EntityIdentity`'s `showType`/`showVersion` for a model row) during implementation; neither
  changes a requirement.
