# chat-hooks-api-transport Specification

## Purpose

Host-agnostic factories for CSRF/unauthorized generated-client middleware, a
files-API wrapper, upload-with-progress, and streamed-completion transport,
plus the already host-agnostic API error/trace parsing helpers, all published
from `@epam/ai-dial-chat-hooks` so any DIAL-Core-backed client can depend on
the package instead of hand-copying `apps/chat/src/server-api/*.ts`.

## Requirements

### Requirement: CSRF and unauthorized generated-client middleware are host-configurable factories

`@epam/ai-dial-chat-hooks` SHALL export `createCsrfMiddleware(deps: CreateCsrfMiddlewareDeps): Middleware` (`deps: { getCsrfToken: () => string | null; setCsrfToken: (token: string | null) => void }`) and `createUnauthorizedMiddleware(deps: CreateUnauthorizedMiddlewareDeps): Middleware` (`deps: { notifyUnauthorized: (url: string) => void; refreshCsrfToken: () => Promise<CsrfRefreshOutcome>; isInvalidCsrfErrorBody: (body: string) => boolean; getCsrfToken: () => string | null; setCsrfToken: (token: string | null) => void; createUnauthorizedError: (url: string) => UnauthorizedErrorLike }`), from `libs/chat-hooks/src/api-transport/`, each returning an `@epam/ai-dial-chat-api-client`-compatible `Middleware` object. `CsrfRefreshOutcome` is `{ status: 'ok'; token: string } | { status: 'unauthorized' | 'failed' }`. `apps/chat/src/server-api/api-client.ts` composes both factories with its own `base.ts` capabilities (`createUnauthorizedError: (url) => new UnauthorizedError(url)`). Neither factory SHALL construct a `Configuration`, read `apps/chat`'s CSRF token directly, or import `apps/chat/src/server-api/base.ts`.

#### Scenario: CSRF token injected on non-GET requests
- **WHEN** `deps.getCsrfToken()` returns a non-null token
- **AND** a POST/PUT/DELETE request is made through a generated API class configured with the middleware `createCsrfMiddleware(deps)` returns
- **THEN** the request carries an `X-CSRF-Token` header equal to that token

#### Scenario: CSRF token never injected on GET
- **WHEN** a GET request is made through a generated API class configured with the middleware `createCsrfMiddleware(deps)` returns, regardless of `deps.getCsrfToken()`'s value
- **THEN** no `X-CSRF-Token` header is added

#### Scenario: Rotated token is captured via the injected setter
- **WHEN** a response carries a rotated `X-CSRF-Token` response header
- **THEN** `createCsrfMiddleware(deps)`'s middleware calls `deps.setCsrfToken` with the rotated value

#### Scenario: 401 response notifies and throws through injected dependencies
- **WHEN** a response has status 401
- **THEN** the middleware `createUnauthorizedMiddleware(deps)` returns calls `deps.notifyUnauthorized(url)` and throws the error built by `deps.createUnauthorizedError(url)`

#### Scenario: Invalid-CSRF response refreshes and retries exactly once
- **WHEN** a `403` response body is classified invalid-CSRF by `deps.isInvalidCsrfErrorBody`
- **THEN** the middleware calls `deps.refreshCsrfToken()` (an `'unauthorized'` outcome notifies and throws `deps.createUnauthorizedError(url)`, a `'failed'` outcome throws a generic `Error`), retries the original request exactly once via `fetch` with the refreshed token, captures any rotated `x-csrf-token` through `deps.setCsrfToken`, and surfaces that retry's outcome: the response on success, a notify-and-throw on a 401 or a second invalid-CSRF 403, or a generic `Request failed with status …` error otherwise

#### Scenario: Concurrent requests reuse an in-flight refresh
- **WHEN** two requests concurrently trigger an invalid-CSRF retry
- **THEN** a request whose dispatched token differs from the currently held `deps.getCsrfToken()` value reuses that newer token instead of invoking `deps.refreshCsrfToken()` again; de-duplicating concurrent refresh calls themselves is the host's `refreshCsrfToken` responsibility

