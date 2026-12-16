## Why

DIAL Core now lets an application act on all of a user's data with the user's own rights (the star `*` in `resource_dependencies`) once the user consents (epam/ai-dial-core#2446, #2454, #2468). When an application's per-request key is refused and a consent would fix it, Core answers the application `403 resource_consent_required`, and the application asks the user on the client channel with a JSON-RPC `resource/consent` request. Chat is the only party that can show that question and record the decision with the user's own token, and today it drops it: `parseSigninEvent` (`apps/chat/src/context/ClientChannelContext.tsx:78`) returns `null` for every unknown method, so the question goes unanswered until the application times out. Issue #10309 asks Chat to ship the answer before applications (QuickApps first) start asking.

Checked on the dev environment (`core.aks.dev.dial.parts`) with a throwaway debug panel (not part of this change):

- `GET /v1/consent/{id}` returns `resourceConsentStatus`. `POST /v1/consent/{id}` with `{ resourceConsent: { entries: [{ url: '*', access: ['read', 'write'] }] } }` answers `200` with an empty body. `DELETE /v1/consent/{id}?url=*` revokes the consent.
- GET, POST and DELETE all accept the id with its slashes kept, as `encodeDialResourcePath` builds it.
- A consent to `*` removes QuickApps' project preflight refusal on the next call, and revoking it brings the refusal back. QuickApps' scheduling assistant (`resourceConsentStatus.entries: []`) is exactly the kind of application this change serves.
- A `resource/consent` frame sent through `interact` reaches Chat's subscription. Core prepends `<asker>/` to the id as sent, without restricting `/` in the part the application chose.

## What Changes

The three slices ship as three PRs under this one change. Each slice updates its own specs and docs.

**Slice 1: SDK, BFF consent API, report id cap**
- Upgrade `@epam/ai-dial-typescript-sdk` in `apps/chat-api` from `0.4.0-dev.9` to `0.3.9` (`latest`). It carries `resourceConsent` on `acceptUserConsent`, `resourceConsentStatus` / `dependencyResourceConsentStatus` on the consent document, `listUserResourceConsents` and `revokeUserResourceConsent`, and keeps every client method `0.4.0-dev.9` has.
- Add a new `consent` BFF domain (`apps/chat-api/src/consent/`) with `GET /api/v1/consent/{appId}` (`requestUserConsent`) and `POST /api/v1/consent/{appId}` (`acceptUserConsent` with the star entry and its `access`). Both call Core with the user's token through `DialClientService`.
  - `{appId}` is one `%2F`-encoded path segment, validated with `@IsPlainDialResourceId()` and forwarded with `encodeDialResourcePath`, like `ListExternalServicesDto` (`apps/chat-api/src/external-services/dto/get-external-service.dto.ts:9`).
  - Response DTOs, every status in `@ApiResponse`, `npm run openapi`, and a regenerated `@epam/ai-dial-chat-api-client` with an `apps/chat/src/server-api/consent.ts` wrapper.
- Raise `ReportClientChannelDto.id`'s `@MaxLength(256)` (`apps/chat-api/src/client-channel/dto/report-client-channel.dto.ts:28`) so that `<asking application id>/<id>` fits.

**Slice 2: client channel and headless hook**
- `RESOURCE_CONSENT_METHOD = 'resource/consent'`, `PendingSigninEventKind.ResourceConsent`, `PendingResourceConsentEvent { id, askingAppId, application }` and a `PendingClientChannelEvent` union in `libs/chat-hooks/src/shared/client-channel.ts`. `PendingSigninEvent` keeps only the sign-in kinds, so `useSigninInterrupt` can never receive a consent event. Today it would treat one as an external service (`resolveFallbackInfo`, `libs/chat-hooks/src/signin-interrupt/useSigninInterrupt/useSigninInterrupt.ts:202`).
- `ClientChannelProvider` parses `resource/consent`. It answers `denied` without showing anything when:
  - the asking application is not `params.application`;
  - the user refused that application less than 10 minutes ago (in-memory, per tab);
  - the host turned `OverlayFeature.LiveChatInteraction` off.

  The context gains `rememberConsentRefusal(askingAppId)`.
- A new headless `useResourceConsentInterrupt` in `libs/chat-hooks/src/resource-consent/`. It loads the consent status and runs Allow, Refuse and report-retry through injected callbacks (`getConsent`, `grantConsent`, `reportEvent`, `rememberConsentRefusal`). It never builds a client.

**Slice 3: dialog row, app wiring, i18n**
- A consent row kind in `libs/catalog` `SigninInterruptDialog`, added through a new optional `consentRows` prop with `*Labels` fields that have English defaults. Sign-ins and consents asked at the same time share one list.
- The row shows the application's name, icon, full id and origin (own, published, from administrators, someone else's). Its text is "access to all your data in DIAL with your rights", with "read only" when the access is `["read"]` and "including administrator rights" when the user is an administrator.
- Loading surface: the consent status (`GET /api/v1/consent/{appId}`) loads per row, and the row shows a kit skeleton while it loads.
- `apps/chat/src/components/SigninInterruptDialog/SigninInterruptDialog.tsx` splits pending events by kind, feeds both hooks, resolves display data from `useDeployments().items`, and fills the labels with `t()`.

## Non-goals

