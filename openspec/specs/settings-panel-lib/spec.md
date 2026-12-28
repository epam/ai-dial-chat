# settings-panel-lib Specification

## Purpose

Defines `libs/settings-panel` (npm package `@epam/ai-dial-settings-panel`): a presentational,
props-only vertical settings-navigation panel component with vertical ARIA tablist keyboard
behavior, plus the library-isolation and scaffolding contract that keeps it free of app-specific
i18n, routing, and API-client dependencies.

## Requirements

### Requirement: Presentational settings panel component
The system SHALL provide a new library `libs/settings-panel` (npm package
`@epam/ai-dial-settings-panel`) exporting the presentational component `SettingsPanel`
(alongside its prop types and the `SETTINGS_PANEL_CLASS` public class-name map) and, since the
Extensions extraction, the presentational `ExtensionsSection` services table with its prop types
(see the extensions requirement below), that renders a
vertical list of icon + label rows under an optional section header, with the active row visually
highlighted. The component SHALL accept only props — no `react-i18next`, no
`apps/chat/src/server-api/*` import, no routing, no host-specific icon choices baked in.

```ts
interface SettingsPanelItem {
  id: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
}
interface SettingsPanelProps {
  items: SettingsPanelItem[];
  activeId: string;
  onSelect: (id: string) => void;
  sectionLabel?: string;
  ariaLabel?: string;
  styles?: SettingsPanelStyles; // { typography?: SettingsPanelTypography }
  className?: string;
}
```

Row colors (inactive, hover, active, focus ring) come from the UI kit's vertical `Tabs` and are
not overridable through `SettingsPanel` props. The section header typography defaults to
`dial-h1-text`, overridable via `styles.typography.sectionLabelClassName`.

`sectionLabel` both renders the visible header and names the tablist. A host that places the panel
under a heading of its own (a dialog title) SHALL omit `sectionLabel` and pass `ariaLabel`, which
the panel forwards to the kit `Tabs` as the tablist's accessible name without rendering a header.

#### Scenario: Rendering the item list
- **WHEN** the panel is given `items` with one active id and one or more disabled items
- **THEN** it renders one row per item, highlights the row matching `activeId`, and renders
  disabled items in a visually dimmed, unclickable state

#### Scenario: Selecting an enabled row
- **WHEN** a user clicks or activates (Enter/Space) an enabled row that is not the active one
- **THEN** `onSelect` is called once with that row's `id`

#### Scenario: Disabled rows do not fire onSelect
- **WHEN** a user clicks a `disabled: true` row
- **THEN** `onSelect` is not called and the active row does not change

#### Scenario: Naming the list without a visible header
- **WHEN** the panel is given `ariaLabel` and no `sectionLabel`
- **THEN** the `role="tablist"` is named by `ariaLabel` and no header text is rendered

---

### Requirement: Vertical ARIA tablist keyboard behavior
The panel SHALL expose `role="tablist"` with `aria-orientation="vertical"` on the list container and
`role="tab"` with `aria-selected` on each row, following the automatic-activation ARIA tabs pattern:
only the active row is in the tab order, `ArrowUp`/`ArrowDown` move both focus and selection between
enabled rows (wrapping at the ends), `Home`/`End` jump to the first/last enabled row, and disabled
rows carry the native `disabled` attribute and are skipped entirely by arrow navigation. This
behavior is delegated to the UI kit's `Tabs` with `orientation={TabOrientation.Vertical}`.

#### Scenario: Arrow key navigation skips disabled rows
- **WHEN** a user focuses an enabled row and the adjacent row in the arrow-key direction is disabled
- **THEN** focus and selection move to the next enabled row in that direction, skipping the disabled
  one

#### Scenario: Only the active row is tab-reachable
- **WHEN** the panel renders with one active row
- **THEN** only that row has `tabIndex={0}`; every other row (enabled or disabled) has `tabIndex={-1}`
  (when `activeId` names a disabled row, the first enabled row holds the tab stop instead)

---

### Requirement: Library isolation and scaffolding
The lib SHALL be tagged `"type:ui"` (plus `"publishable"`) under `nx.tags` in its `package.json`
(matching `libs/share`, `libs/prompts`, `libs/prompt-editor`) and declare `peerDependencies`
limited to `react`, `@epam/ai-dial-chat-shared`, and `@epam/ai-dial-ui-kit` — no dependency on
any other hand-authored lib or on `apps/*`. It exports `./styles.css` (`./dist/index.css`). It SHALL include the required `package.json` fields
(`license: "Apache-2.0"`, a plain-English `description`) and a `README.md` documenting the
component's props and a usage example, per `.claude/rules/libs.md`. A `tsconfig.base.json` path
alias (`@epam/ai-dial-settings-panel/*`) SHALL resolve to `./libs/settings-panel/*`.

