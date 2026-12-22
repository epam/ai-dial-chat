# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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

---

### Requirement: Clicking a multi-model row runs the deployment with its current pick

Clicking the row itself (away from the chevron) SHALL select and run that deployment with whichever
orchestrator model is currently picked for it, exactly like clicking any other row.

#### Scenario: Clicking the row runs the deployment with its current model

- **WHEN** the user clicks a multi-model row away from its chevron
- **THEN** that deployment becomes selected and runs with whatever orchestrator model is currently picked for it (the default, if none was picked yet)

---

### Requirement: The chevron opens a "Use with" submenu

Opening the chevron (hover or click on desktop) SHALL open a "Use with" submenu listing the
deployment's model options, each row built from the kit's `EntityIdentity` component, with the
current pick marked the same way the host surface already marks a selected item
(`MenuItemMark.Check` in the built-in dropdown, `MenuItemMark.Tint` in the overlay panel).

#### Scenario: Opening the chevron lists the deployment's models

- **WHEN** the user hovers (desktop) or clicks the chevron
- **THEN** a "Use with" submenu opens listing every orchestrator model option, each with its title and icon via `EntityIdentity`, with the current pick marked

---

### Requirement: Picking a model in the submenu updates the deployment's pick

Choosing a model in the "Use with" submenu SHALL select that deployment (if not already selected)
and set it as the current orchestrator model pick, then close both the submenu and its parent menu.

#### Scenario: Picking a model in the submenu

- **WHEN** the user chooses an option from the "Use with" submenu
- **THEN** that deployment becomes selected, its orchestrator model pick becomes the chosen option, and the submenu and parent menu both close

---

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

---

### Requirement: Tapping a multi-model row (mobile) runs it with its current pick

Tapping the row itself, away from the chevron, SHALL run the deployment with its current
orchestrator model pick, the same as the desktop click behavior.

#### Scenario: Tapping the row runs the deployment with its current model

- **WHEN** the user taps a multi-model row away from its chevron, in the mobile bottom sheet
- **THEN** that deployment becomes selected and runs with whatever orchestrator model is currently picked for it

---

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

---

### Requirement: RTL support for the "Use with" submenu

The submenu SHALL use logical Tailwind CSS properties (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`,
`end-*`) for directional spacing and positioning, matching `chat-input-tools-menu`'s submenu. The
chevron SHALL be mirrored in RTL with `rtl:scale-x-[-1]`.

#### Scenario: RTL layout

- **WHEN** the document direction is RTL
- **THEN** the submenu opens from the inline-start side of the row and the chevron is mirrored

---

### Requirement: i18n keys for the "Use with" submenu and pill tooltip

Two keys SHALL be added under the existing `deploymentSelector.*` namespace in
`apps/chat/src/i18n/locales/en.json`, referenced through `DeploymentSelectorI18nKeys`.

#### Scenario: New keys and defaults

- **WHEN** `apps/chat/src/i18n/locales/en.json` is inspected after this change
- **THEN** it defines `deploymentSelector.useWithLabel` = `"Use with"` (the submenu/stacked-view heading and chevron accessible name) and `deploymentSelector.agentModelTooltip` = `"Agent: {{agentName}} / Model: {{modelName}}"` (the pill tooltip template)

#### Scenario: Tooltip uses the translated template

- **WHEN** the active locale translates `deploymentSelector.agentModelTooltip`
- **THEN** the pill tooltip is built from that translated template with the agent and model names interpolated
