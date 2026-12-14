# shared-settings-state Specification

## Purpose

The host-agnostic Settings state a second host reuses as is: the Extensions row state resolved in `@epam/ai-dial-chat-hooks`, the send-shortcut helpers in `@epam/ai-dial-conversation-input`, and a send-shortcut preference hook that takes its store from the host.

## Requirements

### Requirement: Extensions row state resolves in chat-hooks

`libs/chat-hooks` SHALL export, from its `offline-credentials` entry point
(`libs/chat-hooks/src/entry-points/offline-credentials.ts`), a pure function
`resolveExtensionServiceRow(input)` and the predicate `isSchedulerConsentMissing(consent)`.

`resolveExtensionServiceRow` takes `{ status: OfflineCredentialsGateStatus; connected: boolean;
canConnect: boolean; schedulerServiceConsent?: SchedulerServiceConsentStatus }` and returns
`{ isRowVisible: boolean; isLimitedAccess: boolean; isWarningVisible: boolean;
action: ExtensionServiceActionKind }`, where `ExtensionServiceActionKind` is the string enum
exported by `@epam/ai-dial-settings-panel`. The rules SHALL be the ones `apps/chat`
`ExtensionsTab` applies today:

- `isRowVisible` is true only for the `Hidden` and `Available` gate states.
- `isLimitedAccess` is `isSchedulerConsentMissing(schedulerServiceConsent)`: true only for
  `SchedulerServiceConsentStatus.SignedOut`; an omitted or `Unknown` consent fails open.
- `isWarningVisible` is `isLimitedAccess || status === Available`.
- `action` is `None` while the row is hidden, while access is limited, or when neither branch
  applies; otherwise `LogOut` when `connected`, else `LogIn` when `canConnect`.

The function holds no i18n, no state and no rendering. Both hosts own the gate and auth hooks
(`useOfflineCredentialsGate`, `useOfflineCredentialsAuth`) and pass their results in.
`isSchedulerConsentMissing` replaces the former `apps/chat/src/utils/scheduler-consent.ts`,
whose callers import it from `@epam/ai-dial-chat-hooks/offline-credentials`.

#### Scenario: Connected row offers Log out

- **WHEN** `resolveExtensionServiceRow` gets `status: Hidden`, `connected: true` and consent `SignedIn`
- **THEN** it returns `isRowVisible: true`, `isLimitedAccess: false`, `isWarningVisible: false` and `action: LogOut`

#### Scenario: Disconnected row offers Log in

- **WHEN** it gets `status: Available`, `connected: false`, `canConnect: true` and an omitted consent
- **THEN** it returns `isRowVisible: true`, `isWarningVisible: true` and `action: LogIn`

#### Scenario: Signed-out consent wins over the connection state

- **WHEN** it gets consent `SignedOut` with `connected` true or false
- **THEN** it returns `isLimitedAccess: true`, `isWarningVisible: true` and `action: None`

#### Scenario: Checking, unavailable and errored checks render no row

- **WHEN** it gets `status` `Checking`, `Unavailable` or `Error`
- **THEN** it returns `isRowVisible: false` and `action: None`

### Requirement: Send-shortcut helpers live in conversation-input

`libs/conversation-input` SHALL export, next to `SendOnEnter`, two pure helpers:

- `parseSendOnEnter(value: unknown): SendOnEnter` returns `SendOnEnter.MetaEnter` only for that
  exact value and `SendOnEnter.Enter` for anything else, including `null` and malformed values.
- `getSendModifierLabel(platform?: string): string` returns `'⌘'` when the platform string
  matches `/mac/i` and `'Ctrl'` otherwise. Its default reads `navigator.platform ||
  navigator.userAgent` and is safe when `navigator` is undefined.

The modifier label is a keyboard glyph, not translated copy; the host interpolates it into its own
translated option label (`settings.shortcutMetaEnter` with `{{modifier}}` in `apps/chat`).

#### Scenario: Unknown stored values fall back to Enter

- **WHEN** `parseSendOnEnter` gets `undefined`, `'foo'` or `42`
- **THEN** it returns `SendOnEnter.Enter`

#### Scenario: The modifier follows the platform

- **WHEN** `getSendModifierLabel` gets `'MacIntel'`, then `'Win32'`
- **THEN** it returns `'⌘'`, then `'Ctrl'`

### Requirement: Send-shortcut preference hook takes a host store

`libs/chat-hooks` SHALL export `useSendOnEnterPreference(store)` returning
`{ preference: SendOnEnter; setPreference: (value: SendOnEnter) => void }`. The `store` argument is
a `SendOnEnterPreferenceStore` interface `{ read: () => unknown; write: (value: SendOnEnter) =>
void; subscribe?: (notify: () => void) => () => void }` supplied by the host. The hook SHALL:

- read the initial value with `store.read()` normalised by `parseSendOnEnter`;
- on `setPreference`, call `store.write(value)` and update every mounted consumer of the same
  store in the same tab without a reload;
- re-read on `store.subscribe` notifications, so a host can relay cross-tab `storage` events.

The lib SHALL NOT read or write `localStorage` itself and SHALL NOT know any storage key or value
format. The hook SHALL live in a `chat-hooks` entry point that the composer can import without
pulling in Settings or dialog code; a `setPreference` reference SHALL stay stable across renders
(`useCallback`).

In `apps/chat`, `useKeyboardShortcutPreference`
(`apps/chat/src/hooks/keyboard-shortcut/useKeyboardShortcutPreference.ts`) SHALL become an
adapter that builds the store from `StorageKey.KeyboardShortcut` and the app's
`getFromLocalStorage`/`setToLocalStorage` helpers. Its return shape and the stored value format do
not change, so `keyboard-shortcut-preference` requirements stay satisfied as written.

#### Scenario: Mounted consumers stay in sync

- **WHEN** two components use the hook with the same store and one calls `setPreference(MetaEnter)`
- **THEN** `store.write` is called once with `MetaEnter` and both components render `MetaEnter`

#### Scenario: A subscribe notification re-reads the store

- **WHEN** the host's `subscribe` callback fires after the stored value changed in another tab
- **THEN** the hook re-reads `store.read()` and renders the new normalised value

#### Scenario: The lib does not touch storage

- **WHEN** `libs/chat-hooks` source is scanned
- **THEN** the preference hook contains no `localStorage`/`sessionStorage` access and no storage key

### Requirement: Shared settings state stays host-agnostic

The new `chat-hooks` and `conversation-input` exports SHALL contain no i18n, no app context, no
feature flag, no route and no `server-api` import. Feature gating (`scheduledTasksEnabled`), the
Preferences draft/Save policy, i18n keys and storage keys remain in each host. There is no
endpoint, cache, telemetry or `ENABLED_FEATURES` impact.

#### Scenario: Boundary lint accepts the new imports

- **WHEN** `npm exec nx lint chat-hooks` runs after `chat-hooks` imports `ExtensionServiceActionKind` from `@epam/ai-dial-settings-panel`
- **THEN** the module-boundary rule passes because `settings-panel` is listed among the feature libs `chat-hooks` may import types and enums from, and `tools/module-boundaries.spec.mjs` covers that edge
