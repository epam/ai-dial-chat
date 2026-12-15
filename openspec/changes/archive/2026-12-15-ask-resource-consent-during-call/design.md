## Context

See proposal.md (Why) for the problem and the facts checked on dev. The current state that shapes the approach:

- `ClientChannelProvider` (`apps/chat/src/context/ClientChannelContext.tsx`) parses frames in `parseSigninEvent` and keeps pending events in `eventsMapRef`. `hasPendingEvents` pins the demand-driven channel open while that map is non-empty (`client-channel-demand-lifecycle`), and `reportEvent` answers an id and removes it from the map.
- `useSigninInterrupt` (`libs/chat-hooks/src/signin-interrupt/useSigninInterrupt/useSigninInterrupt.ts`) takes `PendingSigninEvent[]` and treats every non-toolset event as an external service. It must never see a consent event.
- The dialog is lazily mounted by `SigninInterruptGate` (`useDeferredOverlayMount(pendingEvents.length > 0)`) and renders `libs/catalog` `SigninInterruptDialog`. That lib is private (`"private": true`). It returns `null` when `rows` is empty and has a single-row layout (`isSingle`) and a list layout.
- The BFF talks to Core through `DialClientService`. The pinned SDK `0.4.0-dev.9` has `requestUserConsent`/`acceptUserConsent` but neither `resourceConsent` nor revocation.
- Core fact found while exploring: a `resource/consent` id reaches Chat as `<asker>/<id the asker sent>`. Core does not forbid `/` in the asker's part, and for a call made with a user token the asker is a UUID, not an application.

## Goals / Non-Goals

**Goals:**
- Answer every `resource/consent` question: show it, or deny it by a stated rule. A malformed one is dropped, as malformed sign-ins are.
- Keep `libs/chat-hooks` and `libs/catalog` free of host knowledge, and keep the sign-in hook untouched apart from its input filtering.
- Ship in three independently mergeable PRs, each green on its own.

**Non-Goals:**
- Changing how sign-in events behave, including when the overlay hides the dialog.
- Handling `resource_consent_required` returned directly on `completions` ("asking before the start").
- Caching consent state anywhere.

## Decisions

### D1. Three slices, one change, ordered by dependency

1. **Slice 1, BFF:** SDK upgrade, the `consent` domain, the report cap, OpenAPI and the client regenerated, `server-api/consent.ts`.
2. **Slice 2, channel and hook:** types, provider parsing and auto-deny, the refusal memory, `useResourceConsentInterrupt`. Nothing renders consent yet. A pending consent event would pin the channel with no row to answer it, so the provider answers `denied` until slice 3 lands; the flag below removes that temporary rule.
3. **Slice 3, UI:** the catalog row, the app wiring, i18n, docs, and removal of the slice-2 temporary deny.

Alternative: one PR. Rejected because it touches the BFF, a global provider and two libs at once, and a review of that size misses things.

Slice-2 temporary rule: the provider treats "no consent UI yet" like "overlay off" (D5, rule 3). Slice 3 deletes that branch. This keeps slice 2 shippable without hanging applications. Slice 2 verifies temporary denial; slice 3 verifies pending consent events, refusal expiry and channel pinning after that branch is removed.

### D2. App id: one `%2F` segment in the BFF route, slashes kept toward Core

The route is `/api/v1/consent/:appId`, with `@IsPlainDialResourceId()` on a params DTO, modelled on `ListExternalServicesDto` (`apps/chat-api/src/external-services/dto/get-external-service.dto.ts`). The service forwards `encodeDialResourcePath(appId)` to the SDK, which interpolates it into `/v1/consent/${id}`.

On dev, GET, POST and DELETE all accepted `applications/public/pg/test/roman/scheduling-assistant__1.0.0` with its slashes kept, even though Core's docs say the DELETE id is "URL-encoded as a path segment".

