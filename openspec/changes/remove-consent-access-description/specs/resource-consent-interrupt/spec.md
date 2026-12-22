## RENAMED Requirements

- FROM: `### Requirement: The consent details load behind a skeleton`
- TO: `### Requirement: The consent status loads without reserving description space`

## MODIFIED Requirements

### Requirement: The consent row shows who asks and for what

The consent row SHALL render in the existing global sign-in interrupt dialog (`libs/catalog` `SigninInterruptDialog`, wired by `apps/chat/src/components/SigninInterruptDialog/SigninInterruptDialog.tsx`), in the same list as sign-in rows. The lib receives it through a new optional `consentRows` prop with `onAllowConsent`, `onRefuseConsent`, `onRetryConsentLoad` and `onRetryConsentReport` callbacks. Every value the row shows is resolved by the app. The lib never fetches, reads the user, or builds a URL.

A row SHALL show:
- the application's display name and icon (from the deployments the user can call; when the application is not listed, the last path segment of its id and the kit's default icon);
- its full id;
- its origin: own, published, from administrators or someone else's (`resourceConsent.originOwn` / `originPublished` / `originAdmin` / `originShared`), derived from the id and the user's bucket by a pure function in `libs/chat-hooks`;
- Refuse (`resourceConsent.refuse`) and Allow (`resourceConsent.allow`).

The row SHALL NOT show access descriptions or rights qualifiers, including "Access to all your data in DIAL with your rights", "Read only" and "Including administrator rights". Once details have loaded successfully, every row SHALL render only its app identity and consent actions, with no access-details area or reserved blank space. Requested access and administrator status SHALL retain their existing effect on consent decisions, but SHALL NOT appear in the row's presentation.

Titles:
- one consent row alone: `resourceConsent.title` ("{{name}} wants access to your data");
- more than one row when at least one is a consent: `resourceConsent.multipleRequestsTitle` ("{{count}} requests need your answer");
- sign-in rows alone: keep their existing titles.

The existing "Skip the rest" action (`toolsetSignin.skipRest`, shown when more than one row is pending) SHALL also answer every consent row `denied` for its current question ids.

New strings are `*Labels` fields with English defaults in `libs/catalog`, filled by the app with `t()` from the `ResourceConsentI18nKeys` enum (`resourceConsent.*` in `apps/chat/src/i18n/locales/en.json`): `title`, `multipleRequestsTitle`, `originOwn`, `originPublished`, `originAdmin`, `originShared`, `allow`, `refuse`, `loading`, `loadFailed`, `grantFailed`, `reportFailed`, `statusAllowed`, `statusRefused`, `statusExpired`. Retry reuses `buttons.retry`.

Accessibility: each row is a `role="group"` named by the application's name; Allow and Decline are text-labelled kit buttons named by their labels (`resourceConsent.refuse` retains its key and displays "Decline"); consent outcomes and sign-in/loading progress are announced through separate always-mounted `LiveRegion` instances, so a later sign-in update does not repeat a resolved consent announcement; the dialog keeps its existing focus trap, keyboard order and `aria-modal`. RTL: logical Tailwind utilities only; no directional icon is added, so nothing is mirrored. Mobile: the row uses the dialog's existing responsive layout and stacks its actions at phone width. Memoisation: the app maps rows and labels with `useMemo` and passes stable callbacks; the row component is `memo`.

Gating: the row exists only where the client channel exists (`liveChatInteraction`, `FeatureKey.LiveChatInteraction`) and the overlay allows the dialog (`OverlayFeature.LiveChatInteraction`); no new feature key or role.

Telemetry: none added. The BFF calls are covered by the existing `MetricsInterceptor`.

#### Scenario: Sign-in progress after a consent resolution
- **WHEN** a consent outcome is announced and the user later skips a remaining sign-in request
- **THEN** the sign-in live region updates without modifying or re-announcing the last consent outcome

#### Scenario: Own application asking for read-only access
- **WHEN** a consent row is shown for `applications/<user bucket>/my-app__1.0` whose `*` entry declares `["read"]`, for a user who is not an administrator
- **THEN** the row shows the app's name, icon, full id, "Your application" and consent actions, without access descriptions or rights qualifiers

#### Scenario: No access description
- **WHEN** a consent row has loaded successfully, regardless of requested access or administrator status
- **THEN** the row shows its identity and actions without an access description or an empty access-details area

#### Scenario: Administrator
- **WHEN** a consent row is shown for a user whose session reports `isAdmin: true`
- **THEN** the row shows only app identity and consent actions, without "Including administrator rights" or any other access description

#### Scenario: Application not in the deployment list
- **WHEN** the asking application is not among the user's deployments
- **THEN** the row shows the last segment of its id as the name and the default icon, with the full id below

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

Each consent row SHALL check its consent status (`GET /api/v1/consent/{appId}` through `getConsent`) without rendering a skeleton or reserving description space. The request controls action availability rather than loading visible row content. Allow SHALL be disabled while it loads. The name, icon, id, origin and Refuse SHALL stay real, since the app resolves them without this request. A slow check SHALL be announced through the dialog's always-mounted `LiveRegion` with `resourceConsent.loading`, using the kit's `useSkeletonTiming` delay only; no visual placeholder SHALL be mounted, even during that delay. Loading announcements SHALL clear when the check ends. A failed load SHALL immediately show `resourceConsent.loadFailed` with a Retry (`buttons.retry`) that reloads only the status, without a minimum skeleton wait. Refuse stays available.

Every check, including an immediate Retry after a slow failed check, SHALL start a fresh loading-announcement delay. Because no visual skeleton is drawn, the row SHALL use `useSkeletonTiming` with `minDuration: 0` rather than retain the prior check's minimum-display state. A retry that resolves before the kit's delay SHALL announce no loading message.

#### Scenario: Slow load
- **WHEN** the consent status takes longer than the kit's skeleton delay
- **THEN** the row renders no description placeholder or reserved space, Allow is disabled, Refuse is enabled, and "Loading access details for <name>" is announced

#### Scenario: Fast load
- **WHEN** the consent status resolves before the kit's skeleton delay
- **THEN** no skeleton is drawn and the row retains only its app identity and consent actions, with no access-details area

#### Scenario: Load fails
- **WHEN** the consent status request fails
- **THEN** the row immediately shows the load error with Retry, Allow stays disabled and Refuse stays enabled, with no placeholder to crossfade or minimum display duration to wait out

#### Scenario: Immediate retry after a slow failure
- **WHEN** a slow consent check fails and the user immediately clicks Retry
- **THEN** the existing error announcement clears and loading is not announced until the new check outlasts the kit's delay; a fast retry never announces loading
