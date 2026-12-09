# Tasks

Slicing strategy: **vertical, ordered by user value and risk**.

1. Slice 1 makes the existing client recovery store the answer again. It is the 1.4.0 regression, and it is contract-first because it changes `PUT /api/v1/conversations`.
2. Slices 2–3 fix the incident in #10244 server-side.
3. Slices 4–6 widen coverage: attach, headroom, opt-in renewal.
4. Slice 7 is the integration check only.

Every slice lands its own tests and docs. Run `npm run verify:changed` once at the end of each slice, and `npm run verify:full` once at the very end.

Before editing:
- read `apps/chat-api/AGENTS.md` for `apps/chat-api/**`;
- read `.claude/rules/libs.md` and `.claude/rules/all-ts.md` for `libs/chat-hooks/**`.

## 1. Client recovery save settles the live marker (contract-first)

- [x] 1.1 Add `settlesGenerationId?: string` to `SaveConversationBodyDto` in `apps/chat-api/src/conversations/dto/save-conversation.dto.ts`. Use `@IsOptional()`, `@IsUUID('4')` and `@ApiPropertyOptional` (description and a UUID example). Thread it through `ConversationController.saveConversation`, `ConversationService.saveClientConversation` and `ConversationStreamingService.saveClientConversation` into `BackgroundGenerationService.saveClientConversation` as an optional options argument. Keep `apps/chat-api/src/projects/conversations/project-conversations.service.ts` compiling with no settlement.
  Verification: `npm run test:file -- apps/chat-api/src/conversations/tests/conversation.controller.integration.spec.ts`, with new cases:
  - a non-UUID `settlesGenerationId` is rejected with `400` and nothing is written;
  - a valid one reaches the service.
- [x] 1.2 Extend `mergeClientMessages`/`mergeForegroundMessages` in `apps/chat-api/src/conversations/generation/background-message.ts` with `{ settlesGenerationId }`. When the live marker carries that id, the body's copy keeps its server-owned fields and the marker is dropped. Without a copy, today's handling applies.
  Verification: `npm run test:file -- apps/chat-api/src/conversations/generation/background-message.spec.ts`, with cases for:
  - the settled copy is stored without a marker;
  - a plain save keeps the placeholder;
  - a mismatched id is ignored;
  - a body without a copy keeps today's handling;
  - an expired marker keeps today's handling.
- [x] 1.3 Add `isForegroundGenerationRunning(resourcePath, generationId)` to `ConversationGenerationService` (`apps/chat-api/src/conversations/generation/conversation-generation.service.ts`), modelled on `abortByGeneration`: true for an `Active` or `CancelRequested` non-background entry. `saveClientConversation` ignores the field when it returns true.
  - Add `ClientSettled = 'client_settled'` to `ForegroundGenerationOutcome` in `apps/chat-api/src/conversations/generation/generation-metrics.ts`.
  - Record it when a settlement is applied.

  Verification: `npm run test:file -- apps/chat-api/src/conversations/generation/tests/background-generation.save-client-conversation.spec.ts` and `npm run test:file -- apps/chat-api/src/conversations/generation/tests/conversation-generation.lifecycle.spec.ts`. They must cover:
  - a running generation on the serving instance is not settled;
  - a settled save records `client_settled`;
  - a stale settlement of a finished answer keeps the stored answer.
- [x] 1.4 Run `npm run openapi` and `npm run openapi:check`, then `npm exec nx build chat-api-client` and `npm exec nx lint chat-api-client`.
  Verification: `libs/chat-api-client/openapi.json` shows `SaveConversationBodyDto.settlesGenerationId` as an optional `uuid` string, and the generated `saveConversation` signature is unchanged otherwise.
- [x] 1.5 Change `saveConversation` in `apps/chat/src/server-api/conversations.api.ts` to accept optional `{ settlesGenerationId }` and place it in `saveConversationBodyDto`. In `libs/chat-hooks/src/conversation/useConversationStream/conversation-stream.types.ts`, give `ConversationStreamTransport.saveConversation` an optional third parameter `options?: { settlesGenerationId?: string }`, with JSDoc. Forward it in `apps/chat/src/utils/conversation-stream-transport.ts`.
  Verification: `npm run test:file -- apps/chat/src/server-api/tests/conversations.api.spec.ts` asserts the body carries the id only when given.
- [x] 1.6 Pass the started generation's id as `settlesGenerationId` from `saveUnsavedAnswer` in `libs/chat-hooks/src/conversation/useConversationStream/stream-session.ts`.
  Verification: `npm run test:file -- libs/chat-hooks/src/conversation/useConversationStream/tests/useConversationStream.unsaved-answers.spec.ts` asserts the `saveConversation` call carries `{ settlesGenerationId: <generationId> }`.
