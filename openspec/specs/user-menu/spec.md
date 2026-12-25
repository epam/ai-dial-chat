# User Menu

## Purpose

The account menu pinned to the foot of the navigation sidebar: the identity header, the product and help links an operator configures, Chat's own actions, the Appearance submenu and Log out.

## Overview

`SidebarNavigation` (`apps/chat/src/components/Navigation/SidebarNavigation.tsx`) renders the `UserMenu` of `@epam/ai-dial-ui-kit` (0.17.8 and later) in the sidebar's `userMenu` slot, the same menu the other DIAL applications render. The kit draws the trigger, the header and the panel; the app supplies the data. `useAccountMenu` (`apps/chat/src/hooks/navigation/useAccountMenu.tsx`) builds the `sections` and the `appearance` prop, and `SidebarNavigation` owns the identity, the Log out flow and the focus return. The menu replaced the former `UserMenu` of `@epam/ai-dial-navigation-panel`.

## Requirements

### Requirement: Account trigger opens the menu

`SidebarNavigation` SHALL render the kit `UserMenu` only when `useUser().status` is `AuthStatus.Authenticated` with a user, `OverlayFeature.HideUserMenu` is off and the navigation is shown (`OverlayFeature.HideNavigationMenu` off in the mobile drawer). It SHALL pass `name` (the display name), `email`, `avatarSrc` (the profile picture), `avatarColor` (`AVATAR_PALETTE[AvatarColor.Blue]`), `placement="top-start"`, `logoutLabel` (`buttons.logOut`) and `triggerAriaLabel` (`t(AuthI18nKeys.AccountMenuTrigger, { name })`, i18n key `auth.accountMenuTrigger`, "Account menu, <name>"). `compact` SHALL be `true` only while the desktop sidebar is collapsed, so the trigger shows the avatar alone in the rail and the avatar with the name in the expanded sidebar and the mobile drawer. The accessible name keeps the user's name (WCAG 2.5.3).

#### Scenario: Expanded sidebar shows the name
- **GIVEN** a signed-in user and an expanded sidebar
- **THEN** the trigger shows the avatar and the display name, and is named "Account menu, <name>"

#### Scenario: Collapsed sidebar shows the avatar alone
- **GIVEN** the desktop sidebar is collapsed
- **THEN** `compact` is `true`

#### Scenario: The menu is absent without a session
- **GIVEN** authentication is loading, or `hide-user-menu` is on
- **THEN** no user menu is rendered

### Requirement: Menu row order

The menu SHALL show, top to bottom: the kit's identity header (name and email); the configured product links; the configured help links; Chat's own actions (Settings, then Reset tour progress); the Appearance submenu; Log out. `useAccountMenu` SHALL return the sections `applications`, `resources` and `actions` in that order (`AccountMenuSectionId`); the kit skips an empty section and its divider.

#### Scenario: Nothing configured
- **GIVEN** the client config carries no `launchpad.accountMenu`
- **THEN** the menu shows the header, Settings, Appearance and Log out

### Requirement: Product and help links come from the client config

The contract is implemented by `toAccountMenuSections` (`apps/chat/src/utils/account-menu.ts`) and exposed as `useAppConfig().config.accountMenuSections`, SHALL read `customVariables.launchpad.accountMenu` of the client config (`CUSTOM_CLIENT_VARIABLES`, forwarded by the BFF, which merges the managed `accountMenu.applications` and `accountMenu.resources` lists into it when managed config supplies them), the same value the other DIAL applications read:

- Only `launchpad.version === 1` with an `accountMenu` object counts; anything else yields no links.
- `applications` then `resources` become two sections; the first 20 valid entries of each list are kept and an invalid entry takes no place.
- An entry needs a non-empty trimmed `label` and an `href` that is an absolute `https:` URL (or `http:` on `localhost`, `127.0.0.1`, `[::1]`) without credentials. A link to Chat's own origin is left out, so one value serves every application.
- An application opens in the same tab unless `opensInNewTab` is `true` or the chat runs inside the overlay, where every configured link gets `target: '_blank'` so that it never replaces the embedded chat (a non-boolean value rejects the entry). A resource always opens a new tab (`target: '_blank'`). A resource with `page` is dropped, because Chat has no content pages.
- `icon` is one of the 12 keys of the contract (eleven Tabler glyphs and `dial-chat`), else an absolute URL, else a themes-service filename served by `ApiEndpoints.THEME_ICON`; otherwise the section default (the apps glyph, or a link glyph for a resource). `dial-chat` prefers the resolved theme's favicon; while the theme has none it shows a Tabler glyph, as no image is bundled; another product names an absolute URL or a themes-service filename.
- Labels are operator text and are not translated. Rows are links (`href`), never `onClick` rows.

#### Scenario: A product link
- **GIVEN** an application entry with an `https:` `href` that is not Chat's origin
- **THEN** the menu shows a link row that opens in the same tab

#### Scenario: Links inside the overlay
- **GIVEN** the chat is embedded through the overlay and an application entry without `opensInNewTab`
- **THEN** its row has `target="_blank"`

