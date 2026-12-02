## Why

Another DIAL Core-backed chat host that installs the published `@epam/*` packages had to copy
AI DIAL Chat's Settings dialog to make its Settings look like DIAL's: the dialog shell, the Preferences field column, the
Extensions row state, the keyboard-shortcut preference hook and the platform modifier label all
live in `apps/chat`, bound to app contexts, so a second host cannot import them. Copies like these
drift with every Settings change. Both hosts also show a bare `Spinner` while the
Extensions status loads, although the loaded content is a server-fed table that the
`loading-skeleton` rule says must be replaced by a skeleton.

## What Changes

- **Extensions loading skeleton (lib).** `ExtensionsSection` (`libs/settings-panel`) gains an
  `isLoading` prop and a `loadingLabel` field in `ExtensionsLabels` (English default). While
  loading, the header row stays real and the row group renders one `SkeletonShimmer` with
  skeleton rows that mirror a service row (avatar circle, name bar, two description bars; no
  placeholder for the action control), timed by the kit's `useSkeletonTiming`.
- **Extensions tab (app).** `apps/chat` `ExtensionsTab` passes `isLoading` for the `Checking` gate
  state instead of swapping the table for a `Spinner`.
- **Settings dialog shell (lib).** `libs/settings-panel` exports `SettingsDialog`: the kit `Popup`
  sized and laid out as DIAL's dialog today (rail flush under the header divider, active section
  beside it, rail hidden on a phone when there is one section), with title, items, active id,
  footer buttons, dismiss blocking and every string passed in. It also exports
  `SettingsFieldGroup` (the "General" heading over the 400px field column) and the
  `SETTINGS_SELECT_LIST_CLASS_NAME` workaround class the fields share. `apps/chat` `SettingsModal`
  renders through them; its draft/Save logic stays in the app.
- **Extensions row action (lib).** `libs/settings-panel` exports an `ExtensionServiceActionKind`
  string enum (`None`, `LogIn`, `LogOut`) and `ExtensionServiceAction`, the Log in / Log out
  button for a kind, with labels, busy/disabled state and callbacks as props.
- **Extensions row state (chat-hooks).** `libs/chat-hooks/offline-credentials` exports
  `resolveExtensionServiceRow` (gate status, `connected`, whether `connect` is present and
  scheduler consent → row visibility, limited access, warning flag, action kind) and
  `isSchedulerConsentMissing`, moved from `apps/chat/src/utils/scheduler-consent.ts`.
- **Send-shortcut preference (libs).** `libs/conversation-input` exports `parseSendOnEnter` and
  `getSendModifierLabel`; `libs/chat-hooks` exports `useSendOnEnterPreference(store)`, which
  normalises the stored value and keeps every mounted consumer in sync. The host passes the store
  (`read`, `write`, optional `subscribe`), so the storage key and format stay in the app.
  `apps/chat`'s `useKeyboardShortcutPreference` becomes a thin adapter over it.
- **Host adoption (follow-up outside this repository).** Once the packages are published, other
  hosts replace their copies with these exports in their own repositories.

No **BREAKING** change: every new prop and field is optional, and existing exports keep their
signatures.

## Capabilities

### New Capabilities

- `shared-settings-state`: the host-agnostic Settings state that `libs/chat-hooks` and
  `libs/conversation-input` export for every host — Extensions row resolution, scheduler-consent
  check, and the send-shortcut preference hook and helpers.

### Modified Capabilities

- `settings-panel-lib`: `ExtensionsSection` loading skeleton; new `SettingsDialog`,
  `SettingsFieldGroup`, `ExtensionServiceAction` exports. The lib keeps importing no hand-authored
  lib other than `@epam/ai-dial-chat-shared`.
- `settings-extensions`: the in-flight check renders the table's loading skeleton instead of a
  Spinner; the row state comes from `resolveExtensionServiceRow`.

## Impact

- **Libs:** `libs/settings-panel` (new components, enum, prop; README; `dial-*` class table if a
  public class is added), `libs/chat-hooks` (`offline-credentials` entry point, new preference
  hook in an existing or new entry point), `libs/conversation-input` (two pure helpers).
- **Module boundaries:** `libs/chat-hooks` starts importing `@epam/ai-dial-settings-panel`'s
  enum. This adds `settings-panel` to the feature libs `chat-hooks` may import types and enums
  from, so `eslint.config.mjs`, `tools/module-boundaries.spec.mjs`, `docs/architecture.md`
  "Module boundary rules" and the list in `AGENTS.md` change in the same commit.
- **App:** `apps/chat` `SettingsModal`, `ExtensionsTab`, `useKeyboardShortcutPreference`,
  `utils/scheduler-consent.ts` (removed), their tests.
- **Host boundary:** storage keys and formats, i18n, app contexts (`useAppConfig`,
  `useDeployments`, `useUiFeature`), feature flags and the Preferences draft/Save policy stay in
  each host and reach the libs as props, callbacks and the injected preference store.
- **i18n:** one new user-visible string — the Extensions loading label. The lib carries an English
  default; `apps/chat` fills it from a new `extensions.loading` key.
- **Bundle:** `SettingsModal` is already lazy; `SettingsDialog` moves no code into the entry chunk.
  The preference hook is used by the composer, so it must not pull settings-panel or dialog code
  into `chat-hooks`' root barrel.
- **Release:** this change lands on `development`. Hosts on the `1.4` release line can adopt it
  only if it is backported to `release-1.4` (see `design.md`, Open questions).

## Non-goals

- Moving Preferences' theme, language, default-agent or celebrations rows into a lib: they read
  `apps/chat` contexts and differ per host. Each host keeps composing its own rows inside
  `SettingsFieldGroup`.
- Moving the login/logout announcement-key maps: they map outcomes to app i18n keys and stay in
  each host.
- Changing any host's product behaviour (which section opens first, draft + Save or instant-apply
  Preferences).

## Alternatives considered

1. **Keep the copies, fix drift by review (baseline).** No release work, but every Settings change
   must be made twice and drift already happened once. Rejected.
2. **Publish `apps/chat`'s Settings components as-is.** Impossible without dragging app contexts,
   i18n and storage into a lib, which the isolation rule forbids. Rejected.
3. **One `SettingsDialog` that also owns Preferences rows and Extensions state.** Fewer exports,
   but the lib would need app contexts and the gate hook. Rejected for the split chosen here:
   presentational pieces in `settings-panel`, state resolution in `chat-hooks`.

## Acceptance criteria

- While the Extensions status check is in flight, both the DIAL Settings page/dialog and the
  `ExtensionsSection` story show the header row plus a row skeleton, announced once through the
  shimmer's live region; no Spinner and no visible "Loading" caption.
- `apps/chat` `SettingsModal`, `ExtensionsTab` and `useKeyboardShortcutPreference` render and
  behave as before (existing tests pass unchanged apart from the Spinner → skeleton assertions).
- `npm run validate:docs`, `npm run validate:specs`, `npm run validate:lib-duplicates`, lint,
  typecheck and the affected tests pass.
- A second host can render the same Settings dialog, Extensions row and send-shortcut preference
  from the published exports without copying `apps/chat` code.

## Rollback

Each slice is additive; reverting the app commits restores the previous rendering, and the new
lib exports can stay unused or be reverted with them.
