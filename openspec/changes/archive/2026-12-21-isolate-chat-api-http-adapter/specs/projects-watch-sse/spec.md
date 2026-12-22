## MODIFIED Requirements

### Requirement: The BFF subscribes once per request through the SDK and owns the stream lifecycle

`ProjectsWatchService` (`apps/chat-api/src/projects/watch/projects-watch.service.ts`) SHALL call `DialClientService.client.subscribeToResources` exactly once per request, with all requested URLs. It passes the caller's bearer headers, `Accept: text/event-stream`, `parseAs: 'stream'`, and an `AbortSignal` tied to the client connection. It SHALL decode Core's SSE frames incrementally (CR, LF and CRLF line endings, comment lines, multi-line `data:`) with a bounded per-frame size. A malformed frame or a non-JSON payload is skipped and logged at `debug`.

The controller SHALL write the stream through an `SseSink` built with `createSseSink` from `apps/chat-api/src/http/` over its `@Res() res: HttpResponse`. It opens the response with `start()`, writes events with `write()` and `waitForDrain()`, and writes `SSE_KEEPALIVE_PAYLOAD` every `SSE_KEEPALIVE_INTERVAL_MS`. The port and the constants come from `apps/chat-api/src/common/utils/sse.ts`, and the frames and drain timeout are the same as before. Its lifecycle SHALL work as follows:

- When the client disconnects, the BFF aborts the Core request and clears the keepalive timer.
- When Core ends the stream or errors after the response has opened, the BFF ends the response.
- When a drain times out, the BFF closes the stream.
- The stream is counted with `trackSseSubscription(SseSubscriptionKind.ProjectsWatch)` in `apps/chat-api/src/telemetry/runtime-metrics.ts`.

Logs carry the outcome, the status and the id count, never ids, URLs, tokens or event payloads.

#### Scenario: Client disconnect closes the Core subscription

- **WHEN** the browser aborts the request while the stream is open
- **THEN** the `AbortSignal` passed to `subscribeToResources` is aborted, and the keepalive timer is cleared

#### Scenario: Older Core rejects project subscriptions

- **WHEN** Core answers the subscribe call with `400` ("resource type is not supported")
- **THEN** no SSE headers are sent, the response is `400` mapped by `handleDialSdkError`, and one `warn` with the status is logged

#### Scenario: A project became unreadable

- **WHEN** Core answers `403` because one requested URL lacks READ access
- **THEN** the response is `403`, and no stream is opened