### Requirement: Files API wrapper is a factory over an injected configured `FilesApi` and upload function

`@epam/ai-dial-chat-hooks` SHALL export `createFilesApiClient(filesApi: FilesApi, uploadFileWithProgress: UploadFileWithProgressFn)` (`libs/chat-hooks/src/files/create-files-api.ts`), returning an object with the 16 functions `apps/chat/src/server-api/files.api.ts` re-exports (`listPublicFiles`, `listSharedFiles`, `listFiles`, `uploadFile`, `uploadArchive`, `getFileMetadata`, `downloadFile`, `createFolder`, `deleteFiles`, `renameFiles`, `copyFiles`, `moveFiles`, `downloadArchive`, `revokeAccess`, `discardShared`, `listSharedByMe`) with identical signatures and behavior, including binary downloads returning the raw `Response` via the generated client's `Raw` methods.

#### Scenario: Non-progress upload delegates to the generated client
- **WHEN** the returned object's `uploadFile` is called without `onProgress`
- **THEN** it delegates to `filesApi`'s generated upload method, matching `files.api.ts`'s current behavior

#### Scenario: Progress upload delegates to the injected upload function
- **WHEN** the returned object's `uploadFile` is called with `onProgress` set
- **THEN** it delegates to the injected `uploadFileWithProgress` function instead of the generated client

#### Scenario: Binary download returns the raw Response
- **WHEN** the returned object's `downloadFile` or `downloadArchive` is called
- **THEN** it returns the raw `Response` obtained via the generated client's `Raw` method, unconsumed

#### Scenario: `apps/chat` composes the factory with its own singleton
- **WHEN** `apps/chat/src/server-api/files.api.ts` is inspected
- **THEN** it calls `createFilesApiClient` with the app's configured `filesApi` singleton and its own `uploadFileWithProgress`, and re-exports the returned functions under their existing names so consumers such as `dial-files-api.adapter.ts`, `hooks/publish/usePublishFolders.ts`, and `hooks/skills/useSkillFileSystemPicker.ts` import them unchanged

### Requirement: Upload-with-progress is a factory over an injected XHR factory and host capabilities

`@epam/ai-dial-chat-hooks` SHALL export `createUploadFileWithProgress(deps: { getCsrfToken: () => string | null; setCsrfToken: (token: string | null) => void; notifyUnauthorized: (url: string) => void; createUnauthorizedError: (url: string) => Error; uploadUrl: string; bodyEncoding?: UploadBodyEncoding; xhrFactory?: () => XMLHttpRequest })` (`libs/chat-hooks/src/files/create-upload-file-with-progress.ts`), returning an `UploadFileWithProgressFn` that `apps/chat/src/server-api/upload-file-with-progress.ts` composes with `uploadUrl: '/api/v1/files/content'` and `bodyEncoding: UploadBodyEncoding.Raw`, with this behavior: progress reporting, abort via `AbortSignal`, `overwrite`/`create-only` upload mode, JSON response parsing, CSRF header attachment and rotation, and unauthorized (401) handling. `xhrFactory` SHALL default to `() => new XMLHttpRequest()` when omitted.

`UploadBodyEncoding` SHALL be an exported string enum with members `Multipart = 'multipart'` and `Raw = 'raw'`; `bodyEncoding` SHALL default to `UploadBodyEncoding.Multipart`.

- `Multipart`: `POST` to `uploadUrl` with a `FormData` body carrying `file`, `bucket`, `path` and, when set, `uploadMode` (the behavior before this change).
- `Raw`: `PUT` to `uploadUrl` with the query parameters `bucket`, `path`, `uploadMode` (when set) and `contentType` (when `file.type` is non-empty), request header `Content-Type: application/octet-stream`, and the `File` itself as the body (`xhr.send(file)`), so the browser streams it with its own `Content-Length`.

