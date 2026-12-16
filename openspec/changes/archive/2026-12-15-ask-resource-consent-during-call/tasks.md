Slicing strategy: **contract-first, then vertical**. Slice 1 fixes the BFF contract and the generated client, slice 2 builds the headless channel and hook against it, and slice 3 renders it. Each slice is one PR, mergeable and green on its own (design.md D1). Run `npm run verify:changed` once at the end of each slice, and `npm run verify:full` once at the very end.

Before starting: the throwaway debug patch from exploration (`apps/chat-api/src/debug-consent/`, `apps/chat/src/components/DebugConsentPanel/`, and the `TEMPORARY #10309` lines in `app.module.ts`, `ProjectChatPage.tsx` and `ClientChannelContext.tsx`) must be removed and must never be committed.

## 1. Slice 1: SDK and BFF consent API

- [x] 1.1 Upgrade `@epam/ai-dial-typescript-sdk` in `apps/chat-api/package.json` from `0.4.0-dev.9` to exactly `0.3.9`, then run `npm install`. Verification: `npm exec nx typecheck chat-api` and `npm exec nx test chat-api` pass unchanged. `node_modules/@epam/ai-dial-typescript-sdk` exports `acceptUserConsent` with a `resourceConsent` request field.
- [x] 1.2 Raise `ReportClientChannelDto.id` to `@MaxLength(1024)` in `apps/chat-api/src/client-channel/dto/report-client-channel.dto.ts` and update its `@ApiProperty` `maxLength`. Verification: add cases for a 400-character id (accepted) and a 1025-character id (`400`) to `apps/chat-api/src/client-channel/tests/client-channel.controller.spec.ts`, and run `npm run test:file -- apps/chat-api/src/client-channel/tests/client-channel.controller.spec.ts`.
- [x] 1.3 Create the `consent` domain DTOs in `apps/chat-api/src/consent/dto/`: `GetResourceConsentParamsDto` (`appId` with `@IsString()` + `@IsPlainDialResourceId()` and the `%2F` example, as in `ListExternalServicesDto`), `GrantResourceConsentDto` (`access` with `@IsArray()`, `@ArrayNotEmpty()`, `@ArrayUnique()`, `@IsEnum(ResourceAccess, { each: true })`), `ResourceAccess` enum, `ResourceConsentDocumentDto`, `ResourceConsentStatusDto` and `ResourceConsentEntryDto` (classes with `@ApiProperty` on every field). Verification: `npm run test:file -- apps/chat-api/src/consent/tests/consent.dto.spec.ts` covers valid ids, `..` and its encoded forms, an empty or unknown `access`, and an extra field.
- [x] 1.4 Implement `ConsentService` in `apps/chat-api/src/consent/consent.service.ts`, following `apps/chat-api/src/external-services/external-services.service.ts`:
  - `getResourceConsent(accessToken, appId)` calls `requestUserConsent(encodeDialResourcePath(appId))` with `getBearerAuthHeaders` and maps the result to the slim DTO;
  - `grantResourceConsent(accessToken, appId, access)` calls `acceptUserConsent` with `{ resourceConsent: { entries: [{ url: '*', access }] } }`;
  - Core errors go through `mapDialHttpStatus` / `handleDialFetchError`, and a missing body on read becomes `BadGatewayException`;
  - logs never contain the token.

  Verification: `npm run test:file -- apps/chat-api/src/consent/tests/consent.service.spec.ts` covers mapping, the forwarded path with slashes kept, the star body, Core `403`/`404`/`5xx`, an empty read body, and an unreachable Core.
- [x] 1.5 Implement `ConsentController` in `apps/chat-api/src/consent/consent.controller.ts` (`@Controller({ path: 'consent', version: '1' })`), following `apps/chat-api/src/external-services/external-services.controller.ts`:
  - `getResourceConsent` (`GET :appId`, `Cache-Control: private, no-store`) and `grantResourceConsent` (`POST :appId`, `@HttpCode(204)`);
  - both behind `FeatureGuard` + `@RequireFeature(FeatureKey.LiveChatInteraction)`, with `@ApiOperation`, `@ApiDialCoreErrors()` and an `@ApiResponse` for every status in the spec.

  Add `ConsentModule` in `apps/chat-api/src/consent/consent.module.ts` and register it in `apps/chat-api/src/app/app.module.ts`. Verification: `npm exec nx build chat-api` succeeds.
