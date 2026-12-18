# User Menu

## Purpose

The avatar dropdown pinned to the bottom of the desktop navigation rail: the identity header, the single-select preference submenus and optional one-shot actions the host supplies, the Settings entry, and Log out.

## Overview

`UserMenu` (`libs/navigation-panel/src/components/UserMenu/UserMenu.tsx`) is a presentational library component. It renders an avatar trigger and a dropdown assembled from host-provided `profile`, a `groups` array of single-select preference submenus, an optional `actions` array of one-shot entries, and the `onSettings` / `onLogout` callbacks. The library owns the menu's order and dividers; the host (`apps/chat/src/components/Navigation/SidebarNavigation.tsx`) owns which groups and actions exist, whether Settings is offered, and every label. The app passes one action, "Reset tour progress", while the onboarding tour has hints.

A Logout confirmation dialog guards the logout action.

---

## Requirements

### Requirement: Avatar trigger opens the dropdown

`UserMenu` SHALL render the kit `Button` carrying `aria-label={labels.trigger}` — the host passes `t('auth.signedInAs', { email })` — with `iconBefore` set to the `UserAvatar` and `tooltipProps={{ tooltip: profile.email, hideTooltip: isTooltipHidden }}`, so the email tooltip is attached to the button itself. The button SHALL open a `Dropdown` with `placement="top-end"` and `matchReferenceWidth={false}`. This is the `UserMenuTriggerVariant.Avatar` trigger, the default when `triggerVariant` is omitted.

`UserMenu` itself has no viewport logic. Placement is the host's: `SidebarNavigation` renders `UserMenu` as `NavigationSidebar`'s `userMenu` slot, in the desktop column and in the mobile drawer. A library host that composes `NavigationPanel` passes it as the rail's `footer`, and one that composes `NavigationSheet` uses the sheet's own profile page.

`UserMenu` SHALL additionally be suppressed by the host when `OverlayFeature.HideUserMenu` is enabled, or when the user is not authenticated.

i18n keys: `auth.signedInAs`, `auth.userAvatar`, `buttons.logOut`, `basic.settings`

#### Scenario: User menu is absent on mobile
- **WHEN** the viewport is mobile
- **THEN** the user menu is in the drawer's footer, so it is reachable only while the drawer is open (the scenario's name predates the drawer)

#### Scenario: Trigger names the signed-in user
- **WHEN** the navigation sidebar is rendered for an authenticated user
- **THEN** a button whose accessible name contains `t('auth.signedInAs', { email })` is present in its footer

### Requirement: Menu item order

`UserMenu` SHALL assemble its dropdown items in exactly this order:

1. `identity` — a `DropdownItemType.PlainText` row (see below), present unless the host passes
   `isIdentityHidden`.
2. One item per entry of `groups` whose `options` array is non-empty, in the order given, each
   rendered as a submenu via `DropdownItem.children`.
3. `divider-1` — a single `DropdownItemType.Divider`, present only when at least one item (the
   identity row or a group) precedes it.
4. One item per entry of `actions`, in the supplied order.
5. `settings` — present only when the host passes `onSettings`.
6. `logout` — always present, last.

There is at most **one** divider, and it sits **after** the preference groups, separating them from
the actions, Settings and Log out. The dropdown SHALL NOT open on a divider. A group whose `options` array is
empty is dropped entirely, so a host that supplies no groups or actions yields
`identity → divider → [settings] → logout`. A host that also passes `isIdentityHidden` yields
`[settings] → logout`.

`Navigation` passes `groups={languageGroup ? [languageGroup] : undefined}` — `undefined` in every
shipping build, since only one locale ships — and passes `onSettings` unless
`OverlayFeature.HideSettingsPage` is enabled, so the rendered menu is
`identity → divider → Settings → Log out` (or `identity → divider → Log out` when the overlay hides
the settings page). With `OverlayFeature.HideUserMenuIdentity` enabled it is `Settings → Log out`
(or `Log out` alone). While the client config has onboarding hints, "Reset tour progress" sits
between the divider and Settings (see "The app offers Reset tour progress").

