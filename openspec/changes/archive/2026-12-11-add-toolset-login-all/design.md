## Context

Today the dialog derives its footer action from the first submittable row, so N pending toolsets cost N clicks in Chat, each followed by a popup that opens, runs the provider and closes. Three integration points affect ordering:

- `useSigninInterrupt` launches each login without returning its promise. It awaits the toolset refetch and the primary report, but fires sibling reports independently.
- `ClientChannelContext` removes a pending event only after its report succeeds, and reads the channel id at the moment `reportEvent` is called.
- The OAuth handshake closes the popup both from the initiating tab and from the callback after an acknowledgement.

A cross-origin provider can sever the initiating tab's `WindowProxy`. The tab then sees `popup.closed === true` while the window is still open, which is why cancellation is detected today by the initiating tab regaining focus, and re-verified with `getToolset`.

## Goals / Non-Goals

One activation in Chat runs sign-in for every displayed toolset target, mixing API keys and OAuth. Each provider keeps control of account selection, authentication and consent. The largest gain is for providers that share an identity-provider session: their steps complete without any prompt, so the whole run needs one click. A deployment opts in explicitly.

External services stay individual actions. Their logins add outcomes the user cannot finish inside the run (admin consent required, offline use unavailable, DIAL-native connection hints), and they run through their own hook. Targets that arrive during a run also stay individual actions.

## Decisions

### Gate at the existing app adapter

Register `features.toolsetLoginAll` and its optional role restriction next to `features.liveChatInteraction` in the backend config registry, with the same local-only capability classification and typed environment validation, following `apps/chat-api/AGENTS.md`. `SigninInterruptDialog.tsx` in `apps/chat` reads the effective flag with `useFeatureFlag`, passes a resolved boolean to the headless hook, and passes optional callbacks and labels to the catalog view. A missing field from an older server reads as false. `useFeatureFlag` takes a plain key, so no overlay protocol flag, route, API operation, cache, telemetry or generated client change is needed. `AppConfigContext` can refetch configuration, so a flag that turns off during a run stops further steps.

### Start only with complete input, API keys first

A run cannot start while a queued API-key target has an empty key field. Activating Log in all then focuses the first empty field and marks it with a required-field error. API-key targets run before OAuth targets, each group in display order. Together these rules remove every pause in which the authorization window would sit in front of Chat while the user has to come back and type a key. A user without a key for one target declines that row or logs in individually.

### One queue per active dialog and channel

The hook keeps a run token, an ordered snapshot, the snapshotted offline-use consent and the execution phase. A synchronous in-flight guard rejects a second start. Before each operation and before each report the run reads the latest pending map and channel identity. Reports are bound to the originating channel through the app adapter: `ClientChannelContext` gains a way to report on a given channel id and to refuse when it is no longer current. Confirmed credentials are recorded separately from delivered event ids. Pending requests are grouped by target, and reports are awaited with per-id outcomes. An ambiguous transport failure retries the same event id on the same channel. The design promises one logical resolution per event, not exactly-once transport delivery.

Individual and bulk login share one awaitable internal step. Its outcomes are provider success, failed login, lost window and failed report. The single-click path stays synchronous up to the popup open. Each confirmed credential operation keeps the existing refetch. The deployment refetch updates context and catches errors internally, so its result cannot certify another target's credentials.

### Continue past failures, pause only when the window is lost

A rejected API key, a provider denial or a failed exchange leaves the row with its existing error and the run moves on. A failed report leaves a report-retry action on the row and the run moves on. Retrying a report resends only the outstanding report on the same live channel, even after the run stops. The only pause is a lost window, because only a new click can open a replacement. This keeps the common case at one click and leaves every failure visible for an individual retry at the end.

### Stale-credential logout at most once per target per run

A `toolset/signin` event means the cached `SIGNED_IN` status may be stale, so every signin-triggered login logs the level out first. Within a run that logout is applied at most once per target. Without this rule a retry after a mistaken cancellation would log out credentials that the first attempt had just saved. After the run's logout, `getToolset` reporting `SIGNED_IN` is reliable evidence of the new login, so the existing cancellation re-verification remains valid.

### The initiating tab builds each step, the callback window navigates itself

On Start, if the run has an OAuth target, the hook opens one same-origin waiting window synchronously inside the activation, even when API-key steps run first. For every OAuth step the initiating tab:

