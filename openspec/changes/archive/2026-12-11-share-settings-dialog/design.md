## Context

`apps/chat` owns the Settings dialog (`apps/chat/src/components/SettingsModal/SettingsModal.tsx`),
the Preferences rows (`apps/chat/src/components/Settings/PreferencesFields/PreferencesFields.tsx`),
the Extensions tab (`apps/chat/src/pages/SettingsPage/ExtensionsTab/ExtensionsTab.tsx`) and the
send-shortcut preference (`apps/chat/src/hooks/keyboard-shortcut/useKeyboardShortcutPreference.ts`).
Only the rail (`SettingsPanel`) and the Extensions table shell (`ExtensionsSection`) are shared,
through `libs/settings-panel`, plus the offline-credentials gate/auth hooks in
`libs/chat-hooks/src/offline-credentials`.

Another host, a separate repository that installs the published `@epam/*` packages, needed the
same Settings look. It copied the dialog layout (`SettingsModal`), the Preferences column
(heading, 400px column, `SELECT_LIST_CLASS_NAME` from `PreferencesFields`), the Extensions row
logic (`resolveAction`, `serviceRows` from `ExtensionsTab`) and the keyboard-shortcut hook with
its `isMac`/`metaKey` helpers.

The copies cannot be imports today because the originals read `apps/chat` contexts
(`useAppConfig`, `useDeployments`, `useUiFeature`), i18n and storage helpers.

Both hosts show a bare `Spinner` while the Extensions status check runs. The `loading-skeleton`
rule asks for a skeleton in the table's own slot instead.

## Goals / Non-Goals

**Goals:**

- One loading treatment for the Extensions table, owned by `ExtensionsSection`.
- Move the pieces both hosts repeat into libs behind props, callbacks and an injected store, so
  other hosts can delete their copies.
- Keep `apps/chat` behaviour and tests unchanged apart from Spinner → skeleton.

**Non-Goals:**

- Sharing theme, language, default-agent and celebrations rows. They depend on app contexts and
  differ per host.
- Sharing the login/logout announcement-key maps (`apps/chat/src/utils/offline-credentials-announcements.ts`):
  they map outcomes to app i18n keys.
- Changing either host's product policy: DIAL keeps draft + Save; another host may keep
  instant-apply + Close.

## Decisions

### D1. Skeleton inside `ExtensionsSection`, not in each host

`ExtensionsSection` owns the grid template and row shape, so it is the only place that can mirror
the row exactly. It takes `isLoading` and runs `useSkeletonTiming` itself, which follows the kit
guide's "use the owning component's loading state" rule. The header row stays real; one
`SkeletonShimmer` wraps only the row group; rows mount on `showPlaceholder` so the table never
collapses during the delay. `skeletonRowCount` defaults to `1` because both hosts render exactly
one service row. A single row still carries three bars (name plus two description lines), which
meets the guide's three-line minimum for content-sized containers.

*Alternative:* a host-side `ExtensionsSkeleton` placed instead of the table. Rejected: the header
would unmount during load, which the rule forbids, and both hosts would duplicate it.

### D2. Presentational pieces in `settings-panel`, state in `chat-hooks`

`settings-panel` stays `type:ui` with peers `react`, `@epam/ai-dial-chat-shared` and
`@epam/ai-dial-ui-kit`. Its existing isolation requirement still holds:
`SettingsDialog`, `SettingsFieldGroup` and `ExtensionServiceAction` import only the kit and
`chat-shared`. The row resolver needs `OfflineCredentialsGateStatus` (chat-hooks) and
`SchedulerServiceConsentStatus` (generated client types), so it lives in
`chat-hooks/offline-credentials`, next to the gate hook it reads.

The action kind is a string enum that both sides use. It is defined in `settings-panel` (the lib
that renders it), and `chat-hooks` imports it under the existing "`chat-hooks` → feature libs:
types, enums and pure functions" edge. `settings-panel` is added to that allow-list in
`eslint.config.mjs`, `tools/module-boundaries.spec.mjs`, `docs/architecture.md` "Module boundary
rules" and the list in `AGENTS.md`, in one commit.

*Alternative:* define the enum in `chat-hooks` and give `ExtensionServiceAction` booleans.
Rejected: two booleans encode three states and allow an impossible fourth, and the
`string enums over unions/booleans for states` rule applies.

