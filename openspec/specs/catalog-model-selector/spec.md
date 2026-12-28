# Spec: catalog-model-selector

## Purpose

The model selector rendered inside the conversation input, the labels contract the host supplies it, and the send gating it implies.

## Requirements

### Requirement: InputProps carries a deployment list, a selection, and one labels object

`InputProps` in `libs/conversation-input/src/models/Input.ts` SHALL declare the following optional props, each with an inline JSDoc comment:

```ts
/**
 * List of deployment items to populate the model selector menu. When `undefined`, the selector is not rendered.
 * `iconUrl` on each item must already be a fully resolved URL usable in `<img src>` — the host app
 * resolves DIAL file IDs, theme-relative names, etc. before passing the list.
 */
deployments?: DeploymentItem[];

/** ID of the currently selected deployment. When `null` or `undefined` and `deployments` is defined, the send button is disabled. */
selectedDeploymentId?: string | null;

/** Called when the user selects a different deployment from the dropdown. Receives the selected item's `id`. */
onDeploymentChange?: (id: string) => void;

/** Labels shown inside the model selector dropdown for the trigger and various loading states. */
modelSelectorLabels?: ModelSelectorLabels;
```

`DeploymentItem` SHALL be the host-agnostic model from `@epam/ai-dial-chat-shared` (`libs/chat-shared/src/models/deployment.ts`) — `id` plus optional fields including `displayName`, `iconUrl`, `type`, `inputAttachmentTypes`, `features`, `maxInputAttachments`, `description`, `displayVersion`, `isFeatured`, `isHidden`, and `topics`. The lib MUST NOT import a generated API-client DTO for this: the selector renders whatever the host resolved, and taking a wire type here would tie the input to one backend's response shape.

`iconUrl` SHALL already be a fully resolved URL usable directly in `<img src>`. Resolving DIAL file ids, theme-relative names, and the like is the host's job, done before the list is passed in.

The selector's label strings SHALL be grouped into one `ModelSelectorLabels` object rather than passed as separate props, so adding a label is not a new prop on `InputProps`. It SHALL carry the optional fields `ariaLabel`, `loading`, `error`, `empty`, `searchPlaceholder`, `closeLabel`, and `unavailableTooltip`; the lib falls back to English defaults (`'Select model'`, `'Search'`, `'Close'`, `'This deployment is no longer available'`) when the host omits one.

`ConversationInputProps` in `libs/conversation-input/src/models/ConversationInput.ts` SHALL forward these props to the inner `InputProps` with identical JSDoc. Every exported prop/type/interface addition in `libs/conversation-input` MUST have a JSDoc comment.

#### Scenario: Deployment props accepted without TypeScript error

- **WHEN** a consumer renders `<ConversationInput deployments={[...]} selectedDeploymentId="m1" onDeploymentChange={fn} />`
- **THEN** TypeScript compiles without error

#### Scenario: Selector props are optional — existing usages still compile

- **WHEN** an existing usage renders `<ConversationInput onSend={fn} />` without any selector props
- **THEN** TypeScript compiles without error and the component renders without throwing

#### Scenario: The lib takes no wire type for the list

- **WHEN** `libs/conversation-input`'s model files are inspected
- **THEN** the deployment list is typed by `DeploymentItem` from `@epam/ai-dial-chat-shared`, and no generated API-client DTO is imported

---

### Requirement: The selector is an icon-only trigger with a searchable menu

The `Input` component SHALL render the model selector — `ModelSelectorControl` — in the trailing footer-actions group (`CONVERSATION_INPUT_CLASS.footerActions`) of the action row, after the optional usage-limits slot and before the microphone/send/stop control. A host `renderFooterActions` replaces this whole group.

