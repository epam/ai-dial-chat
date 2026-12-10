# Design: keep a long-running generation's credentials fresh

## Context

See `proposal.md` "Why" for the failure and [#10244](https://github.com/epam/ai-dial-chat/issues/10244) for the incident timeline. Constraints that shape the approach:

- **Stateless BFF, no shared store.**
  - The session lives only in the encrypted cookie (`docs/auth/auth-bff-encrypted-cookie.md` §3, §8).
  - A refresh is visible to the browser only through `Set-Cookie` on the response that triggered it.
  - `RefreshService` dedupes refreshes per instance by `sid`. Cross-instance races are absorbed by the `at_exp` check (§5.2.1).
- **The SSE response is committed.**
  - After `onReadyToStream` (`ConversationStreamingService.relayAndFinalize`), the completion response can no longer set a cookie.
  - The generation keeps running after the browser disconnects (`backend-owned-generation-persistence` "A closed downstream response does not alter generation persistence or outcome").
- **One token string per generation today.**
  - `StreamCompletionRequest.token` flows into `ForegroundStartWrite`, `ForegroundMarkerLocation` (re-reads, terminal and release writes) and the upstream relay.
  - DIAL Core checks the upstream completion's token once, when the request opens. Only the storage calls after that need a live token.
- **Principal key.** A cookie generation is owned by `c:<sid>` (`apps/chat-api/src/auth/session/principal-key.ts`), and every tab of a browser session shares it.
- **The live marker blocks client saves.**
  - After a rejected terminal write the stored placeholder keeps a live `foregroundGeneration` until `expiresAt` (`buildForegroundMarker`: start + `MAX_GENERATION_DURATION_MS` + `GENERATION_FINALIZE_TIMEOUT_MS` + grace).
  - `mergeForegroundMessages` (`apps/chat-api/src/conversations/generation/background-message.ts`) gives a live marked message's server-owned fields precedence over a client body.
- **`ForegroundGenerationLock` is not a Nest provider.** `ConversationStreamingService` builds it with its own logger and bounds. A per-instance store of deferred writes therefore needs its own provider.

## Goals / Non-Goals

**Goals:**

- No storage call of a foreground generation fails only because the start token expired, whenever any valid token of the same session has reached the instance, or the operator opted in to in-stream renewal.
- After a terminal write is still rejected, exactly one of three paths stores the answer and releases the marker: the client recovery save (tab open), the deferred write (session returns to the instance), or marker expiry (nothing stored, as today).
- The refresh token never leaves the auth module's services, and no new code path sets or clears the session cookie.

**Non-Goals:**

- Changing the upstream completion request's credential mid-stream. DIAL Core does not re-check it.
- Persisting deferred writes across restarts, or coordinating them across instances.
- Any change to `RefreshService`'s exchange logic, absorbed-race handling, CSRF stability, or the `bff-session-expiration` deadlines.

## Decisions

### D1. A per-instance, interest-scoped credential registry in the auth module

`GenerationCredentialsService` (new, `apps/chat-api/src/auth/credentials/generation-credentials.service.ts`, exported by `AuthModule`; `ConversationModule` imports `AuthModule`, as `PublishModule` already does):

- `Map<principalKey, Entry>`. An entry holds the freshest `{ at, atExp }`, the renewal state (D5), a reference count, and a set of waiters (D7).
- `offer(principalKey, at, atExp)` is called by `CookieSessionStrategy` after every accepted authentication, including the refreshed payload. It is synchronous: it replaces the token when `atExp` is later and wakes waiters. It does nothing for a principal without an entry.
- `acquire(req)` is called by `ConversationCompletionsResponder.streamCompletion` and returns `GenerationCredentials`. It takes a reference. The holder calls `release()` when its generation settles and no deferred write remains; the last release deletes the entry and the tokens it holds.
- `forget(principalKey)` is called by `AuthLogoutService`.

*Alternatives.*

| Option | Why rejected |
| --- | --- |
| Remember every session's latest token | Keeps a bearer token per active user in memory for no benefit |
| Shared Redis store | See `proposal.md` |
| Push the token into the lease from the guard | Couples the auth module to the generation registry |

### D2. The refresh token stays inside the auth module: request binding through a `WeakMap`

`CookieSessionStrategy` already holds the decrypted `SessionPayload`; `SessionUser` deliberately has no refresh token. The strategy calls `credentials.bind(req, payload)`, and the service stores a minimal record in a `WeakMap<Request, BoundSession>`:

- always: principal key, `at`, `at_exp` and `session_exp`;
- only when the provider opts in (D5): the full payload.

`acquire(req)` reads that record, so `SessionUser` and the conversation code never see `rt`, and the record dies with the request. A request without a binding is a header-token request, and `acquire` returns a static source (D3).

*Alternatives.*

| Option | Why rejected |
| --- | --- |
| Add `atExp`/`rt` to `SessionUser` or `req` | Widens every handler's view of the secret |
| Re-decrypt the cookie in the responder | Misses a refresh made in the same request, whose cookie is only in `Set-Cookie` |

### D3. Generation code depends on a narrow `GenerationCredentials` source

The contract (`apps/chat-api/src/auth/credentials/generation-credentials.types.ts`):

```ts
interface GenerationCredentials {
  /** The start token, used for the upstream completion request only. */
  readonly initialToken: string;
  /** The freshest unexpired token; renews in-stream first when opted in and every known token expires within 60 s. */
  current(): Promise<string>;
  /** A token expiring later than `rejected` (a known one, or an opt-in renewal), or `undefined`. */
  fresherThan(rejected: string): Promise<string | undefined>;
  /** Resolves with the first offered token expiring later than `rejected`; `undefined` at `deadline`, on abort, or for a header principal. */
  waitForFresh(rejected: string, deadline: number, signal: AbortSignal): Promise<string | undefined>;
  /** Whether `waitForFresh` can ever resolve with a token. */
  readonly canWait: boolean;
  /** Drops this holder's reference; idempotent. */
  release(): void;
}
```

- `StreamCompletionRequest.token` becomes `credentials: GenerationCredentials`.
- `ForegroundStartWrite.token` and `ForegroundMarkerLocation.token` are replaced the same way. Each call site awaits `credentials.current()` right before its DIAL Core call.
- The relay (`openRelay`, the background path) keeps `credentials.initialToken`.
- The header-token source is static: `current()` always returns the start token, `fresherThan` resolves `undefined`, and `canWait` is `false`.

*Alternative rejected:* a mutable `token` field on the lease. It hides renewal and expiry logic in the streaming code, and the auth module could not keep `rt` private.

### D4. Headroom refresh through a route decorator read by `SessionGuard`

- A new `@RequireAccessTokenHeadroom()` metadata decorator (`apps/chat-api/src/auth/session/`) is applied to `ConversationGenerationController.streamCompletion` only.
- `SessionGuard` reads it with the `Reflector` it already has and calls `strategy.authenticate(req, res, { requireHeadroom: true })`. `AuthStrategy.authenticate` gains an optional `options` parameter, which the header strategy ignores.
- In `CookieSessionStrategy` the refresh condition becomes `accessTokenNearExpiry || sessionNearExpiry || (requireHeadroom && at_exp - now < (at_exp - iat) / 2)`, guarded by `at_exp > iat`.
- A refresh triggered only by headroom does not reject the request when it fails, as long as more than 60 s of the token remain. The exchange outcome is still recorded by `RefreshService`.

*Alternatives.*

| Option | Why rejected |
| --- | --- |
| Refresh on every completion | One IdP round trip per message |
| A fixed `N`-minute env knob | Another setting; half the lifetime adapts to 5-minute and 60-minute IdPs alike |

### D5. Opt-in in-stream renewal reuses `RefreshService`, never the cookie

Configuration:

- `ProviderConfig` gains `reusableRefreshToken: boolean`, parsed strictly by `provider-builders.ts` from `AUTH_<PROVIDER>_REUSABLE_REFRESH_TOKEN`.
- The variable is declared optional, with the strict validation, in `apps/chat-api/src/config/env/auth-providers.env.ts` and in the environment composition snapshot.
- When it is set, `bind` keeps the payload.

Renewal is triggered by `current()`/`fresherThan()` when every known token expires within 60 s and `now < session_exp`. It calls `RefreshService.refresh(payload)`, which shares the per-`sid` mutex with browser requests on the instance, so a concurrent browser refresh is joined rather than raced. On success:

- the entry stores the new `{ at, atExp }`;
- the in-memory payload keeps the new `rt` with the original `session_exp` (`doRefresh` renews `session_exp`; this path discards that);
- nothing is encrypted or set on a response.

On failure the known tokens are used, and no cookie is cleared, because none is involved:

- an identity-provider failure holds off the next renewal for 30 s;
- a rejected refresh token (`invalid_grant`, now thrown by `RefreshService` as `RefreshTokenRejectedException`, a subclass of `UnauthorizedException` so its other callers are unchanged), a race `RefreshService` absorbs (`refreshed: false`), or an invalid session drops the entry's renewal state, refresh token included. That token cannot succeed again, so retrying it would only repeat a failed IdP round trip on every re-read. A later generation of the session re-arms renewal from its own request's session.

*Alternative rejected:* renew only after a `401`. Re-reads would stay blind for up to one interval, and the terminal write would pay a failed round trip first.

### D6. A `401` terminal attempt is retried once inside the same operation

`ForegroundGenerationLock.writeTerminalState` (and the release write, for symmetry) wraps `updateForegroundMessage`:

1. On `UnauthorizedException` it calls `credentials.fresherThan(rejected)`.
2. With a token, it runs the conditional update once more and records `terminal_credentials_retried`.

A `401` stored nothing, so a rerun cannot duplicate a committed write, and the marker precondition still holds. A second `401` falls through to D7.

### D7. Deferred terminal writes live in a separate per-instance provider

`ForegroundDeferredWrites` (new, `apps/chat-api/src/conversations/streaming/foreground-deferred-writes.ts`, `@Injectable`, `OnModuleDestroy`) is injected into `ConversationStreamingService` and passed to the lock.

- **When it is created.** The terminal write is still `401` and `credentials.canWait` holds. `writeTerminalState` then:
  - reports the failure exactly as today (`conversation_save_failed`, `status: 401`, markers), and the registry entry settles and releases its key;
  - hands the store `{ location, mutate fields, annotations, status, credentials, expiresAt }`. `expiresAt` comes from the marker that the start state stored.
- **What it does.** The store records `terminal_deferred`, then awaits `credentials.waitForFresh(rejected, expiresAt, signal)`.
  - With a token, it runs the same conditional update once and records `terminal_deferred_applied`, or `terminal_deferred_skipped` when the update is `Skipped`.
  - On timeout, abort, a second rejection, or when the store already holds 100 entries, it records `terminal_deferred_dropped`.
  - In every case it releases its credentials reference.
- **When the write runs.** `offer` only wakes the waiter, and the write runs on the event loop, never awaited by the request that offered the token.
- **Shutdown.** `onModuleDestroy` aborts every waiter.

*Alternative rejected:* keep the registry entry unsettled until the deferred write. It would hold the originating stream (and `completions/attach`) open for up to the marker lifetime. It would also delay the client recovery that solves the open-tab case at once.

### D8. A settlement field on the existing client save, applied in the merge

- `SaveConversationBodyDto` gains `settlesGenerationId?: string` (`@IsOptional() @IsUUID('4')`, `@ApiPropertyOptional`).
- `ConversationController.saveConversation` passes it through `ConversationService.saveClientConversation` to `BackgroundGenerationService.saveClientConversation`, then to `mergeClientMessages(messages, stored, { settlesGenerationId })`, and on to `mergeForegroundMessages`.
- When the live marker's id equals it, the body's copy keeps its own server-owned fields and the marker is dropped: the same shape the terminal write stores. A body without a copy, or a non-assistant copy at that index, falls back to today's handling.
- Before merging, the service asks the registry `isForegroundGenerationRunning(resourcePath, generationId)`, a new lookup modelled on `abortByGeneration`. It is true while the entry is `Active` or `CancelRequested`, and the field is ignored in that case.
- A successful settlement records `client_settled`.

*Alternatives.*

| Option | Why rejected |
| --- | --- |
| A new `POST …/completions/settle` endpoint | Duplicates the save path's fencing, conflict handling and naming |
| An HMAC settlement proof | See `proposal.md` |

### D9. The attach persistence error carries the stream's status and markers

- `GenerationTerminalEvent`'s `error` variant (`generation-registry.types.ts`) gains `status?`, `streamErrorMessage?` and `wasStoppedByUser?`.
- `ConversationGenerationService.persistenceFailed(lease, failure?)` fills them from the `ForegroundPersistenceFailure` that `writeTerminalState` already returns.
- The attach responder serializes the event unchanged, so the new fields reach the wire.
- The background path's `persistenceFailed` call keeps passing nothing.

### D10. One recovery helper shared by the stream and the attach paths

- `saveUnsavedAnswer` moves from `stream-session.ts` to a module of its own in `libs/chat-hooks/src/conversation/useConversationStream/` (kebab-case, for example `unsaved-answer-recovery.ts`).
- It takes the buffer, the generation id and the guards it needs. Both `stream-session.ts` and `generation-resume.ts` (`finish` on a `401` attach error) call it.
- `GenerationAttachEvent`'s `error` variant gains the D9 fields. `rememberAttachGenerationId` already provides the id.
- `ConversationStreamTransport.saveConversation(path, conversation, options?: { settlesGenerationId?: string })`. `apps/chat/src/server-api/conversations.api.ts` `saveConversation` gains an optional `settlesGenerationId` argument placed in `saveConversationBodyDto`, and `apps/chat/src/utils/conversation-stream-transport.ts` forwards it.
- **Lib boundary.** The lib only passes an opaque id through a host callback. It still constructs no path, imports no generated client, and reads no credential.

## Risks / Trade-offs

- **[Multi-replica without sticky sessions]** The generating instance may never see a fresh token. → Client recovery (D8, D10) covers the open tab. The opt-in (D5) covers IdPs that allow it. `docs/auth/auth-bff-encrypted-cookie.md` recommends sticky sessions, or an access-token lifetime above `MAX_GENERATION_DURATION_MS`, for long-running agents.
- **[Opt-in set for an IdP that revokes used refresh tokens]** Its first in-stream renewal makes the browser's refresh token invalid, and the user is signed out on the next refresh. With reuse detection the token family is revoked. → Default off, strict parsing, and the env doc and README state the IdP behaviour required for each provider.
- **[Memory held by deferred writes]** An assembled answer can be large, held up to the marker lifetime. → Cap of 100 per instance (oldest kept, new dropped with `terminal_deferred_dropped`), and expiry at `expiresAt`.
- **[A misbehaving writer settles a running generation on another instance]** That generation's terminal write is then `Skipped` and the body's answer wins. → Accepted: such a writer can already overwrite the conversation. The serving-instance check removes the honest race on one instance.
- **[Headroom refresh adds latency]** One IdP round trip before the first chunk, at most once per half token lifetime per session. → Accepted. It is measured by the existing refresh-duration histogram.
- **[More refresh exchanges, more cross-instance races]** → Already absorbed by `RefreshService` (§5.2.1). The CSRF token stays stable.
- **[A new login creates a new `sid`]** The old generation never sees the new session's tokens. → Accepted. Client recovery still applies, because the PUT is authorized by the new session.
- **[Offer cost on every authenticated request]** A `Map` lookup and a `WeakMap` set. → Negligible next to cookie decryption.

## Migration Plan

1. **Deploy.** Backend and frontend ship in one release. A new frontend sending `settlesGenerationId` to an old backend would get `400` from `forbidNonWhitelisted`, and the recovery would show the warning, today's behaviour.
2. **Configure.** No configuration is required. Operators may set `AUTH_<PROVIDER>_REUSABLE_REFRESH_TOKEN=true` for Keycloak without "Revoke Refresh Token", Entra ID, or Google.
3. **Rollback.** Revert the change. Stored data is unchanged in shape. In-memory deferred writes are lost on the rollout, like any instance restart.

## Open Questions

- Whether `generation.foreground.outcomes` should get a panel on the BFF dashboards for the new values. It can be added later without changing the specs.