- [x] 1.7 Architecture guard and docs.
  - Confirm `libs/chat-hooks` gained no endpoint path, generated-client import, credential or env access; the id is an opaque value passed to the host callback.
  - Update the `ConversationStreamTransport` and recovery paragraphs of `libs/chat-hooks/README.md` (the optional `options.settlesGenerationId`).
  - Run `npm run validate:docs`.
- [x] 1.8 Run `npm run verify:changed` for slice 1.
  Note: the slice's own projects pass; `@epam/chat-api` typecheck/test fail only in `src/org-units/tests/org-unit-rights.util.spec.ts` and `src/app-config/**` specs, broken on `origin/development` by c6801af80 and unrelated to this change.

## 2. Generations use the freshest credential of their session

- [x] 2.1 Create `apps/chat-api/src/auth/credentials/generation-credentials.types.ts` (the `GenerationCredentials` interface from design D3, with JSDoc) and `generation-credentials.service.ts` (`GenerationCredentialsService`: `bind(req, …)`, `offer`, `acquire(req)`, `forget`, reference counting, `fresherThan`, `waitForFresh`).
  - Header-token requests get a static source.
  - Export a `cookiePrincipalKey(sid)` helper from `apps/chat-api/src/auth/session/principal-key.ts` and use it in `resolvePrincipalKey`, so both build the same key.
  - Register and export the service in `apps/chat-api/src/auth/auth.module.ts`.

  Verification: `npm run test:file -- apps/chat-api/src/auth/credentials/tests/generation-credentials.service.spec.ts` (new) covers:
  - offers for untracked principals are discarded;
  - an older offer never replaces a newer one;
  - the last release drops the entry;
  - `forget` drops it;
  - `fresherThan` returns only a later-expiring token;
  - `waitForFresh` resolves on a later offer, and returns `undefined` at the deadline and on abort;
  - a header source is static.

  Also run `npm run test:file -- apps/chat-api/src/auth/session/tests/principal-key.spec.ts`.
- [x] 2.2 Call `bind` and `offer` in `CookieSessionStrategy.authenticate` (`apps/chat-api/src/auth/strategies/cookie-session.strategy.ts`) with the final payload, after refresh and bucket resolution. Call `forget` in `apps/chat-api/src/auth/logout/auth-logout.service.ts`.
  Verification: `npm run test:file -- apps/chat-api/src/auth/strategies/tests/cookie-session.strategy.spec.ts` (an offer carries the refreshed token and expiry; `authenticateOptional` neither binds nor offers) and `npm run test:file -- apps/chat-api/src/auth/logout/tests/auth-logout.service.spec.ts` (logout forgets the principal).
- [x] 2.3 Replace `token` with `credentials: GenerationCredentials` in `StreamCompletionRequest` (`apps/chat-api/src/conversations/streaming/stream-completion-request.ts`), and acquire it in `ConversationCompletionsResponder.streamCompletion`.
  - Import `AuthModule` in `apps/chat-api/src/conversations/conversation.module.ts`.
  - Keep `credentials.initialToken` for the upstream relay and the background path in `apps/chat-api/src/conversations/streaming/conversation-streaming.service.ts`.
  - Release the reference when the generation settles, unless a deferred write took it over (slice 3).

  Verification: `npm run test:file -- apps/chat-api/src/conversations/streaming/tests/conversation-streaming.routing.spec.ts` and `npm run test:file -- apps/chat-api/src/conversations/streaming/tests/conversation-streaming.responder.spec.ts` pass with the relay still sending the start token, and the reference is released on settlement.
- [x] 2.4 Switch `ForegroundStartWrite` and `ForegroundMarkerLocation` in `apps/chat-api/src/conversations/streaming/foreground-generation-lock.ts` to `credentials`. `startRereads`, `writeTerminalState`, `releaseMarker` and the Stop-on-marker path await `credentials.current()` before each DIAL Core call.
  Verification: `npm run test:file -- apps/chat-api/src/conversations/streaming/tests/conversation-streaming.foreground-lock.spec.ts`:
  - a re-read after the start token expired uses the offered token and honours a stored Stop;
  - the terminal write uses the freshest token.
- [x] 2.5 Implement the one credential retry of a `401` terminal and release write (design D6), and add `TerminalCredentialsRetried = 'terminal_credentials_retried'` to `ForegroundGenerationOutcome`.
  Verification: `npm run test:file -- apps/chat-api/src/conversations/streaming/tests/conversation-streaming.foreground-lock.spec.ts`:
  - a `401` with a fresher token stores the answer and records the outcome;
  - a `401` without one makes no second attempt;
  - a `503` is never retried.