#### Scenario: Desktop order in this app
- **WHEN** a signed-in user opens the dropdown
- **THEN** the items are, in order: identity header, a divider, Settings, Log out

#### Scenario: Empty groups are dropped
- **GIVEN** a group is supplied whose `options` array is empty
- **WHEN** the dropdown is rendered
- **THEN** no item is rendered for that group

#### Scenario: Settings is omitted when the host offers no handler
- **GIVEN** a host passes no `onSettings`
- **WHEN** the dropdown is rendered
- **THEN** no Settings item appears and Log out immediately follows the divider

#### Scenario: Hidden identity with no groups drops the divider
- **GIVEN** a host passes `isIdentityHidden` and no non-empty group
- **WHEN** the dropdown is rendered
- **THEN** the items are, in order: Settings (when `onSettings` is passed), Log out, with no divider

#### Scenario: Hidden identity with groups keeps the divider
- **GIVEN** a host passes `isIdentityHidden` and one non-empty group
- **WHEN** the dropdown is rendered
- **THEN** the items are, in order: the group's submenu, a divider, Settings (when `onSettings` is passed), Log out

---

### Requirement: Host-provided one-shot actions

`UserMenuProps` SHALL accept `actions?: NavigationMenuAction[]`. `NavigationMenuAction`, exported from `libs/navigation-panel/src/index.ts`, SHALL contain `id: string`, `label: string`, `icon?: ReactNode` and `onSelect: () => void`. The host supplies each translated label, optional decorative icon and behavior; the library SHALL NOT perform host-specific persistence, feature gating or integration work. No built-in action label or new app translation key is introduced.

Actions SHALL render as ordinary keyboard-accessible menu items, not submenus or selectable preference rows, with the existing menu typography and colors. They SHALL retain the supplied order and render when `isIdentityHidden` is true. The dropdown SHALL close before calling the selected action's `onSelect` once. Dismissal without selection SHALL NOT invoke any action. Omitted or empty `actions` SHALL leave the existing menu unchanged.

**RTL:** action rows inherit the menu's direction; the host supplies any required mirroring for its optional directional icons. `UserMenu` continues to have no viewport logic or language lookup.

#### Scenario: Actions precede Settings and Log out
- **GIVEN** a host supplies two actions
- **WHEN** the menu opens
- **THEN** the two action items appear in their supplied order after any divider and before Settings and Log out

#### Scenario: Selecting an action closes the menu first
- **GIVEN** the dropdown is open with a host-provided action
- **WHEN** the user selects it by pointer or keyboard
- **THEN** the menu closes before the action callback runs once

#### Scenario: Dismissal does not run an action
- **GIVEN** the dropdown is open with a host-provided action
- **WHEN** the user dismisses the menu without selecting an item
- **THEN** no action callback runs

### Requirement: The app offers Reset tour progress

`SidebarNavigation` SHALL pass `actions` to `UserMenu` with exactly one entry while `useAppConfig().config.onboardingHints` is non-empty, and `undefined` otherwise: `id: 'reset-tour'`, `label: t(NavigationI18nKeys.ResetTour)`, an `IconRefresh` icon (`DIAL_ICON_SIZE.SM`, `stroke={DIAL_KIT_ICON_STROKE}`, `aria-hidden`) and `onSelect: resetOnboardingTour`. The same entry is offered in the desktop sidebar and the mobile drawer.

`resetOnboardingTour` (`apps/chat/src/utils/onboarding-tour-reset.ts`) SHALL write an empty list to the `seenOnboardingHints` local-storage key, logging a warning instead of throwing when the storage is blocked, and SHALL then dispatch `ONBOARDING_TOUR_RESET_EVENT` on `window`. The menu and the tour talk through this event, not through a shared module, because `OnboardingHints` is lazy-loaded and the menu SHALL NOT import it.

`OnboardingHints` (`apps/chat/src/components/OnboardingHints/OnboardingHints.tsx`) SHALL subscribe to the event with `subscribeToOnboardingTourReset`. On each reset it SHALL clear its seen ids and give the tour view a new `key`, so the tour remounts: the tour keeps a closed flag until it remounts, and without the remount a tour the user closed in this session would stay closed. A tour that is not mounted yet reads the cleared storage when it mounts.