The trigger SHALL:
- Render `selectedItem.iconUrl` as an `<img>` when present, and a fallback icon chosen from the item's `type` otherwise.
- Take its accessible name from `modelSelectorLabels.ariaLabel`, incorporating the selected item's `displayName` (falling back to its `id`) so a screen-reader user hears the current selection. When an orchestrator model pick is active, append its title to that name so the visible second line is also announced and remains part of the control's accessible name.
- Without a host `modelPickerOverlay`, stay compact and icon-only with a caret; the selected item's name is exposed only through the tooltip and accessible name. When the host supplies `modelPickerOverlay` (as `ConversationView`, `ConversationRoute`, and `NewConversationComposer` do), the desktop trigger is a chip that renders the selected name (`max-w-[180px]`, truncated) and its version as visible text, with a `name · version` tooltip, and opens the host overlay instead of the built-in menu; on mobile the trigger stays icon-only and the overlay opens in a `BottomSheetShell`.
- On the desktop chip, the agent name and version use the `dial-tiny-text` defaults whether or not a model is picked. When the selected deployment has an active orchestrator model pick (the `orchestrator-model-selection` capability), render the picked model's title as a second line under the name/version line, keep that line on the same compact typography scale, and use `"Agent: <name> / Model: <model>"` as the chip's tooltip instead of `"name · version"`. A deployment with no pick keeps a single-line chip and the `"name · version"` tooltip; only a picked desktop chip uses the larger icon and caret presentation.
- Call `onDeploymentChange(item.id)` when a menu item is chosen.
- Be disabled while `isStreaming` is `true`, or while `isModelSelectorDisabled` is `true` (a disabled composer input alone, `isInputDisabled`, does not disable it).

The built-in menu SHALL include a search field, labelled by `modelSelectorLabels.searchPlaceholder`, filtering the list client-side. On mobile the same list SHALL be presented through `ModelSelectorBottomSheet` instead of a dropdown, closed by a control labelled `modelSelectorLabels.closeLabel`.

A `selectedDeploymentId` that matches no entry in `deployments` SHALL still render the trigger, marked with `modelSelectorLabels.unavailableTooltip` — a deployment removed from the catalog after a conversation was created must be visibly explained, not silently blanked.

The selector SHALL NOT be rendered at all when `deployments` is `undefined`, keeping existing usages unchanged.

#### Scenario: Selector renders with deployments

- **WHEN** `deployments` is a non-empty array and `selectedDeploymentId` matches an item
- **THEN** the selector is present in the trailing footer-actions group, and the selected item's `displayName` is available through the trigger's accessible name (and, without `modelPickerOverlay`, not as visible toolbar text)

#### Scenario: Trigger icon uses iconUrl when available

- **WHEN** the selected item has a non-empty `iconUrl`
- **THEN** the trigger renders an `<img>` with that URL as its `src`

#### Scenario: Menu item click updates selection

- **WHEN** the user chooses the menu item for `id: "app-1"`
- **THEN** `onDeploymentChange` is called with `"app-1"`

#### Scenario: Search narrows the list

- **WHEN** the user types into the selector's search field
- **THEN** only matching deployments remain listed, filtered client-side

#### Scenario: A selection that no longer exists is explained

- **WHEN** `selectedDeploymentId` matches no entry in `deployments`
- **THEN** the trigger still renders and surfaces `unavailableTooltip`

#### Scenario: Selector disabled during streaming

- **WHEN** `isStreaming` is `true`
- **THEN** the trigger is non-interactive and has a visual disabled state

#### Scenario: Streaming blocks every trigger presentation, including keyboard activation

- **GIVEN** `isStreaming` is `true` and `isModelSelectorDisabled` is `false`
- **WHEN** the trigger is the built-in desktop `Dropdown` (no `modelPickerOverlay`, e.g. a fixed-model host), the overlay chip, or the mobile icon button
- **THEN** it carries `aria-disabled="true"` and the same dimmed disabled styling `isModelSelectorDisabled` applies, the built-in `Dropdown` receives `disabled`, and activating the trigger by pointer or keyboard opens no menu, overlay, or bottom sheet

#### Scenario: No deployments prop — selector not rendered