#### Scenario: No forbidden imports
- **WHEN** the lib's source is scanned
- **THEN** it contains no import of `react-i18next`, `apps/chat/src/server-api/*`, generated API
  client types, or any hand-authored `libs/*` package other than `@epam/ai-dial-chat-shared`

#### Scenario: Consuming app resolves labels and icons
- **WHEN** `apps/chat` builds the panel's `items` prop (in `apps/chat/src/hooks/useSettingsTabConfig.tsx`,
  rendered by `SettingsPage`)
- **THEN** each `label` is already translated via `useTranslation` and each `icon` is a
  `@tabler/icons-react` element resolved in `apps/chat`, not inside the lib

---

### Requirement: Presentational extensions services table component
The lib SHALL export `ExtensionsSection` — the Extensions services table shell: the
`role="table"` container, the header row (Name / Description column headers in
`dial-caption-lead-semi-text` plus the visually empty Actions column header whose
`sr-only` localized label keeps it announced), the shared desktop grid template
(`EXTENSIONS_GRID_COLUMNS`, bounded action track so the header and rows stay column-aligned),
and one row per `ExtensionServiceItem` (square `InitialsAvatar` with an optional corner warning
badge carrying its localized tooltip and `role="img"` accessible name, the display name, the
description, and a host-supplied trailing `action` node). All user-visible strings, the warning
flag, and the action SHALL arrive via props — `labels` for the table shell, per-row fields for
everything row-specific; the lib holds no i18n, no service state, and no login/logout knowledge.
Colors and typography SHALL be overridable through `styles` (CSS custom properties and class
overrides) following the `ModelLimitsSection` pattern in `libs/usage-dashboard`.

The lib SHALL declare `@tabler/icons-react` as a `dependency` (the warning badge glyph);
`peerDependencies` stay limited to `react`, `@epam/ai-dial-chat-shared`, and
`@epam/ai-dial-ui-kit`.

```ts
interface ExtensionServiceItem {
  id: string;
  displayName: string;
  description: string;
  isWarningVisible: boolean;
  limitedAccessLabel?: string;
  limitedAccessTooltipTitle?: string;
  limitedAccessTooltipDescription?: string;
  action: ReactNode;
}
interface ExtensionsLabels {
  tableAriaLabel: string;
  nameColumnLabel: string;
  descriptionColumnLabel: string;
  actionsColumnLabel: string;
}
interface ExtensionsSectionProps {
  rows: ExtensionServiceItem[];
  labels: ExtensionsLabels;
  styles?: ExtensionsStyles; // { colors?, typography? }
}
```

#### Scenario: Table shell renders from props
- **WHEN** `ExtensionsSection` is given `rows` and `labels`
- **THEN** it renders the ARIA table with its accessible name, the Name and Description column
  headers, the `sr-only` Actions column header, and one row per item in display order

#### Scenario: Warning badge and action stay host-driven
- **WHEN** a row renders with `isWarningVisible: false` and a host-supplied `action`
- **THEN** the avatar carries no warning badge, the action renders in the trailing cell, and an
  `isWarningVisible: true` row renders the decorative warning glyph on the avatar's corner while
  a row with `limitedAccessLabel` set renders the red limited-access `Badge` in the trailing cell
  instead of the `action`, with the tooltip title/description strings and the `Badge`'s
  `aria-describedby`-linked screen-reader description all host-supplied

#### Scenario: The consuming tab stays the host of state and strings
- **WHEN** `apps/chat` renders the Extensions tab
- **THEN** the tab (`apps/chat/src/pages/SettingsPage/ExtensionsTab/ExtensionsTab.tsx`) resolves
  every label via `useTranslation`, derives the row, the warning flag, and the action from the
  offline-credentials gate/auth state, and passes them to `ExtensionsSection` as props — the lib
  imports no i18n, no server-API wrapper, and no gate hook

### Requirement: Presentational package selector component

`libs/settings-panel` SHALL export the presentational budget components of the Budget Assignments tab, replacing
the former `PackageSelector`/`PackageCard` pick group:

- `BudgetCardList` (with the `BudgetCard` it renders): the read-only budget cards;
- `BudgetAssignments`: the Assignments rows (Chats, Scheduled tasks), their compact selectors (each with a Default
  option the host names) or read-only text, and the "Change for each task" link; it has no loading skeleton of its own;
- `TaskBudgetList`: the "Budget for each task" subview, with a read-only mode and a banner slot the host fills with
  its access banner;