i18n keys: `navigation.resetTour`

#### Scenario: The action is offered while the tour has hints
- **GIVEN** the client config has at least one onboarding hint
- **WHEN** a signed-in user opens the dropdown
- **THEN** "Reset tour progress" appears after the divider and before Settings and Log out

#### Scenario: No tour, no action
- **GIVEN** the client config has no onboarding hints
- **WHEN** a signed-in user opens the dropdown
- **THEN** the menu is unchanged and no "Reset tour progress" item appears

#### Scenario: Selecting it restarts a skipped or closed tour
- **GIVEN** the user skipped the tour, or closed it with Escape
- **WHEN** the user selects "Reset tour progress"
- **THEN** `seenOnboardingHints` is `[]` and the tour starts again from its first hint on a page that shows it

#### Scenario: Blocked storage still restarts a mounted tour
- **GIVEN** writing to local storage throws
- **WHEN** the user selects "Reset tour progress"
- **THEN** a warning is logged, no error is thrown, and the mounted tour still restarts

### Requirement: User identity header

Unless the host passes `isIdentityHidden`, the first item SHALL be a non-interactive `DropdownItemType.PlainText` row showing `AvatarInitials` built from `profile.shortName` alongside `profile.displayName` rendered through `EllipsisTooltip`, so an over-long name truncates and reveals itself on hover.

`UserMenuProps` SHALL accept `isIdentityHidden?: boolean`, defaulting to `false`. When it is `true`, the identity row SHALL NOT be rendered. The trigger is unaffected: it keeps its avatar, its `Profile` display name, its email tooltip and its accessible name. `UserMenu` does not read overlay features itself. `SidebarNavigation` passes `isIdentityHidden` as `useUiFeature(OverlayFeature.HideUserMenuIdentity)`, in the desktop column and in the mobile drawer.

#### Scenario: Identity header is not actionable
- **WHEN** the dropdown is open
- **THEN** its first row shows the avatar and display name as plain text
- **AND** the row is not focusable and activating it neither closes the menu nor triggers an action

#### Scenario: Display name truncates with tooltip
- **WHEN** the user's display name is too long to fit on one line
- **THEN** the name is truncated with an ellipsis and a tooltip shows the full name on hover

#### Scenario: The host hides the identity header
- **GIVEN** `UserMenu` renders with `isIdentityHidden`
- **WHEN** the dropdown is open
- **THEN** no row shows the avatar initials or the display name
- **AND** the trigger still shows the avatar (and, for `UserMenuTriggerVariant.Profile`, the display name) and keeps its accessible name

---

### Requirement: Settings entry

When the host passes `onSettings`, `UserMenu` SHALL render a `settings` item with `IconSettings` (`DIAL_ICON_SIZE.SM`, `aria-hidden`, `stroke={DIAL_KIT_ICON_STROKE}`) and the label `labels.settings`, placed between the divider and Log out.

The host SHALL pass `onSettings` unless `OverlayFeature.HideSettingsPage` is enabled, and its handler SHALL open the Settings dialog (it no longer navigates to `ROUTES.Settings`). `labels.settings` (`t('basic.settings')`) is always passed. The same entry is offered in the desktop sidebar and the mobile drawer.

