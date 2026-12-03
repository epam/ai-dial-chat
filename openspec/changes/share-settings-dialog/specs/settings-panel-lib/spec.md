## ADDED Requirements

### Requirement: Extensions table shows a row skeleton while loading

`ExtensionsSection` SHALL accept an optional `isLoading?: boolean` (default `false`) and
`ExtensionsLabels` SHALL gain an optional `loadingLabel?: string` (English default
`'Loading extensions'`). While `isLoading` is true:

- the `role="table"` container and its header row SHALL stay rendered and unshimmered;
- the row group slot SHALL render exactly one kit `SkeletonShimmer`, mounted on
  `useSkeletonTiming(isLoading).showPlaceholder` with its `placeholderClassName`, whose `label` is
  `loadingLabel` only while `showSkeleton` is true;
- inside it, `skeletonRowCount` rows (optional prop, default `1`) SHALL mirror a service row in
  the same grid template (`EXTENSIONS_GRID_COLUMNS`): a `SkeletonVariant.Circular` circle at the
  avatar's size with `SkeletonTone.Sunken`, a name bar (`SkeletonTone.Sunken`) and two description
  bars (`SkeletonTone.Base`), all `SKELETON_BAR_HEIGHT` with `SKELETON_BAR_CLASS_NAME` and fixed
  widths from `SKELETON_BAR_WIDTHS`; the action cell SHALL stay empty;
- real rows SHALL render only on `showContent`, with `contentClassName` applied.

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
