# resource-consent-interrupt Specification

## Purpose

Lets the user answer, during a completion, an application's question for consent to act on all of their DIAL data with their rights (a `resource/consent` client-channel request), so the application can repeat a refused access in the same call instead of failing or timing out.

## Requirements

### Requirement: The client channel parses `resource/consent` events

`ClientChannelProvider` (`apps/chat/src/context/ClientChannelContext.tsx`) SHALL parse `resource/consent` JSON-RPC requests from the `subscribe` stream, in addition to `toolset/signin` and `external-service/signin`:

```json
{"jsonrpc": "2.0", "method": "resource/consent", "id": "<asking application id>/<id chosen by the application>", "params": {"application": "<id to consent to>"}}
```

A valid event SHALL become a `PendingResourceConsentEvent` with `kind: "resource-consent"` (`PendingSigninEventKind.ResourceConsent`), `id` exactly as received, `askingAppId` = everything before the last `/` of `id`, and `application` = `params.application`. The types and the method constant live in `libs/chat-hooks/src/shared/client-channel.ts`. The provider's pending list SHALL hold events of every kind as `PendingClientChannelEvent`, the union of `PendingSigninEvent` and `PendingResourceConsentEvent`. `PendingSigninEvent` SHALL keep only the two sign-in kinds.

An event SHALL be dropped, unreported, when any of these holds: `id` is not a string, contains no `/`, or has an empty part before the last `/`; `params.application` is not a non-empty string. This matches how malformed `toolset/signin` events are dropped. A repeated `id` SHALL be deduplicated like every other kind.

State owner: `ClientChannelProvider`. No new context.

#### Scenario: Valid consent question is parsed
- **WHEN** the stream delivers `{"method":"resource/consent","id":"applications/public/pg/test/roman/scheduling-assistant__1.0.0/31f3420e-ddda-4048-94aa-72c50849aa28","params":{"application":"applications/public/pg/test/roman/scheduling-assistant__1.0.0"}}`
- **THEN** a pending event `{ kind: "resource-consent", id: <as received>, askingAppId: "applications/public/pg/test/roman/scheduling-assistant__1.0.0", application: "applications/public/pg/test/roman/scheduling-assistant__1.0.0" }` is added

#### Scenario: Missing application parameter
- **WHEN** a `resource/consent` event has no `params.application`, or it is not a string, or it is empty
- **THEN** the event is dropped and nothing is reported

#### Scenario: Id without an asking application
- **WHEN** a `resource/consent` event's `id` contains no `/`, or nothing precedes its last `/`
- **THEN** the event is dropped and nothing is reported

#### Scenario: Consent and sign-in events coexist
- **WHEN** the pending list holds a `toolset/signin` event and a valid `resource/consent` event arrives
- **THEN** both are kept, each addressable by its own `id`

### Requirement: Questions nobody should see are answered `denied` at once

Before adding a valid consent event, `ClientChannelProvider` SHALL report `{ id, result: "denied" }` on the channel and SHALL NOT add the event to the pending list when any of these holds:

1. `application` is not exactly `askingAppId`. An application may only ask for itself. A question through an alias is therefore denied, until Core gives a way to resolve aliases (see design.md).
2. The host turned `OverlayFeature.LiveChatInteraction` off (`useUiFeature`), so the dialog cannot be shown.

Refusal SHALL apply only to the current question ids. The provider SHALL NOT retain application-level refusal memory or enforce a cooldown on later questions. A failed auto-deny report SHALL NOT be retried or shown; the application's own timeout ends its wait.

#### Scenario: Foreign application
- **WHEN** a consent event arrives with `askingAppId` `applications/b/app-a` and `params.application` `applications/b/app-b`
- **THEN** the provider reports `denied` for that id and no row is shown

#### Scenario: New question immediately after a refusal
- **WHEN** the user refused `applications/b/app-a` and a new valid question with a different id from that application arrives
- **THEN** the question is added to the pending list and shown

#### Scenario: Replayed refused question
- **WHEN** the same question id arrives again after its denial was reported on the current channel
- **THEN** the provider ignores the replay without reopening the dialog or reporting again