- **WHEN** `deployments` is `undefined`
- **THEN** no selector element is rendered

#### Scenario: Chip shows a second line and an extended tooltip when a model is picked

- **WHEN** `modelPickerOverlay` is supplied and the selected deployment has an active orchestrator model pick titled `"Claude Sonnet"`
- **THEN** the desktop chip renders the picked model's title on a line below the name/version line, and its tooltip reads `"Agent: <name> / Model: Claude Sonnet"`

#### Scenario: Trigger accessible name includes the picked model

- **WHEN** the selected deployment has an active orchestrator model pick titled `"Claude Sonnet"`
- **THEN** the trigger's accessible name includes both the selected deployment's name and `"Claude Sonnet"`

#### Scenario: No pick keeps a compact single-line chip

- **WHEN** `modelPickerOverlay` is supplied and the selected deployment has no orchestrator model options, or has options but no pick captured yet
- **THEN** the chip renders on one line with the `"name · version"` tooltip, and the agent name and version use the default `dial-tiny-text` class

---

### Requirement: Send is blocked when no deployment is selected

The `Input` component SHALL prevent message submission when `deployments` is defined (the selector is active) and `selectedDeploymentId` is `null` or `undefined`:

- The send button SHALL be disabled.
- Pressing Enter in the textarea SHALL NOT call `onSend`.

The `isStreaming === true` stop-button path is unaffected — stopping always works regardless of selection state.

Loading, error, and empty states SHALL NOT widen the toolbar with visible text. While loading, the trigger SHALL render the kit's circular `Skeleton` directly; the desktop chip that opens a host `modelPickerOverlay` SHALL also render a `SKELETON_SHORT_BAR_WIDTH` bar in place of the selected name (and no version), from the same `useSkeletonTiming` as the icon, so the chip keeps a name-sized slot instead of growing from an empty label when the name arrives. The opened menu SHALL render one `DropdownItemType.PlainText` item holding the kit's `SkeletonListRows`; the mobile bottom sheet SHALL render `SkeletonListRows` directly with the same `MODEL_SELECTOR_SKELETON_ROW_COUNT` from `libs/conversation-input/src/constants/skeleton.ts`. The skeleton SHALL follow `useSkeletonTiming`: it is mounted but invisible (holding its space) during the kit's show delay, so a load that ends within the delay never flashes it; it stays for the kit's minimum display time; and the real items, and the search header, replace it only after that, the items carrying the kit's `contentClassName` fade-in once, for the length of that fade, so reopening the menu or filtering the rows does not replay it. The loading text SHALL be announced from an always-mounted live region outside the menu (`useModelSelector`'s `loadingAnnouncement`, rendered by `ModelSelectorControl` beside every trigger presentation; the sheet's own region on mobile) and only once the skeleton is drawn. Beside a trigger whose picker is a host `modelPickerOverlay` or the mobile sheet, that region stays empty while the picker is open, because the open picker announces its own loading. Error and empty states SHALL be represented by a disabled menu item carrying the corresponding label.

#### Scenario: Send button disabled when no selection

- **WHEN** `deployments` is defined and `selectedDeploymentId` is `null`
- **THEN** the send button is disabled

#### Scenario: Enter key blocked when no selection

- **WHEN** `deployments` is defined, `selectedDeploymentId` is `null`, and the user presses Enter
- **THEN** `onSend` is NOT called

#### Scenario: Loading skeletons displayed

- **WHEN** the loading label is supplied, including on a reload where `deployments` still holds previously loaded items
- **THEN** the trigger renders a circular skeleton (and, on the desktop `modelPickerOverlay` chip, a short name bar), the opened menu renders one skeleton block of icon-and-label rows, and the loading label is announced through a live region once the skeleton is drawn

#### Scenario: Error and empty states stay inside the menu

- **WHEN** the error or empty label is supplied
- **THEN** it appears as a disabled menu item or an accessible selector state, without changing the toolbar's layout width

---

