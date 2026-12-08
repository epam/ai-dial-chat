# ui-feature-toggles Specification

## Purpose

`UiFeaturesContext`: the effective UI-feature set, its default baseline, server override, and overlay replace semantics.

## Requirements

### Requirement: UiFeaturesContext owns the effective UI-feature set

`apps/chat/src/context/UiFeaturesContext.tsx` SHALL be the sole owner of the app's effective UI-feature set, computed from `DEFAULT_ENABLED_UI_FEATURES` (`apps/chat/src/constants/ui-features.ts`), `AppConfigContext.config.enabledUiFeatures`, an overlay-supplied replacement (see "Overlay replace semantics" below), and a temporary isolated-view override (see "Isolated-view override takes precedence over every other source", `// TODO: remove in next release`). It SHALL follow the `ThemeContext` pattern: `createContext<UiFeaturesContextType | undefined>(undefined)`, a `useMemo`-wrapped provided value, and a `useUiFeatures()` hook that throws a descriptive `Error` when called outside the provider. It SHALL expose `useUiFeature(feature: OverlayFeature): boolean` (`apps/chat/src/hooks/useUiFeature.ts`) as the primary consumption point for gating components. `UiFeaturesProvider` SHALL be mounted in `apps/chat/src/AppRoot.tsx` below `AppConfigProvider` and above `OverlayModeGate`.

**State ownership:** `UiFeaturesContext` (new). Reads `AppConfigContext.config.enabledUiFeatures` (existing context, extended). Written to by two callers: `OverlayContext`'s `SET_OVERLAY_OPTIONS` handler (via `applyOverlayOverride`), and — temporarily, `// TODO: remove in next release` — `IsolatedModelViewProvider` (`apps/chat/src/context/IsolatedModelViewContext.tsx`, via the new `applyIsolatedViewOverride`, see `isolated-model-view`). No other consumer may mutate the effective set.

**Feature flag:** Not gated behind any existing flag — this capability defines the toggle system itself, not a toggle within it.

**Memoization:** The computed effective `Set<OverlayFeature>` and the provided context value SHALL both be wrapped in `useMemo`, recomputed only when baseline inputs (`enabledUiFeatures`, overlay override, isolated-view override) change. `isEnabled` SHALL be wrapped in `useCallback`.

#### Scenario: useUiFeatures throws outside the provider

- **WHEN** `useUiFeatures()` is called from a component not wrapped in `UiFeaturesProvider`
- **THEN** it throws an `Error` with a descriptive message

#### Scenario: useUiFeature reads through to the effective set

- **WHEN** a component calls `useUiFeature(OverlayFeature.Header)` while `'header'` is in the effective set
- **THEN** it returns `true`

#### Scenario: Unrelated re-renders do not recompute the context value

- **WHEN** a component elsewhere in the tree re-renders without `enabledUiFeatures`, the overlay override, or the isolated-view override changing
- **THEN** `UiFeaturesContext`'s provided value reference is unchanged

### Requirement: Default baseline preserves current unconditional behavior

`DEFAULT_ENABLED_UI_FEATURES` SHALL contain exactly the 27 default-on keys and exclude the 29 default-off (`Hide*`/restrictive modifier and not-yet-defaulted) keys (`header`, `conversations-section`, `conversations-panel-toggle`, `showConversationsSectionByDefault`, `attachments-manager`, `likes`, `dislike-comment`, `input-files`, `live-chat-interaction`, `catalog`, `catalog-table-view`, `file-manager`, `toolsets`, `prompts`, `skills`, `conversation-drafts`... are default-on; `hide-edit-user-message`, `disabled-send`, `hide-change-agent`, `hide-navigation-menu`, `hide-starter-icon`... are default-off — the full 57-key membership is the `OverlayFeature` enum itself (`libs/chat-overlay/src/protocol/overlay-protocol.ts`), not restated here). With no `enabledUiFeatures` and no overlay override, `isEnabled` SHALL return exactly the default-on classification for every one of the 55 keys.

`catalog-table-view` is the one initial-state modifier that defaults on rather than matching the surface's original unconditional behavior. It no longer gates anything: `CatalogView` leaves `initialViewMode` unset, so Browse always opens in `Catalog`'s own default view (`CatalogViewMode.Grid`, the card grid). The key stays default-on so an overlay host still sending it is not warned about an unknown feature. Every other modifier still defaults off, so a deployment that configures nothing observes no other behavior change.

**RTL impact:** None for this requirement itself — individual owning-surface gates state their own RTL impact where relevant (see per-surface requirements below).

#### Scenario: Positive features default on

- **WHEN** no `enabledUiFeatures` and no overlay override are present
- **THEN** `isEnabled('header')`, `isEnabled('conversations-section')`, `isEnabled('likes')`, and `isEnabled('conversations-sharing')` all return `true`

#### Scenario: Modifier features default off

- **WHEN** no `enabledUiFeatures` and no overlay override are present
- **THEN** `isEnabled('hide-new-conversation')`, `isEnabled('disabled-send')`, and `isEnabled('hide-user-menu')` all return `false`

#### Scenario: Browse opens in the catalog's own default view

- **WHEN** no `enabledUiFeatures` and no overlay override are present
- **THEN** `isEnabled('catalog-table-view')` returns `true`, and `CatalogView` passes no `initialViewMode`, so Browse opens in `Catalog`'s default `CatalogViewMode.Grid`

#### Scenario: Non-overlay app is unaffected by this change when nothing is configured