- [x] 1.6 Integration tests (supertest) in `apps/chat-api/src/consent/tests/consent.controller.spec.ts`:
  - GET `200` with the slim body;
  - POST `204`;
  - `400` for path traversal (`..%2F`), an oversized or invalid id, and an invalid body;
  - `401` without a session, `403` with the feature off, `403` without a CSRF token on POST;
  - Core `403`/`404` passed through, Core `5xx` as `502`, unreachable Core as `503`.

  Verification: `npm run test:file -- apps/chat-api/src/consent/tests/consent.controller.spec.ts`.
- [x] 1.7 Run `npm run openapi` and `npm run openapi:check`, then `npm exec nx build chat-api-client -- --skip-nx-cache` and `npm exec nx lint chat-api-client`. Verification: `libs/chat-api-client/src/generated/src/apis` has `ConsentApi` with `getResourceConsent` and `grantResourceConsent`, and no endpoint-level `any`.
- [x] 1.8 Add the `consentApi` singleton to `apps/chat/src/server-api/api-client.ts`, and create `apps/chat/src/server-api/consent.ts` with `getResourceConsent(appId)` and `grantResourceConsent(appId, access)` over the generated methods. Verification: `npm run test:file -- apps/chat/src/server-api/tests/consent.api.spec.ts` asserts that each wrapper calls the generated method with the unencoded `appId`.
- [x] 1.9 Docs for slice 1:
  - `docs/architecture.md`: the `consent/` domain in the backend tree and the `/api/v1/consent` controller base path;
  - `apps/chat-api/README.md` if it lists domains or endpoints;
  - the SDK version wherever the root `README.md` or `docs/architecture.md` cites it.

  Verification: `npm run validate:docs` passes.
- [x] 1.10 Slice 1 gate: `npm exec nx test chat-api`, `npm exec nx lint chat-api`, `npm run verify:changed`.

## 2. Slice 2: client channel parsing, auto-deny and the headless hook

- [x] 2.1 Extend `libs/chat-hooks/src/shared/client-channel.ts`:
  - `RESOURCE_CONSENT_METHOD`;
  - `PendingSigninEventKind.ResourceConsent = 'resource-consent'`;
  - `PendingResourceConsentEvent { kind, id, askingAppId, application }`;
  - `type PendingClientChannelEvent`;
  - `isResourceConsentEvent()`;
  - the pure `parseResourceConsentEvent(payload: ClientChannelRpcRequest)`, which returns `null` for every malformed shape in the spec;
  - `CONSENT_REFUSAL_MEMORY_MS = 10 * 60_000`.

  `PendingSigninEvent` stays unchanged. Verification: `npm run test:file -- libs/chat-hooks/src/shared/tests/client-channel.spec.ts` covers a valid event, a missing or empty or non-string `application`, an id without `/`, an empty asking part, and an id with nested slashes (asking id = everything before the last `/`).
- [x] 2.2 Add `resolveConsentApplicationOrigin(applicationId, userBucket)` in `libs/chat-hooks/src/resource-consent/origin.ts`, returning `ResourceConsentOrigin`: add the enum to `libs/catalog/src/models/signin-interrupt-dialog.ts` and export it from `libs/catalog/src/index.ts`. Verification: `npm run test:file -- libs/chat-hooks/src/resource-consent/tests/origin.spec.ts` covers own bucket, `public`, an id without `applications/`, another bucket, and an undefined user bucket (→ Shared).
- [x] 2.3 In `apps/chat/src/context/ClientChannelContext.tsx`:
  - make the pending map and `pendingEvents` hold `PendingClientChannelEvent`;
  - route `resource/consent` through `parseResourceConsentEvent`;
  - before `addEvent`, answer `denied` (report without touching the map, failures swallowed) for: a foreign application; an unexpired refusal (a `useRef<Map<string, number>>`, pruned on read); the overlay feature `OverlayFeature.LiveChatInteraction` off (read through a ref); and, temporarily for this slice, "no consent UI yet" (design.md D1);
  - expose `rememberConsentRefusal(askingAppId)` on the memoised context value.

  Verification: extend `apps/chat/src/context/tests/ClientChannelContext.spec.tsx` with fake timers: valid questions are temporarily denied without adding; malformed questions are dropped without reporting; each deny rule reports `denied` without adding; a failed auto-deny report is not retried. Pending-event, refusal-expiry and channel-pinning assertions belong to task 3.8, after removal of the temporary no-UI denial. Run `npm run test:file -- apps/chat/src/context/tests/ClientChannelContext.spec.tsx`.
