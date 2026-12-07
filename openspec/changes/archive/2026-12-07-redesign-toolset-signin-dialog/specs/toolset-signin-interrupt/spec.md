## MODIFIED Requirements

### Requirement: Global non-dismissible toolset sign-in dialog

When one or more `toolset/signin` events (or `external-service/signin` events, which the same dialog lists alongside them) are pending, the `liveChatInteraction` feature flag is enabled, and the `OverlayFeature.LiveChatInteraction` UI feature is enabled, a global `SigninInterruptDialog` (`apps/chat/src/components/SigninInterruptDialog/SigninInterruptDialog.tsx`, lazy-loaded and mounted in `apps/chat/src/app/app.tsx`) SHALL render, mounted at the authenticated-application level (visible regardless of which route/conversation is active). The dialog SHALL NOT be dismissible by clicking outside, pressing Escape, or any action other than resolving every listed event (login or decline); it has no close icon.

With one pending event and nothing resolved since the dialog opened, the dialog SHALL show that request alone, tailored to its authentication type. The heading names the resource — `Connect <name>` (`ToolsetSigninI18nKeys.ConnectTitle`) for an API-key or no-credential request, `Sign in to <name>` (`ToolsetSigninI18nKeys.SignInTitle`) for an OAuth or DIAL-native request — followed by a why-line and a resource card with the icon, name, version and an auth-type badge (`API key`, or `OAuth · <provider>` where the provider is derived from the authorization endpoint). An API-key request SHALL show a password field with a reveal toggle inside its own `<form>` (Enter acts as the primary action only while it is enabled); an OAuth request SHALL list what happens next, including the requested scopes when the resource declares them, and while its login is in flight (`SigninInterruptRow.isLoggingIn`, which a decline or a report retry never sets) SHALL replace that list with a waiting panel naming the provider window. If a second request arrives while the API key field has focus, the field of the listed request SHALL keep focus and caret. A privacy note SHALL state that the credentials stay with the user. The footer SHALL offer a ghost `Skip toolset` (`ToolsetSigninI18nKeys.Skip`) that declines the event and the primary action: `Save and continue` for an API key, `Sign in with <provider>` (or `Sign in`) for OAuth, `Retry` after an error, `Retry confirmation` on a report-retry row.