- **WHEN** `ENABLED_UI_FEATURES` is unset and the app is not framed (non-overlay mode)
- **THEN** every gated surface renders identically to its pre-change behavior

### Requirement: Server baseline override replaces defaults when set

When `AppConfigContext.config.enabledUiFeatures` is non-null, the effective set (outside an overlay override) SHALL be exactly the normalized intersection of `enabledUiFeatures` with `KNOWN_UI_FEATURES`, where normalization resolves a deprecated alias (see `chat-overlay-protocol`) to its replacement instead of dropping it. When null, `DEFAULT_ENABLED_UI_FEATURES` is used unchanged. The server override supports all `OverlayFeature` values, including `Hide*` modifier flags.

#### Scenario: Server override replaces the compiled-in defaults

- **WHEN** `enabledUiFeatures` is `['header', 'likes']`
- **THEN** the effective set is exactly `{header, likes}` — `conversations-sharing` and every other default-on feature that is not in the list is no longer enabled

#### Scenario: Server override can enable a modifier flag

- **WHEN** `enabledUiFeatures` includes `'hide-new-conversation'`
- **THEN** `isEnabled('hide-new-conversation')` returns `true` — the modifier flag is active even though it is not in `DEFAULT_ENABLED_UI_FEATURES`

#### Scenario: Null enabledUiFeatures uses compiled-in defaults

- **WHEN** `enabledUiFeatures` is `null`
- **THEN** the effective set equals `DEFAULT_ENABLED_UI_FEATURES` exactly

### Requirement: Overlay replace semantics — presence replaces, absence leaves unchanged

`UiFeaturesContext` SHALL expose `applyOverlayOverride(features: string[] | undefined)`, called only by `OverlayContext`'s `SET_OVERLAY_OPTIONS` handler. When invoked with an array (including `[]`), the effective set SHALL become exactly the normalized intersection of that array with the known `OverlayFeature` values — it SHALL NOT be merged with `DEFAULT_ENABLED_UI_FEATURES` or `enabledUiFeatures`. When `SET_OVERLAY_OPTIONS.payload.enabledFeatures` is absent, `applyOverlayOverride` SHALL NOT be called, and the previously-computed effective set (server baseline, default baseline, or an earlier override) remains active. There is no reset-to-baseline sentinel in this change; a host that wants the server baseline back must resend the `enabledUiFeatures` array it computed as the baseline.

#### Scenario: Overlay override replaces the baseline entirely

- **WHEN** the current baseline is `{header, likes, conversations-sharing, ...}` and `setOverlayOptions({ enabledFeatures: ['header', 'likes'] })` is called
- **THEN** the effective set becomes exactly `{header, likes}` — `conversations-sharing` is no longer enabled even though it was in the compiled-in defaults

#### Scenario: Overlay override can include features not in the server baseline

- **WHEN** the server's `enabledUiFeatures` omits `'likes'` and `setOverlayOptions({ enabledFeatures: ['likes'] })` is called
- **THEN** `isEnabled('likes')` returns `true` for this embed — the server baseline only governs the no-override default, not an explicit overlay override

#### Scenario: Empty array override disables everything this system governs

- **WHEN** `setOverlayOptions({ enabledFeatures: [] })` is called
- **THEN** every `OverlayFeature` key returns `false` from `isEnabled`

#### Scenario: Absent enabledFeatures leaves the prior state untouched

- **WHEN** `setOverlayOptions({ theme: 'dark' })` is called with no `enabledFeatures` key, after an earlier override was already applied
- **THEN** the previously-applied override remains the effective set — `theme` is updated independently

### Requirement: Unknown values in an overlay override are filtered, not rejected

When `applyOverlayOverride` receives an array containing one or more strings that are not recognized `OverlayFeature` values (including any of the 19 `status: "missing"` keys from the prior implementation, which are intentionally not part of the `OverlayFeature` enum — see `chat-overlay-protocol`), those entries SHALL be dropped from the effective set and each SHALL be logged once via the existing `logOverlayWarning` helper; a deprecated-but-recognized alias (see `chat-overlay-protocol`) SHALL instead resolve to its replacement and be logged as deprecated; the recognized entries SHALL still be applied, and the request's `SET_OVERLAY_OPTIONS/RESPONSE` SHALL still carry `applied: true` provided any other supplied fields (`theme`/`modelId`/`overlayConversationId`) were themselves valid.

#### Scenario: Unknown value is dropped, valid values still apply

- **WHEN** `setOverlayOptions({ enabledFeatures: ['header', 'not-a-real-feature'] })` is called
- **THEN** the effective set is exactly `{header}`, a warning is logged naming `'not-a-real-feature'`, and the response is `{ applied: true }`

#### Scenario: A deprecated alias is resolved, not dropped

- **WHEN** `setOverlayOptions({ enabledFeatures: ['custom-applications'] })` is called
- **THEN** the effective set is exactly `{schema-apps}`, a deprecation warning naming `'custom-applications'` is logged, and the response is `{ applied: true }`

#### Scenario: A missing-status legacy key is treated as unknown, not as a working toggle

- **WHEN** `setOverlayOptions({ enabledFeatures: ['report-an-issue'] })` is called
- **THEN** `'report-an-issue'` is dropped as unrecognized (it is not a member of `OverlayFeature`), a warning is logged, and no `report-an-issue` UI surface is enabled (none exists)

### Requirement: Capability gates combine with the UI toggle for voice-input and live-chat-interaction