- [x] 2.4 Filter sign-in events before `useSigninInterrupt` in `apps/chat/src/components/SigninInterruptDialog/SigninInterruptDialog.tsx` (`pendingEvents.filter(e => !isResourceConsentEvent(e))`, memoised), so the hook's `PendingSigninEvent[]` input type holds. Verification: `npm exec nx typecheck chat`, plus a case in `apps/chat/src/components/SigninInterruptDialog/tests/SigninInterruptDialog.spec.tsx` showing that a consent event never produces a sign-in row.
- [x] 2.5 Implement `useResourceConsentInterrupt` in `libs/chat-hooks/src/resource-consent/useResourceConsentInterrupt/useResourceConsentInterrupt.ts`, per design.md D7:
  - rows keyed by `askingAppId`, merging ids;
  - the load with `AbortController` and a cancelled guard;
  - access selection (`*` entry access, otherwise `["read","write"]`);
  - Allow (grant → report `success`; a failed grant → `denied` without memory);
  - Refuse (remember → report `denied`);
  - report classification through `getApiErrorDetails` (terminal `4xx`, except `408`/`429` → expired and removed, otherwise report-only retry);
  - `retryLoad`, `retryReport`, `declineAll` (denied, no memory);
  - announcements as a kind plus a name.

  Export it and its types from `libs/chat-hooks/src/entry-points/external-services.ts`, with JSDoc on every export.
- [x] 2.6 Unit tests for the hook in `libs/chat-hooks/src/resource-consent/useResourceConsentInterrupt/tests/useResourceConsentInterrupt.spec.ts`:
  - merge of two questions from one application;
  - star access narrowing, and the fallback;
  - Allow order (grant before report);
  - grant failure → `denied` without `rememberConsentRefusal`;
  - report `5xx` → retry resends only the report;
  - report `404` → removed as expired;
  - Refuse remembers before reporting;
  - load failure → `retryLoad`;
  - abort on unmount;
  - `declineAll`.

  Verification: `npm run test:file -- libs/chat-hooks/src/resource-consent/useResourceConsentInterrupt/tests/useResourceConsentInterrupt.spec.ts`.
- [x] 2.7 Architecture guard for `libs/chat-hooks`: confirm `src/resource-consent/` and the `shared/client-channel.ts` changes import no `/api` path, no client instance, no app context, router, i18n, storage, env or feature flag. Every Core call arrives as an injected callback. Verification: `npm exec nx lint chat-hooks` (module boundaries) passes, and `grep -rn "/api/\|server-api\|useTranslation" libs/chat-hooks/src/resource-consent` returns nothing.
- [x] 2.8 Docs and specs for slice 2:
  - the `libs/chat-hooks/README.md` section for the new exports (`useResourceConsentInterrupt`, `parseResourceConsentEvent`, `resolveConsentApplicationOrigin`, the new types and constants);
  - the `docs/architecture.md` `ClientChannelContext` row (consent events, `rememberConsentRefusal`);
  - `docs/auth/auth-bff-encrypted-cookie.md` §5.5 (the consent question and its deny rules).

  Verification: `npm run validate:docs` and `npm run validate:specs`.
- [x] 2.9 Slice 2 gate: `npm exec nx test chat-hooks`, `npm exec nx test chat`, `npm run verify:changed`.

## 3. Slice 3: consent row, app wiring and i18n