### Requirement: The host resolves selector state into labels; the lib never translates

All user-visible selector strings SHALL be keyed under `deploymentSelector.*` in `apps/chat/src/i18n/locales/en.json` and referenced through `DeploymentSelectorI18nKeys`, except the search placeholder, which reuses the shared `BasicI18nKeys.SearchPlaceholder`. `libs/conversation-input` MUST NOT call `useTranslation` or `t()`.

`apps/chat/src/hooks/conversation/useModelSelectorLabels.ts` SHALL assemble the `ModelSelectorLabels` object from `{ isLoading, error, itemCount }`, memoised on those inputs and `t`. Its shape encodes the selector's state: `ariaLabel`, `searchPlaceholder`, `closeLabel`, and `unavailableTooltip` are always strings, while `loading`, `error`, and `empty` are `string | undefined`: `loading` is set while `isLoading` is true, `error` while `error` is truthy (the two are independent), and `empty` only when the list is not loading, carries no error, and has a zero count.

That inversion is the contract: the lib does not take `isLoading`/`hasError` booleans and decide what to show. It shows whichever state label it was given, so the host owns the precedence between loading, error, and empty in one place.

Both surfaces that render a conversation input — `ConversationView` and `NewConversationComposer` — SHALL obtain their labels from this hook rather than assembling the object inline.

#### Scenario: Only the active state's label is defined

- **WHEN** the deployment list is loading and carries no error
- **THEN** `loading` is a string and `error` and `empty` are `undefined`

#### Scenario: Empty requires a settled, successful, zero-length list

- **WHEN** the list is not loading, carries no error, and holds zero items
- **THEN** `empty` is a string; if any of those three conditions fails, `empty` is `undefined`

#### Scenario: The lib performs no translation

- **WHEN** `libs/conversation-input`'s selector sources are inspected
- **THEN** they contain no `useTranslation` call, and every user-visible string arrives through `modelSelectorLabels`

---

### Requirement: Picker data loading uses the kit timing

`DeploymentSelectorPanel` (`libs/catalog/src/components/DeploymentSelectorPanel/DeploymentSelectorPanel.tsx`) SHALL drive its data-loading placeholder through `useSkeletonTiming` with the kit defaults and the `crossfade` option. It SHALL mount `DeploymentListSkeleton` invisibly during the delay, keep a visible skeleton for the minimum duration, and defer deployment rows and empty hints until `showContent` is true. The skeleton and the rows SHALL share one padding-free `relative` slot below the `extraOptions` rows, so when the content arrives the leaving skeleton fades out exactly over the rows fading in. Search, non-deployment `extraOptions` and the Catalog footer button SHALL remain rendered and usable.

An always-mounted panel `LiveRegion` SHALL announce `labels.loadingLabel` (default `'Loading models…'`; the app passes the `deploymentSelector.loading` translation key, the same text as the chunk-loading fallback and the field trigger) only while `showSkeleton` is true. The shared skeleton SHALL receive an empty loading label so it does not duplicate that announcement. The zero-delay exception for a chunk-loading `Suspense` fallback SHALL NOT override the mounted panel's data-loading timing.

#### Scenario: A fast picker data response

- **WHEN** picker data arrives before the kit's delay expires
- **THEN** rows are revealed without a visible skeleton or loading announcement

#### Scenario: Picker data resolves after the skeleton appears

- **WHEN** loading finishes after the skeleton becomes visible
- **THEN** rows or the empty hint stay hidden until the minimum skeleton duration ends
- **AND** the loading message is added to the same live region that was mounted before the delay

#### Scenario: Picker rows crossfade with the skeleton

- **WHEN** the minimum skeleton duration ends with rows loaded
- **THEN** the rows are rendered while the skeleton stays over them for the kit's reveal duration, and the skeleton is removed after it

### Requirement: Only conversational favorites populate the selector