- [x] 2.6 Extend `apps/chat-api/src/conversations/tests/completion-persistence.integration.spec.ts` with a supertest case. The fixture's `expiring-token` expires mid-stream, and an authenticated request of the same session offers a fresh token before `[DONE]`. Assert the terminal PUT carries the fresh bearer and the stream ends `done`. Keep the existing `401` case (no fresh token), which still reports `status: 401`.
  Verification: `npm run test:file -- apps/chat-api/src/conversations/tests/completion-persistence.integration.spec.ts`.
- [x] 2.7 Docs.
  - Add §5.2.3 "Long-running generations and access-token expiry" to `docs/auth/auth-bff-encrypted-cookie.md`: the registry, what is and is not remembered, the per-instance limit, and logout.
  - Update its §6 module layout tree with `credentials/`.
  - Add one sentence to the transparent-refresh paragraph in `docs/architecture.md`.
  - Run `npm run validate:docs`.
- [x] 2.8 Run `npm run verify:changed` for slice 2.
  Note: lint passes; tests fail only in the pre-existing `app-config`/`org-units` specs (see 1.8) and in the timing-sensitive `skill-archive-upload.interceptor.spec.ts`, which passes on its own.

## 3. A still-rejected terminal write is deferred until the session returns

- [x] 3.1 Create `ForegroundDeferredWrites` (`apps/chat-api/src/conversations/streaming/foreground-deferred-writes.ts`, `@Injectable`, `OnModuleDestroy`), provide it in `apps/chat-api/src/conversations/conversation.module.ts`, and pass it to the lock from `ConversationStreamingService`. The store:
  - keeps at most 100 entries;
  - waits with `credentials.waitForFresh(rejected, marker.expiresAt, signal)`;
  - runs one conditional update with the token;
  - releases the credentials reference;
  - aborts all waiters on destroy.

  Add `TerminalDeferred`, `TerminalDeferredApplied`, `TerminalDeferredSkipped` and `TerminalDeferredDropped` to `ForegroundGenerationOutcome`.
  Verification: `npm run test:file -- apps/chat-api/src/conversations/streaming/tests/foreground-deferred-writes.spec.ts` (new) covers:
  - applied on a fresh offer;
  - skipped when the marker is gone;
  - dropped at `expiresAt`, at capacity, on a second `401`, and on module destroy.
- [x] 3.2 Hand a cookie generation's still-`401` terminal write to the store from `writeTerminalState`, after reporting `conversation_save_failed` with `status: 401` as today. Header sources (`canWait === false`) are not deferred.
  Verification: `npm run test:file -- apps/chat-api/src/conversations/streaming/tests/conversation-streaming.foreground-lock.spec.ts`:
  - the stream and the registry settle immediately;
  - the deferred write then stores the answer on the next offer;
  - a header generation is not deferred.
- [x] 3.3 Integration in `apps/chat-api/src/conversations/tests/completion-persistence.integration.spec.ts`:
  - the client disconnects and the terminal write is `401`;
  - a later authenticated `GET /api/v1/conversations` of the same session stores the answer once;
  - a following completion on the conversation is admitted, not `409`;
  - a client settlement landing first makes the deferred write record `terminal_deferred_skipped`.

  Verification: `npm run test:file -- apps/chat-api/src/conversations/tests/completion-persistence.integration.spec.ts`.
- [x] 3.4 Document deferred writes, their bound, and their loss on restart in `docs/auth/auth-bff-encrypted-cookie.md` §5.2.3, then run `npm run validate:docs`.
- [x] 3.5 Run `npm run verify:changed` for slice 3.
  Note: lint passes; tests fail only in the pre-existing `app-config`/`org-units` specs (see 1.8).

## 4. Attached generations get the same recovery

- [x] 4.1 Add `status?`, `streamErrorMessage?` and `wasStoppedByUser?` to the `error` variant of `GenerationTerminalEvent` (`apps/chat-api/src/conversations/generation/generation-registry.types.ts`). `ConversationGenerationService.persistenceFailed(lease, failure?)` fills them from the `ForegroundPersistenceFailure` returned by `writeTerminalState`; the background path passes nothing.
  Verification: `npm run test:file -- apps/chat-api/src/conversations/tests/attach-generation.integration.spec.ts` (an attach subscriber receives `status: 401` and the markers, and no storage body) and `npm run test:file -- apps/chat-api/src/conversations/generation/tests/conversation-generation.subscribers.spec.ts`.