- [x] 3.1 Add the i18n keys: `ResourceConsentI18nKeys` in `apps/chat/src/constants/i18n-keys/resource-consent.ts`, re-exported from `apps/chat/src/constants/translation-keys.ts`, and the `resourceConsent.*` strings in `apps/chat/src/i18n/locales/en.json`. The keys are `title`, `multipleRequestsTitle`, `accessAll`, `accessReadOnly`, `accessAdminRights`, `originOwn`, `originPublished`, `originAdmin`, `originShared`, `allow`, `refuse`, `loading`, `loadFailed`, `grantFailed`, `reportFailed`, `statusAllowed`, `statusRefused` and `statusExpired`; Retry reuses `buttons.retry`. Verification: `npm exec nx typecheck chat`, plus the repo's translation-key check in `npm run verify:changed`.
- [x] 3.2 Extend `libs/catalog/src/models/signin-interrupt-dialog.ts`:
  - `SigninConsentRow` (`id`, `displayName`, `iconUrl?`, `applicationId`, `origin`, `isReadOnly`, `hasAdminRights`, `isLoading`, `loadErrorMessage?`, `isProcessing`, `isReportRetry`, `errorMessage?`);
  - `SigninInterruptDialogProps.consentRows?` with `onAllowConsent`, `onRefuseConsent`, `onRetryConsentLoad`, `onRetryConsentReport`;
  - `SigninInterruptDialogLabels` fields for every consent string, the loading label included, with English defaults;
  - `SigninInterruptDialogColors` fields for any new color.

  Verification: `npm exec nx typecheck catalog`.
- [x] 3.3 Implement `SigninConsentRow` in `libs/catalog/src/components/SigninInterruptDialog/SigninConsentRow.tsx` (`memo`):
  - kit components only: `Button` variants and kit icon/avatar for the application icon, `stroke={DIAL_KIT_ICON_STROKE}` on any Tabler icon;
  - `role="group"` named by the display name;
  - name, full id, origin label, access text with the read-only and admin additions;
  - Refuse and Allow, `aria-busy` while processing;
  - the load error with Retry, and the report error with Retry;
  - colors through `var(--…)` in its `.module.scss`, typography through `*ClassName` defaults.

  Verification: `npm run test:file -- libs/catalog/src/components/SigninInterruptDialog/tests/SigninConsentRow.spec.tsx` with role/name queries covering each origin label, read-only, admin, both errors with their Retry, and disabled actions while processing.
- [x] 3.4 Loading skeleton: consent row access details. Follow the `loading-skeleton` skill. The loading flag is `SigninConsentRow.isLoading` with `loadingLabel` on `SigninInterruptDialogLabels` (English default "Loading access details for {{name}}"), filled by the app with `t(ResourceConsentI18nKeys.Loading)`. The row runs `useSkeletonTiming(isLoading)`. Composition: a new skeleton region in `SigninConsentRow` with one `SkeletonShimmer` holding two `SKELETON_BAR_WIDTHS` bars in place of the access text only; icon, name, id, origin and Refuse stay real and Allow is disabled. Order: loading → error (`loadErrorMessage` + Retry) → content; there is no empty state. Verification: in `libs/catalog/src/components/SigninInterruptDialog/tests/SigninConsentRow.spec.tsx`, use `expectDrawnSkeletonLifecycle` and `expectFastLoadWithoutSkeleton` from `tools/testing/skeleton.mjs`.
- [x] 3.5 Wire consent rows into `libs/catalog/src/components/SigninInterruptDialog/SigninInterruptDialog.tsx`:
  - close the popup only when both lists are empty, keeping the hidden `LiveRegion` mounted so the final resolution is announced;
  - `isSingle` for one consent row alone, with `title(name)` and a Refuse/Allow footer;
  - `multipleRequestsTitle(total)` when any consent row is present and the total exceeds 1;
  - consent rows rendered after sign-in rows in the list;
  - "Skip the rest" shown when the total exceeds 1, and still calls `onDeclineAll`;
  - consent outcomes announced through an independently mounted `LiveRegion`, separate from sign-in/loading `statusMessage`.

  Verification: extend `libs/catalog/src/components/SigninInterruptDialog/tests/SigninInterruptDialog.spec.tsx` with a single consent row, a mixed list title, "Skip the rest" with mixed rows, and an unchanged sign-in-only title.