#### Scenario: Overlay feature off
- **WHEN** the host disabled `OverlayFeature.LiveChatInteraction` and a valid consent question arrives
- **THEN** the provider reports `denied` for it and no row is shown

#### Scenario: Replayed auto-denial
- **WHEN** the same consent question id arrives more than once and an auto-denial rule applies
- **THEN** the provider reports `denied` at most once for that id on the current channel and no row is shown

#### Scenario: Replayed question after a failed auto-denial
- **WHEN** an auto-denial report fails and the same consent question id arrives again on the current channel
- **THEN** the provider neither retries the report nor adds the question to the pending list

#### Scenario: Pending question replay after the overlay is disabled
- **WHEN** a consent question is already pending, the host disables the overlay, and the same question id arrives again
- **THEN** the pending question is preserved without a duplicate or an auto-denial report

#### Scenario: New question after navigation
- **WHEN** the user refused an application, navigated to another conversation, and a new valid question from that application arrives
- **THEN** the next question is shown without requiring a reload or a delay

### Requirement: The headless consent hook takes every host detail as a callback

`useResourceConsentInterrupt` (`libs/chat-hooks/src/resource-consent/`) SHALL drive consent rows from `pendingEvents: PendingResourceConsentEvent[]` and injected behaviour only:

- `getConsent(applicationId, signal)`: resolves the consent status (`adminConsented`, the access of the `*` entry if any).
- `grantConsent(applicationId, access)`: records the star consent.
- `reportEvent(eventId, result, channelId?)`: answers the question on the channel.
- `channelId`.

It SHALL NOT construct or configure a client, read routes, app contexts, storage, i18n or feature flags. It SHALL group pending questions by `askingAppId` into one row per asking application. Allow and Decline answer every question id merged into that row. A question that arrives while its application's row is idle or allowing access SHALL join that row. A question arriving while a denial is being reported or awaiting Retry SHALL remain undecided in a separate queue until the earlier decision's reports finish.

Before grouping or loading, the hook SHALL enforce `application === askingAppId` using the shared self-consent policy. It SHALL report foreign targets `denied` without creating a row or reading or granting consent, even if a host passes them directly. A failed automatic denial remains best-effort with no retry UI. Valid rows SHALL use `id: askingAppId` as the single canonical application identity for status reads and grants.

It SHALL load the consent status once per row, abort the load on unmount or when the row goes away, and return memoised rows and stable action callbacks.

Resolved-id deduplication SHALL last only while the corresponding request remains in `pendingEvents`. Once that request leaves, a later question with the same id on the same channel SHALL be handled as a fresh request. A report finishing after its request leaves SHALL NOT retain the id.

The access to post SHALL be the declared `access` of the `*` entry in `resourceConsentStatus.entries` when one exists, and `["read", "write"]` otherwise.

#### Scenario: Two questions from one application
- **WHEN** two consent questions with different ids arrive from `applications/b/app-a`
- **THEN** one row is shown, and Allow reports `success` for both ids

#### Scenario: A reusable host passes a foreign target
- **WHEN** a host passes a question whose target application differs from its asking application directly to the hook
- **THEN** the hook reports denied without a row, status read or grant

#### Scenario: Valid and foreign questions share an asking application
- **WHEN** valid and foreign-target questions from one asking application arrive in either order
- **THEN** only valid correlation ids join the row, and Allow reads and grants consent only for that asking application

#### Scenario: A later completion reuses a resolved id
- **WHEN** "Skip the rest" resolves a question, that event leaves `pendingEvents`, and a later completion delivers the same id on the same channel
- **THEN** a fresh consent row loads its status and the user's decision reports that new question

#### Scenario: Resolved duplicate remains pending
- **WHEN** a resolved question is delivered again while its request remains in `pendingEvents`
- **THEN** no new row, status read or report is created for that duplicate

#### Scenario: Report finishes after request removal
- **WHEN** a request leaves `pendingEvents` before its report finishes, and a later question reuses the id on the same channel
- **THEN** the old acknowledgement does not suppress the new question's consent row or report

