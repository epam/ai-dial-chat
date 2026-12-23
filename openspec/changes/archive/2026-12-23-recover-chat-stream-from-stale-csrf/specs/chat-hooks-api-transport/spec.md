# Spec Delta

## MODIFIED Requirements

### Requirement: Chat-stream completion transport is a factory over an injected fetch and host capabilities

`@epam/ai-dial-chat-hooks` SHALL export `createChatStreamApi(deps: CreateChatStreamApiDeps)` (`libs/chat-hooks/src/conversation/create-chat-stream-api.ts`; `deps: { getCsrfToken: () => string | null; setCsrfToken: (token: string | null) => void; completionsBasePath: string; getTimezone?: () => string | undefined; getLanguage?: () => string | undefined; csrfRecovery?: ChatStreamCsrfRecovery; fetchImpl?: typeof fetch; idleTimeoutMs?: number }`), returning `ChatStreamApi { streamCompletion, stopCompletion }`, which `apps/chat/src/server-api/chat-stream.api.ts` composes with `completionsBasePath: ApiEndpoints.CONVERSATIONS`, `getTimezone: getBrowserTimezone`, `getLanguage` resolving the app's current UI language, and `csrfRecovery: chatStreamCsrfRecovery`; `apps/chat/src/hooks/projects/project-conversation-data-source.ts` passes the same `chatStreamCsrfRecovery` for project conversations. Behavior: streamed completion parsing across partial chunks, comments/blank lines, `[DONE]`, malformed events (skipped), backend error chunks (a `conversation_save_failed` chunk's optional numeric `error.status` is exposed as `GenerationPersistenceError.status`, and is `undefined` when absent or not a number), aborts, missing bodies, non-2xx responses (including 401, reported generically with no distinct unauthorized handling, except when `deps.csrfRecovery` is supplied, see the CSRF scenarios below; `409` is reported as `GenerationConflictError`), a rejected `fetch`, a failed read, or a stream silent past `idleTimeoutMs` (default `DEFAULT_STREAM_IDLE_TIMEOUT_MS = 45_000`) reported as `StreamInterruptedError`, the `X-Timezone` header (present only when `deps.getTimezone` resolves a non-empty value), the `X-Lang` header (present only when `deps.getLanguage` resolves a non-empty value), CSRF header attachment/rotation (and, when `deps.csrfRecovery` is supplied, the one-time refresh-and-replay below), and `clientChannelId` inclusion in the request body only when provided. `parseSSELine`'s decoding logic SHALL remain internal to this factory's module, not a separate public export.

#### Scenario: Partial SSE chunks are buffered and parsed correctly
- **WHEN** the response body delivers an SSE event split across multiple `fetch` stream reads
- **THEN** `onChunk` is invoked with the same parsed values it would receive if the event had arrived in one read

#### Scenario: Comments, blank lines, and `[DONE]` are handled without invoking `onChunk` incorrectly
- **WHEN** the stream includes SSE comment lines, blank lines, or a terminal `[DONE]` line
- **THEN** none of them produces an `onChunk` call, and `onComplete` is invoked once the response body is fully read (not at the `[DONE]` line itself), unless an error was already reported

#### Scenario: Backend error chunks surface through `onError`; malformed events are skipped
- **WHEN** the stream includes a malformed SSE event or a backend-emitted error chunk
- **THEN** a malformed event (unparseable JSON) is skipped silently, while a backend error chunk invokes `onError` once — with `GenerationPersistenceError` for `error.type === 'conversation_save_failed'` (carrying `error.status` when it is a number), otherwise `StreamUpstreamError(error.display_message ?? error.message)` — and `onComplete` is then not invoked

#### Scenario: Abort during streaming stops processing without invoking `onComplete`
- **WHEN** the caller's `AbortSignal` is aborted mid-stream
- **THEN** processing stops and `onComplete` is not invoked

#### Scenario: Non-2xx response and missing body are reported as errors
- **WHEN** the completion `fetch` resolves with a non-2xx status, or resolves with no readable body
- **THEN** `onError` is invoked and no chunk callbacks fire

#### Scenario: A 409 is reported as a distinguishable generation conflict
- **WHEN** the completion `fetch` resolves with `409` — the conversation already has an active generation, typically started by another browser tab of the same session
- **THEN** `onError` is invoked with a `GenerationConflictError` (defaulting to `DEFAULT_GENERATION_CONFLICT_MESSAGE`) rather than the generic `Stream request failed with status …` error, so callers can present it as an expected state

#### Scenario: A stale CSRF token is refreshed and the request replayed once
- **WHEN** `deps.csrfRecovery` is supplied and a completion or stop `fetch` resolves with a `403` whose body `csrfRecovery.isInvalidCsrfErrorBody` classifies as invalid-CSRF
- **THEN** the transport calls `csrfRecovery.refreshCsrfToken()` (skipping it when `deps.getCsrfToken()` already differs from the token the request sent) and replays the same request body exactly once with the refreshed token; a `'failed'` outcome is reported through the ordinary non-2xx path, and an `'unauthorized'` outcome, a `401` answering the first attempt, or a replay answered with a second invalid-CSRF `403` or a `401`, calls `csrfRecovery.notifyUnauthorized(url)` and reports the error built by `csrfRecovery.createUnauthorizedError(url)` through `onError` (never a `StreamInterruptedError`), while a stop request rejects with that error instead of a `StopCompletionError`

#### Scenario: Without csrfRecovery a CSRF 403 stays a generic failure
- **WHEN** `deps.csrfRecovery` is absent, or the `403` body is not classified invalid-CSRF
- **THEN** the request is not replayed and `onError` receives the generic `Stream request failed with status 403` error; a `401` without `deps.csrfRecovery` is likewise the generic `Stream request failed with status 401` error

#### Scenario: An abort during recovery stays silent
- **WHEN** the caller aborts the completion's `signal` while the token refreshes or the `403` body is read, and the refresh ends `'ok'`, `'failed'` or `'unauthorized'`
- **THEN** neither `onError` nor `onComplete` is invoked

#### Scenario: Timezone header is present only when a timezone resolves
- **WHEN** `deps.getTimezone` is omitted or returns an empty value
- **THEN** the completion request omits the `X-Timezone` header entirely, matching the pre-move behavior

#### Scenario: Language header is present only when a language resolves
- **WHEN** `deps.getLanguage` is omitted or returns an empty value
- **THEN** the completion request omits the `X-Lang` header entirely

#### Scenario: `stopCompletion` posts to the configured base path
- **WHEN** `stopCompletion({ generationId, path })` is called
- **THEN** it sends a request to `${deps.completionsBasePath}/completions/stop` with the same body shape as the pre-move implementation, and throws when the response is not OK

#### Scenario: A rejected stop exposes the HTTP status
- **WHEN** the stop request resolves with a non-OK status (other than the CSRF-recovery sign-out below)
- **THEN** `stopCompletion` rejects with a `StopCompletionError` (message `stopCompletion failed: <status>`) whose `status` is that HTTP status, so callers can tell a `404` ("nothing active to stop") from other failures

#### Scenario: A persistence error chunk exposes the rejected write's status
- **WHEN** the stream includes `{"error": {"type": "conversation_save_failed", "message": "…", "status": 401}}`
- **THEN** `onError` receives a `GenerationPersistenceError` whose `status` is `401`; the same chunk without `status`, or with a non-numeric `status`, yields a `GenerationPersistenceError` whose `status` is `undefined`