- [x] 3.6 RTL for the consent row: logical Tailwind utilities and logical CSS properties only (`ms-*`/`me-*`, `ps-*`/`pe-*`, `text-start`, `inset-inline-*`); no directional icon added, so nothing is mirrored. Verification: a case in `SigninConsentRow.spec.tsx` rendering under `dir="rtl"`, plus `npm exec nx lint catalog` (no physical-direction utilities).
- [x] 3.7 Architecture guard for `libs/catalog`: the consent row receives only resolved values (strings, URL, origin enum, flags) and callbacks. No fetch, no `/api` path, no user, bucket or admin lookup, no i18n import. Verification: `npm exec nx lint catalog` passes, and `grep -rn "/api\|useTranslation\|chat-api-client" libs/catalog/src/components/SigninInterruptDialog` returns nothing.
- [x] 3.8 Wire the app. Components may not call `server-api` (`.claude/rules/apps.md`, "Only hooks and contexts call the backend"), so first add the app-edge wrapper `apps/chat/src/hooks/resource-consent/useResourceConsentInterrupt.ts`, modelled on `apps/chat/src/hooks/toolsets/useSigninInterrupt.ts`. It binds `getConsent` / `grantConsent` from `apps/chat/src/server-api/consent.ts`, mapping the DTO to the hook's status shape, and passes the rest through. Then, in `apps/chat/src/components/SigninInterruptDialog/SigninInterruptDialog.tsx`:
  - `consentEvents` (memoised filter);
  - the app-edge `useResourceConsentInterrupt` with `reportEvent`, `rememberConsentRefusal` and `channelId`;
  - map rows to `SigninConsentRow`: display name and icon from `useDeployments().items` matched by id, through `resolveCatalogIconUrl`, falling back to the last id segment; origin via `resolveConsentApplicationOrigin` with `useUser().user?.bucket`; `hasAdminRights` from `useUser().user?.isAdmin`;
  - the labels via `t()` in the memoised `labels`;
  - `onDeclineAll` calling both hooks' `declineAll`.
  - consent-only provider cleanup for terminal report `4xx`, excluding `408`/`429`, with the error rethrown for the expiry announcement; verify the pending event is removed and the idle channel can disconnect, retryable consent and sign-in failures remain pending, and a late failed report never removes a replacement channel's event.

  Remove the slice-2 temporary "no consent UI yet" deny from `apps/chat/src/context/ClientChannelContext.tsx` and its test. Verification: extend `apps/chat/src/components/SigninInterruptDialog/tests/SigninInterruptDialog.spec.tsx`: a consent event renders a row with name, id and origin; Allow calls grant then report; Refuse reports `denied` and records the refusal; a mixed list shows both kinds. Extend `apps/chat/src/context/tests/ClientChannelContext.spec.tsx` with fake timers: a valid question is added and deduplicated; consent and sign-in questions coexist; an unexpired refusal denies new questions; a refusal expires after `CONSENT_REFUSAL_MEMORY_MS`; memory survives navigation but not provider remount; a pending consent event pins the channel past the idle disconnect; overlay changes are read by the active stream. Keep the real auto-denial and failed-report coverage from slice 2. Run `npm run test:file -- apps/chat/src/components/SigninInterruptDialog/tests/SigninInterruptDialog.spec.tsx` and `npm run test:file -- apps/chat/src/context/tests/ClientChannelContext.spec.tsx`.
- [x] 3.9 Docs for slice 3:
  - `libs/catalog/README.md` (the `consentRows` prop, `SigninConsentRow`, `ResourceConsentOrigin`, the new labels, colors and classes);
  - `docs/auth/auth-diagrams/08-toolset-signin-interrupt.mmd`, adding the consent branch, with the `.svg` regenerated;
  - `docs/architecture.md` if the dialog row description changes.

  Verification: `npm run validate:docs` and `npm run validate:specs`.
- [x] 3.10 Slice 3 gate: `npm exec nx test catalog`, `npm exec nx test chat`, `npm run verify:changed`, and `npm run build:quiet` (the lazy dialog chunk changes). Finish with the five-axis review (`code-review-and-quality` skill).

  Initial self-review completed on December 15, 2026 with no blocking findings; the later independent review found the resolved-RPC-id lifetime defect, fixed under task 4.2:
  - Correctness: grouped questions, grant-before-report, report-only retries, terminal failures, refusal expiry, replay deduplication and replacement-channel guards have regression coverage.
  - Readability: consent has its own headless state machine and presentation row; existing sign-in behavior remains separate.
  - Architecture: app-edge operations are injected into the hook, catalog receives resolved values and labels, and the API client is generated from backend Swagger sources.
  - Security: resource ids and access are validated, grants use the session user's token and CSRF protection, and the known Core prefix/alias limitations remain explicit follow-ups.
  - Performance: one cancellable status read per application row, memoized rows/labels and the existing lazy dialog boundary.
  - Responsive and documentation gates: phone-stacked actions below 768px, inline actions at 768px and above, logical direction and automated RTL/skeleton coverage; no browser audit was run. Updated public APIs and behavior are documented, and docs validation passed.