#### Scenario: Star entry narrows the access
- **WHEN** the consent status lists `{ url: "*", access: ["read"] }`
- **THEN** Allow posts `["read"]`

#### Scenario: No star entry
- **WHEN** the consent status has no `*` entry
- **THEN** Allow posts `["read", "write"]`

### Requirement: Allow records the consent before answering

Allow SHALL be enabled only once the row's consent status has loaded. Allow SHALL call `grantConsent` and, only after it succeeds, report `success` for every id of the row, then remove the row and announce `resourceConsent.statusAllowed`.

- If `grantConsent` fails, the row SHALL report `denied` for every id, remove the row and announce `resourceConsent.grantFailed`.
- If the report fails after a successful grant with a network error, `408`, `429` or a `5xx`, the row SHALL stay with `resourceConsent.reportFailed` and a Retry action (`buttons.retry`) that resends only the report and never posts the consent again.
- If the report answers a terminal `4xx` other than `408` or `429` (the application stopped waiting), the row SHALL be removed and `resourceConsent.statusExpired` announced, with no retry.

While an action runs, the row SHALL be `aria-busy` and its actions disabled.

#### Scenario: Allow succeeds
- **WHEN** the user clicks Allow and both the grant and the report succeed
- **THEN** the consent is posted before `success` is reported, the row disappears and "Access allowed for <name>." is announced

#### Scenario: Grant fails
- **WHEN** the user clicks Allow and `grantConsent` fails
- **THEN** `denied` is reported, the row disappears and the failure is announced

#### Scenario: Report fails after the grant
- **WHEN** the grant succeeds and the `success` report fails with a network error
- **THEN** the row stays with a report error, and Retry resends only the report

#### Scenario: Report times out or is rate-limited after the grant
- **WHEN** the grant succeeds and its report fails with `408` or `429`
- **THEN** the row and provider event remain pending, and Retry resends only the report without granting again

#### Scenario: The application gave up
- **WHEN** the `success` report answers `404`
- **THEN** the row disappears without a retry and "<name> stopped waiting for your answer." is announced

### Requirement: Decline answers `denied` for the current questions only

Decline SHALL fix the set of question ids when clicked and report `denied` only for those ids, then announce `resourceConsent.statusRefused`. It SHALL NOT suppress later questions from that application. A failed report SHALL keep only the outstanding declined ids in the row with `resourceConsent.reportFailed` and a report-only Retry. A terminal `4xx` other than `408` or `429` resolves the declined ids as for Allow. Once all declined ids finish, the row SHALL disappear or, if later questions are still pending, become a fresh question row with reloaded access details and enabled Allow/Decline actions. Later ids SHALL NOT inherit the earlier denial, including on Retry.

#### Scenario: Decline
- **WHEN** the user clicks Decline and the report succeeds
- **THEN** `denied` is reported, the row disappears, "Access refused for <name>." is announced, and the application's next valid question with a different id can show a new row immediately

#### Scenario: Decline report fails
- **WHEN** the `denied` report fails with a `5xx`
- **THEN** the row stays with a report error and Retry; retry preserves the denied decision and does not grant consent

#### Scenario: New question during a denial report
- **WHEN** a new question id arrives from the same application while its earlier denial is being reported
- **THEN** only the ids selected by Decline are reported denied, and after their reports finish the still-pending new ids show a fresh row for an independent Allow/Decline decision

#### Scenario: New question while a denial awaits Retry
- **WHEN** a denial report fails and a new question id arrives before the user retries
- **THEN** Retry reports only the outstanding declined ids, and when those reports finish the new ids show a fresh question row without inheriting the denial

#### Scenario: A queued question leaves before the denial finishes
- **WHEN** a question arrives during a denial and leaves the pending list before the declined reports finish
- **THEN** it is neither reported denied nor reopened as a fresh row

### Requirement: The consent row shows who asks and for what