With several pending events, or once any event has been resolved in the current dialog session, the heading SHALL read `Connect <n> toolsets` with `n` counting pending and resolved requests, and a progress line SHALL count the resolved ones. Resolved requests (`useSigninInterrupt`'s `resolvedRows`, one per resolved event — a login that also resolves sibling events adds one for each — cleared once nothing is pending) SHALL stay listed as `Connected` or `Skipped`. Each pending request SHALL be a card with its name, version and auth-type badge, its auth-specific field or waiting line, any error, a ghost `Skip this toolset` and its primary action (`Connect` for an API key). While more than one event is pending the footer SHALL offer `Skip the rest` (`ToolsetSigninI18nKeys.SkipRest`), which declines every pending event. A browser-blocked OAuth window SHALL be shown as a warning section message with the `Retry` action; other recoverable errors are shown inline in an always-mounted assertive live region. Outside a bulk run only the request currently being processed SHALL be disabled.

The dialog is split across three layers. `useSigninInterrupt` (`libs/chat-hooks/src/signin-interrupt/useSigninInterrupt/useSigninInterrupt.ts`, exported from the root and `@epam/ai-dial-chat-hooks/external-services`) owns the non-rendering state: metadata fetches, row resolution (`libs/chat-hooks/src/signin-interrupt/signin-row-info.ts`), per-row progress and `SigninInterruptRowError`, the offline-use consent, sibling success reporting, the NONE auto-resolve, and the `SigninInterruptAnnouncement` for the status region; every host operation (toolset/service fetch, both logins, `refetchToolsets`, `reportEvent`) and the active/primary locale arrive as parameters. The presentational `SigninInterruptDialog` from `@epam/ai-dial-catalog` (`libs/catalog/src/components/SigninInterruptDialog/SigninInterruptDialog.tsx`) renders the popup, rows, statuses and live regions from plain row props, `SigninInterruptDialogLabels` with English defaults, `SigninInterruptDialogColors` and `*ClassName` typography props. The app component keeps only the contexts, `server-api` calls, feature-flag gating, and the `t()` mapping of labels, row errors and announcements.

"Not dismissible" constrains the client-channel lifecycle, not only the dialog's own event handlers: the dialog renders `ClientChannelProvider`'s pending-event map, so any teardown that clears that map dismisses the dialog on the user's behalf. While the dialog lists at least one unresolved event, the subscription SHALL therefore be pinned open — the idle-disconnect timer SHALL NOT fire and leaving a streaming-capable route SHALL NOT tear the channel down (see the `client-channel-protocol` requirements for the flag gate and the idle disconnect). The pin is also what keeps the event resolvable at all, since a `report` is addressed to the channel id Core is blocked on. The two teardowns that end the mechanism rather than idling it — the `liveChatInteraction` flag flipping off, and the provider unmounting on logout or app teardown — remain unconditional and do clear the pending events.

i18n keys: every member of `ToolsetSigninI18nKeys` in `apps/chat/src/constants/i18n-keys/toolset-signin.ts`, re-exported from `apps/chat/src/constants/translation-keys.ts` (among them `toolsetSignin.connectTitle`, `toolsetSignin.signInTitle`, `toolsetSignin.multipleTitle`, `toolsetSignin.apiKeyDescription`, `toolsetSignin.oauthDescription`, `toolsetSignin.progress`, `toolsetSignin.oauthBadge`, `toolsetSignin.apiKeyLabel`, `toolsetSignin.whatHappensNext`, `toolsetSignin.waitingTitle`, `toolsetSignin.popupBlockedTitle`, `toolsetSignin.apiKeyPrivacy`, `toolsetSignin.oauthPrivacy`, `toolsetSignin.saveAndContinue`, `toolsetSignin.signInWith`, `toolsetSignin.skip`, `toolsetSignin.skipRow`, `toolsetSignin.skipRest`, `toolsetSignin.connected`, `toolsetSignin.skipped`, `toolsetSignin.errorLoginFailed`, `toolsetSignin.errorPopupBlocked`, `toolsetSignin.statusLoginSuccess`, `toolsetSignin.statusDeclineSuccess`), plus `ButtonsI18nKeys.Connect` and `ButtonsI18nKeys.Retry`.

RTL: dialog and row layout use logical Tailwind utilities (`ps-*`/`pe-*`/`text-start`, etc.) and no directional icons beyond a symmetric close-suppression (no close icon at all, since the dialog is non-dismissible); fully mirrors under `dir="rtl"` with no icon-flip needed since it uses no directional icons.

Accessibility: dialog root uses `role="dialog"` + `aria-modal="true"` + `aria-labelledby` pointing at the title; focus is trapped/moved to the first actionable control on open and restored appropriately; each row's processing state is exposed via `aria-busy` on the row and a shared `aria-live="polite"` status region announces per-action outcomes (e.g. "Login succeeded for <toolset>", "Declined <toolset>"); background content is not `aria-hidden` while still focusable — the app SHALL use `inert` on the rest of the application while the dialog is open, per the repo's a11y rules for focus-trap-safe hiding.

#### Scenario: Dialog appears on first pending event
- **WHEN** the first `toolset/signin` event is received while the feature flag is enabled
- **THEN** the global dialog renders that request with its auth-specific heading, body and `Skip toolset` / primary actions

#### Scenario: Dialog cannot be dismissed without resolving events
- **WHEN** the user presses Escape or clicks outside the dialog while events remain pending
- **THEN** the dialog remains open and no event is resolved

#### Scenario: The dialog outlives the generation that produced its event
- **WHEN** the completion that carried the `toolset/signin` event ends or errors out while the event is still unresolved, so nothing is generating any more
- **THEN** the dialog stays open with the event listed and resolvable — the idle-disconnect grace period does not elapse into a teardown that would clear it

#### Scenario: The dialog survives a route change
- **WHEN** the application navigates away from the streaming-capable route while the dialog still lists an unresolved event
- **THEN** the dialog stays open, its rows stay actionable, and a subsequent login or decline reports successfully on the same channel

#### Scenario: Metadata not yet loaded shows a fallback name
- **WHEN** a pending event references a toolset whose metadata has not finished loading
- **THEN** the row shows a fallback label derived from the toolset id instead of blocking rendering

#### Scenario: Only the active row is disabled during processing
- **WHEN** the user starts the login of one listed request while two other requests are pending
- **THEN** only the clicked row's actions become disabled/`aria-busy`; the other rows remain clickable

#### Scenario: API-key and OAuth requests get different content
- **WHEN** a single pending event belongs to an API-key toolset, and later a single pending event belongs to an OAuth toolset whose authorization endpoint is on `login.microsoftonline.com`
- **THEN** the first shows `Connect <name>`, an `API key` badge, a password field and `Save and continue`; the second shows `Sign in to <name>`, an `OAuth · Microsoft` badge, the next steps and `Sign in with Microsoft`

#### Scenario: OAuth login in progress
- **WHEN** the user starts the OAuth login of a single request
- **THEN** the next steps are replaced by a waiting panel naming the Microsoft window until the login resolves

#### Scenario: Resolved requests stay listed
- **WHEN** three events are pending and the user connects one of them
- **THEN** the dialog reads `Connect 3 toolsets`, its progress line reads `1 of 3 done`, and the connected request is listed as `Connected` above the two pending cards