The upload URL and the encoding are host-supplied values; the lib SHALL NOT hardcode either path.

#### Scenario: Progress events are reported during upload
- **WHEN** the returned function is called with an `onProgress` callback and the injected (or default) XHR reports upload progress events
- **THEN** `onProgress` is called with the same percentage values the pre-move implementation would report

#### Scenario: Abort signal aborts the underlying XHR
- **WHEN** the caller's `AbortSignal` is aborted while the upload is in flight
- **THEN** the underlying XHR request is aborted and the returned promise rejects, matching the pre-move behavior

#### Scenario: CSRF header is attached and rotation is captured
- **WHEN** `deps.getCsrfToken()` returns a token before the request is sent, and the response carries a rotated token
- **THEN** the request carries that token as a header and `deps.setCsrfToken` is called with the rotated value

#### Scenario: 401 response calls the injected unauthorized callback
- **WHEN** the upload response has status 401
- **THEN** `deps.notifyUnauthorized` is called and the returned promise rejects with the error built by `deps.createUnauthorizedError(url)`

#### Scenario: A custom `xhrFactory` is honored in tests
- **WHEN** `deps.xhrFactory` is supplied
- **THEN** the returned function uses the XHR instance that factory produces instead of constructing a global `XMLHttpRequest` directly

#### Scenario: Default encoding keeps the multipart request
- **WHEN** `deps.bodyEncoding` is omitted
- **THEN** the XHR is opened with `POST` on `uploadUrl` and sent a `FormData` containing `file`, `bucket`, `path` and, when set, `uploadMode`

#### Scenario: Raw encoding sends the file as the body
- **WHEN** `deps.bodyEncoding` is `UploadBodyEncoding.Raw` and a `File` of type `text/csv` is uploaded to `reports/q3.csv` in bucket `Abc123` with `uploadMode: 'create-only'`
- **THEN** the XHR is opened with `PUT` on `uploadUrl` with the query `bucket=Abc123&path=reports%2Fq3.csv&uploadMode=create-only&contentType=text%2Fcsv`
- **AND** the request header `Content-Type` is `application/octet-stream`
- **AND** `send` is called with that `File` object, not a `FormData`

#### Scenario: Raw encoding omits an empty content type
- **WHEN** `deps.bodyEncoding` is `UploadBodyEncoding.Raw` and `file.type` is an empty string
- **THEN** the query carries no `contentType` parameter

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

### Requirement: Generation attach/replay transport is a factory-provided capability

`@epam/ai-dial-chat-hooks`'s `ConversationStreamTransport` contract (`libs/chat-hooks/src/conversation/useConversationStream/useConversationStream.ts`) SHALL declare `attachToGeneration(path: string, signal: AbortSignal): Promise<ReadableStream<Uint8Array>>`, mirroring the existing `watchConversation` shape (a raw stream the hook itself parses) rather than a callback-based API. It is not part of `createChatStreamApi`'s result. The lib SHALL NOT hardcode an `/api` path, CSRF handling, or import an app `server-api` module — the concrete REST wiring is supplied by the host app's transport implementation, consistent with every other transport capability.

#### Scenario: Attach delegates to the injected transport
- **WHEN** `attachToGeneration(path, signal)` is called
- **THEN** the only network-shaped call made is the transport's own request against the host-configured attach endpoint, with the caller-supplied path and abort signal

#### Scenario: Abort signal aborts the underlying request
- **WHEN** the caller's `AbortSignal` is aborted while the attach stream is open
- **THEN** the underlying request/reader is aborted and no further events are delivered to the caller

#### Scenario: Non-2xx response surfaces as a rejected promise
- **WHEN** the attach request resolves with a non-2xx status (including `404` for "no active generation")
- **THEN** the returned promise rejects, allowing the caller (`resumeIfAwaitingGeneration`) to fall back to `watchConversation`