- The "My consents" settings page, the star in new applications, the author's consent on save (separate issues).
- The "asking before the start" refusal: `403 resource_consent_required` with `applications` returned directly on `completions` when an application declares a `required` star. Today `chat-completions.adapter.ts` keeps only `message`, so Chat shows it as an ordinary stream error. The user dropped this follow-up from the change on December 15, 2026; consent is requested only through events received after subscription.
- Any change in QuickApps or Core. The user now receives QuickApps consent questions through `interact` and accepted closing that follow-up on December 15, 2026. The Core RPC-id separator and alias questions are deferred by user decision, not fixed by this change (see design.md D6).
- Explicit (non-star) resource entries: only the star is ever asked about.

## Alternatives considered

- **Wildcard BFF route for the app id (as the issue proposes)** vs **a single `%2F` segment + `@IsPlainDialResourceId()`**: picked the segment. It is the established pattern (`dial-resource-id-validation`), it already rejects `..` in encoded forms, and Core accepts the forwarded id with its slashes kept, as checked on dev.
- **Another branch in the 1300-line `useSigninInterrupt`** vs **a separate `useResourceConsentInterrupt`**: picked the separate hook, as the issue does. The sign-in hook is built around siblings, Log in all, OAuth windows and offline consent, none of which apply here.
- **A discriminated union for `SigninInterruptDialogRow`** vs **an additive `consentRows` prop**: picked the additive prop. `libs/catalog` is private (`"private": true`), so either would work, but the additive prop leaves every existing row field required and every existing test untouched.
- **Conservative baseline (show nothing, always answer `denied`)**: rejected. The application would always continue without data, and the user would never learn why.

## Capabilities

### New Capabilities
- `resource-consent-interrupt`: parsing `resource/consent` events, the auto-deny rules (foreign application, 10-minute refusal memory, overlay off), the headless consent hook, the consent row in the shared interrupt dialog, and Allow / Refuse / report outcomes.
- `resource-consent-bff-api`: `GET` and `POST /api/v1/consent/{appId}` in `apps/chat-api`: validation, encoding, the Core calls with the user's token, and error mapping.

### Modified Capabilities
- `client-channel-protocol`: the report `id` accepts the longer ids of consent questions (length cap raised; allowlist unchanged).
- `toolset-signin-interrupt`: the provider's pending map holds consent events too, and the provider exposes the consent refusal memory.

## Acceptance criteria

- A `resource/consent` event shows a consent row in the sign-in interrupt dialog. Chat skips none silently: every event is shown, answered `denied` by a listed rule, or dropped as malformed.
- Allow records the consent with the user's token (`POST /api/v1/consent/{appId}` with the `*` entry and its `access`) before reporting `success`. A failed POST reports `denied` without the 10-minute memory. A failed report after a successful POST offers a report-only retry.
- Refuse reports `denied`. A new question from the same application within 10 minutes is answered `denied` without showing the dialog.
- A question whose `params.application` is not the asking application is answered `denied` without showing the dialog.
- With `OverlayFeature.LiveChatInteraction` off, a consent question is answered `denied` at once.
- The row shows name, icon, full id, origin and the right access text for read-only and for an administrator. It shows a kit loading skeleton while the consent status loads, announces outcomes through `LiveRegion`, and works with keyboard, screen reader, RTL and mobile.
- Unit tests cover parsing (valid, malformed, foreign application), every auto-deny rule, Allow, Refuse, the 10-minute memory, POST failure and report failure. BFF tests cover both endpoints, every thrown exception and id validation, path traversal included.
- `npm run openapi:check`, `npm run validate:docs` and `npm run validate:specs` pass.

## Impact

- **Code:** `apps/chat-api` (new `consent/` domain, `app.module.ts`, report DTO, SDK version), `libs/chat-api-client` (regenerated), `apps/chat/src/server-api/consent.ts`, `apps/chat/src/context/ClientChannelContext.tsx`, `apps/chat/src/components/SigninInterruptDialog/`, `libs/chat-hooks` (`shared/client-channel.ts`, new `resource-consent/`), `libs/catalog` (`SigninInterruptDialog` and its models).
- **Shared libs and global provider (scope note):** this touches a global provider (`ClientChannelProvider`) and two libs. Library isolation holds. `libs/chat-hooks` gets the consent status and every write through callbacks the app builds from `server-api/consent.ts`, and `libs/catalog` receives resolved strings, URLs and an origin enum. Neither lib learns REST paths, the user's bucket or the admin flag except as values passed in.
- **API:** two new BFF endpoints, and a longer accepted report `id` (accepts more, rejects nothing it accepted before).
- **Dependencies:** the SDK goes from `0.4.0-dev.9` to `0.3.9`. The method set is a superset, but the version string moves backwards in semver order, so the pin stays exact.
- **i18n:** new user-visible strings for the consent row, the access texts, the origins, Allow / Refuse, the status announcements and the mixed-list title. They are new `*Labels` fields in `libs/catalog` and new keys in `en.json` with enum members.
- **Docs:** `docs/architecture.md` (new BFF domain, `ApiEndpoints` entry, `ClientChannelContext` row), `docs/auth/auth-bff-encrypted-cookie.md` §5.5, `docs/auth/auth-diagrams/08-toolset-signin-interrupt.*`, the READMEs of `libs/chat-hooks` and `libs/catalog`, `apps/chat-api/README.md` if it lists domains.
- **Rollback / compatibility:** nothing here is breaking for existing behaviour. Sign-in events, their dialog and the report endpoint keep working as before. Reverting the slices in reverse order restores today's behaviour (consent questions dropped). The SDK upgrade can be reverted on its own while no endpoint uses `resourceConsent`.
- **Testing limit:** no application asks today, so the "repeated access in the same call succeeds" path is verified only once QuickApps asks. Until then, unit and component tests cover Chat's side.
