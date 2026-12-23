## Why

A completion or stop request sent with a stale CSRF token (the session was recreated by a re-login or a login in another tab) is answered `403 CSRF_INVALID`. The generated-client calls already refresh the token and replay once through `createUnauthorizedMiddleware`, but `createChatStreamApi` reported that `403` as a plain transport failure, so the user saw "Couldn't finish this response" until a reload (Issue #10160).

## What Changes

- `createChatStreamApi` takes an optional `csrfRecovery: ChatStreamCsrfRecovery` (`refreshCsrfToken`, `isInvalidCsrfErrorBody`, `notifyUnauthorized`, `createUnauthorizedError`). With it, an invalid-CSRF `403` refreshes the token (reusing one a concurrent request already rotated) and replays the completion or stop request exactly once.
- **Behavior change with `csrfRecovery` supplied:** a `401` on the first attempt, an `'unauthorized'` refresh, or a replay that is still rejected (invalid-CSRF `403` or `401`) calls `notifyUnauthorized(url)` and reports the error from `createUnauthorizedError(url)`; a stop request rejects with that error instead of a `StopCompletionError`. Without `csrfRecovery` a `401` and a `403` stay generic failures, as before.
- An abort during recovery reports nothing.
- `apps/chat` passes `csrfRecovery: chatStreamCsrfRecovery` for ordinary and project conversations.
- The middleware and the completion transport share `replayWithFreshCsrfToken` and `readResponseBody` (`libs/chat-hooks/src/api-transport/csrf-replay.ts`).

## Capabilities

### Modified Capabilities

- `chat-hooks-api-transport`: the chat-stream completion transport requirement gains `csrfRecovery`, the refresh-and-replay, the unauthorized exceptions and the silent abort.
- `project-conversations-ui`: the project data source composes `createChatStreamApi` with `csrfRecovery: chatStreamCsrfRecovery`.

## Impact

`libs/chat-hooks` gains the optional `csrfRecovery` dependency and the public `ChatStreamCsrfRecovery` / `CsrfRecoveryCallbacks` types; hosts that do not pass it keep the old behavior. File upload and the client channel subscription still have no recovery (named in `docs/architecture.md`). No new strings, UI, RTL or accessibility changes.
