## MODIFIED Requirements

### Requirement: POST /api/v1/conversations/watch proxies DIAL Core resource subscription as SSE

The backend SHALL expose a versioned endpoint:

| Field | Value |
|---|---|
| Method | `POST` |
| Path | `/api/v1/conversations/watch` |
| Auth | `SessionGuard` (same as all `/api/v1/conversations/*` routes) |
| Content-Type response | `text/event-stream` |

**Request body (`WatchConversationBodyDto`):**

```json
{ "path": "deploymentId__ConvName" }
```

`path` is the plain conversation sub-path (bucket-stripped, decoded once, not percent-encoded), validated with `@IsString()`, `@MinLength(1)`, `@IsConversationPath()`, `@Matches(/^[^\\]*$/)` and `@IsNotProjectConversationLocator()`. `@IsConversationPath()` rejects a `/`-delimited segment that is `.` or `..` as written or after one decode, and nothing else: dots inside a name (for example a Quick App `__0.0.1__` version segment) and a literal `%2F..%2F` inside one name segment are accepted, because the backend encodes the path once and DIAL Core reads that segment as one name. The `@Matches` rejects backslashes.

**SSE event format** (each event forwarded verbatim from DIAL Core):

```
data: {"url":"conversations/bucket/deploymentId__ConvName","action":"UPDATE","timestamp":1719000000000}

```

The backend SHALL:

1. Build the DIAL Core resource URL as `conversations/{bucket}/{toConversationRequestPath(subPath)}` via `buildConversationUrl`, where `bucket` and `subPath` come from `resolveConversationLocation(qualifySessionConversationPath(path, sessionBucket), sessionBucket)`. `toConversationRequestPath` encodes the plain path once and never decodes it first, so a name that literally contains `%25` keeps it.
2. Construct an `AbortController` and register the `SseSink`'s close listener (`'close'` on the Node response behind the reply) before calling `ConversationService.watchConversation` (before the first `await` of upstream setup), so a browser disconnect during that call aborts it immediately rather than being observed only after it resolves.
3. Call `this.client.subscribeToResources({ body: { resources: [{ url }] }, headers: getBearerAuthHeaders(at), signal })`, passing the controller's `AbortSignal` through `ConversationService.watchConversation` and `ConversationStreamingService.watchConversation` to the DIAL Core SDK call.
4. Only after successful setup with the client still connected, call `sink.start()` to take over the reply and set response headers: `Content-Type: text/event-stream`, `Cache-Control: no-cache`, `Connection: keep-alive`, then flush.
5. Pipe the DIAL Core SSE `ReadableStream` body to the response through the `SseSink` built from the controller's `@Res()` (`createSseSink`, which writes the Node response behind the Fastify reply), using the same reader loop as `streamCompletion`, respecting the backpressure result of `sink.write()` (`res.write()`'s return value): while it returns `false`, stop issuing further upstream reads until `'drain'`, the response closing, an upstream error, or `SSE_DRAIN_TIMEOUT_MS` (5000ms) elapses — whichever happens first. If the timeout elapses first, treat the connection as stalled and close it the same way as an explicit disconnect.
6. Send a keepalive comment (`: keepalive\n\n`) every 15 seconds while the connection is open.
7. Close the response when the DIAL Core stream ends, the client disconnects, or the connection is treated as stalled per the backpressure timeout above.

Swagger SHALL document this endpoint with `@ApiOperation`, `@ApiResponse` for 200, 400, 401, and 502.

**OpenAPI operationId:** `watchConversation`
**Generated client method:** `conversationsApi.watchConversation({ watchConversationBodyDto: { path } })`
The frontend uses the `Raw` variant to access `Response.body` as a `ReadableStream`.

No i18n keys, no RTL impact, no caching, no analytics events for this endpoint.

#### Scenario: Watch endpoint opens SSE stream to DIAL Core

- **WHEN** an authenticated client sends `POST /api/v1/conversations/watch` with `{ "path": "gpt-4o__Chat" }`
- **THEN** the response is `200 text/event-stream` and the server proxies DIAL Core resource events for `conversations/{bucket}/gpt-4o__Chat` to the client

#### Scenario: Invalid path is rejected

- **WHEN** `POST /api/v1/conversations/watch` is sent with `path` that has a `..` segment (as written or after one decode, such as `%2e%2e`), a backslash, or is an empty string
- **THEN** the response is `400 Bad Request`

#### Scenario: Unauthenticated request is rejected

- **WHEN** `POST /api/v1/conversations/watch` is sent without a valid session cookie
- **THEN** the response is `401 Unauthorized`

#### Scenario: Client disconnect closes the DIAL Core subscription

- **WHEN** the browser closes the SSE connection (component unmount or AbortController)
- **THEN** the server's reader loop exits and the DIAL Core subscription stream is cancelled

#### Scenario: Client disconnects while the upstream subscribe call is still pending

- **WHEN** the browser closes the connection to `/api/v1/conversations/watch` before `subscribeToResources` has resolved
- **THEN** the backend's `AbortController` is aborted immediately, the pending `subscribeToResources` call is cancelled via the propagated `AbortSignal`, and no reader, response headers, or keepalive timer is started for the now-closed connection

#### Scenario: Upstream setup fails before the first event

- **WHEN** the subscription fails with a mapped `502` before `sink.start()`
- **THEN** the client receives the usual HTTP JSON error with no event-stream headers, initial comment or keepalive timer

#### Scenario: A slow browser applies backpressure

- **WHEN** `res.write()` on the relayed response returns `false` because the browser is not reading fast enough
- **THEN** the backend stops reading further bytes from the upstream Core stream until the response drains, an error occurs, the response closes, or `SSE_DRAIN_TIMEOUT_MS` elapses

#### Scenario: A stalled browser connection is closed after the drain timeout

- **WHEN** `res.write()` returns `false` and no `'drain'` event, close, or upstream error occurs within `SSE_DRAIN_TIMEOUT_MS`
- **THEN** the backend cancels the upstream reader and keepalive timer and ends the response, the same as it would for an explicit client disconnect

---