`DeploymentSelectorPanel.tsx` (`apps/chat/src/components/DeploymentSelector/`) SHALL build the selector's list from the user's favorited catalog items, filtered to conversational items only: an item is conversational when its tab membership (`getCatalogItemTabs(item)` from `@epam/ai-dial-catalog`) includes `CatalogEntityType.Model` or `CatalogEntityType.Agent`. Non-conversational items — `Toolset`, `Skill`, any other `CatalogEntityType`, and applications listed only under Toolsets (MCP-only, `catalogTabs: [Toolset]`) — SHALL be excluded; they are not things a user can talk to. Items with `isHidden` set (operator `HIDDEN_ENTITY_TAGS`) are excluded as well. An optional `pinnedItem` is placed first, ahead of the favorites, and goes through the same filter; the currently selected item is shown in its own section and is removed from the favorites list.

The overlays that map favorites for the panel (`useDeploymentSelectorOverlay.tsx`, `useDeploymentSelectorFieldOverlay.tsx`) SHALL pass the same `isToolsetTabEnabled` value the catalog uses, so an MCP-only application is excluded exactly when the catalog lists it only under Toolsets.

The host MAY additionally restrict deployments for a particular chat context before mapping favorites, pinned/current items and full catalog results. In a project view or an open project chat (including one selected from the chat panel), `useDeploymentSelectorOverlay` (`apps/chat/src/components/DeploymentSelector/useDeploymentSelectorOverlay.tsx`) SHALL receive the project deployment filter: models remain available and the Models tab is unchanged, while only Quick Apps are offered as agents. The same filter SHALL reach `CatalogPicker` and `CatalogView` so browsing the full catalog cannot offer an incompatible application. This project-specific classification stays in the app, not `libs/catalog`; regular chats and fixed-model application previews remain unchanged.

