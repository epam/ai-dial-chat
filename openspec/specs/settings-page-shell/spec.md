# settings-page-shell Specification

## Purpose

Defines the Settings surface: the entry point in the `UserMenu` dropdown, which opens the Settings
dialog, the `/settings` page and its lazy loading, the extensible tab container that hosts settings
sub-pages, and the RTL/i18n contract for the shell. Usage is not a Settings tab; it is the standalone
`/usage` page, and `/settings/usage` redirects there.

## Requirements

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

### Requirement: Settings page route and lazy loading

The system SHALL register two routes in `apps/chat/src/app/app.tsx`, both rendering the lazily-loaded
`SettingsPage` component wrapped in `RouteErrorBoundary` and `Suspense` with a `RouteFallback`,
following the existing `ScheduledTasksPage` route registration pattern:

- `ROUTES.SettingsTab` (`/settings/:tab`) — the canonical location of a settings tab. The segment is
  the tab's `SettingsTabs` value, which is already URL-shaped.
- `ROUTES.Settings` (`/settings`) — retained so existing links and bookmarks keep resolving. It
  renders the same `SettingsPage`, which finds no `:tab` segment and itself renders
  `<Navigate replace />` to the default tab's path rather than a tab of its own, so each tab has
  exactly one canonical URL. The redirect lives in `SettingsPage`, not in the route element, because
  only the shell knows which tabs are configured.

A single dynamic segment SHALL be used rather than one registered route per tab, so that adding a
tab stays a matter of an enum member and a config entry alone.

`apps/chat/src/types/routes.ts` SHALL gain `SettingsTab` as a route **pattern**, matching the
existing `ScheduledTaskDetail = '/scheduled-tasks/:scheduleId'` precedent, and SHALL NOT gain one
member per tab. The concrete path SHALL be built by `getSettingsTabRoute` in
`apps/chat/src/constants/routes.ts`, beside the other route builders and following their
`` `${ROUTES.Parent}/${segment}` `` shape, so no call site substitutes into the `:tab` pattern
itself.

Both registrations SHALL be generated from one gated expression, `renderSettingsRoutes(isSettingsPageHidden)` in
`apps/chat/src/app/settings-routes.tsx`, which `app.tsx` spreads into its `<Routes>` and which owns
the lazy `SettingsPage` import. Generating them together is what makes a settings path that bypasses
the gate structurally impossible, and it gives the gate a test seam: `app.tsx` itself has no route
test, and mounting it would drag in its whole provider tree.

No **environment** configuration redirects these routes away; that guard was removed along with the
`isSettingsPageEnabled` flag. The host-driven overlay toggle is a separate axis and does gate them:
when `OverlayFeature.HideSettingsPage` resolves to `true`, **both** routes' `element` SHALL instead
render `<Navigate to={ROUTES.Root} replace />`, so that neither `SettingsPage` nor its lazy chunk
ever mounts through any settings path while the host hides the page.

#### Scenario: Direct navigation to a tab path

- **WHEN** a signed-in user navigates directly to `/settings/preferences` (e.g. via URL bar or bookmark)
  and the host does not hide the Settings page
- **THEN** the `SettingsPage` component loads (showing `RouteFallback` while its chunk downloads) and
  renders with the Preferences tab active

#### Scenario: The former Usage tab path redirects

- **WHEN** a signed-in user navigates directly to `/settings/usage` and the host does not hide the
  Settings page
- **THEN** the application redirects, replacing history, to `/usage`

#### Scenario: Direct navigation to /settings

- **WHEN** a signed-in user navigates directly to `/settings` and the host does not hide the
  Settings page
- **THEN** the application redirects, replacing history, to the default tab's path

#### Scenario: No environment configuration redirects the routes away

- **WHEN** any combination of environment configuration is applied and a signed-in user opens
  `/settings` or `/settings/preferences`
- **THEN** the page renders — no redirect to `ROUTES.Root` occurs on that account

#### Scenario: The host hides the Settings page