#### Scenario: A help link
- **GIVEN** a resource entry with an `https:` `href`
- **THEN** the menu shows a link row with `target="_blank"`

#### Scenario: Invalid entries are dropped
- **GIVEN** an entry with a `javascript:` `href`, a blank label, or Chat's own origin
- **THEN** that entry is not shown and the others are

### Requirement: Settings entry

The Chat-actions section SHALL contain a Settings row (`BasicI18nKeys.Settings`, `IconSettings`) that opens the Settings dialog (`SettingsModal`) instead of navigating, unless `OverlayFeature.HideSettingsPage` is on. Closing the dialog returns focus to the trigger.

#### Scenario: Settings opens as a dialog
- **WHEN** the user chooses Settings
- **THEN** the Settings dialog opens

#### Scenario: Settings is hidden by the overlay feature
- **GIVEN** `hide-settings-page` is on
- **THEN** no Settings row is present

### Requirement: The app offers Reset tour progress

`useAccountMenu` SHALL add a row to the menu's Chat-actions section while `useAppConfig().config.onboardingHints` is non-empty, and none otherwise: `id: 'reset-tour'`, `label: t(NavigationI18nKeys.ResetTour)`, an `IconRefresh` icon (`DIAL_ICON_SIZE.MD`, `stroke={DIAL_KIT_ICON_STROKE}`, `aria-hidden`) and `onClick: resetOnboardingTour`. The same row is offered in the desktop sidebar and the mobile drawer.

`resetOnboardingTour` (`apps/chat/src/utils/onboarding-tour-reset.ts`) SHALL write an empty list to the `seenOnboardingHints` local-storage key, logging a warning instead of throwing when the storage is blocked, and SHALL then dispatch `ONBOARDING_TOUR_RESET_EVENT` on `window`. The menu and the tour talk through this event, not through a shared module, because `OnboardingHints` is lazy-loaded and the menu SHALL NOT import it.

`OnboardingHints` (`apps/chat/src/components/OnboardingHints/OnboardingHints.tsx`) SHALL subscribe to the event with `subscribeToOnboardingTourReset`. On each reset it SHALL clear its seen ids and give the tour view a new `key`, so the tour remounts: the tour keeps a closed flag until it remounts, and without the remount a tour the user closed in this session would stay closed. A tour that is not mounted yet reads the cleared storage when it mounts.

i18n keys: `navigation.resetTour`

#### Scenario: The action is offered while the tour has hints
- **GIVEN** the client config has at least one onboarding hint
- **WHEN** a signed-in user opens the dropdown
- **THEN** "Reset tour progress" appears in the Chat-actions section, after Settings

#### Scenario: No tour, no action
- **GIVEN** the client config has no onboarding hints
- **WHEN** a signed-in user opens the dropdown
- **THEN** no "Reset tour progress" row appears

#### Scenario: Selecting it restarts a skipped or closed tour
- **GIVEN** the user skipped the tour, or closed it with Escape
- **WHEN** the user selects "Reset tour progress"
- **THEN** `seenOnboardingHints` is `[]` and the tour starts again from its first hint on a page that shows it

#### Scenario: Blocked storage still restarts a mounted tour
- **GIVEN** writing to local storage throws
- **WHEN** the user selects "Reset tour progress"
- **THEN** a warning is logged, no error is thrown, and the mounted tour still restarts

### Requirement: Appearance submenu

`useAccountMenu` SHALL pass `appearance` to the kit with `label` `t(NavigationI18nKeys.Appearance)` (`navigation.appearance`), the options of `useThemeOptions` (`id` is the theme id), `selectedId` the user's selected theme and `onSelect` `setTheme`, the same hook the Settings Preferences tab writes through. The kit hides the row with fewer than two options. `appearance` SHALL be omitted when `OverlayFeature.HideUserSettings` is on.

#### Scenario: Choosing a theme
- **WHEN** the user chooses a theme in the Appearance submenu
- **THEN** `setTheme` is called with its id

#### Scenario: Hidden user settings
- **GIVEN** `hide-user-settings` is on
- **THEN** no Appearance row is offered

### Requirement: Choices the menu does not offer

The menu SHALL NOT offer language or Send-on-Enter submenus: both live only in Settings → Preferences, where the language row appears once a second locale ships. It SHALL NOT show the budget package caption under the name. `OverlayFeature.HideUserMenuIdentity` is deprecated and no longer changes the menu, because the kit always draws its header; the feature name remains accepted so existing overlay hosts keep working (see `ui-feature-toggles`).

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

The Log out row of the kit `UserMenu` (in `SidebarNavigation`, on desktop and in the mobile drawer) SHALL open this modal only while no builder has unsaved changes (`useUnsavedChanges().hasUnsavedChanges` is `false`). While a builder is dirty, Log out SHALL instead open the shared "Discard unsaved changes?" dialog (see `builder-unsaved-changes-guard`):

- **Keep editing** cancels the logout.
- **Discard changes** runs `performLogout` directly, without this modal and without the browser's native unload prompt.

When this modal closes, `SidebarNavigation` SHALL return focus to the menu's trigger through the kit's `triggerRef`.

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