The currently selected item is not dropped when it is `isHidden` — an existing conversation can still point at a model the operator hid afterwards (Issue #9183). Its row SHALL instead render disabled (it cannot be re-picked), carry the `deploymentSelector.unavailableLabel` translation key as its description, and offer no favorite toggle.

This filter SHALL be memoised on the favorites list and `pinnedItem`, and the search query SHALL be applied on top of the already-filtered list rather than over the raw favorites.

#### Scenario: Favorited application appears in an unrestricted selector

- **WHEN** the user has favorited an item mapped to `CatalogEntityType.Agent` whose membership includes Agent and the host applies no additional context filter
- **THEN** it appears as a selectable entry alongside favorited models

#### Scenario: Project selector filters agents without hiding models

- **WHEN** a user opens the selector or full catalog from a project view or an open project chat
- **THEN** models and Quick Apps remain available, including among favorites and pinned/current selections
- **AND** Custom Apps, Code Apps and other non-Quick Apps are not offered as agents

#### Scenario: Favorited model appears in the selector

- **WHEN** the user has favorited an item mapped to `CatalogEntityType.Model`
- **THEN** it appears as a selectable entry

#### Scenario: Favorited non-conversational entity is excluded

- **WHEN** the user has favorited an item mapped to `CatalogEntityType.Toolset` or `CatalogEntityType.Skill`
- **THEN** it does not appear in the selector

#### Scenario: Favorited MCP-only application is excluded

- **WHEN** the user has favorited an application with `catalogTabs: [CatalogEntityType.Toolset]`
- **THEN** it does not appear in the selector

#### Scenario: Hidden currently-selected model is shown as unavailable

- **WHEN** `selectedItem` has `isHidden: true`
- **THEN** the "Currently selected" row is disabled, shows "Unavailable", has no add-to-favorites button, and clicking it does not call `onSelect`

#### Scenario: Search applies to the conversational subset

- **WHEN** the user types a query that would also match a favorited toolset
- **THEN** the toolset is still absent, because filtering by membership happens before the query is applied

### Requirement: A multi-model deployment row shows a divider and a chevron

In both selector surfaces this capability spans — the production overlay panel
(`DeploymentSelectorPanel.tsx`) and the built-in compact dropdown (`useModelSelector`'s `Dropdown
items=` path) — a row whose deployment offers two or more orchestrator model options (per the
`orchestrator-model-selection` capability) SHALL render a divider and a trailing chevron after its
name/version. A row whose deployment offers no options, or exactly one, SHALL render with neither.

#### Scenario: Multi-model row shows a divider and chevron

- **WHEN** a favorites-list or built-in-dropdown row's deployment has two or more orchestrator model options
- **THEN** the row renders a divider and a trailing chevron after its name/version

#### Scenario: Single-model or no-options row has no affordance

- **WHEN** a row's deployment has no `orchestrator_model` options, or exactly one
- **THEN** the row renders with no divider and no chevron, unchanged from today

### Requirement: Clicking a multi-model row runs the deployment with its current pick

Clicking the row itself (away from the chevron) SHALL select and run that deployment with whichever
orchestrator model is currently picked for it, exactly like clicking any other row.

#### Scenario: Clicking the row runs the deployment with its current model

- **WHEN** the user clicks a multi-model row away from its chevron
- **THEN** that deployment becomes selected and runs with whatever orchestrator model is currently picked for it (the default, if none was picked yet)

### Requirement: The chevron opens a "Use with" submenu

Opening the chevron (hover or click on desktop) SHALL open a "Use with" submenu listing the
deployment's model options, each row built from the kit's `EntityIdentity` component, with the
current pick marked the same way the host surface already marks a selected item
(`MenuItemMark.Check` in the built-in dropdown, `MenuItemMark.Tint` in the overlay panel).

#### Scenario: Opening the chevron lists the deployment's models

- **WHEN** the user hovers (desktop) or clicks the chevron
- **THEN** a "Use with" submenu opens listing every orchestrator model option, each with its title and icon via `EntityIdentity`, with the current pick marked

### Requirement: Picking a model in the submenu updates the deployment's pick

Choosing a model in the "Use with" submenu SHALL select that deployment (if not already selected)
and set it as the current orchestrator model pick, then close both the submenu and its parent menu.

#### Scenario: Picking a model in the submenu

- **WHEN** the user chooses an option from the "Use with" submenu
- **THEN** that deployment becomes selected, its orchestrator model pick becomes the chosen option, and the submenu and parent menu both close

### Requirement: A multi-model deployment row's chevron opens a stacked "Use with" view (mobile)

On mobile, where the selector is presented through a bottom sheet (`ModelSelectorBottomSheet` or
the `modelPickerOverlay` content inside `BottomSheetShell`), tapping a multi-model row's chevron
SHALL navigate to a stacked bottom-sheet view listing the deployment's orchestrator model options —
the same stacked-navigation pattern `chat-input-tools-menu`'s mobile Tools view already uses — with
a back control returning to the row list.

#### Scenario: Tapping the chevron opens a stacked model list

- **WHEN** the user taps a multi-model row's chevron in the mobile bottom sheet
- **THEN** a stacked view appears listing that deployment's orchestrator model options, with a back control

#### Scenario: Back control returns to the row list

- **WHEN** the user taps the back control in the stacked model list
- **THEN** the view returns to the main deployment list

### Requirement: Tapping a multi-model row (mobile) runs it with its current pick

Tapping the row itself, away from the chevron, SHALL run the deployment with its current
orchestrator model pick, the same as the desktop click behavior.

#### Scenario: Tapping the row runs the deployment with its current model

- **WHEN** the user taps a multi-model row away from its chevron, in the mobile bottom sheet
- **THEN** that deployment becomes selected and runs with whatever orchestrator model is currently picked for it

### Requirement: Accessibility for the "Use with" submenu

The chevron trigger SHALL carry `aria-haspopup="menu"` and `aria-expanded` reflecting the submenu's
visibility. Arrow keys SHALL move between model rows inside an open submenu; Enter/Space SHALL pick
the focused row; Escape SHALL close the submenu and return focus to the chevron. The chevron icon
SHALL be `aria-hidden`.

#### Scenario: Keyboard pick

- **WHEN** the user focuses a model row in the submenu and presses Enter or Space
- **THEN** that model becomes the pick, and the submenu closes

#### Scenario: Escape closes the submenu

- **WHEN** the user presses Escape while the submenu is open
- **THEN** the submenu closes and focus returns to the chevron

### Requirement: RTL support for the "Use with" submenu

The submenu SHALL use logical Tailwind CSS properties (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`,
`end-*`) for directional spacing and positioning, matching `chat-input-tools-menu`'s submenu. The
chevron SHALL be mirrored in RTL with `rtl:scale-x-[-1]`.

#### Scenario: RTL layout

- **WHEN** the document direction is RTL
- **THEN** the submenu opens from the inline-start side of the row and the chevron is mirrored

### Requirement: i18n keys for the "Use with" submenu and pill tooltip

Two keys SHALL be added under the existing `deploymentSelector.*` namespace in
`apps/chat/src/i18n/locales/en.json`, referenced through `DeploymentSelectorI18nKeys`.

#### Scenario: New keys and defaults

- **WHEN** `apps/chat/src/i18n/locales/en.json` is inspected after this change
- **THEN** it defines `deploymentSelector.useWithLabel` = `"Use with"` (the submenu/stacked-view heading and chevron accessible name) and `deploymentSelector.agentModelTooltip` = `"Agent: {{agentName}} / Model: {{modelName}}"` (the pill tooltip template)

#### Scenario: Tooltip uses the translated template

- **WHEN** the active locale translates `deploymentSelector.agentModelTooltip`
- **THEN** the pill tooltip is built from that translated template with the agent and model names interpolated

---

### Requirement: The version label gets the row width the name leaves

A selector row renders the entity name followed by its version label. Because favorited agents routinely repeat a name (`DIAL ChatHub`, `DIAL ChatHub v2`), the version is often the only part of the row that tells two entries apart, so it SHALL NOT be capped at a fixed fraction of the row width.

`DeploymentSelectorPanel.tsx` SHALL lay the pair out in a wrapping flex line: the name keeps its natural width and truncates with its overflow tooltip when it alone exceeds the row, and the version takes the width the name leaves. When the pair no longer fits on one line, the version SHALL move onto a line of its own at full width rather than truncate — the row grows, and nothing is hidden behind a hover.

The version SHALL therefore carry no `max-w-*` cap and no `truncate`. This is a deliberate departure from the fixed-height rules used for cards and headers: `ItemHeader` caps the version at 30% of the row, and `AppIdentity` (catalog and Favorites cards) gives the name the whole row and puts the version on the meta row below it, on one line and truncated with its overflow tooltip. In Browse cards (`AppIdentity` size `sm`) the name wraps onto at most two lines (`line-clamp-2`, via the lib's `ClampedName`) and no type label is drawn above it; in Favorites cards (size `lg`) the type label stays, the name stays on one line (the kit `Highlight` with `maxLines={1}`), the version shares its row with the favorite star only, and no last-used time is shown. Either shows the full name in a tooltip only once it is clipped. The catalog list's Name cell (`NameCellRenderer`) wraps a long name the same way within its 60px row instead of truncating it to one line ([#9121](https://github.com/epam/ai-dial-chat/issues/9121)). A selector row is `h-auto` and can spend a second line instead.

#### Scenario: A version that fits is shown in full

- **WHEN** a row's name and version together fit the row width
- **THEN** both render on one line in full, with no ellipsis on the version, whatever fraction of the row the version occupies

#### Scenario: A version that does not fit wraps instead of truncating

- **WHEN** a row's name and version together exceed the row width
- **THEN** the version wraps onto its own line and stays fully readable without hovering, which is the only behaviour available on a touch device

#### Scenario: An empty version renders no element

- **WHEN** an item's `version` is an empty string
- **THEN** no version element is rendered, and the row is the name alone
