# toolset-signin-interrupt Specification

## Purpose
TBD - created by archiving change interactive-toolset-login-chat. Update Purpose after archive.
## Requirements

### Requirement: `ClientChannelProvider` owns subscription lifecycle and pending events

A `ClientChannelProvider` (React Context, `apps/chat/src/context/ClientChannelContext.tsx`, consumer hook `useClientChannel`) SHALL be mounted once inside `RequireAuth` in `apps/chat/src/AppRoot.tsx`, directly inside `GenerationProvider`, so it survives conversation route navigation. Its context value SHALL be wrapped in `useMemo`. It SHALL own:
- the current channel id (or none);
- the connection status;
- a `Map<eventId, PendingClientChannelEvent>` of pending events parsed from the SSE stream: `toolset/signin`, `external-service/signin` and `resource/consent` (see `resource-consent-interrupt`);
- the in-memory consent refusal memory, recorded through `rememberConsentRefusal(askingAppId)` on the context value;
- the **connection demand registry** that decides whether a subscription should exist at all (see `client-channel-demand-lifecycle`).

The consumer hook SHALL throw if used outside the provider, matching the `ThemeContext` reference pattern. Consumers that handle only sign-ins SHALL receive only sign-in events: the sign-in hook's input type (`PendingSigninEvent`) excludes the consent kind.

The demand registry SHALL remain internal to the provider: it SHALL NOT appear on `ClientChannelContextValue`, so consumers (`SigninInterruptDialog`, `Conversation` and `AppPreviewChat`) see no demand-related surface. Mounting the provider SHALL NOT itself create demand and SHALL NOT open a subscription. A pending consent event pins the channel open exactly like a pending sign-in event.

#### Scenario: Provider survives conversation navigation
- **WHEN** the user navigates from one conversation to another while a channel subscription is active
- **THEN** the subscription, any pending signin or consent events, the refusal memory and any outstanding demand remain intact, unaffected by the route change

#### Scenario: Consumer used outside provider
- **WHEN** `useClientChannel` is called from a component not wrapped by `ClientChannelProvider`
- **THEN** it throws a clear error identifying the missing provider

#### Scenario: Mounting the provider opens no subscription
- **WHEN** `ClientChannelProvider` mounts with the flag enabled on a streaming-capable route
- **THEN** it holds no subscription and no demand until a completion is requested

#### Scenario: A pending consent question keeps the channel open
- **WHEN** a generation settles while a consent row is still pending
- **THEN** the channel stays subscribed until the row is answered, as it does for a pending sign-in event

### Requirement: SSE event parsing tolerates fragmented network chunks

The client-channel SSE reader SHALL buffer partial reads and only parse complete `data: <json>\n\n` frames, exactly as the completion stream's `parseSSELine` buffering (`libs/chat-hooks/src/conversation/create-chat-stream-api.ts`) does for completions. It SHALL NOT assume one JSON event arrives within a single `reader.read()` result.

#### Scenario: One event split across two network chunks
- **WHEN** a single `toolset/signin` SSE frame arrives split across two `reader.read()` results
- **THEN** the parser buffers the fragments and emits exactly one parsed event once the frame is complete

#### Scenario: Two events arrive in one network chunk
- **WHEN** two complete SSE frames arrive together in a single `reader.read()` result
- **THEN** the parser emits both events, in order, without dropping or merging them

### Requirement: Reconnect with bounded retries

On stream error or close, the provider SHALL retry subscribing with capped exponential backoff (1s, 2s, 4s, 8s, 16s — 5 attempts), sending the previous channel id (if any) on each retry attempt. After 5 failed attempts it SHALL stop retrying automatically and resume only when a new completion is issued. Pending events already known to the dialog SHALL NOT be cleared merely because the connection dropped.

Retries SHALL be attempted only while the connection is still justified — that is, while the flag and route condition hold **and** connection demand is outstanding, or while a sign-in event is still unresolved. A dropped connection that nothing is waiting on SHALL NOT be retried: the retry timer SHALL be cleared and the provider SHALL settle into a disconnected state until the next completion requests a channel. An unresolved sign-in event SHALL keep reconnect available even when the route condition is false, so a stream error cannot leave that event permanently unreportable.

