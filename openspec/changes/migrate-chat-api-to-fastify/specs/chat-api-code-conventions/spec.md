## MODIFIED Requirements

### Requirement: Domain services write SSE through a port, not an Express response

A chat-api domain service SHALL NOT take an Express `Request` or `Response`, nor the adapter-neutral `HttpRequest`/`HttpResponse` of `apps/chat-api/src/http/`. A domain service that streams server-sent events SHALL write through the `SseSink` port of `apps/chat-api/src/common/utils/sse.ts`. The following transport operations are exempt from the domain service restriction and SHALL NOT take Express types.

- `ResponsesAdapter.relay` (`apps/chat-api/src/conversations/generation/responses.adapter.ts`) relays Responses SSE and takes an `SseSink` built by its caller.
- `ConversationCompletionsResponder` (`apps/chat-api/src/conversations/streaming/conversation-completions.responder.ts`) owns the completion request and response. It takes `HttpRequest`/`HttpResponse` and builds its own sinks with `createSseSink`.
- `SessionService.decryptFromRequest` (`apps/chat-api/src/auth/session/session.service.ts`) reads the session cookie from an `HttpRequest`.
- `AuthCallbackService.completeCallback` (`apps/chat-api/src/auth/callback/auth-callback.service.ts`) accepts an `HttpRequest` for OIDC callback parsing. It SHALL obtain the Node request through `getNodeRequest` only at the call to openid-client's `callbackParams`. The controller owns all response writes.
- `GenerationCredentialsService` (`apps/chat-api/src/auth/credentials/generation-credentials.service.ts`) belongs to the auth transport. `bind(req, payload)` and `acquire(req)` take an `HttpRequest`. The request object is the key of its `WeakMap`, so the bound session lives exactly as long as the request, and `acquire` also reads `req.user`. A separate request-identity type was rejected, because the service needs both the object identity and the session fields of the same request.

The `SseSink` port's operations are:

- start the stream;
- write one chunk, reporting whether it was written and whether the writer must wait for drain;
- wait for drain with an abort signal and a timeout;
- watch for the connection's close;
- finish by ending the response, or by destroying it when the stream was interrupted;
- report whether headers were sent, whether the response has ended, and how many bytes are buffered but not yet flushed (the completion and attach relays' buffered-bytes limits);
- release the response within a bound: end it gracefully, and destroy it when it does not flush in time. This keeps the `releaseSseResponse` outcomes and `SSE_RELEASE_TIMEOUT_MS`.

`apps/chat-api/src/common/utils/sse.ts` SHALL keep the `SseSink` interface and the adapter-neutral SSE constants, types and helpers (`SSE_INIT_PAYLOAD`, `SSE_KEEPALIVE_PAYLOAD`, `SSE_DRAIN_TIMEOUT_MS`, `SSE_RELEASE_TIMEOUT_MS`, `SseWriteResult`, `SseResponseState`, `SseReleaseOutcome`, `endsWithNewline`), and SHALL NOT import `express` or `fastify`. The response-writing helpers `startSseResponse`, `writeSseChunk`, `waitForDrain` and `releaseSseResponse` live only in the adapter's sink implementation and are not called outside it. `createSseSink(res: HttpResponse)` SHALL be exported from `apps/chat-api/src/http/` and implemented once in `apps/chat-api/src/http/fastify/fastify-sse-sink.ts`. Construction SHALL leave the reply available to Nest for normal HTTP errors. The sink may observe close and read state before streaming. Only `sink.start()` takes over the Fastify reply with `reply.hijack()` and begins writing to `reply.raw`. Every sink is built through it: by the SSE controllers from their `@Res()`, and by `ConversationCompletionsResponder` from the `HttpResponse` it owns. `ResponsesAdapter.relay` only receives a sink. Each sink operation maps 1:1 onto the underlying Node response call on `reply.raw` (`write` → `res.write`, `finish` → `res.end`/`res.destroy`, `onClose` → `'close'`, `bufferedBytes` → `writableLength`, `headersSent` → `headersSent`), so requirements phrased against those calls keep holding. `ConversationTitleStreamService.streamTitles(admission, token, sink)` SHALL use this port, with the same frames, keepalives, drain budget, timers and close handling as before.

**RTL / i18n / feature flag / endpoint / OpenAPI impact:** none. `POST /api/v1/conversations/titles/stream` keeps its route, `operationId` and responses. Every SSE route keeps its frames, keepalives and drain timeout.

#### Scenario: The title stream service has no Express dependency

- **WHEN** the imports of `apps/chat-api/src/conversations/listing/conversation-title-stream.service.ts` are listed
- **THEN** none of them is from `express`

#### Scenario: An interrupted stream is destroyed, a finished one is ended

- **WHEN** a title stream's receiver stops draining before the terminal frame
- **THEN** the sink destroys the response without a terminal frame
- **AND** a stream that wrote its terminal frame is ended instead

#### Scenario: The transport edges have no Express dependency

- **WHEN** the imports of `responses.adapter.ts`, `conversation-completions.responder.ts`, `session.service.ts`, `auth-callback.service.ts`, `generation-credentials.service.ts` and `common/utils/sse.ts` are listed
- **THEN** none of them is from `express`

#### Scenario: Generation credentials are keyed by the transport request

- **WHEN** `CookieSessionStrategy` binds a session and `ConversationCompletionsResponder` later acquires credentials for the same request
- **THEN** both calls pass the same `HttpRequest` object, `GenerationCredentialsService` imports nothing from `express`, and the bound session is released with the request as before this change
