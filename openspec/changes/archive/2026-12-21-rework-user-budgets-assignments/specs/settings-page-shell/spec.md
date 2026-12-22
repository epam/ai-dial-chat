# Spec Delta

## MODIFIED Requirements

### Requirement: Settings entry point
The system SHALL provide a "Settings" item, marked with the `IconSettings` icon from
`@tabler/icons-react`, inside the existing `UserMenu` dropdown
(the kit `UserMenu`, driven by the Settings row `useAccountMenu` builds
and `labels.settings` props from `apps/chat/src/components/Navigation/SidebarNavigation.tsx`). Selecting
it SHALL open the Settings dialog (`SettingsModal`, lazily loaded) over the current page without
changing the route. The dialog lists the configured Settings tabs from `useSettingsTabConfig`:

- Budget Assignments, while the user holds at least one budget (see `settings-package-tab`); the Chats,
  Scheduled tasks and per-task choices are edited as drafts and applied on Save;
- Preferences, edited as a draft and applied on Save;
- Extensions, while `scheduledTasksEnabled` is on; it acts on its own and shows a Close button.

Save on either draft tab SHALL apply all drafts: the budget assignments first (in the order of "Saving budget
assignments" in `settings-package-tab`), then the Preferences; a failed or partial budget save applies no Preferences
change and keeps the dialog open. The dialog SHALL open on the first tab the config returns, never on a hardcoded
member: Budget Assignments when it is present, otherwise Preferences.

The dialog's title (`BasicI18nKeys.Settings`) already names the section, so its `SettingsPanel` rail
SHALL render no `sectionLabel` heading and SHALL be named through `ariaLabel` with the same key
instead. On desktop the rail SHALL sit flush under the dialog header — no top gap and no rounded
corners — while the active tab's content keeps its own vertical padding. On a phone the rail keeps its
rounded, padded stacked layout. The item's accessible name SHALL come from an i18n key (not a
hardcoded string): `BasicI18nKeys.Settings` (`basic.settings`).

The item SHALL be included for every authenticated user unless the overlay host hides the Settings
page. The `SettingsPageEnabled` feature flag that previously gated it is **removed** — there is no
flag, no `SETTINGS_PAGE_ENABLED` environment variable, and no `features.settingsPageEnabled`
config-registry entry. `SidebarNavigation` SHALL always pass `labels.settings`, and SHALL pass `onSettings`
unless `OverlayFeature.HideSettingsPage` resolves to `true`; in that case it passes `undefined`, and
`UserMenu`'s existing "omit the item when the host passes no `onSettings`" behaviour removes the item.

`UserMenu` remains suppressed as a whole by `OverlayFeature.HideUserMenu` and for unauthenticated
users; those are unrelated to the removed flag. The `/settings` page stays registered and reachable
by URL, but the app offers no link to it. The page applies changes immediately and has no Save, so it
SHALL NOT list the dialog-only Budget Assignments tab.

#### Scenario: Opening Settings from the user menu
- **WHEN** a signed-in user opens the `UserMenu` dropdown and clicks/activates the "Settings" item
- **THEN** the Settings dialog opens over the current page and the route is unchanged

#### Scenario: Keyboard activation
- **WHEN** a keyboard-only user tabs to the "Settings" item inside the open `UserMenu` and presses
  Enter or Space
- **THEN** the Settings dialog opens, identically to a mouse click

#### Scenario: The dialog names Settings once
- **WHEN** the Settings dialog is open
- **THEN** "Settings" is shown only as the dialog title, and the rail's tablist is still announced
  as "Settings"

#### Scenario: The dialog opens on the first configured tab
- **WHEN** a user who holds budgets opens Settings
- **THEN** the Budget Assignments tab is active; for a user without budgets, Preferences is active

#### Scenario: Save applies both drafts
- **WHEN** the user edits the theme on Preferences, switches to Budget Assignments, picks another Chats budget and presses Save
- **THEN** the Chats budget is saved, then the theme change is applied, and the dialog closes

#### Scenario: A failed package save applies nothing
- **WHEN** the user edits the theme and the Chats budget, presses Save, and the budget save fails
- **THEN** the theme is not changed, the dialog stays open on all drafts and shows the budget save error

#### Scenario: Gear icon is present for an authenticated user unless the host hides Settings
- **WHEN** a signed-in user opens the `UserMenu` dropdown in any deployment and
  `OverlayFeature.HideSettingsPage` does not resolve to `true`
- **THEN** the "Settings" item is present — no environment configuration can remove it

#### Scenario: The host hides the Settings entry
- **WHEN** `OverlayFeature.HideSettingsPage` resolves to `true`
- **THEN** `SidebarNavigation` passes no `onSettings` and the `UserMenu` dropdown has no "Settings" item