Tab visibility SHALL NOT resume retrying. The retry budget SHALL be reset when fresh demand is acquired for a new completion, which is what recovers a channel whose retries were exhausted; it SHALL NOT be reset by a `visibilitychange` event.

#### Scenario: Transient disconnect recovers
- **WHEN** the SSE connection drops while a completion still holds demand, and reconnects successfully within the retry window
- **THEN** the channel id is resumed (or a fresh one issued) and pending events remain visible in the dialog throughout

#### Scenario: Retries exhausted
- **WHEN** 5 consecutive reconnect attempts fail
- **THEN** the provider stops retrying and marks connection status as disconnected until a new completion acquires demand and triggers a fresh attempt

#### Scenario: A drop with nothing waiting is not retried
- **GIVEN** the channel dropped after every generation settled, with no pending sign-in event and no outstanding demand
- **WHEN** the stream close is observed
- **THEN** no reconnect is scheduled and no retry timer remains armed

#### Scenario: A pinned channel reconnects off-route
- **GIVEN** the sign-in dialog lists an unresolved event and the user has navigated to a non-streaming-capable route
- **WHEN** the pinned channel's stream drops
- **THEN** reconnect is still attempted under the capped backoff, reusing the existing channel id, so the event stays reportable

#### Scenario: Visibility does not resume exhausted retries
- **WHEN** the retry budget is exhausted with no demand outstanding and the tab is backgrounded and then made visible
- **THEN** no new subscribe attempt is made and the retry budget is not reset

### Requirement: Global non-dismissible toolset sign-in dialog

When one or more `toolset/signin` events (or `external-service/signin` events, which the same dialog lists alongside them) are pending, the `liveChatInteraction` feature flag is enabled, and the `OverlayFeature.LiveChatInteraction` UI feature is enabled, a global `SigninInterruptDialog` (`apps/chat/src/components/SigninInterruptDialog/SigninInterruptDialog.tsx`, lazy-loaded and mounted in `apps/chat/src/app/app.tsx`) SHALL render, mounted at the authenticated-application level (visible regardless of which route/conversation is active). The dialog SHALL NOT be dismissible by clicking outside, pressing Escape, or any action other than resolving every listed event (login or decline); it has no close icon.

With one pending event and nothing resolved since the dialog opened, the dialog SHALL show that request alone, tailored to its authentication type. The heading names the resource — `Connect <name>` (`ToolsetSigninI18nKeys.ConnectTitle`) for an API-key or no-credential request, `Sign in to <name>` (`ToolsetSigninI18nKeys.SignInTitle`) for an OAuth or DIAL-native request — followed by a why-line and a resource card with the icon, name, version and an auth-type badge (`API key`, or `OAuth · <provider>` where the provider is derived from the authorization endpoint). An API-key request SHALL show a password field with a reveal toggle inside its own `<form>` (Enter acts as the primary action only while it is enabled); an OAuth request SHALL list what happens next, including the requested scopes when the resource declares them, and while its login is in flight (`SigninInterruptRow.isLoggingIn`, which a decline or a report retry never sets) SHALL replace that list with a waiting panel naming the provider window. If a second request arrives while the API key field has focus, the field of the listed request SHALL keep focus and caret. A privacy note SHALL state that the credentials stay with the user. The footer SHALL offer a ghost `Skip toolset` (`ToolsetSigninI18nKeys.Skip`) that declines the event and the primary action: `Save and continue` for an API key, `Sign in with <provider>` (or `Sign in`) for OAuth, `Retry` after an error, `Retry confirmation` on a report-retry row.