1. applies the stale-credential logout for the target, if this run has not applied it yet;
2. generates the step's `state` and authorize URL with the existing builder;
3. sends `{ runId, windowId, stepId, url, redirectState }` on a `BroadcastChannel` named after a random per-run id. Each window of the run gets its own random `windowId`: when Continue opens a replacement while the old window still lives at a provider, both could otherwise accept the next command.

The callback window accepts only a command for its run and window, only for a later step than the last one it accepted, and only with an `http:` or `https:` URL. It writes `redirectState` into its own `sessionStorage` under the existing `TOOLSET_REDIRECT_STATE_KEY`, exactly as `writeRedirectStateAndNavigate` does today, and navigates itself. Because the callback's own window does the navigation, the run keeps working after a cross-origin provider severs the initiating tab's `WindowProxy`. `ToolsetRedirectState` gains an optional, non-secret `batch` field with the run, window and step ids. Commands never carry tokens, API keys, client secrets or authorization codes. Opener isolation, code scrubbing and `state` validation stay unchanged. Only the bulk path suppresses the callback's auto-close after an acknowledged success.

Generating the state in the initiating tab keeps the existing flow channel, named after `state`, as the result path. The initiating tab therefore listens before navigation starts and never has to learn a state the window invented.

### Late results and lost windows

Every OAuth step's result listener stays open until the run ends. When the initiating tab treated a step as cancelled because the window looked closed, a later success from that window still confirms the target, provided no other attempt has. If that window is reachable it receives the next command. A result whose run id or step does not match an attempt of the active run is ignored.

The window is lost when it is blocked at start, closed by the user, or does not acknowledge a command within a bounded handshake timeout. The run then pauses on the outstanding OAuth target and offers `Continue with <name>`, which opens a replacement from that click. Before opening it, the run checks live pending state and any late result for that target. On completion, stop or teardown the run releases its listeners and tells a reachable window to close. Ordinary single logins keep the existing close-on-acknowledgement paths.

A fresh popup per step would be simpler, but every step after the first would need a new click, because the browser allows one popup per activation. Parallel windows would need several activations as well, and would break the promised order.

### Concurrent controls

While a run is active, every row's `Log in` is disabled, external-service rows included, so that no second authorization window opens. `Decline` stays available on rows that are not being processed, and the run drops a declined target at its next reconciliation. `Decline all` stops the run, then declines every event. Stop cancels future steps, closes a reachable window and leaves the remaining requests pending. A login already confirmed for a still-live channel can finish reporting, but a completion is never applied to a replacement channel. Teardown releases per-row guards and clears run state. Derived row and label props are memoized with the existing container pattern.

### Callback window feedback

In a run, `ToolsetAuthCallback` shows the upcoming target's name, position and total in a polite `LiveRegion` that is mounted before its text, instead of the single-login success text. After the handshake timeout without a command it says it can be closed and offers a Close button. The new strings use `toolsetSignin.callbackQueueProgress`, `toolsetSignin.callbackQueueWaiting` and `toolsetSignin.callbackQueueIdle`.

## Risks / Trade-offs

- Browser navigation can sever an opener or deliver callbacks late. Every step is correlated by run, window and step. The automated tests run in jsdom, which cannot prove the one-click behavior, so it is checked by hand against real identity providers before the flag is enabled for a role.
- A report failure after a credential exchange could otherwise force a second logout. Progress is kept at report delivery, and partial sibling failure and retry are tested.
- The window covers Chat while a run is active, so status messages in the dialog's live region are not heard until the user returns. The callback window carries its own progress region for that time.
- Accessibility and narrow screens need controls that stay reachable while rows disappear. The dialog's focus trap and mounted `LiveRegion` are reused, focus moves to the empty key field or to Continue, and keyboard order and logical layout are verified in RTL.

## Migration Plan

Ship the backend setting with default false and additive optional library contracts. Enable it for a test role on a deployment with live interaction enabled. Removing the role or setting the flag false restores the ordinary controls once the app receives the updated configuration. No data migration is involved.

The flag is a kill switch for provider compatibility, not a permanent product option. Once the run has worked against the deployment's production identity providers, propose a default of true in a follow-up change, and remove the flag after a further release without incidents.

## Open Questions

Provider-specific popup isolation remains the main compatibility risk. No automated browser test covers it; the run is checked by hand against the deployment's identity providers before the flag is enabled for a test role.