The consent row SHALL render in the existing global sign-in interrupt dialog (`libs/catalog` `SigninInterruptDialog`, wired by `apps/chat/src/components/SigninInterruptDialog/SigninInterruptDialog.tsx`), in the same list as sign-in rows. The lib receives it through a new optional `consentRows` prop with `onAllowConsent`, `onRefuseConsent`, `onRetryConsentLoad` and `onRetryConsentReport` callbacks. Every value the row shows is resolved by the app. The lib never fetches, reads the user, or builds a URL.

A row SHALL show:
- the application's display name and icon (from the deployments the user can call; when the application is not listed, the last path segment of its id and the kit's default icon);
- a horizontal divider below the application identity;
- the host-supplied secondary-text introduction `resourceConsent.permissionsDescription` ("The application will have access to all your data in DIAL with your permissions, including:" in DIAL Chat); other hosts supply their own wording through `SigninInterruptDialogLabels.permissionsDescription`;
- two permission rows: a folder outline icon with `resourceConsent.filesAndConversationsPermission` ("Files and conversations") and a chat-bubble outline icon with `resourceConsent.promptsAndApplicationsPermission` ("Prompts and applications");
- Refuse (`resourceConsent.refuse`) and Allow (`resourceConsent.allow`).

The avatar and name SHALL form one vertically centered horizontal row. The permission icons SHALL align with the avatar's inline-start edge and use consistent token-based icon-to-label spacing. All identity and permission information SHALL stay inside the existing card. The popup's title, configured dimensions, footer buttons, typography and theme tokens SHALL remain unchanged. No hardcoded colors, pixel sizes or arbitrary spacing SHALL be added.

The row SHALL NOT show the application resource path, any origin label (including "Your application"), or the former generic access and rights descriptions ("Access to all your data in DIAL with your rights", "Read only", "Including administrator rights"). The app SHALL pass only rendered presentation fields and action state to the catalog's `SigninConsentRow`; the canonical row id remains available for callbacks without being displayed. The permission introduction and labels SHALL come through `SigninInterruptDialogLabels` with English defaults. Requested access and administrator status SHALL retain their existing effect on consent decisions; this change alters explanatory presentation only.

Titles:
- one consent row alone: `resourceConsent.title` ("{{name}} wants access to your data");
- more than one row when at least one is a consent: `resourceConsent.multipleRequestsTitle` ("{{count}} requests need your answer");
- sign-in rows alone: keep their existing titles.

The existing "Skip the rest" action (`toolsetSignin.skipRest`, shown when more than one row is pending) SHALL also answer every consent row `denied` for its current question ids.

Strings are `*Labels` fields with English defaults in `libs/catalog`, filled by the app with `t()` from the `ResourceConsentI18nKeys` enum (`resourceConsent.*` in `apps/chat/src/i18n/locales/en.json`): `title`, `multipleRequestsTitle`, `permissionsDescription`, `filesAndConversationsPermission`, `promptsAndApplicationsPermission`, `allow`, `refuse`, `loading`, `loadFailed`, `grantFailed`, `reportFailed`, `statusAllowed`, `statusRefused`, `statusExpired`. Retry reuses `buttons.retry`.

Accessibility: each row is a `role="group"` named by the application's name; the divider is a semantic horizontal rule and permissions form a two-item list. Folder and chat-bubble icons are decorative (`aria-hidden`) and use `DIAL_ICON_SIZE` with `DIAL_KIT_ICON_STROKE`. Allow and Decline are text-labelled kit buttons named by their labels (`resourceConsent.refuse` retains its key and displays "Decline"); consent outcomes and sign-in/loading progress are announced through separate always-mounted `LiveRegion` instances, so a later sign-in update does not repeat a resolved consent announcement; the dialog keeps its existing focus trap, keyboard order and `aria-modal`. RTL: logical layout and inherited document direction only; the decorative icons carry no navigation direction. Mobile: permission labels wrap within the existing card, and the row retains its existing responsive actions. Memoisation: the app maps rows and labels with `useMemo` and passes stable callbacks; the row component is `memo`.