#### Scenario: Settings navigates to the settings route
- **GIVEN** `OverlayFeature.HideSettingsPage` is not enabled
- **WHEN** the user activates the Settings item
- **THEN** the Settings dialog opens (the scenario's name predates the dialog)

#### Scenario: Settings is hidden by the overlay feature
- **GIVEN** `OverlayFeature.HideSettingsPage` is enabled
- **WHEN** the dropdown is rendered
- **THEN** no Settings item appears

### Requirement: Theme selection is not offered in the user menu

No Theme group SHALL be built. The `TODO` in `useNavigationMenuGroups` that recorded the intent to
reinstate one from `useThemeOptions` SHALL be **deleted**: the intent is discharged elsewhere, by the
theme selector in the Settings page's Preferences tab (`settings-preferences-tab`), which is
`useThemeOptions`' first call site.

The user menu SHALL NOT render a Theme item. `ThemeContext`'s resolved-versus-stored-preference
behaviour continues to be specified by the theming documentation rather than here.

#### Scenario: No Theme item is present
- **WHEN** the dropdown is rendered
- **THEN** no Theme item appears

#### Scenario: The reinstatement TODO no longer exists
- **WHEN** `useNavigationMenuGroups.tsx` is read
- **THEN** it carries no `TODO` about building a theme group, because `useThemeOptions` now has a
  real consumer

---

#### Scenario: Preferences-only choices and the budget caption are absent
- **WHEN** a signed-in user opens the account menu
- **THEN** no language or Send-on-Enter submenu is offered
- **AND** no budget package caption is shown under the user's name

#### Scenario: The deprecated identity feature leaves the header visible
- **GIVEN** an overlay host supplies `hide-user-menu-identity` and the account menu is otherwise enabled
- **WHEN** the user opens the account menu
- **THEN** the kit's identity header is still shown

### Requirement: Logout confirmation modal

`LogoutConfirmationModal` SHALL render a `ConfirmationPopup` with these props:

- `header={t(AuthI18nKeys.LogOutConfirmTitle)}`
- `description={t(AuthI18nKeys.LogOutConfirmDescription)}`
- `confirmLabel={t(ButtonsI18nKeys.LogOut)}`

Props: `isOpen`, `onClose`.

Confirming SHALL run `performLogout`, which lives in `useLogout` (`apps/chat/src/hooks/logout/useLogout.ts`) so that the unsaved-changes flow can reuse it. `performLogout` SHALL:

1. `await logout()`, logging and swallowing any failure so the client still tears down its session.
2. In overlay mode, `reset()` the auth state without navigating.
3. Outside overlay mode, perform a full document load with `window.location.replace(ROUTES.Login)` instead of a client-side navigate, and skip `reset()`. Two reasons:
   - A fresh `index.html` drops all in-memory state and references the current chunks (Issue #9254).
   - An `Unauthenticated` status would let `useAuthRedirect` race the navigation with a single-provider SSO redirect.

Cancelling and closing SHALL call `onClose` without logging out.

The Log out entry of `UserMenu` (in `SidebarNavigation`, on desktop and in the mobile drawer) SHALL open this modal only while no builder has unsaved changes (`useUnsavedChanges().hasUnsavedChanges` is `false`). While a builder is dirty, Log out SHALL instead open the shared "Discard unsaved changes?" dialog (see `builder-unsaved-changes-guard`):

- **Keep editing** cancels the logout.
- **Discard changes** runs `performLogout` directly, without this modal and without the browser's native unload prompt.

i18n keys: `auth.logOutConfirmTitle`, `auth.logOutConfirmDescription`, `buttons.logOut`

#### Scenario: Confirm logs out and returns to login
- **WHEN** the user confirms in the dialog and the app is not an overlay
- **THEN** `logout()` is awaited and the page is replaced with a full load of `ROUTES.Login` via `window.location.replace`, without calling `reset()`

#### Scenario: Confirm in overlay mode does not navigate
- **GIVEN** the app is running as an overlay
- **WHEN** the user confirms
- **THEN** `logout()` is awaited and the auth state is reset, but no navigation occurs

#### Scenario: A failed logout request still resets the client
- **WHEN** `logout()` rejects
- **THEN** the error is logged and the client still tears down its session — `reset()` in overlay mode, the full `ROUTES.Login` load otherwise

#### Scenario: Cancel closes without logging out
- **WHEN** the user clicks Cancel or presses Escape
- **THEN** the modal closes, `logout()` is not called, and the user remains on the current page

#### Scenario: Unsaved builder changes are asked about first
- **WHEN** a builder has unsaved changes and the user activates Log out
- **THEN** the "Discard unsaved changes?" dialog opens instead of this modal; Keep editing leaves the user signed in, and Discard changes logs out without opening this modal

### Requirement: Profile and compact trigger variants

`UserMenu` SHALL accept `triggerVariant?: UserMenuTriggerVariant`. The string enum has the members `Avatar = 'avatar'` (default), `Profile = 'profile'` and `Compact = 'compact'`.

`UserMenu` SHALL also accept an optional `caption?: string`: a host-resolved secondary line, for example the package the user picked. The lib does not know what the text means.

The `Profile` trigger SHALL render:
- the `UserAvatar`;
- `profile.displayName`, truncated with an ellipsis tooltip when it overflows;
- when `caption` is a non-empty string, the caption on a second line under the name, also truncated with an ellipsis tooltip when it overflows. Its color comes from a new `UserMenuColors.captionText` field (CSS variable with a `var(--text-secondary, …)` fallback). Its type class comes from a new `UserMenuTypography.captionClassName` field, defaulting to the kit's `dial-tiny-text`, one step below the name, as in the mockup. Both fields are listed in the lib README;
- a chevron that points up while the dropdown is open and down otherwise. It is decorative and `aria-hidden`; the open state is exposed by the trigger's `aria-expanded`.

The `Compact` and `Avatar` triggers SHALL ignore `caption`. The `Compact` trigger SHALL render the `UserAvatar` alone in a 40px pill, without the 60px square wrapper of the `Avatar` trigger.

Both SHALL keep the email tooltip and dropdown items of the `Avatar` trigger, and open the dropdown with `placement="top-start"`. `Compact` SHALL keep `aria-label={labels.trigger}`. `Profile` SHALL carry no `aria-label`. Its accessible name is the visible `profile.displayName`, then the `caption` when present, then `labels.trigger` as visually hidden text. Its avatar has an empty `alt`, so the name a voice-control user reads off the screen activates it (WCAG 2.5.3). `UserMenuTriggerVariant` SHALL be exported from `@epam/ai-dial-navigation-panel`.

**RTL:** the trigger lays out with logical properties, so the name and caption follow the avatar in reading order and align to the start edge. The chevron is vertical and is not mirrored.

#### Scenario: Expanded sidebar footer shows the user's name

- **WHEN** `UserMenu` renders with `triggerVariant={UserMenuTriggerVariant.Profile}` for a user whose display name is "Natalia Sudko"
- **THEN** the trigger shows the avatar and "Natalia Sudko", and its accessible name is "Natalia Sudko" followed by `t('auth.signedInAs', { email })`

#### Scenario: Caption under the name

- **WHEN** the `Profile` trigger renders for "Alex Doe" with `caption="Team A"`
- **THEN** "Team A" is shown under "Alex Doe", and the accessible name is "Alex Doe", "Team A", then the signed-in-as text

#### Scenario: Long caption truncates

- **WHEN** the caption does not fit the trigger width
- **THEN** it ends in an ellipsis and its full text is shown in a tooltip

#### Scenario: Empty caption renders no line

- **WHEN** `caption` is omitted or `""`
- **THEN** the trigger renders exactly as before

#### Scenario: Collapsed sidebar footer shows the avatar alone

- **WHEN** `UserMenu` renders with `triggerVariant={UserMenuTriggerVariant.Compact}`
- **THEN** the trigger shows only the avatar, its accessible name is still `t('auth.signedInAs', { email })`, and the dropdown opens at the start edge

#### Scenario: Default trigger is unchanged

- **WHEN** `UserMenu` renders without `triggerVariant`
- **THEN** it renders the avatar-only trigger with `placement="top-end"`, exactly as before

### Requirement: Preference groups are built by the app and passed by the sidebar

The submenus in the dropdown SHALL NOT be built by `UserMenu`. `useNavigationMenuGroups`
(`apps/chat/src/hooks/navigation/useNavigationMenuGroups.tsx`) builds them as `NavigationMenuGroup`
values — `{ id, label, icon, options }`, each option carrying `{ id, label, isActive, onSelect }` —
and `SidebarNavigation` passes them to the menu.

`useNavigationMenuGroups` SHALL return two fields:

- `languageGroup?` (`id: 'language'`, `IconLanguage`, label `t('settings.language')`) — one option
  per entry of `SUPPORTED_LANGUAGES`, selecting one calls `changeLanguage(code)`. Built only when
  `SUPPORTED_LANGUAGES.length > 1` **and** `OverlayFeature.HideUserSettings` is off. `SidebarNavigation`
  passes it to the user menu at every width.
- `keyboardGroup?` (`id: 'keyboard-shortcuts'`, `IconKeyboard`) — the send-on-Enter picker for the
  **mobile drawer's menu**, suppressed by `OverlayFeature.HideUserSettings` or
  `OverlayFeature.HideKeyboardShortcuts`. `SidebarNavigation` passes `[languageGroup, keyboardGroup]`
  (those that exist) on a mobile viewport and `[languageGroup]` on desktop.

The locale picker is therefore offered on **two** surfaces — this menu and the Preferences fields —
while theme and "Default agent for new chats" are offered only in the Preferences fields. Both language surfaces
write through the same `useLanguage().changeLanguage`, so they cannot disagree; the duplication is
deliberate, so that a multi-locale deployment keeps the quick picker it has always had.

Since `SUPPORTED_LANGUAGES` holds one entry today, `languageGroup` is `undefined` in every shipping
build and the rendered menu is `identity → divider → Settings → Log out`. The field stays wired so
the group appears the moment a second locale is registered.

The `settingsPageEnabled` gating that briefly conditioned these fields is removed along with the
flag; neither field is gated on it.

The active option of a group SHALL be visually indicated from its `isActive` flag: in the
`UserMenu` dropdown each option is rendered with `mark: MenuItemMark.Check` and
`checked: option.isActive` (a trailing check announced as a radio item).

i18n keys: `settings.language`, `settings.keyboardShortcuts`, `settings.shortcutEnter`,
`settings.shortcutMetaEnter`

#### Scenario: The user menu offers no submenus while one locale ships
- **GIVEN** `SUPPORTED_LANGUAGES` holds a single entry — the shipping state
- **WHEN** a signed-in user opens the `UserMenu` dropdown
- **THEN** no Language, Keyboard shortcuts, or Theme item appears, and the items are
  `identity → divider → Settings → Log out`

#### Scenario: The user menu offers the language group once a second locale is registered
- **GIVEN** `SUPPORTED_LANGUAGES` holds two or more entries
- **WHEN** a signed-in user opens the `UserMenu` dropdown
- **THEN** a Language item appears above the divider, with one option per entry

#### Scenario: The mobile drawer's menu has the keyboard group
- **WHEN** a signed-in user opens the `UserMenu` dropdown in the mobile drawer
- **THEN** a Keyboard shortcuts item is present with its two options

#### Scenario: The desktop menu has no keyboard group
- **WHEN** a signed-in user opens the `UserMenu` dropdown in the desktop sidebar
- **THEN** no Keyboard shortcuts item appears — the Preferences fields are its only surface there

#### Scenario: Selecting a shortcut option persists it
- **WHEN** the user activates a keyboard-shortcut option in the drawer's menu
- **THEN** `setPreference` is called with the corresponding `SendOnEnter` value and the chat input
  reflects the new shortcut immediately

#### Scenario: Platform-aware modifier key label
- **WHEN** the user is on macOS
- **THEN** the meta option's label interpolates the Command symbol as its modifier
- **WHEN** the user is on Windows or Linux
- **THEN** it interpolates `Ctrl`

#### Scenario: Hiding user settings removes both groups
- **GIVEN** `OverlayFeature.HideUserSettings` is enabled
- **WHEN** navigation renders
- **THEN** both `languageGroup` and `keyboardGroup` are `undefined`; no Language item appears in the
  menu and the drawer's menu offers no Keyboard shortcuts item

#### Scenario: Hiding keyboard shortcuts leaves the language group alone
- **GIVEN** `OverlayFeature.HideKeyboardShortcuts` is enabled and two or more locales are registered
- **WHEN** navigation renders
- **THEN** `keyboardGroup` is `undefined` and `languageGroup` is still built