The effective visibility of the voice-input UI affordance SHALL be `isEnabled('voice-input')` combined with the existing audio-transcription capability path: an explicit ASR model enables it, otherwise the selected deployment must advertise audio input support. The effective visibility of the live-chat-interaction sign-in UI affordance SHALL be `isEnabled('live-chat-interaction') && useFeatureFlag('liveChatInteraction')`. `ClientChannelProvider`'s existing `useFeatureFlag('liveChatInteraction')` gate on the client-channel subscription itself SHALL remain unchanged and independent of the UI toggle — disabling `live-chat-interaction` in the UI-feature system SHALL hide the affordance but SHALL NOT by itself prevent the channel subscription when the backend capability is on.

#### Scenario: Voice input requires the UI toggle and an audio-transcription capability

- **WHEN** `isEnabled('voice-input')` is `true` but no ASR model is configured and the selected deployment does not advertise audio input support
- **THEN** the voice-input button is not rendered

#### Scenario: Live-chat-interaction UI toggle does not stop the backend subscription

- **WHEN** `isEnabled('live-chat-interaction')` is `false` but `features.liveChatInteraction` is `true`
- **THEN** `ClientChannelProvider` still subscribes to the DIAL Core client channel, but the UI affordance that surfaces pending sign-in events is hidden

### Requirement: Each transferable feature key gates exactly one owning surface