Gating: the row exists only where the client channel exists (`liveChatInteraction`, `FeatureKey.LiveChatInteraction`) and the overlay allows the dialog (`OverlayFeature.LiveChatInteraction`); no new feature key or role.

Telemetry: none added. The BFF calls are covered by the existing `MetricsInterceptor`.

#### Scenario: Sign-in progress after a consent resolution
- **WHEN** a consent outcome is announced and the user later skips a remaining sign-in request
- **THEN** the sign-in live region updates without modifying or re-announcing the last consent outcome

#### Scenario: Own application asking for read-only access
- **WHEN** a consent row is shown for `applications/<user bucket>/my-app__1.0` whose `*` entry declares `["read"]`, for a user who is not an administrator
- **THEN** the card shows the centered avatar/name row, divider, permission introduction, two permission rows and consent actions, with no resource path, "Your application" label or rights qualifier

#### Scenario: Permission copy stays inside the card
- **WHEN** a consent row has loaded successfully, regardless of requested access or administrator status
- **THEN** the identity and both permission rows stay inside the card, with icons aligned at the avatar's inline-start edge and long labels wrapping instead of overflowing

#### Scenario: Administrator
- **WHEN** a consent row is shown for a user whose session reports `isAdmin: true`
- **THEN** the card shows the same identity and permission copy without "Including administrator rights" or an origin label

#### Scenario: Application not in the deployment list
- **WHEN** the asking application is not among the user's deployments
- **THEN** the row shows the last segment of its id as the name and the default icon, without displaying the full resource path

#### Scenario: Mixed list title
- **WHEN** one toolset sign-in row and one consent row are pending
- **THEN** the dialog title reads "2 requests need your answer", and both rows are independently actionable

#### Scenario: Skip the rest with a consent row
- **WHEN** the user clicks "Skip the rest" with a sign-in row and a consent row pending
- **THEN** both are answered `denied`, without suppressing later consent questions

#### Scenario: RTL
- **WHEN** the document direction is `rtl`
- **THEN** the row's icon, text and actions follow the inline direction without mirrored icons

### Requirement: The consent status loads without reserving description space

Each consent row SHALL check its consent status (`GET /api/v1/consent/{appId}` through `getConsent`) without rendering a skeleton or reserving extra loading space. The request controls action availability rather than loading visible row content. Allow SHALL be disabled while it loads. The name, avatar, divider, static permission copy and Refuse SHALL stay real throughout the check. A slow check SHALL be announced through the dialog's always-mounted `LiveRegion` with `resourceConsent.loading`, using the kit's `useSkeletonTiming` delay only; no visual placeholder SHALL be mounted, even during that delay. Loading announcements SHALL clear when the check ends. A failed load SHALL immediately show `resourceConsent.loadFailed` with a Retry (`buttons.retry`) that reloads only the status, without a minimum skeleton wait. Refuse stays available.

Every check, including an immediate Retry after a slow failed check, SHALL start a fresh loading-announcement delay. Because no visual skeleton is drawn, the row SHALL use `useSkeletonTiming` with `minDuration: 0` rather than retain the prior check's minimum-display state. A retry that resolves before the kit's delay SHALL announce no loading message.

#### Scenario: Slow load
- **WHEN** the consent status takes longer than the kit's skeleton delay
- **THEN** the row renders no description placeholder or reserved space, Allow is disabled, Refuse is enabled, and "Loading access details for <name>" is announced

#### Scenario: Fast load
- **WHEN** the consent status resolves before the kit's skeleton delay
- **THEN** no skeleton is drawn and the same identity and permission content remains in place, without reserving or collapsing a loading area

#### Scenario: Load fails
- **WHEN** the consent status request fails
- **THEN** the row immediately shows the load error with Retry, Allow stays disabled and Refuse stays enabled, with no placeholder to crossfade or minimum display duration to wait out

#### Scenario: Immediate retry after a slow failure
- **WHEN** a slow consent check fails and the user immediately clicks Retry
- **THEN** the existing error announcement clears and loading is not announced until the new check outlasts the kit's delay; a fast retry never announces loading
