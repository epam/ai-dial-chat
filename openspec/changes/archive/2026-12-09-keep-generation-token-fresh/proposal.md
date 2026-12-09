# Proposal: keep a long-running generation's credentials fresh

## Why

A foreground generation uses the access token captured when `POST /api/v1/conversations/completions` was authenticated, for its whole lifetime: `ConversationCompletionsResponder` copies `user.at` into `StreamCompletionRequest.token` (`apps/chat-api/src/conversations/streaming/conversation-completions.responder.ts:117`), and the marker re-reads and the terminal write reuse that string (`apps/chat-api/src/conversations/streaming/foreground-generation-lock.ts:255`, `:336`). The cookie strategy refreshes only an incoming request whose token is within 60 s of expiry (`apps/chat-api/src/auth/strategies/cookie-session.strategy.ts:92`), and it cannot rotate the cookie of a stream whose SSE headers are already sent. So any generation that outlives its access token:

- stops seeing a Stop stored from another instance, because every re-read fails with `401` and is ignored;
- fails its terminal write with `401`, so the answer is not stored ([#10244](https://github.com/epam/ai-dial-chat/issues/10244): an 11-minute agent run, Keycloak, one replica, while the tab's own `me`/`usage`/`watch` requests kept succeeding).

The browser-side recovery added for this in [#9324](https://github.com/epam/ai-dial-chat/issues/9324) (`libs/chat-hooks/src/conversation/useConversationStream/stream-session.ts:389`) no longer works for foreground generations. After the `401`, the stored placeholder still carries a live `foregroundGeneration` marker (it expires about `MAX_GENERATION_DURATION_MS` after the start, 30 min by default). Since the foreground lock ([#9731](https://github.com/epam/ai-dial-chat/issues/9731), released in 1.4.0), a client save keeps the server-owned fields of a live marked message (`mergeForegroundMessages` in `apps/chat-api/src/conversations/generation/background-message.ts:403`). The recovery save therefore stores the empty placeholder again, and the conversation stays blocked for new messages (`409`) until the marker expires. The recovery also never runs for a generation joined through attach (`libs/chat-hooks/src/conversation/useConversationStream/generation-resume.ts:689`) or when the tab is gone.

## What Changes

**Problem.** A generation has no way to get a newer credential, and after its terminal write is rejected nothing can store the answer or release the marker.

**Solution** — four parts, in the order a generation uses them:

1. **Latest-credential registry (backend, new).** Every successful cookie authentication offers its access token and expiry to a per-instance, in-memory `GenerationCredentialsService`, keyed by the same principal key that owns generations (`c:<sid>`, `apps/chat-api/src/auth/session/principal-key.ts`). It keeps a value only while a generation or a deferred write of that principal needs one. A generation gets a `GenerationCredentials` source instead of a token string. Its re-reads and its terminal write always use the freshest unexpired token known for the session. Logout drops the entry.
2. **Headroom refresh on completions (backend).** `POST /api/v1/conversations/completions` refreshes the cookie session when more than half of the access token's lifetime has passed, not only within 60 s of expiry. The generation then starts with nearly a full token lifetime, and the new cookie is set before the SSE headers.
3. **Opt-in in-stream renewal (backend, per provider).** For a provider whose operator sets the new optional `AUTH_<PROVIDER>_REUSABLE_REFRESH_TOKEN=true`, a generation whose known tokens all expire within 60 s renews its access token from the session's refresh token through `RefreshService`, without touching the browser cookie. It is off by default, because an IdP that revokes a used refresh token would sign the browser out.
4. **No lost answer after a rejected write (backend + chat-hooks + app).**
   - A terminal write rejected with `401` is retried once inside the same operation with a fresher credential, when one is known.
   - If it is still rejected, the stream reports `conversation_save_failed` with `status: 401` as today. The backend also keeps a bounded **deferred terminal write** that runs once with the next fresh token the session presents to this instance (for example when the user reopens the chat), until the marker expires.
   - `PUT /api/v1/conversations` accepts an optional `settlesGenerationId`. A client recovery save that carries the id of the live marker stores the body's answer and removes that marker, instead of being overwritten by the placeholder.
   - The attach `error` event for a persistence failure carries the same `status` and terminal markers as the completion stream. `useConversationStream` makes the one recovery save for a generation joined through attach too.
5. **Docs.** Update `docs/auth/auth-bff-encrypted-cookie.md` and `docs/architecture.md` (auth mechanism summary). Add the new variable to `apps/chat-api/README.md` and `apps/chat-api/.env.template`. Document that deployments running long agents without the opt-in should keep the access-token lifetime above `MAX_GENERATION_DURATION_MS` or use sticky sessions.

No breaking change. The `PUT /api/v1/conversations` body gains one optional field, the attach `error` event gains optional fields, and `ConversationStreamTransport.saveConversation` gains an optional third parameter.

**Alternatives considered** (details in `design.md`):

| Option | Verdict |
| --- | --- |
| Conservative baseline: only document "token lifetime ≥ max generation duration" | Rejected as the fix; kept as guidance. Many IdPs default to 5 min and operators do not control it everywhere. |
| Always refresh with the refresh token inside the stream | Rejected as a default. The new refresh token cannot reach the cookie, so an IdP with rotation and reuse detection (Okta, Auth0, Cognito, Keycloak "Revoke Refresh Token") signs the user out or revokes the whole token family. Kept as the per-provider opt-in. |
| Shared session store (Redis) for the latest token across replicas | Rejected. The BFF is stateless by decision (`docs/auth/auth-bff-encrypted-cookie.md` §8 "Trade-offs vs. Other Options", "No Redis"), and adding infrastructure is out of proportion. The per-instance registry plus the client and deferred recovery covers single-replica and sticky deployments. |
| Hand the rotated session to the browser over SSE | Rejected. It exposes a bearer-equivalent cookie value to page script, which breaks the HttpOnly guarantee. |
| Signed (HMAC) settlement proof instead of a plain `settlesGenerationId` | Rejected for now. Any writer of the conversation can already overwrite it, so the lock protects against honest-client races, not hostile writers. The field is also ignored while the generation still runs on the serving instance. |

**Non-goals**

- Graceful draining of running generations on SIGTERM. That is a separate issue; deferred writes are dropped on shutdown, as today's in-memory state is.
- Header-token (`Authorization: Bearer`) callers. They keep the token they started with; the caller owns its lifetime.
- Background (DIAL Core Responses) generations. They already finalize with the token of the request being served.
- Cross-replica credential sharing.

**Acceptance criteria**

- Keycloak (or the integration fixture) with a 2-minute access token, one replica, tab open: a 10-minute generation stores its final answer through the backend terminal write. A Stop stored from another instance is honoured after the start token expired.
- With the opt-in set and no other request from the tab, the same generation stores its answer, and the browser session stays signed in afterwards.
- Without the opt-in, with the tab closed: reopening the conversation on the same instance before the marker expires stores the answer once, and the conversation accepts a new message.
- Tab open, every server-side credential rejected: the client recovery save stores the answer, removes the marker, and no persistence warning is shown. This also holds for a generation joined through attach.
- A recovery save with a `settlesGenerationId` for a generation still running on the serving instance does not change the running generation's marker.
- `npm run verify:changed`, `npm run openapi:check`, `npm run validate:docs` and `npm run validate:specs` pass.

**Rollback.** Revert the change; no data migration. Stored conversations are unchanged in shape. A client that sends `settlesGenerationId` to an older backend is rejected by `forbidNonWhitelisted`, so the frontend and backend roll back together (same release, same repository).

**Scope flags.**
- The change touches the global `SessionGuard`/`AuthStrategy` contract (route option for headroom refresh), `AuthModule` exports, and the shared lib `libs/chat-hooks` (`ConversationStreamTransport`, stream and resume logic).
- The lib still knows no endpoint, credential or storage detail. The app adapter `apps/chat/src/utils/conversation-stream-transport.ts` maps the optional `settlesGenerationId` parameter onto the generated client's `saveConversation` body.

**i18n.** No new user-visible strings.

## Capabilities

### New Capabilities

- `generation-credential-freshness`: how a long-running generation obtains a valid DIAL Core credential for its whole run. It covers the per-instance latest-credential registry fed by cookie authentication, the generation credential source, headroom refresh on the completions route, and opt-in in-stream renewal.

### Modified Capabilities

- `foreground-generation-lock`: re-reads and the terminal write use the generation's credential source; a `401` terminal write is retried once with a fresher credential and otherwise deferred; a client save that settles a generation's live marker stores the body's answer; new lock outcome values.
- `backend-owned-generation-persistence`: the single terminal write operation may include one credential retry and one deferred attempt; the client recovery save may settle the live marker.
- `generation-live-replay`: the attach persistence-error event carries `status` and terminal markers.
- `chat-hooks-conversation-stream`: the one client recovery save also applies to generations joined through attach, and it passes the generation id it settles.
- `auth-provider-env-config`: the optional per-provider `AUTH_<PROVIDER>_REUSABLE_REFRESH_TOKEN` variable.

## Impact

- **Backend.**
  - `apps/chat-api/src/auth/`: new `credentials/` folder; changes to `strategies/cookie-session.strategy.ts`, `strategies/auth-strategy.interface.ts`, `session/session.guard.ts`, `logout/auth-logout.service.ts`, `auth.module.ts`, `providers/provider.types.ts` and `providers/provider-builders.ts`.
  - `apps/chat-api/src/config/env/auth-providers.env.ts`.
  - `apps/chat-api/src/conversations/`: `conversation-generation.controller.ts`, `streaming/conversation-completions.responder.ts`, `streaming/stream-completion-request.ts`, `streaming/conversation-streaming.service.ts`, `streaming/foreground-generation-lock.ts`, `generation/background-message.ts`, `generation/conversation-generation.service.ts`, `generation/generation-registry.types.ts`, `generation/generation-metrics.ts`, `dto/save-conversation.dto.ts`, `conversation.controller.ts`, `conversation.module.ts`.
- **API.** `PUT /api/v1/conversations` body: optional `settlesGenerationId` (OpenAPI and generated client regenerated). `POST /api/v1/conversations/completions/attach` `error` event: optional `status`, `streamErrorMessage`, `wasStoppedByUser`.
- **Libs.** `libs/chat-hooks/src/conversation/useConversationStream/` (`conversation-stream.types.ts`, `stream-session.ts`, `generation-resume.ts`) and its README.
- **App.** `apps/chat/src/utils/conversation-stream-transport.ts`, `apps/chat/src/server-api/conversations.api.ts`.
- **Docs.** `docs/auth/auth-bff-encrypted-cookie.md`, `docs/architecture.md`, `apps/chat-api/README.md`, `apps/chat-api/.env.template`.
- **Dependencies.** None added.