With several pending events, or once any event has been resolved in the current dialog session, the heading SHALL read `Connect <n> toolsets` with `n` counting pending and resolved requests, and a progress line SHALL count the resolved ones. Resolved requests (`useSigninInterrupt`'s `resolvedRows`, one per resolved event — a login that also resolves sibling events adds one for each — cleared once nothing is pending) SHALL stay listed as `Connected` or `Skipped`. Each pending request SHALL be a card with its name, version and auth-type badge, its auth-specific field or waiting line, any error, a ghost `Skip this toolset` and its primary action (`Connect` for an API key). While more than one event is pending the footer SHALL offer `Skip the rest` (`ToolsetSigninI18nKeys.SkipRest`), which declines every pending event. A browser-blocked OAuth window SHALL be shown as a warning section message with the `Retry` action; other recoverable errors are shown inline in an always-mounted assertive live region. Outside a bulk run only the request currently being processed SHALL be disabled. During a bulk run, the queue controls conflicting actions as specified in "Accessible queue feedback". While a request's own OAuth login waits for its provider window (`SigninInterruptRow.canStopLogin`, never set for an API-key or DIAL-native login, a Log in all step, or once the login has resolved), its `Skip toolset` / `Skip this toolset` action SHALL stay enabled in both layouts, so a provider window that never reports back cannot hold the request.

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
- **WHEN** no bulk run is active and the user starts the login of one listed request while two other requests are pending
- **THEN** only the clicked row's actions become disabled/`aria-busy`; the other rows remain clickable

#### Scenario: API-key and OAuth requests get different content
- **WHEN** a single pending event belongs to an API-key toolset, and later a single pending event belongs to an OAuth toolset whose authorization endpoint is on `login.microsoftonline.com`
- **THEN** the first shows `Connect <name>`, an `API key` badge, a password field and `Save and continue`; the second shows `Sign in to <name>`, an `OAuth · Microsoft` badge, the next steps and `Sign in with Microsoft`

#### Scenario: OAuth login in progress
- **WHEN** the user starts the OAuth login of a single request
- **THEN** the next steps are replaced by a waiting panel naming the Microsoft window until the login resolves

#### Scenario: Skip while the provider window is still open
- **WHEN** the user starts the OAuth login of a listed request, cancels on the provider page, which then stays open on the provider's home page, and clicks `Skip this toolset` on the waiting card
- **THEN** the action is enabled, the provider window is closed, the login is stopped without re-reading the toolset, and only `{ id: eventId, result: 'denied' }` is reported for that event

#### Scenario: Resolved requests stay listed
- **WHEN** three events are pending and the user connects one of them
- **THEN** the dialog reads `Connect 3 toolsets`, its progress line reads `1 of 3 done`, and the connected request is listed as `Connected` above the two pending cards

### Requirement: Shared `useToolsetLogin` controller with stale-credential override

The API key and OAuth login orchestration SHALL live in the shared `useToolsetLogin` hook (`libs/chat-hooks/src/oauth/useToolsetLogin/useToolsetLogin.ts`, exported from `@epam/ai-dial-chat-hooks/oauth`), which `SigninInterruptDialog` consumes through the thin app adapter `apps/chat/src/hooks/toolsets/useToolsetLogin.ts` (injecting `server-api/toolsets`'s `loginToolset`/`logoutToolset`/`getToolset` and `ROUTES.ToolsetSignIn` as the OAuth callback path). `CatalogView` uses the separate `useCatalogToolsetCredentials` hook from `@epam/ai-dial-chat-hooks`. The hook's login params SHALL accept a `forceStale?: boolean` option; when `true`, it SHALL log out the target credentials level before calling `loginToolset`/navigating the OAuth popup, regardless of the locally cached status — because a `toolset/signin` event is proof the Core-side credentials are invalid even when the local cache still reports `SIGNED_IN`. `SigninInterruptDialog` SHALL always pass `forceStale: true`. After a successful login, the dialog SHALL call `refetchToolsets()` (from `DeploymentsContext`) to refresh authoritative state before reporting success.

Credentials level selection for a signin-triggered login SHALL follow the existing rule: public toolset → `USER` level; private toolset → `GLOBAL` level. The dialog SHALL NOT offer an organization-credential-management choice (no admin "Manage credentials" affordance), even for admin users.

#### Scenario: Locally signed-in credentials are treated as stale
- **WHEN** a `toolset/signin` event arrives for a toolset whose local cached status is `SIGNED_IN` at the relevant level
- **THEN** the login action still logs out that level first before submitting new credentials, rather than skipping login because the UI believed it was already signed in

#### Scenario: API key login for a signin event
- **WHEN** the user submits an API key for a pending event's toolset
- **THEN** the row's `Log in` action stays disabled until the trimmed input is non-empty, the hook calls `loginToolset` with the trimmed key, the dialog refetches toolsets, and only then reports `success` for that event's id

#### Scenario: API key login fails
- **WHEN** the API key login call fails
- **THEN** the event remains pending, a recoverable inline error is shown on that row, and no `report` is sent to the client channel

#### Scenario: Private toolset uses GLOBAL level
- **WHEN** the pending event's toolset is private
- **THEN** the login action targets `GLOBAL` credentials, not `USER`

### Requirement: OAuth login from the signin dialog reuses the existing popup/callback mechanism

The dialog's `Log in` action for an OAuth-configured toolset SHALL reuse the existing `@epam/ai-dial-chat-hooks/oauth` popup mechanism (`waitForToolsetOAuthResult`; with `forceStale` the popup is opened synchronously via `openToolsetOAuthPopup` before the logout call and then navigated via `navigateToolsetOAuthPopup`, otherwise `initiateOAuthLogin`) and the existing toolset OAuth callback route (`ROUTES.ToolsetSignIn`): synchronous popup open (with popup-blocked detection surfaced as a row-level error), `state`-based validation, popup-owned `sessionStorage`, `popup.opener = null` severed before external navigation, and `BroadcastChannel`-delivered results. On a `Cancelled` result (popup closed without a message), the hook SHALL re-verify the real toolset status via `getToolset` before deciding whether to report success or leave the event pending, exactly as the catalog's toolset login does for the same race. Outside a bulk run the callback SHALL close itself once the opener acknowledges the result. Inside a bulk run the same per-step validation, storage and exchange apply, but the window is shared by the run's steps as specified in "Sequential OAuth in one window": it is opened once for the run, and the callback waits for the run's next command instead of closing after an acknowledgement.

#### Scenario: OAuth login succeeds
- **WHEN** the popup reports a `Success` result on its `BroadcastChannel`
- **THEN** the dialog refetches toolsets and reports `{ id: eventId, result: 'success' }` on the client channel

#### Scenario: Popup blocked
- **WHEN** the browser blocks the synchronous popup open
- **THEN** the row shows a recoverable "popup blocked" error and the event remains pending

#### Scenario: Popup closed without a result
- **WHEN** the user closes the popup before any message is posted
- **THEN** the hook calls `getToolset` to verify the real status; if still not signed in, the event remains pending and no report is sent

#### Scenario: Single login keeps closing its popup
- **WHEN** no bulk run is active and an OAuth login's callback reports a result that the opener acknowledges
- **THEN** the callback popup closes itself

### Requirement: Decline and decline-all reporting

A row's `Cancel` (single decline) action SHALL report `{ id: eventId, result: 'denied' }` via `POST /api/v1/client-channel/report` and SHALL remove that event from the pending map only after the report call succeeds; on failure, the event remains pending with a recoverable row-level error. A decline of a row whose own OAuth login is waiting SHALL first stop that login through its `AbortSignal` (`ToolsetLoginParams.signal` / `ExternalServiceLoginParams.signal`), which closes the provider window; the stopped login's outcome SHALL NOT change the row or send a report. Unmounting `useSigninInterrupt` SHALL stop every waiting login the same way. `Decline all` SHALL issue a report call for every currently pending event; each event SHALL be removed independently as its own report succeeds, so a partial failure (some succeed, some fail) leaves only the failed ones visible and retryable.

#### Scenario: Single decline succeeds
- **WHEN** the user clicks `Cancel` on one row and the report call succeeds
- **THEN** that event is removed from the dialog; other pending events are unaffected

#### Scenario: Single decline fails
- **WHEN** the report call for a decline fails
- **THEN** the event remains listed with a retryable error, and the dialog is not dismissed

#### Scenario: Decline all with partial failure
- **WHEN** `Decline all` is clicked with three pending events and the report call fails for exactly one of them
- **THEN** the two successfully-reported events are removed and the one that failed remains visible with a retryable error

#### Scenario: Decline stops a waiting OAuth login
- **WHEN** the user declines a row while its own OAuth login waits for the provider window
- **THEN** the login's signal is aborted, the window closes, and the login's `Cancelled` outcome neither returns the row to idle nor reports anything; if the `denied` report fails, the row shows the decline error and can be signed in to again

### Requirement: Multiple and duplicate events are handled per event id

Pending events SHALL be keyed by their protocol `id`, never by `toolsetId` alone. Multiple concurrent pending events for different toolsets SHALL all be listed simultaneously. Multiple concurrent pending events for the *same* toolset SHALL also all be listed as separate rows. A duplicate delivery of an event with an `id` already present in the pending map SHALL be deduplicated (no duplicate row added, no duplicate report sent for an already-resolved id).

When a login for one event succeeds, the client SHALL report `success` individually for every other still-pending event that targets the same `toolsetId` **and** the same resolved credentials level, rather than resolving only the first match and leaving the rest pending indefinitely. The client SHALL await each of these reports and record its outcome per event id. A sibling whose report fails SHALL stay listed with a retryable report error, and retrying it SHALL resend only that report, without logging the toolset out or signing it in again.

#### Scenario: Two events for the same toolset
- **WHEN** two `toolset/signin` events for the same `toolsetId` arrive with different event ids
- **THEN** both are listed as separate rows

#### Scenario: Duplicate event id delivered twice
- **WHEN** an event with an `id` already in the pending map is received again (e.g. after a reconnect replay)
- **THEN** no duplicate row is added and no duplicate report is later sent for that id

#### Scenario: One login resolves sibling events for the same toolset and level
- **WHEN** the user successfully logs in for one of two pending events that share the same `toolsetId` and resolved credentials level
- **THEN** the client also reports `success` for the sibling event's id, and both rows are removed

#### Scenario: A sibling report fails
- **WHEN** the user successfully logs in for one of two pending events that share the same `toolsetId` and resolved credentials level, and the sibling's report fails while its channel is still active
- **THEN** the logged-in event's row is removed, the sibling's row stays with a retryable report error, and retrying it sends only that report

#### Scenario: Event for a background conversation
- **WHEN** a `toolset/signin` event arrives while its originating conversation is not the currently displayed one
- **THEN** the event is still listed in the global dialog (not scoped to the currently visible conversation) since the dialog is tab-wide, not per-conversation

### Requirement: Mobile and desktop layout parity

`SigninInterruptDialog` SHALL render usably on both mobile and desktop breakpoints using the project's named Tailwind breakpoints (`mobile`, `desktop`) and, where JS branching is required, `useIsMobile` — never raw `window.innerWidth` checks. On mobile it SHALL use a full-width/bottom-sheet-style layout consistent with other global mobile dialogs in the app; on desktop a centered modal.

#### Scenario: Mobile viewport
- **WHEN** the dialog renders at a mobile breakpoint
- **THEN** it uses the mobile dialog layout and all actions remain reachable without horizontal scrolling

### Requirement: Memoization of dialog state derivations

Derived values passed to `SigninInterruptDialog` rows (e.g. resolved toolset display name/version, per-row disabled state) SHALL be memoized with `useMemo`/`useCallback` where computed from the pending-events map and toolset list, to avoid re-rendering every row on every unrelated context update.

#### Scenario: Unrelated context update does not re-render all rows
- **WHEN** an unrelated piece of `DeploymentsContext` state changes while the dialog is open
- **THEN** rows whose underlying event/toolset data did not change do not re-render

### Requirement: Default-off toolset bulk sign-in

Chat SHALL expose `features.toolsetLoginAll` as a client-visible boolean with default false, controlled by `TOOLSET_LOGIN_ALL_ENABLED` and optionally restricted by `TOOLSET_LOGIN_ALL_ENABLED_ROLES` under existing feature-role resolution. The app SHALL offer **Log in all** as the main footer action of the multi-request dialog, beside `Skip the rest`, only when the effective flag is true, the dialog's existing capability and UI gates allow it, and requests for at least two distinct toolset credential targets are pending. A target is a toolset ID together with its resolved credentials level. External services do not count as targets and are never part of a run. While metadata of a pending toolset is unresolved or a single login is running, the app SHALL NOT start a run.

#### Scenario: Deployment or role has no access
- **WHEN** the flag is absent, false, or excluded for the current user's roles
- **THEN** the existing per-request and skip controls follow their existing rules and no bulk action can start

#### Scenario: Eligible dialog
- **WHEN** both dialog gates and the bulk flag allow the UI and two different toolsets are pending
- **THEN** the footer shows Log in all, including when an additional external service is pending
- **AND** with just one toolset plus an external service, or only duplicate requests for one toolset, the footer offers no Log in all

### Requirement: Bulk sign-in start and order

On activation of Log in all, `useSigninInterrupt` SHALL snapshot the targets of the visible pending toolset requests and the displayed offline-use consent. A run SHALL NOT start while a target that needs an API key has an empty key field: activating Log in all then moves focus to the first empty key field and shows a required-field error on it, and no credential operation starts. The run SHALL execute the API-key targets first, then the OAuth targets, each group in display order. It SHALL execute at most one credential operation at a time, with the target's resolved level, the snapshotted consent and the stale-credential handling below.

#### Scenario: Missing API key at start
- **WHEN** the user activates Log in all while a queued API-key target's key field is empty
- **THEN** no run starts, no window opens, focus moves to that key field and the field shows a required-field error

#### Scenario: Mixed queue order
- **WHEN** a run starts with OAuth target A listed above API-key target B and OAuth target C
- **THEN** B is submitted first, then A, then C

### Requirement: Bulk sign-in step outcomes and reconciliation

Before each step, the run SHALL reconcile its snapshot against the current channel and the live pending requests, and SHALL skip a target that has no pending request left. A confirmed login SHALL refresh toolsets and await an individual success report for each matching pending event at the same level before the next step starts; this also covers later duplicates of that target that are already pending at success. A request for a new, distinct target that arrives during a run SHALL NOT join it and stays available for individual login. An existing catalog status, a matching provider, or a successful login for a different target SHALL NOT satisfy a pending interrupt.

A step whose credential operation fails while the run can still proceed — an API key that is rejected, or an OAuth callback that reports a failure, including a provider-side denial — SHALL leave its row with the existing row error and pending events, and the run SHALL continue with the next target. A failed report SHALL leave its row with a retryable report error, and the run SHALL continue. The run SHALL pause only when its authorization window is lost, as specified in "Sequential OAuth in one window".

Each run SHALL apply the stale-credential logout at most once per target. A step for a target whose stale-credential logout this run already applied SHALL NOT log it out again.

#### Scenario: Duplicates and a late target
- **WHEN** targets A and B are queued, A has two pending requests, and a request for a new target C arrives during A's sign-in
- **THEN** A logs in once, both A reports complete, then B starts if it is still pending, and C stays available for individual login

#### Scenario: A step fails
- **WHEN** a queued API key is rejected, or an OAuth provider returns a denial to the callback
- **THEN** that row shows its login error and stays pending, and the run proceeds to the next target without a click

#### Scenario: Partial delivery
- **WHEN** a login succeeds and one of its reports fails while the same channel and event are still active
- **THEN** that row offers a report retry that resends only the outstanding report, without logging the toolset out or signing it in again, and the run proceeds to the next target

#### Scenario: Concurrent actions and teardown
- **WHEN** the user double clicks, stops the run, loses feature eligibility, or the channel or session ends
- **THEN** no duplicate credential operation starts, no further step starts automatically, and unresolved events stay for the ordinary controls on a live channel
- **AND** results that belong to an old channel never resolve events on a replacement channel

### Requirement: Sequential OAuth in one window

A run that contains an OAuth target SHALL open one authorization window synchronously inside the Log in all activation, before any `await`, even when API-key steps run first. The initiating tab SHALL build each OAuth step: it applies the stale-credential logout, then generates the step's OAuth `state` and authorize URL with the existing builder, and sends the window a command carrying the run id, the window id, the step id, the URL and the step's redirect state. Every window of a run has its own random id, so a window that the run replaced can never accept a command meant for its replacement. The command SHALL travel on a same-origin `BroadcastChannel` whose name is derived from a random per-run id, and SHALL carry no token, API key, client secret or authorization code. The callback window SHALL accept only a command for its own run and window, only for a later step than the last one it accepted, and only with an `http:` or `https:` URL. It SHALL write the step's redirect state into its own `sessionStorage` under the existing redirect-state key and navigate itself to the URL. The callback SHALL validate `state`, perform the existing exchange and report the step's result, bound to that run, window and step, on the existing flow channel.

Each OAuth step's result listener SHALL stay open until the run ends. A success that arrives late, from an attempt the initiating tab already treated as cancelled, SHALL confirm that target if no other attempt confirmed it. If the late result comes from a reachable window, the run SHALL continue in that window; otherwise it stays paused. Results whose run id or step does not match an attempt of the active run SHALL be ignored.

The window is lost when it is blocked at start, closed by the user, or does not acknowledge a command within a bounded timeout. The run SHALL then pause on the outstanding OAuth target and offer `Continue with <name>`, which opens a replacement window directly from that click and resumes with that target. Confirmed steps SHALL NOT repeat. When the run completes or stops, the initiating tab SHALL release its listeners and tell a reachable window to close.

#### Scenario: Two providers
- **WHEN** the user starts a run with two OAuth targets and completes both providers' prompts
- **THEN** both steps run in one window without another click in the dialog, each step's `state` is validated, and each target's events are reported separately

#### Scenario: Active identity-provider session
- **WHEN** both OAuth targets of a run use providers that complete without a prompt because of an existing browser session
- **THEN** the run finishes after the single Log in all activation with no further user action, and the window closes itself

#### Scenario: Window unavailable
- **WHEN** the browser blocks the window, or the user closes it before a step's result
- **THEN** the run pauses on the outstanding OAuth target, offers `Continue with <name>`, and keeps confirmed steps

#### Scenario: Late success after a pause
- **WHEN** the initiating tab treated a step as cancelled because the window looked closed, and that window later reports success for the step
- **THEN** the target is confirmed and reported without another logout, and the run continues in that window

#### Scenario: Foreign command
- **WHEN** the callback window receives a command with another run or window id, an earlier step, or a non-HTTP URL
- **THEN** it ignores the command and does not navigate

### Requirement: Bulk sign-in authorization window feedback

While a run owns the callback window, `ToolsetAuthCallback` SHALL show the run's progress as the target's name, its position and the total, in a polite `LiveRegion` that is mounted before its text. When the window has received no command within the bounded timeout, it SHALL show that it can be closed and offer a Close button. The page SHALL use logical layout and SHALL fully mirror under `dir="rtl"`. Chat SHALL translate its strings with `toolsetSignin.callbackQueueProgress`, `toolsetSignin.callbackQueueWaiting` (before the run sends a target) and `toolsetSignin.callbackQueueIdle`.

#### Scenario: Progress between steps
- **WHEN** the window waits for the next command or runs an API-key step before its first provider
- **THEN** it shows and announces the upcoming target's name and position, not a success or failure message

#### Scenario: Idle window
- **WHEN** no command arrives within the timeout
- **THEN** the window says it can be closed and offers a Close button, and the dialog treats the window as lost

### Requirement: Accessible queue feedback

The catalog dialog SHALL render localized controls and progress with English library defaults. Chat SHALL supply translated labels with `toolsetSignin.logInAll`, `toolsetSignin.queueProgress` (name, position, total), `toolsetSignin.continueWith`, `toolsetSignin.stopQueue`, `toolsetSignin.retryReport`, `toolsetSignin.apiKeyRequired` and, for a row whose report failed, `toolsetSignin.errorReportFailed`. Progress SHALL use the existing mounted polite live region. Controls SHALL be keyboard-accessible buttons in logical layout. The current row SHALL expose its busy state. Stop SHALL be available while a run is active.

While a run is active, every request's primary sign-in action SHALL be disabled, including external-service requests, so that no second authorization window opens. `Skip this toolset` SHALL stay available on every request that is not being processed; a declined target is dropped from the run at its next reconciliation. `Skip the rest` SHALL stop the run and then decline every pending event. Stop SHALL release the run without declining any pending request and SHALL return focus to an actionable control in the dialog.

#### Scenario: Keyboard run in either text direction
- **WHEN** a user starts the run by keyboard
- **THEN** progress identifies the current target, Stop is reachable by keyboard, and focus order follows the logical layout in both LTR and RTL

#### Scenario: Recovery by keyboard
- **WHEN** a run pauses because its window is lost
- **THEN** focus moves to `Continue with <name>`, and activating it by keyboard opens the replacement window

#### Scenario: Decline during a run
- **WHEN** the user declines a queued row that is not being processed while a run is active
- **THEN** the event is reported as denied, the row disappears, and the run skips that target

#### Scenario: Stop
- **WHEN** the user activates Stop during a run
- **THEN** no further step starts, a reachable window is closed, every unresolved event stays pending with the ordinary controls, and focus returns to an actionable control in the dialog