with their prop types (`*Props`, `*Labels`, `*Colors`, `*Typography`/`*ClassName`), the item types (card item,
progress, icon tint, budget option, task row), the `BudgetStatus` enum (renamed from `PackageStatus`, same members)
and a `BUDGET_ASSIGNMENTS_CLASS` public class-name map replacing `PACKAGE_SELECTOR_CLASS`. The requirements of the
capability `settings-package-tab` describe what they render. The rename is a breaking change of the lib's public
API and SHALL be called out in `libs/settings-panel/README.md`.

The components SHALL take only props: prepared and formatted values (amounts, percent, dates, projection, tint
pairs, slice lines, options, task rows with their `taskHref`, loading and access flags), drafted values and typed
callbacks (`onChatsChange`, `onScheduledTasksChange`, `onTaskChange`, `onResetToDefault`, `onOpenTaskList`,
`onBack`, `onRetry`). They SHALL NOT import `@epam/ai-dial-chat-hooks`, the generated API client or
`react-i18next`, and SHALL NOT know DIAL Core, DIAL Scheduler, routes or any endpoint. Every string comes from a
`*Labels` prop with an English default, and every colour from a `*Colors` prop as a `--sp-budget-*` custom property
(replacing `--sp-package-*`) with a `var(--…, fallback)` default.

#### Scenario: The lib knows no budgets endpoint

- **WHEN** the sources of `libs/settings-panel` are inspected
- **THEN** they import nothing from `@epam/ai-dial-chat-hooks` or `@epam/ai-dial-chat-api-client`, build no URL, and report every change only through their callbacks

#### Scenario: Read-only subview takes the host banner

- **WHEN** the host renders `TaskBudgetList` with its read-only flag set and a banner element
- **THEN** the banner renders above the rows, every task value renders as text, and no selector or "Reset to default" action renders

### Requirement: Extensions table shows a row skeleton while loading

`ExtensionsSection` SHALL accept an optional `isLoading?: boolean` (default `false`) and
`ExtensionsLabels` SHALL gain an optional `loadingLabel?: string` (English default
`'Loading extensions'`). While `isLoading` is true:

- the `role="table"` container and its header row SHALL stay rendered and unshimmered;
- the row group slot SHALL render exactly one kit `SkeletonShimmer`, mounted on
  `useSkeletonTiming(isLoading, { crossfade: true }).showPlaceholder` with its `placeholderClassName`, whose `label` is
  `loadingLabel` only while `showSkeleton` is true;
- inside it, `skeletonRowCount` rows (optional prop, default `1`) SHALL mirror a service row in
  the same grid template (`EXTENSIONS_GRID_COLUMNS`): a `SkeletonVariant.Circular` circle at the
  avatar's size with `SkeletonTone.Sunken`, a name bar whose width cycles `SKELETON_BAR_WIDTHS` and whose tone alternates
  `SkeletonTone.Sunken` and `SkeletonTone.Base` by row, and two description bars (`SkeletonTone.Base`,
  full width then `SKELETON_BAR_WIDTHS[1]`), all `SKELETON_BAR_HEIGHT` with `SKELETON_BAR_CLASS_NAME`;
  the action cell SHALL stay empty;
- real rows SHALL render only on `showContent`, inside one wrapper that stays mounted and carries
  `contentClassName`, while the row group slot is `relative` so the fading skeleton lies over them.