## 4. Close the change

- [x] 4.1 Run `npm run verify:full` once, plus `npm run openapi:check`, `npm run validate:docs` and `npm run validate:specs`. Verification: all pass.

  Verification completed through individual-stage recovery on December 15, 2026, not a green aggregate rerun:
  - `npm run verify:full` ran exactly once. Full typecheck and lint passed; it stopped on formatting in four new backend files, which were subsequently formatted.
  - The subsequent full formatting check passed, as did `npm run verify:changed` and `npm run build:quiet`.
  - The separate full test stage completed 89 of 90 Nx tasks successfully. Its only failure was a timeout in the unchanged `completion-response-lifecycle.spec.ts` test. That file's focused retry passed, followed by the entire `@epam/chat-api:test` target passing alone; together these results cover all full-test targets. No unrelated lifecycle code was changed.
  - `npm run openapi:check`, `npm run validate:docs`, `npm run validate:specs`, strict OpenSpec validation and `git diff --check` passed. Spec-reference validation reported zero errors and 189 existing warnings.

- [x] 4.2 Fix the independent review's resolved-RPC-id lifetime finding in `useResourceConsentInterrupt`: forget resolved ids when their requests leave `pendingEvents`, and do not retain ids from late report acknowledgements. Preserve pending-duplicate suppression and report-only retries. Verification: the focused Nx hook suite passes all 24 tests, including same-id removal/rearrival after "Skip the rest", retained duplicate delivery and request removal before report completion; both reuse regressions failed before the fix. README, auth design and delta spec describe the occurrence-scoped behavior.

  Final fix verification on December 15, 2026: Nx hook lint and typecheck passed (28 existing lint warnings); docs, spec references, strict OpenSpec validation, changed-file formatting and `git diff --check` passed. The theming, i18n and UI-kit diff scanners found no candidates. Five-axis self-review found no remaining blocker: the fix preserves request/report behavior, remains a small headless change with no new host coupling or authorization changes, and bounds deduplication state to pending requests. No rendering or breakpoint behavior changed. The full aggregate was not rerun.

- [x] 4.3 Address PR #10325 review: remove temporary client-channel debug logging; share self-consent and report-expiry policies; enforce self-consent inside the reusable hook with a single row identity; keep `408`/`429` reports retryable; separate consent outcome announcements from sign-in progress; share consent action rules between footer and card layouts; extract consent handling from the SSE reader. Record the follow-up disposition in section 5 before archiving.

  Review-fix verification on December 15, 2026: all nine focused Nx suites passed (212 tests); lint and typecheck passed for Chat, catalog and chat-hooks plus their target dependencies. Docs validation, spec references and strict OpenSpec validation passed. Existing lint/spec warnings remain unrelated. The theming, i18n and UI-kit diff scanners found no candidates. Five-axis review found no remaining blocker in these fixes; authorization is enforced before reads/grants, report retries never grant twice, state remains bounded, and existing mobile/RTL rendering is preserved. The full aggregate was not rerun.

## 5. Follow-up disposition

The change was reopened after PR #10325 review because its issue-filing tasks were unfinished. On December 15, 2026, the user explicitly accepted the QuickApps interaction and requested dropping the Core and before-start follow-ups for now, then archiving again. No follow-up issues were filed, and deferred work is not claimed as implemented.

- [x] 5.1 Resolve the QuickApps follow-up: the user now receives `resource/consent` through `interact` and explicitly requested closure. The original issue-filing task is no longer required. This records the user's acceptance, not an independently rerun upstream end-to-end test.

Deferred by explicit user decision, removed from this change's task checklist:

- 5.2: the Core RPC-id separator ambiguity and alias-resolution question (design.md D6). No Core fix or issue is claimed; strict self-consent equality remains, and the documented ambiguity is accepted for this change.
- 5.3: handling `403 resource_consent_required` returned directly on `completions` before an application starts. This remains a non-goal. This feature asks only when a consent event arrives after subscription; no before-start handling or follow-up issue is claimed.