- **WHEN** `OverlayFeature.HideSettingsPage` resolves to `true` and a signed-in user navigates
  directly to `/settings` or to `/settings/preferences`
- **THEN** the application redirects (replacing history) to `ROUTES.Root` and `SettingsPage` is not
  rendered

#### Scenario: Reload keeps the tab

- **WHEN** a user on `/settings/preferences` reloads the page
- **THEN** Settings reopens with the Preferences tab active
---

### Requirement: Extensible tab container

`SettingsPage` SHALL render its sub-pages through a `SettingsTabs` enum, an associated tab-config
hook (`useSettingsTabConfig`), and the presentational `SettingsPanel` component from
`@epam/ai-dial-settings-panel` (a vertical icon + label list). Each tab entry declares an id, an
i18n label key, an icon, and the component to render.

**The active tab SHALL be read from the route, not from component state.** `SettingsPage` SHALL
resolve the `:tab` segment against the ids `useSettingsTabConfig` actually returned — not against
the enum, since a tab may exist in the enum while its config entry is withheld — and SHALL hold no
`useState` for the selection, so the URL is the single source of truth and needs no synchronising
effect.

Selecting a tab SHALL navigate to that tab's path with a normal history push, so the browser's Back
button returns to the previously selected tab.

A `:tab` segment naming no configured tab SHALL redirect, replacing history, to the default tab's
path rather than rendering an empty pane. The default tab SHALL be the first entry the config
returns, never a hardcoded member, so the config keeps sole ownership of tab order. When the config
returns no tabs at all, the page SHALL render its empty state rather than navigating.

Adding a future tab SHALL require only a new enum member and a new config entry, with no changes to
`SettingsPage`'s rendering logic and no new route registration. The `SettingsPanel` component itself
supports per-item `disabled` rows as a general capability (see `settings-panel-lib`), even though no
current tab entry uses it.

#### Scenario: The route decides which tab renders

- **WHEN** `SettingsPage` renders at `/settings/preferences`
- **THEN** the Preferences row is selected and the Preferences component is rendered

#### Scenario: Selecting a tab changes the URL

- **WHEN** the user selects a different tab
- **THEN** the address bar shows that tab's path, and Back returns to the previous tab rather than
  leaving Settings

#### Scenario: An unknown segment redirects instead of rendering nothing

- **WHEN** the user navigates to `/settings/does-not-exist`
- **THEN** the application redirects, replacing history, to the default tab's path

#### Scenario: A withheld tab redirects

- **WHEN** the `:tab` segment names an enum member whose config entry is absent
- **THEN** the application redirects to the default tab's path rather than rendering an empty pane

#### Scenario: Panel is keyboard- and screen-reader-navigable

- **WHEN** the tab container renders
- **THEN** it delegates to `SettingsPanel`'s vertical ARIA tablist behavior (`role="tablist"`,
  `aria-orientation="vertical"`, `role="tab"` + `aria-selected` per row)

#### Scenario: Every tab id survives the round trip to a path

- **WHEN** each `SettingsTabs` member is turned into a path and resolved back
- **THEN** the original member is recovered, which fails the moment a member is not URL-safe
---

### Requirement: RTL and localization compliance for the Settings shell
All layout in `SettingsPage` and its tab container SHALL use CSS logical properties / Tailwind logical
utilities (e.g. `ps-*`, `pe-*`, `border-e`, `text-start`) instead of physical-direction utilities, and all
user-visible strings SHALL go through `react-i18next` via keys declared in
`apps/chat/src/constants/translation-keys.ts`. There is no dedicated `settingsPage` namespace: the
shell reuses `BasicI18nKeys.Settings` (`basic.settings`) for its heading, the `/settings` page's
`SettingsPanel` section label and the dialog rail's `ariaLabel`, and the tab label is `SettingsI18nKeys.Preferences` (`settings.preferences`).

#### Scenario: Rendering under an RTL locale
- **WHEN** the active language is Arabic (`dir="rtl"` on `<html>`)
- **THEN** the Settings page shell and tab container lay out mirrored correctly with no visual
  breakage, using only logical-property-driven styles
