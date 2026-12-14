## MODIFIED Requirements

### Requirement: Global non-dismissible toolset sign-in dialog

When one or more `toolset/signin` events (or `external-service/signin` events, which the same dialog lists alongside them) are pending, the `liveChatInteraction` feature flag is enabled, and the `OverlayFeature.LiveChatInteraction` UI feature is enabled, a global `SigninInterruptDialog` (`apps/chat/src/components/SigninInterruptDialog/SigninInterruptDialog.tsx`, lazy-loaded and mounted in `apps/chat/src/app/app.tsx`) SHALL render, mounted at the authenticated-application level (visible regardless of which route/conversation is active). The dialog SHALL NOT be dismissible by clicking outside, pressing Escape, or any action other than resolving every listed event (login or decline). It SHALL list every pending event as a row showing the toolset's name/version (or a fallback derived from the toolset id while metadata is loading) and per-row `Log in` / `Decline` actions, plus a single `Decline all` footer action rendered only while more than one event is pending. With a single pending event the footer SHALL instead offer a `Cancel` action (`ButtonsI18nKeys.Cancel`) that declines that event and closes the dialog, since the dialog has no close icon. While more than one event is pending, the heading SHALL show the pending count. When the bulk action defined below is unavailable and no run is active, the footer SHALL offer a `Log in to <name>` action (`ToolsetSigninI18nKeys.LogInTo`) that starts the login of the first row that is idle, needs credentials and can be submitted, omitted when no row qualifies. Each row SHALL be a single line — name, version in secondary text, an icon-only `Decline` and a `Log in` action that reads `Retry` while the row shows an error — with any API key field, error or hint below it; rows SHALL be separated by spacing rather than divider rules. Outside a bulk run only the row currently being processed SHALL be disabled. During a bulk run, the queue controls conflicting actions as specified below.

The dialog is split across three layers. `useSigninInterrupt` (`libs/chat-hooks/src/signin-interrupt/useSigninInterrupt/useSigninInterrupt.ts`, exported from the root and `@epam/ai-dial-chat-hooks/external-services`) owns the non-rendering state: metadata fetches, row resolution (`libs/chat-hooks/src/signin-interrupt/signin-row-info.ts`), per-row progress and `SigninInterruptRowError`, the offline-use consent, sibling success reporting, the NONE auto-resolve, and the `SigninInterruptAnnouncement` for the status region; every host operation (toolset/service fetch, both logins, `refetchToolsets`, `reportEvent`) and the active/primary locale arrive as parameters. The presentational `SigninInterruptDialog` from `@epam/ai-dial-catalog` (`libs/catalog/src/components/SigninInterruptDialog/SigninInterruptDialog.tsx`) renders the popup, rows, statuses and live regions from plain row props, `SigninInterruptDialogLabels` with English defaults, `SigninInterruptDialogColors` and `*ClassName` typography props. The app component keeps only the contexts, `server-api` calls, feature-flag gating, and the `t()` mapping of labels, row errors and announcements.

"Not dismissible" constrains the client-channel lifecycle, not only the dialog's own event handlers: the dialog renders `ClientChannelProvider`'s pending-event map, so any teardown that clears that map dismisses the dialog on the user's behalf. While the dialog lists at least one unresolved event, the subscription SHALL therefore be pinned open — the idle-disconnect timer SHALL NOT fire and leaving a streaming-capable route SHALL NOT tear the channel down (see the `client-channel-protocol` requirements for the flag gate and the idle disconnect). The pin is also what keeps the event resolvable at all, since a `report` is addressed to the channel id Core is blocked on. The two teardowns that end the mechanism rather than idling it — the `liveChatInteraction` flag flipping off, and the provider unmounting on logout or app teardown — remain unconditional and do clear the pending events.

i18n keys: every member of `ToolsetSigninI18nKeys` in `apps/chat/src/constants/translation-keys.ts` (`toolsetSignin.dialogTitle`, `toolsetSignin.dialogDescription`, `toolsetSignin.rowDecline`, `toolsetSignin.declineAll`, `toolsetSignin.apiKeyLabel`, `toolsetSignin.apiKeyPlaceholder`, `toolsetSignin.errorLoginFailed`, `toolsetSignin.adminConsentRequired`, `toolsetSignin.offlineUnavailable`, `toolsetSignin.dialNativeHint`, `toolsetSignin.errorPopupBlocked`, `toolsetSignin.errorDeclineFailed`, `toolsetSignin.statusLoginSuccess`, `toolsetSignin.statusDeclineSuccess`, `toolsetSignin.noCredentialsRequired`, `toolsetSignin.offlineUsageConsent`, `toolsetSignin.offlineUsageConsentHint`).

RTL: dialog and row layout use logical Tailwind utilities (`ps-*`/`pe-*`/`text-start`, etc.) and no directional icons beyond a symmetric close-suppression (no close icon at all, since the dialog is non-dismissible); fully mirrors under `dir="rtl"` with no icon-flip needed since it uses no directional icons.

Accessibility: dialog root uses `role="dialog"` + `aria-modal="true"` + `aria-labelledby` pointing at the title; focus is trapped/moved to the first actionable control on open and restored appropriately; each row's processing state is exposed via `aria-busy` on the row and a shared `aria-live="polite"` status region announces per-action outcomes (e.g. "Login succeeded for <toolset>", "Declined <toolset>"); background content is not `aria-hidden` while still focusable — the app SHALL use `inert` on the rest of the application while the dialog is open, per the repo's a11y rules for focus-trap-safe hiding.

#### Scenario: Dialog appears on first pending event
- **WHEN** the first `toolset/signin` event is received while the feature flag is enabled
- **THEN** the global dialog renders listing that event with `Log in` and `Decline` actions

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
- **WHEN** no bulk run is active and the user clicks `Log in` on one row while two other rows are pending
- **THEN** only the clicked row's actions become disabled/`aria-busy`; the other rows remain clickable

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
- **THEN** the callback popup closes itself, as before this change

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

## ADDED Requirements

### Requirement: Default-off toolset bulk sign-in

Chat SHALL expose `features.toolsetLoginAll` as a client-visible boolean with default false, controlled by `TOOLSET_LOGIN_ALL_ENABLED` and optionally restricted by `TOOLSET_LOGIN_ALL_ENABLED_ROLES` under existing feature-role resolution. The app SHALL offer **Log in all** in place of the next-row footer action only when the effective flag is true, the dialog's existing capability and UI gates allow it, and requests for at least two distinct toolset credential targets are pending. A target is a toolset ID together with its resolved credentials level. External services do not count as targets and are never part of a run. While metadata of a pending toolset is unresolved or a single login is running, the app SHALL NOT start a run.

#### Scenario: Deployment or role has no access
- **WHEN** the flag is absent, false, or excluded for the current user's roles
- **THEN** the existing per-row, next-row and decline controls follow their existing rules and no bulk action can start

#### Scenario: Eligible dialog
- **WHEN** both dialog gates and the bulk flag allow the UI and two different toolsets are pending
- **THEN** the footer shows Log in all, including when an additional external service is pending
- **AND** with just one toolset plus an external service, or only duplicate requests for one toolset, the ordinary footer applies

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

While a run is active, every row's `Log in` action SHALL be disabled, including external-service rows, so that no second authorization window opens. `Decline` SHALL stay available on every row that is not being processed; a declined target is dropped from the run at its next reconciliation. `Decline all` SHALL stop the run and then decline every pending event. Stop SHALL release the run without declining any pending request and SHALL return focus to an actionable control in the dialog.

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