### D3. `SettingsDialog` wraps the kit `Popup`, the host keeps policy

The dialog fixes what both hosts share: size, rail position, phone behaviour, dismiss blocking and
the header/accessible name. Buttons, the active id, the section content and the draft/Save policy
stay with the host. DIAL passes Cancel/Save on Preferences; a host with instant-apply passes Close.
Dismiss blocking during logout (`isDismissBlocked`) is a prop instead of a ref in each host.
`SettingsFieldGroup` is the "General" heading and field column; each host composes its own rows
inside it.

`SETTINGS_SELECT_LIST_CLASS_NAME` is exported because both hosts pass the same workaround class to
kit `Select`. Remove it once the kit's overlay draws its own border.

### D4. Preference hook with an injected store

The isolation rule forbids storage keys and formats in a lib, and the two hosts already differ: DIAL
stores the raw string, another host may store `JSON.stringify(value)`. `useSendOnEnterPreference(store)`
therefore takes `{ read, write, subscribe? }`. The lib normalises with `parseSendOnEnter` and
syncs mounted consumers through a module-level listener set keyed by the store object (hosts
create the store once at module scope). Cross-tab `storage` events stay host-side, relayed through
`subscribe`. The hook goes in a dedicated `chat-hooks` entry point (`./preferences`), because the
composer imports it and must not pull in offline-credentials code.

`parseSendOnEnter` and `getSendModifierLabel` sit in `conversation-input` beside `SendOnEnter`,
which they describe.

### D5. i18n

The lib defaults are English (`'Loading extensions'`, `'Log in'`, `'Logging in…'`, `'Log out'`);
the dialog's close control keeps the kit `Popup` default (`'Close dialog'`) unless the host passes
`labels.closeAriaLabel`. `ExtensionServiceActionKind` lives in `libs/settings-panel/src/types/`
(enums go in `types/`), its labels interface in `models/`. Because the enum is a runtime value,
`./offline-credentials` gains `@epam/ai-dial-settings-panel` as an optional runtime peer, listed in
the chat-hooks README matrix and in the packed fixtures' `ALL_OPTIONAL_PEERS`. `apps/chat` adds `extensions.loading` ("Loading extensions") to `en.json` and
`ExtensionsI18nKeys.Loading`. It reuses `ButtonsI18nKeys.LogIn`/`LogOut`/`Close` and
`ScheduledTasksI18nKeys.OfflineCredentialsBannerLoggingInLabel`. No other new strings.

## Risks / Trade-offs

- [This lands on `development`, while hosts may pin `1.4.0-rc.*` from `release-1.4`] → such a
  host can adopt it only after a release that contains it: either a backport of the lib slices to
  `release-1.4`, or `1.5.0`. See Open questions.
- [`chat-hooks` → `settings-panel` adds a package edge for hosts] → `settings-panel` is
  already a dependency of every Settings host, and `chat-hooks` imports only an enum. If
  `chat-hooks` lists it as a peer, `npm run docs:install-matrix` regenerates
  `docs/host-install-matrix.md`; `validate:docs` catches a mismatch.
- [`SettingsDialog` hard-codes DIAL's dimensions] → it accepts `className` for a host override;
  both hosts currently want the same size.
- [Module-level listener set in the preference hook] → keyed by store identity so two hosts or two
  stores never cross-talk; covered by a test with two stores.
- [Skeleton timing in tests] → tests use fake timers and the kit's `SKELETON_DELAY_MS` /
  `SKELETON_MIN_DURATION_MS`, never literal numbers.

## Migration Plan

1. Land the lib slices (skeleton, action, dialog/field group, resolver, preference hook) on
   `development`, each with its `apps/chat` adoption in the same slice.
2. Publish the packages through the normal release.
3. Other hosts bump `@epam/*` in their own repositories and replace their copies with the
   exports.

Rollback: revert the app commit of a slice; the lib export can stay unused or be reverted with it.
No data migration: stored preference values keep their format because each host keeps its own
`read`/`write`.

## Open Questions

- Should the lib slices be backported to `release-1.4` so hosts on `1.4.0-rc.*` can adopt them,
  or do they wait for `1.5.0`?