Alternative: a wildcard route (the issue's proposal). Rejected. It would need its own allowlist parsing and path-traversal tests, which `@IsPlainDialResourceId()` already provides and covers (`dial-resource-id-validation`).

### D3. SDK `0.3.9`, slim response DTO, `204` on grant

- Upgrade the pin in `apps/chat-api/package.json` to exactly `0.3.9`. Every `0.4.0-dev.9` method exists in `0.3.9` (339 operations against 328).
- `ConsentService.getResourceConsent` maps Core's document to `ResourceConsentDocumentDto { accepted, resourceConsentStatus: { adminConsented, entries[] } }`, dropping `consent.deployments` and `dependencyResourceConsentStatus`.
- `grantResourceConsent` builds the star body itself and answers `204`. Core's `200` has no body, as observed on dev.
- Both endpoints sit behind `FeatureGuard` + `FeatureKey.LiveChatInteraction`, the gate the external-services endpoints use, and add `@ApiDialCoreErrors()`.
- Conventions follow `apps/chat-api/AGENTS.md`. Model files: `apps/chat-api/src/external-services/external-services.controller.ts` and `external-services.service.ts`.

Alternative: return Core's document unchanged. Rejected, because it would publish fields Chat does not use into the generated client.

### D4. Report id cap 1024

`ReportClientChannelDto.id` goes from `@MaxLength(256)` to `@MaxLength(1024)`, and `RPC_ID_PATTERN` is unchanged. At 256, an application in a nested folder with a percent-encoded Cyrillic name (6 characters per letter) plus `/<uuid4>` and Core's prefix overflows. 1024 leaves room while still bounding the logged and forwarded value.

### D5. Types and where each rule lives

- `libs/chat-hooks/src/shared/client-channel.ts` gains:
  - `RESOURCE_CONSENT_METHOD`;
  - `PendingSigninEventKind.ResourceConsent = 'resource-consent'`;
  - `PendingResourceConsentEvent`;
  - `type PendingClientChannelEvent = PendingSigninEvent | PendingResourceConsentEvent`;
  - `isResourceConsentEvent()`.
- `PendingSigninEvent` is unchanged, so the compiler stops a consent event from reaching `useSigninInterrupt`.
- The parsing helper `parseResourceConsentEvent(payload)` is pure and goes in `libs/chat-hooks` next to the types (unit-tested there). `parseSigninEvent` in the provider calls it for the new method.
- Auto-deny runs in the provider, at parse time, before `addEvent`:
  1. `application !== askingAppId`;
  2. a refusal for `askingAppId` that has not expired;
  3. `!useUiFeature(OverlayFeature.LiveChatInteraction)` (read through a ref, so the stream reader sees the current value).

  The provider deduplicates against pending and resolved ids before evaluating these rules. It marks an auto-denied id resolved before reporting, so replayed frames cannot retry a failed denial. It calls the same report path as `reportEvent`, but without touching the pending map, and swallows failures. A replay of a pending question after the overlay is disabled preserves that pending question instead of auto-denying it.
- Refusal memory: a `useRef<Map<string, number>>` of `askingAppId → expiresAt` (`Date.now() + 10 * 60_000`). `rememberConsentRefusal` writes to it, and expired entries are pruned when read. The constant is `CONSENT_REFUSAL_MEMORY_MS` in `libs/chat-hooks` so that tests share it.

Why the provider and not the hook: the dialog mounts lazily and may be hidden. A question must be denied even when no consent UI is mounted, and only the provider is always there.

Alternative: rename `PendingSigninEventKind` to a neutral `PendingClientChannelEventKind`. Rejected for now: it is a rename across both libs and the app for no behaviour, and the issue names the member on the existing enum.

### D6. Which application is asking, and the prefix ambiguity

`askingAppId` is the part of `id` before its last `/`, and the question is shown only when it equals `params.application` exactly.

Core prepends the asker's id to whatever the application sent, `/` included. So `applications/b/A` sending id `x/<uuid>` with `application: "applications/b/A/x"` passes the check, and Chat cannot tell that from a genuine question by `applications/b/A/x`. The exposure is narrow: the impersonated id must extend the asker's own path. But Chat cannot close it alone.

Current guard: keep strict equality. A Core restriction on `/` in the application-chosen part or an unambiguous separator would resolve the ambiguity, but no Core fix or issue is claimed here. On December 15, 2026, the user explicitly deferred this question and accepted the documented limitation for this change. With a user token the prefix is a UUID, so such questions are always denied, which is also why the debug `interact` from exploration can no longer show the dialog.

Aliases: Core lets an application be called by an alias and puts that alias in `applications`. Chat has no API to resolve an alias, so a question through an alias fails the equality check and is denied. Accepted until Core offers resolution (see Open Questions).

### D7. `useResourceConsentInterrupt`: one row per asking application

The hook lives in `libs/chat-hooks/src/resource-consent/` and is exported from the existing `./external-services` entry point, which already carries the sign-in interrupt that the same app component imports. No new entry point and no bundle change.

The hook enforces `application === askingAppId` before any grouping or status read, sharing the policy with the provider. Foreign targets receive a best-effort denial without a row, grant or refusal memory. Valid rows use `id: askingAppId` as their single application identity, and each holds only the valid ids merged into it. The row state machine:

```
loading --ok--> ready --Allow--> granting --ok--> reporting(success) --ok--> removed
   |              |                  |                    |
   |              |                  +--fail--> reporting(denied) --> removed (grantFailed)
   |              |                                       +--terminal 4xx--> removed (expired)
   |              |                                       +--net/408/429/5xx--> reportError --Retry--> reporting
   |              +--Refuse--> remember + reporting(denied) --> removed / reportError
   +--fail--> loadError --Retry--> loading     (Refuse available in every non-busy state)
```

- The report outcome is classified with `getApiErrorDetails(error).status` (`libs/chat-hooks/src/api-error/api-error.ts`) and the shared `isResourceConsentReportExpired` helper. Terminal `4xx` other than `408`/`429` ends the row; network, timeout, rate-limit and server failures offer Retry.
- For consent events only, the provider removes a pending event after a terminal report `4xx` other than `408`/`429`, then rethrows the error so the hook announces expiry. Cleanup uses the same channel-identity guard and idle/route lifecycle as a successful report. Sign-in report failures keep their existing behavior. Slice 3 verifies this path after the temporary no-UI denial is removed.
- Grant uses the declared `access` of the `*` entry when there is one, and `["read", "write"]` otherwise.
- The load uses `AbortController` with a cancelled guard, per the project's `useFavicon` pattern.
- `declineAll()` refuses every row with `denied`, without recording refusals, for the dialog's "Skip the rest".
- Resolved-id deduplication lasts only while that request remains in `pendingEvents`, not for the channel lifetime. Remove resolved ids when their requests leave the list, and do not retain an id when its report finishes after removal. A later request may reuse the same id on the same channel and gets a fresh row and status read; still-pending duplicate delivery and report-only retries retain their existing behavior.

The hook returns memoised rows: `{ id: askingAppId, eventIds, access, isAdminConsented, isLoading, loadError, isProcessing, isReportRetry, error }`.

Alternative: one row per event id, as sign-ins do. Rejected. Two identical questions from one application in one call would show two identical rows, and answering one would leave the other blocking the channel.

### D8. Display data resolved in the app, without an extra request

The app adapter resolves:
- **name and icon:** from `useDeployments().items`, matched by `id`, with the icon through `resolveCatalogIconUrl`. The asking application is one the user just called, so it is normally listed. Otherwise the fallback is the decoded last path segment and the kit's default icon.
- **origin:** `resolveConsentApplicationOrigin(applicationId, userBucket)` in `libs/chat-hooks` (pure, unit-tested) maps:
  - `applications/<userBucket>/…` to Own;
  - `applications/public/…` to Published;
  - an id without the `applications/` prefix to Administrators (applications declared in Core's config);
  - anything else to Shared.

  `ResourceConsentOrigin` is an enum in `libs/catalog` models, which `chat-hooks` may import as a feature-lib type.
- **admin flag:** `useUser().user?.isAdmin`.

Alternative: fetch the application (`GET /v1/applications/...`) per row. Rejected. It is one more request and one more loading region for data the deployments list already has.

### D9. Catalog dialog: additive `consentRows`

`SigninInterruptDialogProps` gains:
- `consentRows?: SigninConsentRow[]`;
- `onAllowConsent`, `onRefuseConsent`, `onRetryConsentLoad`, `onRetryConsentReport`;
- new `SigninInterruptDialogLabels` fields with English defaults.

The new `SigninConsentRow` component renders a row. Dialog changes:
- it closes the popup when both lists are empty, keeping separate hidden consent-outcome and sign-in/loading `LiveRegion` instances mounted outside the popup so final resolutions are announced without repeating a stale consent outcome on a sign-in update;
- `isSingle` also covers a single consent row, with its own title and Refuse / Allow footer;
- the list title switches to `multipleRequestsTitle(total)` when any consent row is present;
- "Skip the rest" keeps calling `onDeclineAll`, and the app's handler calls both hooks' `declineAll`.

Every new color goes through `SigninInterruptDialogColors` and every new typography class through a `*ClassName` prop default (`lib-theming`). The README class table is updated with any new `dial-*` class.

### D10. Loading skeleton composition

There is one loading source per consent row: `getConsent`. The row runs `useSkeletonTiming(row.isLoading)` itself, as `ApplicationCredentials` does in `libs/catalog`, and the app only passes `isLoading`.

- **Real while loading:** the icon, name, id, origin and Refuse.
- **Skeleton:** the access-text region only, two `SKELETON_BAR_WIDTHS` bars in one `SkeletonShimmer`. Allow is disabled.
- **Announcement:** the dialog's existing `LiveRegion` with `resourceConsent.loading`.
- **Suspense:** the dialog is already lazy behind `SigninInterruptGate`, and its fallback stays `null`, because the gate mounts it after the post-load idle point.

Tests use `tools/testing/skeleton.mjs`.

### D11. i18n

A new key module `apps/chat/src/constants/i18n-keys/resource-consent.ts` (`ResourceConsentI18nKeys`) is re-exported from `apps/chat/src/constants/translation-keys.ts`, with the `resourceConsent.*` keys listed in the `resource-consent-interrupt` spec added to `apps/chat/src/i18n/locales/en.json`, the only locale file. Retry reuses `buttons.retry`.

## Risks / Trade-offs

- [QuickApps interaction] → The user now receives `resource/consent` through `interact` and accepted closing the upstream follow-up on December 15, 2026. Unit and component tests cover Chat; an upstream end-to-end retry was not independently rerun for this closure.
- [Prefix ambiguity (D6)] → Strict equality remains. The ambiguity is documented and accepted for this change; the user deferred the Core question on December 15, 2026. No issue or upstream fix is claimed.
- [Aliases always denied] → Accepted. An application called through an alias continues without data, as today.
- [The `["read","write"]` fallback is the main path] → QuickApps declare no star (`entries: []`), so nearly every question takes the fallback, the least conservative choice. Kept because QuickApps write into projects, and read-only would make Allow look successful while writes still fail. The row text states "all your data in DIAL with your rights" plainly.
- [Overlay off: consent denied, sign-ins left unanswered] → Deliberate asymmetry. Changing sign-ins is out of scope.
- [SDK version moves backwards in semver order (`0.4.0-dev.9` → `0.3.9`)] → The pin is exact. `npm outdated` may suggest `0.4.0-dev.*` again, and a comment in the PR explains why it should not be taken.
- [Slice 2 merged alone denies every consent question] → Intentional and temporary (D1). Applications behave as today, continuing without data, but without waiting for their timeout.

## Migration Plan

1. Merge slice 1. The endpoints exist, nothing calls them, and the report accepts longer ids.
2. Merge slice 2. Consent questions are parsed and answered `denied` immediately.
3. Merge slice 3. Questions are shown.

Each slice reverts on its own in reverse order. There is no persisted data. The refusal memory is in-memory, and consents live in Core: reverting Chat does not revoke consents already given, which users can revoke through the API (and later the "My consents" page).

## Open Questions

- What Core's `report` returns for a question the application stopped waiting for. The spec treats terminal `4xx` other than `408`/`429` as "expired" and anything else as retryable, so the answer only confirms which branch a late answer takes. It can be checked with a local debug panel like the one used during exploration.
- The exact id form of a config-declared application in the `resource/consent` prefix (assumed: no `applications/` prefix → Administrators). A different form only changes `resolveConsentApplicationOrigin`.
- Whether Core will restrict `/` in the application-chosen id part (D6) or offer alias resolution. Either would relax a deny rule later without changing this design.