Each of the 55 transferable `OverlayFeature` values SHALL gate exactly the owning component/container documented in `design.md`'s classification table, and SHALL NOT alter the visibility or behavior of any other feature's surface. Hidden surfaces SHALL be conditionally unmounted (not rendered), not merely visually hidden, so no focus trap or hidden-but-tabbable control is left behind (per this repo's `inert`-over-`aria-hidden` accessibility rule for hidden interactive regions where applicable).

**Accessibility:** Conditionally-unmounted controls remove themselves from both the accessibility tree and the tab order by not rendering — no `aria-hidden` container with focusable descendants is introduced by this change.

**i18n impact:** None — no new user-visible strings are introduced; toggles hide/show or restrict already-translated existing UI.

#### Scenario: Gating one feature does not affect another

- **WHEN** `enabledUiFeatures` omits `'likes'` but includes everything else
- **THEN** the new-conversation button's visibility (`hide-new-conversation`) is unaffected

#### Scenario: hide-new-conversation hides only the new-conversation entry points

- **WHEN** `isEnabled('hide-new-conversation')` is `true`
- **THEN** the "New conversation" controls in `Header.tsx` and `ChatLayout.tsx` do not render, and no other header/layout control is affected

### Requirement: chat-settings gates the settings entry everywhere; empty-chat-settings narrows it

The "Chat settings" entry in the conversation input's "+" menu — and the modal (desktop) and bottom sheet (mobile) it opens, carrying temperature, system prompt, and response format — SHALL be removed wherever `isEnabled('chat-settings')` is `false`. `ConversationView` and `NewConversationComposer` SHALL both hide it by passing no `chatSettings` config to `ConversationInput`, the lib's own omit path, which drops the menu item and leaves the modal and sheet unmounted rather than hidden.

`empty-chat-settings` SHALL narrow the entry to the empty-chat composer only: that screen renders it when **both** keys are enabled. A host that disables only `empty-chat-settings` therefore keeps the in-chat entry, its behavior before `chat-settings` existed, while a host that disables `chat-settings` loses the entry on every screen without having to name the narrower key too.

**Accessibility:** The entry and its overlay are conditionally unmounted, so neither leaves an accessibility-tree node nor a tab stop.

**i18n impact:** None — existing translated labels are shown or omitted.

#### Scenario: chat-settings removes the entry from an active conversation

- **WHEN** `isEnabled('chat-settings')` is `false`
- **THEN** `ConversationView` passes no `chatSettings`, so the "+" menu renders no "Chat settings" item and neither the modal nor the bottom sheet is mounted

#### Scenario: chat-settings overrides empty-chat-settings on the composer

- **WHEN** `isEnabled('chat-settings')` is `false` and `isEnabled('empty-chat-settings')` is `true`
- **THEN** the empty-chat composer still renders no "Chat settings" entry

#### Scenario: empty-chat-settings alone leaves the in-chat entry

- **WHEN** `isEnabled('empty-chat-settings')` is `false` and `isEnabled('chat-settings')` is `true`
- **THEN** the empty-chat composer renders no "Chat settings" entry and an active conversation still renders it

#### Scenario: Both entries render by default

- **WHEN** no `enabledUiFeatures` and no overlay override are present
- **THEN** both keys are default-on and the "Chat settings" entry renders on the composer and in an active conversation

### Requirement: hide-conversations-filter removes the panel's source filter row

`isEnabled('hide-conversations-filter')` SHALL remove the conversations panel's `FilterTabs` row (All / My chats / Shared / Organization). `ConversationPanelView` SHALL express this by passing `isFilterTabsHidden` to `ConversationPanel`; the lib SHALL take that decision as a boolean prop and SHALL NOT read the feature set itself, per the library-isolation rule.

Hiding the control SHALL NOT filter the list: the active tab stays `FilterTab.All`, so every group — Pinned, My chats, Shared, Organization — remains listed. The row is currently the only surface that moves the list off `All` — no route, URL, or host message sets `activeFilter` to anything else — so with the row hidden the panel shows all sources permanently. `labels.filterLabels` stays a required prop whether or not the row renders.

**Accessibility:** The row is not rendered, so it leaves neither an accessibility-tree node nor a tab stop.

**i18n impact:** None — the existing translated tab labels are shown or omitted; no new strings.

#### Scenario: The filter row is gone but every group still lists

- **WHEN** `isEnabled('hide-conversations-filter')` is `true`
- **THEN** the panel renders no filter tabs, and conversations from every source still appear under their group headings

#### Scenario: The filter row renders by default

- **WHEN** no `enabledUiFeatures` and no overlay override are present
- **THEN** the panel renders the four filter tabs, because the key is default-off

### Requirement: An unusable agent selector is removed, not dimmed

The in-chat agent selector SHALL NOT render when the user cannot act on it. `isEnabled('hide-change-agent')` and `isEnabled('disallow-change-agent')` SHALL each remove the control from `ConversationView`'s conversation input entirely, by passing no `deployments` to `ConversationInput` — the lib's own hide path, which also leaves the send button enabled because `Input` reads an absent selector as a resolved model. Neither key SHALL render the selector greyed out: a dimmed icon carrying a caret advertises a menu that never opens, and where the deployment cannot be changed the icon carries no actionable information.

A pinned `fixedModel` SHALL keep rendering the disabled selector, because the app editor's preview pane shows the same chip through `NewConversationComposer` in its empty state and would otherwise lose it after the first message. The empty-chat composer keeps its own separate key, `hide-empty-chat-change-agent`.

**Accessibility:** The removed control leaves neither an accessibility-tree node nor a tab stop, replacing a `pointer-events-none` element that was still exposed to assistive tech.

**i18n impact:** None — the selector's existing translated labels are shown or omitted; no new strings.

#### Scenario: hide-change-agent removes the in-chat selector

- **WHEN** `isEnabled('hide-change-agent')` is `true`
- **THEN** the conversation input renders no agent selector, and the send button stays enabled

#### Scenario: disallow-change-agent removes the selector rather than dimming it

- **WHEN** `isEnabled('disallow-change-agent')` is `true`
- **THEN** the conversation input renders no agent selector — in particular no greyed-out icon with a caret

#### Scenario: A pinned model still shows its disabled selector

- **WHEN** `ConversationView` receives a `fixedModel` and neither agent-selector key is enabled
- **THEN** the selector renders disabled with the pinned model's icon, matching what the composer shows before the first message

### Requirement: A key that gates a route hides both the entry point and the route

A feature key whose owning surface is a whole route SHALL gate the navigation entry and the route element together, so that a direct URL cannot reach a section whose entry point is hidden. `file-manager` SHALL gate the File Manager navigation entry (the sidebar's item list, in the desktop column and the mobile drawer, fed by `SidebarNavigation` through `useNavigationItems`, which wraps the shared `useVisibleNavItems` hook) and the `ROUTES.FileManager` route element, which SHALL redirect to `ROUTES.Root` with `replace` when the key is disabled.

Route gating SHALL NOT be treated as an authorization boundary: the backend SHALL continue to enforce access to the underlying data and operations regardless of which keys are enabled.

**Accessibility:** A hidden navigation entry is not rendered at all, so it leaves neither an accessibility-tree node nor a tab stop.

**i18n impact:** None — the entry's existing translated label is shown or omitted; no new strings.

#### Scenario: file-manager hides the navigation entry on both layouts

- **WHEN** `isEnabled('file-manager')` is `false`
- **THEN** neither the desktop sidebar nor the mobile drawer renders a File Manager entry, and every other navigation entry is unaffected

#### Scenario: A direct /files URL does not bypass the hidden entry

- **WHEN** `isEnabled('file-manager')` is `false` and the user navigates directly to `/files`
- **THEN** the app redirects to `/` with `replace`, and `DialFileManagerPage` is never mounted

#### Scenario: file-manager is independent of the in-chat attachment flow

- **WHEN** `isEnabled('file-manager')` is `false` and `isEnabled('input-files')` is `true`
- **THEN** the conversation input still renders the attach-file button and can open the file-manager modal — only the standalone `/files` section is gone

### Requirement: show-agent-description renders the selected agent's description on the empty chat

`NewConversationComposer` SHALL render the selected deployment's `description`, resolved for the active language and rendered as markdown (`AgentDescription`), on the empty-chat screen above the greeting and the input — it precedes `ConversationInput` inside the welcome region — when `isEnabled('show-agent-description')` is `true`. Nothing SHALL render when the key is off, when the composer uses `ComposerLayout.Inline`, when no deployment is selected, or when the resolved description is empty or whitespace-only. The key SHALL NOT affect the operator-wide welcome-screen description, which `ConversationInput` renders under the greeting from the app config and which no UI-feature key gates. The markdown renderer SHALL be loaded on demand so a deployment with the key off does not pay for it.

**Accessibility:** The description is static prose in the already-labeled welcome-screen region; links inside it keep the markdown renderer's own accent treatment and focus behavior. No live region is introduced — the text does not change in response to a user action.

**i18n impact:** None — the text is deployment-authored content resolved through the existing `LocalizedText` fallback chain, not a UI string.

#### Scenario: The description renders above the greeting when the key is on

- **WHEN** `isEnabled('show-agent-description')` is `true` and the selected deployment has a description containing a markdown link
- **THEN** the empty-chat screen renders that description before the greeting and the input, with the link as an anchor

#### Scenario: Nothing renders when the key is off

- **WHEN** `isEnabled('show-agent-description')` is `false` and the selected deployment has a description
- **THEN** the empty-chat screen renders no agent description

#### Scenario: An agent without a description renders nothing

- **WHEN** `isEnabled('show-agent-description')` is `true` and the selected deployment's resolved description is absent or whitespace-only
- **THEN** the empty-chat screen renders no agent description, and no empty container is left in its place

### Requirement: disable-input-history-navigation turns off Up/Down message recall

`ConversationView` SHALL pass no `messageHistory` to `ConversationInput` when `isEnabled('disable-input-history-navigation')` is `true`, so the Up/Down arrow keys in the chat input only move the caret and never replace the draft with a previously sent message. When the key is off, the existing history navigation SHALL apply unchanged.

**Accessibility:** No change — the arrow keys fall back to the native textarea caret behavior.

**i18n impact:** None.

#### Scenario: Arrow keys do not recall sent messages when the key is on

- **WHEN** `isEnabled('disable-input-history-navigation')` is `true` and the conversation has sent user messages
- **THEN** pressing Up in an empty chat input leaves it empty

### Requirement: hide-conversation-export removes the conversation export entry points

`ConversationPanelView` SHALL omit the per-conversation Export row action (for owned and read-only conversations alike) and the panel menu's "Export all" entry when `isEnabled('hide-conversation-export')` is `true`. Import and Delete all SHALL stay. The key hides UI entry points only and SHALL NOT be treated as an authorization control.

**Accessibility:** Removed entries leave no empty or disabled menu items behind.

**i18n impact:** None.

#### Scenario: Export entries are gone when the key is on

- **WHEN** `isEnabled('hide-conversation-export')` is `true`
- **THEN** no conversation row menu renders an Export item, and the panel menu renders Import and Delete all but no Export all

### Requirement: hide-conversation-import removes the conversation import entry point

`ConversationPanelView` SHALL omit the panel menu's "Import" entry when `isEnabled('hide-conversation-import')` is `true`. Export all and Delete all SHALL stay. The key hides the UI entry point only and SHALL NOT be treated as an authorization control.

**Accessibility:** The removed entry leaves no empty or disabled menu item behind.

**i18n impact:** None.

#### Scenario: Import entry is gone when the key is on

- **WHEN** `isEnabled('hide-conversation-import')` is `true`
- **THEN** the panel menu renders Export all and Delete all but no Import

### Requirement: show-header-logo renders the theme logo in the desktop top bar

`ChatLayout`'s desktop top bar SHALL render the theme logo, centered between the start-side conversation controls and the end-side sources toggle, when `isEnabled('show-header-logo')` is `true`. Nothing SHALL render there when the key is off, and the bar's other controls SHALL keep their positions either way. The mobile `Header` renders the logo whenever `header` is on; when `header` is off and this key is on, the mobile `Header` SHALL still render, carrying only the logo and none of its buttons. Below the desktop breakpoint `Logo` shows the theme `favicon`, or a smaller full `logo` when the theme defines no `favicon`. The key SHALL NOT affect the desktop navigation rail. The key is a modifier key and SHALL be absent from `DEFAULT_ENABLED_UI_FEATURES`, so a deployment that configures nothing observes no change.

**Accessibility:** The logo reuses `Logo`'s existing labeled link; no new interactive control is introduced.

**i18n impact:** None — the link's accessible name is the existing `ChatI18nKeys.Logo` string.

#### Scenario: The logo renders in the desktop top bar when the key is on

- **WHEN** `isEnabled('show-header-logo')` is `true` and the active theme defines a logo
- **THEN** the desktop top bar renders the logo link between the conversation controls and the sources toggle

#### Scenario: Nothing renders when the key is off

- **WHEN** `isEnabled('show-header-logo')` is `false`
- **THEN** the desktop top bar renders no logo, and the mobile header renders only when `header` is on

#### Scenario: The mobile header carries only the logo when header is off

- **WHEN** `isEnabled('show-header-logo')` is `true` and `isEnabled('header')` is `false`
- **THEN** the mobile header renders the logo link and no buttons

### Requirement: show-welcome-icon renders the theme welcome icon above the greeting

`NewConversationComposer` SHALL render an icon at the top of the empty-chat welcome region, above the agent description (`show-agent-description`) and the greeting, when `isEnabled('show-welcome-icon')` is `true` and the active theme defines `images.chat-welcome-icon`. The image URL SHALL be resolved through `getIconPath`. Nothing SHALL render when the key is off, when the theme defines no such image, or outside the welcome layout. The icon is decorative (`alt=""`, `aria-hidden`) and SHALL render independently of `hide-greeting`. The key is a modifier key and SHALL be absent from `DEFAULT_ENABLED_UI_FEATURES`, so a deployment that configures nothing observes no change.

**Accessibility:** The icon is decorative and not focusable.

**i18n impact:** None.

#### Scenario: The icon renders when the key is on and the theme defines it

- **WHEN** `isEnabled('show-welcome-icon')` is `true` and the theme defines `images.chat-welcome-icon`
- **THEN** the welcome screen renders the image above the agent description and the greeting

#### Scenario: Nothing renders otherwise

- **WHEN** the key is off, or the theme defines no `images.chat-welcome-icon`
- **THEN** the welcome screen renders no icon

### Requirement: show-mobile-header-full-logo shows the full logo in the mobile header

`Logo` SHALL render the theme's full `logo` instead of its `favicon` below the desktop breakpoint when `isEnabled('show-mobile-header-full-logo')` is `true` and the active theme defines a `logo`. When the theme defines no `logo`, `Logo` SHALL keep showing the `favicon`. The key SHALL NOT change the desktop top bar or the navigation sidebar logo, and SHALL NOT change when the mobile header renders. The key is a modifier key and SHALL be absent from `DEFAULT_ENABLED_UI_FEATURES`, so a deployment that configures nothing observes no change.

**Accessibility:** `Logo` keeps its single labeled link; no new interactive control is introduced.

**i18n impact:** None — the link's accessible name is the existing `ChatI18nKeys.Logo` string.

#### Scenario: The mobile header shows the full logo when the key is on

- **WHEN** `isEnabled('show-mobile-header-full-logo')` is `true` and the theme defines a `logo` and a `favicon`
- **THEN** below the desktop breakpoint `Logo` renders the full logo and no favicon

#### Scenario: The favicon stays when the theme has no logo

- **WHEN** `isEnabled('show-mobile-header-full-logo')` is `true` and the theme defines only a `favicon`
- **THEN** below the desktop breakpoint `Logo` renders the favicon

#### Scenario: Nothing changes when the key is off

- **WHEN** `isEnabled('show-mobile-header-full-logo')` is `false`
- **THEN** below the desktop breakpoint `Logo` renders the favicon, or the smaller full logo when the theme has no favicon

### Requirement: starters-below-greeting moves the starters between the greeting and the input

`NewConversationComposer` SHALL pass the starter intro text and the starter buttons to `ConversationInput`'s `belowWelcomeSlot`, rendering them between the greeting and the input, when `isEnabled('starters-below-greeting')` is `true`, and SHALL render them below the input when the key is off. The key SHALL NOT change which starters render or how `show-all-starters` lays them out. The key is a modifier key and SHALL be absent from `DEFAULT_ENABLED_UI_FEATURES`, so a deployment that configures nothing observes no change.

**Accessibility:** The starters keep their existing labeled list; moving them earlier in the DOM puts them before the input in tab order, matching their visual position.

**i18n impact:** None.

#### Scenario: The starters render under the greeting when the key is on

- **WHEN** `isEnabled('starters-below-greeting')` is `true` and the deployment has starters
- **THEN** the starters render after the greeting and before the input

#### Scenario: The starters stay below the input when the key is off

- **WHEN** `isEnabled('starters-below-greeting')` is `false`
- **THEN** the starters render after the input

### Requirement: hide-starter-icon removes the sparkles icon from starter pills

`apps/chat/src/components/StarterButtons/StarterButtons.tsx` SHALL pass `isIconHidden={true}` to `StarterButtons` from `@epam/ai-dial-starter-buttons` when `isEnabled('hide-starter-icon')` is `true`, and `isIconHidden={false}` when the key is off. The lib component SHALL forward `isIconHidden` to each `StarterButton`'s `iconBefore` prop as `null` when `true`, omitting the sparkles icon the UI kit renders there by default, and SHALL leave `iconBefore` at its default otherwise. The key SHALL NOT change the overflow dropdown's own icon. The key is a modifier key and SHALL be absent from `DEFAULT_ENABLED_UI_FEATURES`, so a deployment that configures nothing observes no change.

**Accessibility:** The icon is decorative (`aria-hidden`) either way; removing it does not change the button's accessible name, which stays `starter.title`.

**i18n impact:** None.

#### Scenario: The icon is omitted when the key is on

- **WHEN** `isEnabled('hide-starter-icon')` is `true`
- **THEN** every visible starter pill renders as a label-only button, with no sparkles icon

#### Scenario: The icon renders by default

- **WHEN** `isEnabled('hide-starter-icon')` is `false`
- **THEN** every visible starter pill renders the UI kit's default sparkles icon

### Requirement: hide-greeting removes the empty-chat greeting

`NewConversationComposer` SHALL pass no `welcomeText` to `ConversationInput` when `isEnabled('hide-greeting')` is `true`, so the empty-chat screen renders neither the time-of-day greeting nor the welcome-screen description that `ConversationInput` renders only under it. With the key off the greeting SHALL render as before. The key is a modifier key and SHALL be absent from `DEFAULT_ENABLED_UI_FEATURES`, so a deployment that configures nothing observes no change.

**Accessibility:** The greeting is the screen's `<h1>`; the welcome region keeps its `aria-label`, so the screen stays named without it.

**i18n impact:** None.

#### Scenario: The greeting is hidden when the key is on

- **WHEN** `isEnabled('hide-greeting')` is `true`
- **THEN** the empty-chat screen renders no greeting and no welcome-screen description

#### Scenario: The greeting renders when the key is off

- **WHEN** `isEnabled('hide-greeting')` is `false`
- **THEN** the empty-chat screen renders the time-of-day greeting

### Requirement: Isolated-view override takes precedence over every other source

`TODO: remove in next release.` `UiFeaturesContext` SHALL expose `applyIsolatedViewOverride(features: Set<OverlayFeature> | null)`, called only by `IsolatedModelViewProvider` (see `isolated-model-view`). When set to a non-null value, the effective UI-feature set SHALL become exactly that set, taking precedence over the overlay override, the server `enabledUiFeatures` baseline, and the compiled defaults — none of those other sources SHALL be consulted while the isolated-view override is active. When `null` (the default, and the value whenever isolated view is not active), the existing three-level priority chain (overlay override → server baseline → compiled defaults) SHALL apply unchanged.

This override SHALL NOT be normalized against `DEPRECATED_OVERLAY_FEATURE_ALIASES`/`resolveOverlayFeature` the way `applyOverlayOverride`'s input is, since its caller always supplies canonical `OverlayFeature` enum members directly rather than wire strings from an external host.

#### Scenario: Isolated-view override wins over an active overlay override

- **WHEN** an overlay override is already active with `{header, likes}` and `applyIsolatedViewOverride` is called with `{hide-navigation-menu}`
- **THEN** the effective set becomes exactly `{hide-navigation-menu}` — `header` and `likes` are no longer enabled

#### Scenario: Isolated-view override wins over the server baseline

- **WHEN** `AppConfigContext.config.enabledUiFeatures` is `['conversations-section', 'prompts']` and `applyIsolatedViewOverride` is called with `{hide-change-agent}`
- **THEN** the effective set is exactly `{hide-change-agent}` — `conversations-section` and `prompts` are not enabled

#### Scenario: Clearing the isolated-view override restores the prior priority chain

- **WHEN** `applyIsolatedViewOverride(null)` is called after previously being set
- **THEN** the effective set is recomputed from the overlay override (if any), else the server baseline, else the compiled defaults — exactly as if the isolated-view override had never been applied

### Requirement: conversation-drafts keeps each conversation's unsent input

The `conversation-drafts` key SHALL gate per-conversation composer drafts. The key is default-on. While it is off, no draft is saved or restored, and the drafts already stored are discarded. The owning adapter is `useConversationDraftStore` (`apps/chat/src/hooks/conversation/useConversationDraftStore.ts`). The full behavior is specified in `conversation-draft-persistence`.

**Accessibility / i18n / RTL impact:** None. No control or string is added.

#### Scenario: The key is on by default

- **WHEN** no `enabledUiFeatures` and no overlay override are present
- **THEN** `isEnabled('conversation-drafts')` returns `true`

#### Scenario: Dropping the key disables drafts

- **WHEN** an overlay host's `enabledFeatures` omits `'conversation-drafts'`
- **THEN** an existing conversation's input starts empty after the user switches away and back

### Requirement: hide-navigation-menu removes the navigation part of the mobile drawer

`isEnabled('hide-navigation-menu')` SHALL remove the navigation part of the mobile sidebar drawer: `SidebarNavigation` SHALL render the drawer with no navigation items, no user menu and no Usage link, and `Header` SHALL render the sidebar toggle only while the conversation list stays reachable through it, that is while `isEnabled('conversations-section')` and `isEnabled('conversations-panel-toggle')` are both `true`. The drawer then carries the conversation block alone, as the earlier conversation drawer did. Everything else is omitted rather than hidden, so no focusable row of the removed part stays in the tab order.

The key SHALL NOT affect the desktop sidebar or its user menu. `hide-user-menu` governs the user menu on both surfaces: it removes the menu from the desktop sidebar and from the mobile drawer, where the earlier mobile sheet ignored it. It exists for embeds whose host portal already handles sign-in and sign-out, making the user menu's log-out row dead weight.

**RTL impact:** None — the removed controls are omitted, not repositioned.

**Accessibility:** The omitted items and toggle leave neither an accessibility-tree node nor a tab stop.

**i18n impact:** None — existing translated labels are omitted along with their controls.

#### Scenario: The toggle stays while the chats are reachable

- **WHEN** `isEnabled('hide-navigation-menu')` is `true`, the conversations section is on and its panel toggle is on
- **THEN** the header renders the sidebar toggle, and the drawer it opens holds the conversation block with no items, user menu or Usage link

#### Scenario: The toggle is gone when nothing is reachable

- **WHEN** `isEnabled('hide-navigation-menu')` is `true` and the conversations section or its panel toggle is off
- **THEN** the header renders no sidebar toggle

#### Scenario: The desktop sidebar is untouched

- **WHEN** `isEnabled('hide-navigation-menu')` is `true` and `isEnabled('hide-user-menu')` is `false`
- **THEN** the desktop sidebar still renders its items and user menu

#### Scenario: The drawer renders by default

- **WHEN** no `enabledUiFeatures` and no overlay override are present
- **THEN** the key is default-off, so the header toggle renders and opens the full drawer

### Requirement: hide-keyboard-shortcuts removes the entry wherever it is offered

`isEnabled('hide-keyboard-shortcuts')` SHALL remove the Keyboard shortcuts entry from every surface that offers it: the Preferences fields shared by the Settings dialog and the Settings page's Preferences tab (`PreferencesFields`), and the keyboard group of the mobile drawer's user menu, which `useNavigationMenuGroups` omits. `isEnabled('hide-user-settings')` SHALL also remove it everywhere, so the surfaces agree; `hide-keyboard-shortcuts` SHALL NOT affect the other settings entries `hide-user-settings` governs — with only `hide-keyboard-shortcuts` enabled the language entry SHALL still render wherever it is offered (it is offered only when `SUPPORTED_LANGUAGES` holds more than one locale, which no shipping build does today).

Hiding the entry SHALL NOT change send behavior: the `SendOnEnter` preference is read from storage by `ConversationView` and `NewConversationComposer` independently of this key, and continues to resolve to its stored value, defaulting to `SendOnEnter.Enter`.

**Accessibility:** The entry is not rendered, so it leaves neither an accessibility-tree node nor a tab stop.

**i18n impact:** None — the existing translated label is shown or omitted; no new strings.

#### Scenario: The entry disappears everywhere

- **WHEN** `isEnabled('hide-keyboard-shortcuts')` is `true` and the user opens the Settings dialog or the mobile drawer's user menu
- **THEN** no Keyboard shortcuts entry is rendered, and the other Preferences rows (theme, language, default agent) keep their own visibility rules

#### Scenario: hide-user-settings hides it too

- **WHEN** `isEnabled('hide-user-settings')` is `true`
- **THEN** the Keyboard shortcuts entry is absent from the Settings dialog, the Preferences tab and the drawer's user menu

#### Scenario: Send-on-Enter keeps working while the entry is hidden

- **WHEN** `isEnabled('hide-keyboard-shortcuts')` is `true` and the stored preference is `SendOnEnter.MetaEnter`
- **THEN** the conversation input still sends on `⌘`/`Ctrl`+Enter

### Requirement: The Settings dialog is reachable from the user menu and hide-settings-page removes it

`SidebarNavigation` SHALL offer Settings through the sidebar user menu's Settings entry, in the desktop column and in the mobile drawer, which opens the Settings dialog. The `/settings` page remains routable. When `isEnabled('hide-settings-page')` is `true`, the Settings entry SHALL be omitted, and the `/settings` routes SHALL redirect to `/` with `replace`. The key SHALL NOT affect the Usage page; `hide-usage-page` gates it. `SettingsPage` SHALL stack its section list above the active tab at full width on the mobile breakpoint and keep the 240px side column on desktop.

**Accessibility:** The Settings entry is a labeled menu item; its icon is `aria-hidden`.

**i18n impact:** None — the entry reuses the existing `BasicI18nKeys.Settings` string.

#### Scenario: Users reach Settings from the user menu

- **WHEN** the user opens the sidebar's user menu, at any width, and chooses Settings
- **THEN** the Settings dialog opens and the route does not change

#### Scenario: hide-settings-page removes every entry point

- **WHEN** `isEnabled('hide-settings-page')` is `true`
- **THEN** the user menu renders no Settings entry and a direct `/settings` URL redirects to `/`, while the footer's Usage link and `/usage` stay available

### Requirement: hide-usage-page removes every Usage page entry point

When `isEnabled('hide-usage-page')` is `true`, `SidebarNavigation` SHALL omit the footer's Usage link (desktop column and mobile drawer), `UsageLimitsControl` SHALL omit its popover's "Full usage" link, and the `/usage` route SHALL redirect to `/` with `replace`. The key is a modifier key, absent from `DEFAULT_ENABLED_UI_FEATURES`. It hides UI entry points only and SHALL NOT be treated as an authorization control. It is independent of the `features.usageLimitsControl` backend flag, which decides whether `UsageLimitsControl` renders at all.

**Accessibility:** Removed links leave no empty or disabled control behind.

**i18n impact:** None.

#### Scenario: hide-usage-page removes every Usage entry point

- **WHEN** `isEnabled('hide-usage-page')` is `true`
- **THEN** the footer renders no Usage link, the usage-limits popover renders no "Full usage" link, and a direct `/usage` URL redirects to `/`

### Requirement: hide-user-menu-identity removes the identity row from the user menu

When `isEnabled('hide-user-menu-identity')` is `true`, `SidebarNavigation` SHALL pass `isIdentityHidden` to `UserMenu`, in the desktop column and in the mobile drawer. The menu's dropdown then omits its identity row (avatar initials and display name). Preference submenus, Settings and Log out SHALL stay. The trigger SHALL keep its avatar, display name and accessible name.

The key is a modifier key, absent from `DEFAULT_ENABLED_UI_FEATURES`, and `KNOWN_UI_FEATURES` SHALL accept it. It exists for embeds whose sidebar trigger already shows the user's name, where repeating it at the top of a small menu is noise. Unlike `hide-user-menu`, it keeps Log out. It changes presentation only and SHALL NOT be treated as an authorization control.

`hide-user-menu` takes precedence: when it is on, there is no user menu and this key has no effect. On mobile, `hide-navigation-menu` also removes the menu, and this key has no effect there either.

**Accessibility:** The removed row was non-interactive plain text, so no focus stop disappears. The user's identity stays exposed through the trigger's accessible name and email tooltip.

**i18n impact:** None.

#### Scenario: hide-user-menu-identity removes the identity row on desktop

- **GIVEN** the viewport is desktop and the user is authenticated
- **WHEN** `isEnabled('hide-user-menu-identity')` is `true` and the user opens the sidebar's user menu
- **THEN** the dropdown shows no avatar-and-name row and no leading divider, and it still offers Settings and Log out

#### Scenario: hide-user-menu-identity removes the identity row in the mobile drawer

- **GIVEN** the viewport is mobile, the drawer is open and `hide-navigation-menu` is off
- **WHEN** `isEnabled('hide-user-menu-identity')` is `true` and the user opens the drawer's user menu
- **THEN** the dropdown shows no avatar-and-name row, and it still offers Log out

#### Scenario: The key is off by default

- **WHEN** no source enables `hide-user-menu-identity`
- **THEN** the user menu's dropdown starts with the identity row, followed by a divider

#### Scenario: hide-user-menu still removes the whole menu

- **WHEN** `isEnabled('hide-user-menu')` and `isEnabled('hide-user-menu-identity')` are both `true`
- **THEN** no user menu is rendered in the sidebar or the drawer