- [x] 4.2 Move `saveUnsavedAnswer` from `stream-session.ts` into a new kebab-case module in `libs/chat-hooks/src/conversation/useConversationStream/` (for example `unsaved-answer-recovery.ts`). It takes the buffer, the generation id, the transport and the guards; `stream-session.ts` calls it unchanged.
  Verification: `npm run test:file -- libs/chat-hooks/src/conversation/useConversationStream/tests/useConversationStream.unsaved-answers.spec.ts` passes unchanged.
- [x] 4.3 In `libs/chat-hooks/src/conversation/useConversationStream/generation-resume.ts`, extend `GenerationAttachEvent`'s `error` variant with the new fields. On `conversation_save_failed` with `status: 401`, after a snapshot that carried `generationId`, call the recovery helper with the resumed buffer and that id instead of writing the warning. Every other case keeps today's warning.
  Verification: `npm run test:file -- libs/chat-hooks/src/conversation/useConversationStream/tests/generation-resume.spec.ts`:
  - a 401 attach error makes one read and one save with `settlesGenerationId`, and shows no warning on success;
  - a failed save shows the warning;
  - another status, no status, or no snapshot id shows the warning without saving;
  - a superseded resume changes nothing.
- [x] 4.4 Architecture guard and docs.
  - Confirm `libs/chat-hooks` still has no host-owned details (as in 1.7).
  - Update the recovery paragraph of `libs/chat-hooks/README.md` that today says an attached generation shows the warning immediately.
  - Run `npm run validate:docs`.
- [x] 4.5 Run `npm run verify:changed` for slice 4.

## 5. Completions start with access-token headroom

- [x] 5.1 Add the `@RequireAccessTokenHeadroom()` decorator in `apps/chat-api/src/auth/session/`.
  - Read it in `SessionGuard` (`apps/chat-api/src/auth/session/session.guard.ts`).
  - Add an optional `options` parameter to `AuthStrategy.authenticate` (`apps/chat-api/src/auth/strategies/auth-strategy.interface.ts`).
  - Implement the half-lifetime condition, and the tolerant failure while more than 60 s remain, in `CookieSessionStrategy`.

  Verification:
  - `npm run test:file -- apps/chat-api/src/auth/session/tests/session.guard.spec.ts`: options are passed only for decorated handlers.
  - `npm run test:file -- apps/chat-api/src/auth/strategies/tests/cookie-session.strategy.spec.ts`:
    - 120 of 300 s left refreshes with headroom and not without it;
    - more than half left does not refresh;
    - a failing headroom refresh with more than 60 s left still authenticates;
    - `at_exp <= iat` falls back to the 60 s rule.
- [x] 5.2 Apply the decorator to `ConversationGenerationController.streamCompletion` (`apps/chat-api/src/conversations/conversation-generation.controller.ts`).
  Verification: `npm run test:file -- apps/chat-api/src/conversations/tests/completions.integration.spec.ts` (a half-spent cookie session gets `Set-Cookie` and `X-CSRF-Token` on the completion response before the SSE body) and `npm run test:file -- apps/chat-api/src/auth/tests/auth.controller.session.spec.ts` (`/auth/me` keeps the 60 s rule).
- [x] 5.3 Describe the headroom rule in `docs/auth/auth-bff-encrypted-cookie.md` §3.5 and §5.2.3, then run `npm run validate:docs`.
- [x] 5.4 Run `npm run verify:changed` for slice 5.
  Note: lint and typecheck pass for the change; tests fail only in the pre-existing `app-config`/`org-units` specs (see 1.8).

## 6. Opt-in in-stream renewal for IdPs with reusable refresh tokens

- [x] 6.1 Declare optional `AUTH_<PROVIDER>_REUSABLE_REFRESH_TOKEN` for the nine providers in `apps/chat-api/src/config/env/auth-providers.env.ts`. Parsing is strict: `true` or `false`, case-insensitive; any other value fails boot naming the variable. Add the variables to the snapshot in `apps/chat-api/src/config/tests/environment-composition.spec.ts`.
  - Add `reusableRefreshToken: boolean` to `ProviderConfig` (`apps/chat-api/src/auth/providers/provider.types.ts`).
  - Fill it in `apps/chat-api/src/auth/providers/provider-builders.ts`; the variable alone does not register a provider.

  Verification: `npm run test:file -- apps/chat-api/src/config/tests/environment-composition.spec.ts` and `npm run test:file -- apps/chat-api/src/auth/providers/provider-registry.service.spec.ts`:
  - true, false and default;
  - `yes` fails boot;
  - the variable alone registers nothing;
  - the provider listing response is unchanged.