The component SHALL NOT render a `Spinner`, an empty state or a visible loading caption. It uses
no hand-rolled timers, colours or keyframes; tones and sizes come from kit exports
(`@epam/ai-dial-ui-kit` `^0.17.0`, already the lib's peer range). Layout uses logical properties
only and the skeleton draws no directional icon, so RTL needs no mirroring.

#### Scenario: Loading keeps the header and shows one shimmer

- **WHEN** `ExtensionsSection` renders with `isLoading` and the skeleton delay has elapsed
- **THEN** the table still exposes its Name, Description and sr-only Actions column headers, the row group contains one busy shimmer region, and a status region announces `labels.loadingLabel`

#### Scenario: A fast load never flashes the skeleton

- **WHEN** `isLoading` turns false before `SKELETON_DELAY_MS`
- **THEN** no skeleton is drawn, no loading text is announced, and the rows render

#### Scenario: The status region is the same node across the load

- **WHEN** the skeleton becomes visible after the delay
- **THEN** the status region that carries the label is the same node that was mounted at the start of the load

#### Scenario: Default label is English

- **WHEN** `labels.loadingLabel` is omitted
- **THEN** the announced text is `'Loading extensions'`

### Requirement: Extensions row action button

The lib SHALL export the string enum `ExtensionServiceActionKind` (`None = 'none'`,
`LogIn = 'log-in'`, `LogOut = 'log-out'`) and the component `ExtensionServiceAction` with props
`{ kind: ExtensionServiceActionKind; labels?: ExtensionServiceActionLabels; isLoggingIn?: boolean;
isDisabled?: boolean; onLogIn?: () => void; onLogOut?: () => void; className?: string }`, where
`ExtensionServiceActionLabels` is `{ logIn?: string; loggingIn?: string; logOut?: string }`, each falling
back to its English default (`'Log in'`, `'Logging in…'`, `'Log out'`).

- `LogOut` renders the kit 2.0 `Button` with `ButtonVariant.Danger`,
  `ButtonAppearance.Outlined` and `IconLogout` before the label.
- `LogIn` renders `ButtonVariant.Neutral` with `IconLogin`, the `loggingIn` label and disabled
  while `isLoggingIn`.
- `None` renders nothing.

Icons carry `aria-hidden`, `size={DIAL_ICON_SIZE.SM}` and `stroke={DIAL_KIT_ICON_STROKE}`; the
text label is the accessible name. The component holds no login/logout state and calls only the
host callbacks. Hosts pass it as `ExtensionServiceItem.action`.

#### Scenario: Log out renders the danger outlined button

- **WHEN** `ExtensionServiceAction` renders with `kind: LogOut`
- **THEN** a button named by `labels.logOut` is shown and activating it calls `onLogOut` once

#### Scenario: Log in is disabled while in flight

- **WHEN** it renders with `kind: LogIn` and `isLoggingIn`
- **THEN** the button is disabled and named by `labels.loggingIn`, and activating it does not call `onLogIn`

#### Scenario: None renders nothing

- **WHEN** it renders with `kind: None`
- **THEN** no button is in the document

### Requirement: Settings dialog shell

The lib SHALL export `SettingsDialog`, the Settings dialog layout both hosts render, with props
`{ title: string; items: SettingsPanelItem[]; activeId: string; onSelect: (id: string) => void;
mainButtons?: PopupProps['mainButtons']; onClose: () => void; isDismissBlocked?: boolean;
labels?: SettingsDialogLabels; colors?: SettingsDialogColors; className?: string; children: ReactNode }`, where
`SettingsDialogLabels` is `{ closeAriaLabel?: string }` (omitted, the kit `Popup` default `'Close dialog'` applies)
and `SettingsDialogColors` is `{ railBackground?: string }` (fallback `--bg-layer-base`).

It SHALL render the kit 2.0 `Popup` (`open`, `size={PopupSize.Lg}`, header `title`, accessible
name `title`) with the dimensions and layout `apps/chat` `SettingsModal` uses today: a
`SettingsPanel` rail (`ariaLabel` = `title`) flush under the header divider at 240px on desktop,
and the active section beside it in a scrollable column. On a phone the rail SHALL be hidden when
`items` has fewer than two entries. While `isDismissBlocked` is true the header close control is
hidden, outside clicks do not close, and `onClose` is not called by Escape; `onSelect` remains the
host's to guard. The dialog owns no section state, no Save/Cancel policy and no i18n: the host
supplies the buttons, the active id and the section content.

The lib SHALL also export `SettingsFieldGroup` (`{ title: string; children: ReactNode;
titleClassName?: string; colors?: SettingsFieldGroupColors }`, `titleColor` falling back to `--text-primary`), an `<h3>` in `dial-small-semi-text` (overridable through
`titleClassName`) over a 400px, `max-w-full` column with a 20px gap, and the constant
`SETTINGS_SELECT_LIST_CLASS_NAME` (`'border border-tertiary'`) that hosts pass to kit `Select`
`listClassName` in that column until the kit's overlay draws its own border.

Layout uses logical properties only (`border-e`, `ps-*`), so the rail sits on the inline-start side
in RTL without extra classes.

#### Scenario: Host content renders beside the rail

- **WHEN** `SettingsDialog` renders with two items, `activeId` of the second and a child section
- **THEN** the dialog is named by `title`, the tablist marks the second tab selected, the child section is visible, and the footer shows the host's `mainButtons`

#### Scenario: Blocked dismissal keeps the dialog open

- **WHEN** `isDismissBlocked` is true and the user presses Escape or clicks the overlay
- **THEN** `onClose` is not called and no header close control is rendered

#### Scenario: Field group renders a heading over its fields

- **WHEN** `SettingsFieldGroup` renders with `title` and two fields
- **THEN** a level-3 heading named `title` precedes both fields