#### Scenario: `apps/chat` composes the concrete transport
- **WHEN** `apps/chat/src/hooks/conversation/conversation-stream-transport.ts` is inspected
- **THEN** it supplies `attachToGeneration` backed by `apps/chat/src/server-api/conversations.api.ts`'s `attachToGeneration`, which calls the generated client's `conversationsApi.attachToGenerationRaw({ attachGenerationDto: { path } }, { signal })` (so CSRF and unauthorized handling come from the generated-client middleware) and returns the raw response body, matching that module's `watchConversation`

### Requirement: API error and trace parsing are host-agnostic public exports

`@epam/ai-dial-chat-hooks` SHALL export `isConversationNotFoundError`, `getApiErrorStatus`, `getApiErrorMessage`, and `getApiErrorDetails` from `libs/chat-hooks/src/api-error/api-error.ts` (also re-exported by the `./utils` entry point; `apps/chat` has no `server-api/api-error.ts` of its own), with `getApiErrorDetails` returning `ApiErrorDetails { status?, message, traceId?, code?, field?, upstreamCode?, upstreamMessage? }`, where `field` is the body's `field` (what the error is about, such as a form field or the name of a rejected context file) and, like `code`, is present only when the body holds it as a non-empty string: resolving status/message/trace ID by duck-typing any error carrying a `response`-shaped object — a generated-client `ResponseError` or a raw `base.ts`-shaped error — reading the body through `response.clone()` so the original body is not consumed, validating any candidate `traceparent` (body first, then the `traceparent` response header) against the W3C Trace Context shape before returning a `traceId`.

#### Scenario: Message and trace ID resolve from a generated-client error
- **WHEN** `getApiErrorDetails` is called with a `@epam/ai-dial-chat-api-client` `ResponseError`-shaped error whose body includes a valid `traceparent`
- **THEN** it returns that trace ID and the resolved message without throwing

#### Scenario: Message and trace ID resolve from a raw `base.ts`-shaped error identically
- **WHEN** `getApiErrorDetails` is called with an error shaped like `apps/chat/src/server-api/base.ts`'s `ApiRequestError`
- **THEN** it resolves `traceId` and `message` using the same logic and outcome as for the generated-client error shape

#### Scenario: Invalid trace context is dropped without throwing
- **WHEN** a candidate `traceparent` is malformed, truncated, uses uppercase hex, or has an all-zero trace ID
- **THEN** `getApiErrorDetails` returns `traceId: undefined` and still resolves `message`, without throwing

#### Scenario: Response body is never consumed twice
- **WHEN** `getApiErrorDetails` reads a response body to resolve `traceparent` and message
- **THEN** no caller that later inspects the same response encounters a "body already used" error

#### Scenario: The field an error is about is passed through
- **WHEN** `getApiErrorDetails` reads a body with `code: 'unsupported-file-type'` and `field: 'bad.pdf'`
- **THEN** it returns `field: 'bad.pdf'` alongside the code, and omits `field` when the body has none, an empty one, or a non-string one

### Requirement: Budget header middleware is a host-configurable factory

`@epam/ai-dial-chat-hooks` SHALL export `createBudgetHeaderMiddleware(deps: { getBudget: () => string | null })`
(`libs/chat-hooks/src/api-transport/create-budget-header-middleware.ts`), from `src/index.ts` and
`src/entry-points/utils.ts`, beside `createCsrfMiddleware`. It returns a generated-client `Middleware` whose `pre`
hook reads `deps.getBudget()` on every request. It SHALL NOT import app state, read storage or construct a client.

#### Scenario: A package is picked

- **WHEN** `deps.getBudget()` returns `PRJ/team-a` and a request is made through a generated API class configured with the middleware
- **THEN** the request carries `X-DIAL-BUDGET: PRJ/team-a`, and its other headers are kept

#### Scenario: No package is picked

- **WHEN** `deps.getBudget()` returns `null`
- **THEN** the request is left unchanged and carries no `X-DIAL-BUDGET` header