- [x] 6.2 Keep the full payload in `bind` only for opted-in providers. Implement renewal in `GenerationCredentialsService.current()`/`fresherThan()` through `RefreshService.refresh`: only when every known token expires within 60 s and `now < session_exp`; keep the original `session_exp`; never set a cookie.
  Verification: `npm run test:file -- apps/chat-api/src/auth/credentials/tests/generation-credentials.service.spec.ts`:
  - an opted-in source renews once for concurrent callers;
  - a non-opted-in source never calls `RefreshService`;
  - an expired session does not renew;
  - a failed renewal falls back to known tokens;
  - no response is touched.

  Also run `npm run test:file -- apps/chat-api/src/auth/refresh/refresh.service.spec.ts`, unchanged.
- [x] 6.3 Integration in `apps/chat-api/src/conversations/tests/completion-persistence.integration.spec.ts`, with the provider fixture opted in and no other session request: the terminal write uses the renewed token, and the completion response's headers carry no second `Set-Cookie`.
  Verification: `npm run test:file -- apps/chat-api/src/conversations/tests/completion-persistence.integration.spec.ts`.
- [x] 6.4 Docs and env.
  - Add the variable, the IdP behaviour it asserts, and which IdPs qualify by default (Keycloak without "Revoke Refresh Token", Entra ID, Google) to `apps/chat-api/README.md`, `apps/chat-api/.env.template` (next to each provider block) and `docs/auth/auth-bff-encrypted-cookie.md` §5.2.3.
  - In the same section, state that deployments relying on long-running agents without the opt-in should run sticky sessions or an access-token lifetime above `MAX_GENERATION_DURATION_MS`.
  - Run `npm run validate:docs`.
- [x] 6.5 Run `npm run verify:changed` for slice 6.
  Note: lint and typecheck pass for the change; tests fail only in the pre-existing `app-config`/`org-units` specs (see 1.8).

## 7. Integration check

- [x] 7.1 Run `npm run validate:specs` and `openspec validate keep-generation-token-fresh --strict`. Confirm every repo path the delta specs cite exists.
- [ ] 7.2 Run `npm run verify:full` once and confirm it passes.
  Status (2026-12-09): not green, for reasons outside this change.
  - Typecheck fails only in `apps/chat-api/src/org-units/tests/org-unit-rights.util.spec.ts`, from c6801af80 on `origin/development`.
  - ESLint passes for every project. `format:check` fails only on 21 local, git-untracked files.
  - Tests fail only in `apps/chat-api/src/app-config/**`, `org-units`, `libs/conversation-input` `AddAttachmentButton.prompts.spec.tsx` and `libs/navigation-panel` `UserMenuActions.spec.tsx`. Neither lib imports a changed project.
  - Re-run once `development` is green.

## 8. Review follow-up

- [x] 8.1 `saveUnsavedAnswer` (`libs/chat-hooks/src/conversation/useConversationStream/unsaved-answer-recovery.ts`) treats a stored conversation that already ends in an assistant message with the received answer's content as saved, without a save, so a deferred terminal write that lands before the recovery read no longer shows the persistence warning.
  Verification: `npm run test:file -- libs/chat-hooks/src/conversation/useConversationStream/tests/useConversationStream.unsaved-answers.spec.ts libs/chat-hooks/src/conversation/useConversationStream/tests/generation-resume.spec.ts`.
- [x] 8.2 In-stream renewal stops for a principal once `RefreshService` absorbs the refresh token (`refreshed: false`), rejects it (`RefreshTokenRejectedException`, new subclass of `UnauthorizedException`), or finds the session invalid; only identity-provider failures keep the 30 s retry.
  Verification: `npm run test:file -- apps/chat-api/src/auth/credentials/tests/generation-credentials.service.spec.ts apps/chat-api/src/auth/refresh/refresh.service.spec.ts`.
- [x] 8.3 `GenerationCredentialsService` takes `RefreshService` and `ProviderRegistryService` as required dependencies. Hand-built test modules use `generationCredentialsTestProvider` / `createGenerationCredentialsService` from `apps/chat-api/src/auth/credentials/tests/generation-credentials.fixtures.ts`.
  Verification: the affected chat-api specs and `npm exec nx run @epam/chat-api:lint`.

## Workflow follow-up

- Run the five-axis review (`code-review-and-quality`, or `linus-code-review` locally) before merge.
- Reference #10244 in the PR. Open a separate issue for graceful draining of generations on SIGTERM.
- Archive the change with `/opsx:archive` after merge, and verify the synced specs with `npm run validate:specs`.
