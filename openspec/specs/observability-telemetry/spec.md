# observability-telemetry Specification

## Purpose
Opt-in OpenTelemetry support for the `apps/chat-api` BFF: SDK bootstrap and per-signal exporter selection from `OTEL_*` variables, HTTP tracing with `traceparent` propagation, NestJS log export, the `http.server.request.duration` histogram, and runtime memory/SSE/generation gauges.
## Requirements
### Requirement: OpenTelemetry SDK disabled by default
The application SHALL treat OpenTelemetry as fully disabled unless explicitly enabled, so that a
deployment which sets no `OTEL_*` environment variable observes byte-identical behavior to a build
without OpenTelemetry support.

#### Scenario: No OTEL_* variables set
- **WHEN** the application starts with no `OTEL_*` environment variable set
- **THEN** `OTEL_SDK_DISABLED` is treated as `true`
- **AND** no trace/metric/log exporter, span/log processor, or Prometheus HTTP listener is
  constructed
- **AND** no outbound network connection is attempted for telemetry purposes

#### Scenario: Explicit opt-in
- **WHEN** the application starts with `OTEL_SDK_DISABLED=false`
- **THEN** the OpenTelemetry Node SDK is initialized before the Nest application is created

### Requirement: Telemetry initialization order
The OpenTelemetry SDK bootstrap SHALL execute before any Nest, Express, or outbound HTTP/fetch
client module is loaded, so that HTTP and Undici instrumentation can patch Node's core modules
before they are first used.

Because the application bundle is an ES module (see the `chat-api-backend` capability, "Nest
applications run as a native ES module bundle"), the CommonJS launcher `dist/main.js` SHALL
register `@opentelemetry/instrumentation`'s ESM loader hook (`hook.mjs`, backed by
`import-in-the-middle`) with `node:module`'s `register` before it imports `app.mjs`. The hook
SHALL be limited to the modules the instrumentations patch (`http`, `https`, `undici`) through
its `include` option, so it does not wrap every ES module the application loads. Inside
`app.mjs`, `main.ts` SHALL import the telemetry bootstrap module as its only static import and
SHALL load the application graph (`apps/chat-api/src/bootstrap.ts`: Nest, Express, the DIAL
clients) with a dynamic `import()` after it. Webpack hoists every package import of a chunk to
the top of the emitted file, so the application graph SHALL be emitted as a separate chunk
(`dist/bootstrap.mjs`) whose package imports are evaluated only after `sdk.start()`. The build
SHALL fail when the entry chunk imports a package other than `@opentelemetry/*` or a Node
built-in (`tools/webpack-telemetry-entry-guard.cjs`).
`apps/mcp-app-sandbox` uses the same launcher; that is covered by the `chat-api-backend`
capability.

#### Scenario: Entry module loads the application after the SDK
- **WHEN** `apps/chat-api/src/main.ts` is loaded
- **THEN** the telemetry bootstrap module is its only static import
- **AND** `./bootstrap`, which imports `reflect-metadata`, `@nestjs/common`, `cookie-parser`,
  `helmet` and the application module, is loaded by a dynamic `import()` after it

#### Scenario: SDK starts before application packages are evaluated
- **WHEN** `node apps/chat-api/dist/main.js` starts with the SDK enabled
- **THEN** `sdk.start()` runs before `@nestjs/core`, `express`, `openid-client` or `undici` is
  evaluated, because the entry chunk `app.mjs` imports only OpenTelemetry packages and Node
  built-ins

#### Scenario: Build rejects an application package in the entry chunk
- **WHEN** a change makes the entry chunk of `apps/chat-api` or `apps/mcp-app-sandbox` import
  any other package, for example a static import of application code in `main.ts`
- **THEN** the webpack build fails with an error that names the package

#### Scenario: ESM loader hook registered before the application graph
- **WHEN** `node apps/chat-api/dist/main.js` starts
- **THEN** the OpenTelemetry ESM loader hook is registered before `app.mjs`, or any module it
  imports, is loaded

#### Scenario: Outbound Node http/https calls instrumented in the ES module bundle
- **WHEN** the SDK is enabled with `OTEL_METRICS_EXPORTER=prometheus`, the application was started
  through `dist/main.js`, and it has made an outbound call through Node's `https` client (OIDC
  discovery at startup does this)
- **THEN** the Prometheus scrape contains an `http.client.request.duration` data point from
  `@opentelemetry/instrumentation-http` for that call's `server.address`

#### Scenario: OTLP exporter traffic is not measured
- **WHEN** an OTLP exporter sends a batch, which the SDK's span and log record processors and
  its periodic metric reader do inside a tracing-suppressed context
- **THEN** `buildInstrumentations` in `apps/chat-api/src/telemetry/otel-sdk.ts` ignores that
  outbound request, so the exporters' own POSTs produce no `http.client.request.duration` point
  and no span

#### Scenario: Requests to the collector's host outside an export stay measured
- **WHEN** the application makes an outbound request outside an SDK export to the same scheme,
  host and port as an OTLP endpoint (for example OIDC discovery behind the gateway that also
  fronts the collector), or to the endpoint of a signal whose exporter is `none`
- **THEN** that request gets a client span, a W3C `traceparent` header and an
  `http.client.request.duration` data point like any other outbound request

#### Scenario: Starting app.mjs directly is unsupported
- **WHEN** an operator runs `node dist/app.mjs` and bypasses the launcher
- **THEN** that mode is documented as unsupported in the app README, because the loader hook is
  not registered, so `HttpInstrumentation` no longer patches the Node `http`/`https` client that
  ESM-loaded packages use

#### Scenario: Outbound propagation available on first request
- **WHEN** the SDK is enabled and the application handles its first inbound HTTP request that
  triggers an outbound HTTP or fetch call
- **THEN** the outbound call carries a W3C `traceparent` header derived from the inbound request's
  trace context

### Requirement: Resource identity precedence
The application SHALL resolve `service.name` from `OTEL_SERVICE_NAME` when set, falling back to
the package name, and SHALL resolve `service.version` from the package version, while
`OTEL_RESOURCE_ATTRIBUTES` SHALL be honored for any resource attribute key not explicitly set by
the application.

#### Scenario: OTEL_SERVICE_NAME overrides the package name
- **WHEN** `OTEL_SERVICE_NAME=custom-service-name` is set
- **THEN** the resource's `service.name` attribute is `custom-service-name`

#### Scenario: No OTEL_SERVICE_NAME set
- **WHEN** `OTEL_SERVICE_NAME` is unset
- **THEN** the resource's `service.name` attribute falls back to the application package name

#### Scenario: Custom resource attribute passthrough
- **WHEN** `OTEL_RESOURCE_ATTRIBUTES=deployment.environment=staging` is set
- **THEN** the resource carries a `deployment.environment` attribute with value `staging`
- **AND** the `service.name`/`service.version` attributes are unaffected by that variable

### Requirement: Per-signal exporter selection
The application SHALL allow each telemetry signal (traces, metrics, logs) to be independently
enabled, disabled (`none`), or exporter-selected via `OTEL_TRACES_EXPORTER`,
`OTEL_METRICS_EXPORTER`, and `OTEL_LOGS_EXPORTER`, with `OTEL_METRICS_EXPORTER` accepting a
comma-separated list of exporters.

#### Scenario: One signal disabled, others active
- **WHEN** the SDK is enabled with `OTEL_LOGS_EXPORTER=none`
- **THEN** no log records are exported
- **AND** traces and metrics continue to export per their own configuration

#### Scenario: Comma-separated metrics exporters
- **WHEN** the SDK is enabled with `OTEL_METRICS_EXPORTER=otlp,prometheus`
- **THEN** metrics recorded through the application's meter are delivered to both an OTLP metric
  reader and a Prometheus-compatible reader

#### Scenario: Default metrics exporter when enabled
- **WHEN** the SDK is enabled and `OTEL_METRICS_EXPORTER` is unset
- **THEN** the metrics exporter defaults to `prometheus`

### Requirement: Graceful shutdown of telemetry processors
The application SHALL flush and shut down trace, metric, and log processors when the Nest
application receives a shutdown signal, bounded by an internal timeout so a hung exporter cannot
block process termination.

#### Scenario: Normal shutdown
- **WHEN** the Nest application shuts down (e.g. on `SIGTERM`)
- **THEN** the telemetry shutdown routine is invoked via Nest's `OnApplicationShutdown` lifecycle
- **AND** it resolves before the process exits

#### Scenario: Slow exporter during shutdown
- **WHEN** a configured exporter takes longer than the internal shutdown timeout to flush
- **THEN** the shutdown routine resolves once the timeout elapses instead of waiting indefinitely

### Requirement: Telemetry does not affect request handling on exporter failure
The application SHALL NOT crash, throw into the request-handling path, or block a response when a
configured telemetry exporter or collector is unavailable.

#### Scenario: Unreachable OTLP collector
- **WHEN** the SDK is enabled with an `OTEL_EXPORTER_OTLP_ENDPOINT` that points to an unreachable
  host
- **THEN** in-flight and subsequent HTTP requests to the application complete normally
- **AND** the failure surfaces only as exporter-level log output, not as a request error

### Requirement: HTTP server tracing and outbound propagation
The application SHALL produce a server span for each incoming HTTP request when tracing is
enabled and SHALL propagate the active W3C trace context into outbound HTTP and fetch/Undici
calls made while handling that request.

#### Scenario: Inbound request produces a server span
- **WHEN** tracing is enabled and a client sends a request to any `/api/*` route
- **THEN** a server span is created for that request

#### Scenario: Outbound call propagates trace context
- **WHEN** tracing is enabled and a request handler makes an outbound HTTP or fetch call (e.g. to
  DIAL Core)
- **THEN** the outbound call's headers include a `traceparent` value sharing the inbound request's
  trace id

### Requirement: Health and metrics scrape requests excluded from tracing
The application SHALL NOT create a server span for requests to the health-check endpoint or the
Prometheus metrics scrape endpoint.

#### Scenario: Health check excluded
- **WHEN** tracing is enabled and a client sends `GET /api/health`
- **THEN** no server span is created for that request

#### Scenario: Metrics scrape excluded
- **WHEN** tracing is enabled and a client sends `GET /metrics` to the Prometheus listener
- **THEN** no server span is created for that request

### Requirement: Traceparent response header
The application SHALL include a `traceparent` response header, reflecting the active trace
context, on both success and error responses for routes where a server span was created.

#### Scenario: Success response includes traceparent
- **WHEN** tracing is enabled and a client receives a successful response from a traced route
- **THEN** the response includes a `traceparent` header in W3C format

#### Scenario: Error response includes traceparent
- **WHEN** tracing is enabled and a request to a traced route results in an error response
- **THEN** the error response includes a `traceparent` header sharing the same trace id as the
  request

#### Scenario: Traceparent exposed to browser callers
- **WHEN** a browser-origin request is made with CORS credentials
- **THEN** the response's `Access-Control-Expose-Headers` configuration includes `traceparent`

### Requirement: Application log export through OpenTelemetry
The application SHALL export NestJS `Logger` records (all supported levels) through the
OpenTelemetry Logs API when log export is enabled, while preserving existing console output and
`LOG_LEVEL` filtering behavior unchanged.

#### Scenario: Console output preserved
- **WHEN** log export is enabled and application code calls `logger.log('message')`
- **THEN** the message still appears in console output exactly as it did before this change

#### Scenario: Level filtering preserved
- **WHEN** `LOG_LEVEL` is configured such that `debug`-level messages are suppressed
- **THEN** a `logger.debug(...)` call produces neither console output nor an exported log record

#### Scenario: Log export produces no duplicate records
- **WHEN** log export is enabled and a single `logger.log(...)` call is made
- **THEN** exactly one log record is emitted to the OpenTelemetry Logs pipeline for that call

#### Scenario: SDK diagnostics not looped back
- **WHEN** the OpenTelemetry SDK emits its own internal diagnostic output
- **THEN** that diagnostic output is not routed through the application's `Logger`-to-OpenTelemetry
  bridge

### Requirement: Log severity mapping and trace correlation
Exported log records SHALL carry an OpenTelemetry severity number/text derived from the NestJS log
level, and SHALL include the active `trace_id`/`span_id` when emitted within a span's context.

#### Scenario: Level-to-severity mapping
- **WHEN** application code calls `logger.warn(...)`
- **THEN** the exported log record's severity number corresponds to the OpenTelemetry `WARN`
  severity

#### Scenario: Trace correlation present
- **WHEN** a log statement executes while a server span is active
- **THEN** the exported log record includes that span's `trace_id` and `span_id`

#### Scenario: No active span
- **WHEN** a log statement executes with no active span (e.g. during startup)
- **THEN** the exported log record has no `trace_id`/`span_id` populated

#### Scenario: Exception fields preserved
- **WHEN** application code calls `logger.error(message, stack)`
- **THEN** the exported log record's attributes include the exception type, message, and
  stack trace as structured fields

### Requirement: Logger context follows ConsoleLogger semantics
`NestOtelLogger` (`apps/chat-api/src/telemetry/nestjs-otel-logger.ts`) SHALL pass every optional
parameter of every level to `ConsoleLogger` unchanged, so the console line is the one Nest prints
without the bridge. For the exported record it SHALL take the context only from a trailing string
parameter (the one Nest's `Logger` appends), and for `error` the stack only from a string
parameter in the position `ConsoleLogger.error` reads it from. A non-string parameter, such as an
error object passed as `logger.warn(message, err)`, SHALL never become the context or the stack.
The exception fields SHALL have one shape whichever way the error arrives: a string stack fills them
through `readStackLogFields` (`apps/chat-api/src/common/utils/log-safe.ts`), which takes the type
and message from the header before the first frame, and otherwise the first `Error` among the
parameters fills them through `readErrorLogFields`, which takes its `name`, its `message` and its
stack. Both redact JWTs and `Bearer` credentials, keep line breaks, read at most 4096 characters
and give the same fields for `err.stack` as for `err`; the 200-character cap of a log line does not
apply to them. The exported record SHALL carry only the message, that string context and those
exception fields — never another property of the error and never another parameter.

#### Scenario: Error object before the context
- **WHEN** a `Logger('AuthLogoutService')` instance calls `warn('Token revocation failed', err)`
- **THEN** the console line carries `[AuthLogoutService]`, the exported record's `logger.name`
  is `AuthLogoutService`, and its exception type, message and stack trace are those of `err`

#### Scenario: Error object exported without its token
- **WHEN** `error(message, err, context)` is called with an error object that carries a token in
  a property of its own, or in its message
- **THEN** the exported record's attributes are `logger.name` and the exception type, message and
  stack trace, the token appears in none of them, and no other property of the error is exported

#### Scenario: Stack string and error object export one shape
- **WHEN** `error(message, err.stack, context)` and `error(message, err, context)` are called with
  the same `TypeError` whose message carries a token
- **THEN** both records carry the same `exception.type` (`TypeError`), `exception.message` and
  `exception.stacktrace`, with the token redacted in all three

#### Scenario: Plain object never exported
- **WHEN** `warn(message, { ... }, context)` is called with a plain object
- **THEN** the exported record's attributes are only `logger.name`

#### Scenario: Static call without a context
- **WHEN** a static `Logger.log(message)` is called with the bridge installed
- **THEN** the console prints one entry, with no `undefined` entry after it

#### Scenario: Console output identical to ConsoleLogger
- **WHEN** any level is called with a message, object parameters and a trailing context
- **THEN** the console output equals what a `ConsoleLogger` with the same `redact` option writes
  for the same arguments

### Requirement: Logged objects are redacted
`NestOtelLogger` SHALL construct `ConsoleLogger` with the `redact` option set to `LOG_REDACT_KEYS`
(`apps/chat-api/src/telemetry/nestjs-otel-logger.ts`), which lists header, token, secret and
password property names in each spelling the code base meets, including the short keys under which
chat-api stores its own tokens (`at`, `rt`, `it`, `csrf`) and the PKCE verifier (`codeVerifier`,
`code_verifier`). Every such property in a non-string message or an optional parameter — at any
depth, case-insensitively, including in an error, its `cause` and a `Headers` instance — SHALL be
printed as `[REDACTED]`, and the logged value SHALL NOT be mutated. The masking matches property
keys only, so string messages and stacks, the headers of a fetch `Request` or `Response` (held in
internal slots) and values in positional arrays such as `IncomingMessage.rawHeaders` are out of its
scope, and the "chat-api logs failures as one safe string" requirement still applies to them. The exported OTel record SHALL carry no
object property; a change that exports one SHALL pass it through the same masking first.

#### Scenario: Error wrapping an upstream response
- **WHEN** `error(message, err, context)` is called with an error whose request config carries an
  `Authorization` header and whose response carries `set-cookie` and an `id_token`
- **THEN** the console line prints `[REDACTED]` for each of them, and neither the console line nor
  the exported record contains any of the secrets

#### Scenario: Session and PKCE tokens in an error cause
- **WHEN** `warn(message, err, context)` is called with an error whose `cause` holds a
  `SessionPayload`-shaped object (`at`, `rt`, `it`, `csrf`) and an `AuthTransaction`-shaped object
  (`codeVerifier`, or `code_verifier` as sent)
- **THEN** the console line prints `[REDACTED]` for each of them and contains none of the values

#### Scenario: Headers outside named properties are not masked
- **WHEN** an error carrying a fetch `Request` with an `Authorization` header, a fetch `Response`
  with `set-cookie`, and a `rawHeaders` array is logged
- **THEN** the console line still contains those header values, which is why such objects SHALL NOT
  be logged

#### Scenario: Logged value unchanged
- **WHEN** an error carrying an `Authorization` header is logged
- **THEN** the error still carries the original header value afterwards

### Requirement: chat-api logs failures as one safe string
Every `Logger` call in `apps/chat-api/src` that reports a thrown error, a DIAL SDK error result or an upstream error body SHALL describe it only through `apps/chat-api/src/common/utils/log-safe.ts`: its
message is its fixed text, `: `, and a summary — `describeErrorForLog` for a thrown value,
`describeUpstreamErrorBodyForLog` for an upstream error body, or `describeUpstreamFailureForLog`
when the value may be either — and its only other argument is the stack `redactStackForLog(err)`
gives. The error object, the SDK error body, the raw upstream response text, a raw `err.message`,
`err.stack` or `String(err)`, and a `JSON.stringify` of any of them SHALL NOT be passed to or
interpolated into a log line, because `ConsoleLogger` prints every enumerable property, a stack's
first line repeats the message, and upstream errors can carry tokens, headers or request data. An
`error`-level line in a `catch` that describes the caught value with `describeErrorForLog` SHALL also
pass `redactStackForLog(err)` as its stack argument, so the failure can still be located. An error summary reads only the name, the message, a
string `error` code, a numeric status and the string `code` and `message` of an object `cause`; a
body summary reads only a string `message`, a string `type` and a string or numeric `code` (from the
`error` envelope when present). Both redact JWT-shaped substrings and `Bearer` credentials, remove
control characters and cap the length; `redactStackForLog` redacts the same values and keeps the
line breaks. A `no-restricted-syntax` guard in `apps/chat-api/eslint.config.mjs` rejects a `Logger`
call that reads `.message` or `.stack`, logs `String(err)`, interpolates an error, logs a
`JSON.stringify` of an error or error body, or passes an argument after the message other than a
string or `redactStackForLog(...)`; `apps/chat-api/src/common/utils/tests/log-safe-lint.spec.ts`
proves it. Build-time scripts that are not part of the running server
(`apps/chat-api/src/openapi-spec.ts`, `apps/chat-api/src/managed-config-schema.ts`) are out of scope.

#### Scenario: Thrown error logged as a summary
- **WHEN** a DIAL Core call throws `TypeError('fetch failed')` that also carries request headers
- **THEN** the logger receives `DIAL Core is unreachable during <context>: TypeError: fetch failed`
  and the redacted stack, and no part of the headers

#### Scenario: Unreachable upstream keeps its cause
- **WHEN** a DIAL Core call throws `TypeError('fetch failed', { cause })` whose `cause` has the code
  `ECONNREFUSED`
- **THEN** the summary ends in `[cause=ECONNREFUSED]`, followed by the cause's redacted message when
  it has one

#### Scenario: Unmapped exception keeps a redacted stack
- **WHEN** an exception that is not an `HttpException`, and whose message carries a `Bearer`
  credential, reaches the global exception filter
- **THEN** the error line is `Unhandled exception: <summary>` with the stack as its second argument,
  and the credential is redacted in both

#### Scenario: Upstream error body logged as a summary
- **WHEN** DIAL Core answers `400` with `{ "error": { "message": "Bad input", "code": "bad" } }`
  and other fields
- **THEN** the warning reads `DIAL Core error body for <context>: message=Bad input, code=bad` and
  contains none of the other fields

### Requirement: Request duration and count metric
The application SHALL record an HTTP server request duration histogram, in seconds, attributed by
HTTP method, normalized route template, and response status code, replacing the monitoring TODOs
in `MetricsInterceptor`. The histogram covers requests that reach `MetricsInterceptor`, which runs
after middleware, guards and route matching; it records when the handler's observable emits or
errors, not on the response's `finish`. A request rejected before the interceptor runs, by a guard
(for example `401`/`403`), by middleware, or by the not-found handler for a path that matches no
route (`404`), SHALL NOT be expected on this histogram. Those requests are observed by
`dial.chat.http.response.duration` (see the `bff-http-lifecycle-metrics` capability), where an
unmatched path carries the bounded `http.route` literal `unmatched`.

#### Scenario: Successful request recorded
- **WHEN** metrics are enabled and a client completes a successful request to a versioned business
  route
- **THEN** a data point is recorded on the request duration histogram with attributes for the
  request's HTTP method, matched route template, and response status code

#### Scenario: Errored request recorded exactly once
- **WHEN** metrics are enabled and a request handler throws an exception
- **THEN** exactly one data point is recorded on the request duration histogram for that request,
  with the thrown error's status code

#### Scenario: Requests rejected before the interceptor are observed by the lifecycle metric
- **WHEN** metrics are enabled and a request is rejected by a guard, or requests a path that does
  not match any registered Nest route or static-asset path
- **THEN** no data point is recorded on the request duration histogram for that request
- **AND** `dial.chat.http.response.duration` records exactly one terminal data point for it, with
  `http.route` set to the bounded literal `unmatched` for the unmatched path

#### Scenario: Interceptor without a route template uses bounded fallback
- **WHEN** `MetricsInterceptor` handles a request that carries no matched route template, or only
  Nest's not-found template
- **THEN** the recorded data point's route attribute is the bounded literal `unmatched` rather than
  the raw requested path

### Requirement: Health check excluded from HTTP request metrics
The application SHALL NOT record an `http.server.request.duration` data point for requests to the
health-check endpoint, so infrastructure probe traffic (e.g. a Kubernetes liveness/readiness
probe polling every few seconds) does not pollute business-request dashboards, alerting, or
percentile calculations. This mirrors the health endpoint's existing exclusion from tracing
(`ignoreIncomingRequestHook`) — both exclusions are driven by the same shared path list
(`telemetry/excluded-paths.ts`) so the two signals cannot silently drift apart.

#### Scenario: Health check not recorded
- **WHEN** metrics are enabled and a client sends `GET /api/health`
- **THEN** no data point is recorded on the request duration histogram for that request
- **AND** the request is still logged as before (this exclusion only affects the metrics
  histogram, not `MetricsInterceptor`'s existing log line)

### Requirement: No high-cardinality metric or span attributes
The application SHALL NOT use raw URLs, query strings, conversation IDs, deployment IDs, user IDs,
or other unbounded values as metric attribute values or span names.

#### Scenario: Route template used instead of raw path
- **WHEN** a client requests `/api/v1/conversations/abc-123-def-456`
- **THEN** the recorded metric's route attribute is the route template (e.g.
  `/api/v1/conversations/:id`), not the literal path containing the conversation id

### Requirement: No duplicate HTTP metric sources
The application SHALL have exactly one emitter of `http.server.request.duration`:
`MetricsInterceptor` (`apps/chat-api/src/common/interceptors/metrics.interceptor.ts`), recording on
the `dial-chat-api` meter declared in `apps/chat-api/src/telemetry/http-metrics.ts`.
`@opentelemetry/instrumentation-http` records its own `http.server.request.duration` on every
instrumented inbound request and offers no configuration option to stop. The OpenTelemetry SDK
set up in `apps/chat-api/src/telemetry/otel-sdk.ts` SHALL therefore register a metric view that
applies the `DROP` aggregation to the instrument `http.server.request.duration` of the meter
`@opentelemetry/instrumentation-http`, selecting by both meter name and instrument name so the
application's own histogram of the same name is kept. The view SHALL NOT drop any other
instrument of that meter: its `http.client.request.duration` histogram, and the instrumentation's
spans and trace propagation, stay as they are. `http.client.request.duration` has two disjoint
sources, both kept: `@opentelemetry/instrumentation-http` for outbound calls through Node's
`http`/`https` client (for example `openid-client`), and `@opentelemetry/instrumentation-undici`
for outbound `fetch` calls, which carry the DIAL Core and other first-party upstream traffic.

Neither `http.server.request.duration` nor the `dial.chat.http.*` instrument family
(`requests.started`, `requests.active`, `response.duration` — see the `bff-http-lifecycle-metrics`
capability) SHALL record more than one terminal data point for the same request within its own
family. The `dial.chat.http.*` family is a distinct, differently scoped instrument set. It
observes the complete HTTP transport lifecycle rather than Nest handler settlement, and its
existence SHALL NOT be read as violating this requirement: it exists alongside
`http.server.request.duration`, not in place of it.

#### Scenario: Single source of http.server.request.duration
- **WHEN** metrics are enabled
- **THEN** `MetricsInterceptor`'s histogram is the only emitter of `http.server.request.duration`
  data points for the application

#### Scenario: Scrape after an inbound request has one server-duration family
- **WHEN** metrics are enabled with `OTEL_METRICS_EXPORTER=prometheus` and a client completes a
  request to a routed, non-excluded endpoint that reaches `MetricsInterceptor` (it is not
  rejected earlier by a guard, middleware or the not-found handler)
- **THEN** every `http_server_request_duration` series in the scrape carries
  `otel_scope_name="dial-chat-api"`
- **AND** the `http_server_request_duration_count` of that request's route, method and status is
  `1`
- **AND** the scrape contains exactly one `# TYPE http_server_request_duration` line
- **AND** no `http_server_request_duration` series carries
  `otel_scope_name="@opentelemetry/instrumentation-http"`

#### Scenario: Instrumentation client histogram and tracing kept
- **WHEN** metrics are enabled and the application makes an outbound call through Node's
  `http`/`https` client while handling a request
- **THEN** the scrape contains an `http_client_request_duration` series with
  `otel_scope_name="@opentelemetry/instrumentation-http"`
- **AND** the inbound and outbound spans and the outbound `traceparent` header are produced as
  before

#### Scenario: Instrumentation server histogram dropped by an SDK view
- **WHEN** the OpenTelemetry SDK is initialized
- **THEN** it receives a metric view that selects meter `@opentelemetry/instrumentation-http` and
  instrument `http.server.request.duration` with the `DROP` aggregation
- **AND** the only HTTP-duration emitters in the application are `MetricsInterceptor`, the
  `dial.chat.http.*` instrument family, and `http.client.request.duration` for outbound calls
  from `@opentelemetry/instrumentation-http` (Node `http`/`https`) and
  `@opentelemetry/instrumentation-undici` (`fetch`)

#### Scenario: dial.chat.http.* coexists without duplicating http.server.request.duration
- **WHEN** metrics are enabled and a request completes
- **THEN** `http.server.request.duration` records at most one data point for it
- **AND** `dial.chat.http.response.duration` independently records at most one data point for it
- **AND** neither instrument's data point is derived from or duplicates the other's recording
  logic

### Requirement: Runtime gauges follow metrics enablement and lifecycle
The telemetry bootstrap SHALL register runtime memory and active-operation collection callbacks
after SDK startup only when at least one metrics exporter is enabled. Runtime gauges SHALL use
the existing metric readers and SHALL NOT introduce a separate sampling timer, environment
variable, or HTTP endpoint. Shutdown SHALL remove the collection callbacks.

#### Scenario: Metrics enabled independently of traces and logs
- **WHEN** the application starts with `OTEL_SDK_DISABLED=false`,
  `OTEL_METRICS_EXPORTER=prometheus`, `OTEL_TRACES_EXPORTER=none`, and `OTEL_LOGS_EXPORTER=none`
- **THEN** the existing Prometheus listener exposes the runtime gauges
- **AND** trace and log export remain disabled

#### Scenario: Runtime observations disabled
- **WHEN** the SDK is disabled or `OTEL_METRICS_EXPORTER=none`
- **THEN** runtime collection callbacks are not registered
- **AND** metric collection does not sample process memory

#### Scenario: Runtime collection stops on shutdown
- **WHEN** the telemetry shutdown routine runs
- **THEN** runtime collection callbacks are removed

### Requirement: Memory observed inside the serving Node.js process
The application SHALL expose the observable gauge `dial.chat.process.memory` with unit `B`,
exported by Prometheus as `dial_chat_process_memory`. Each collection SHALL call
`process.memoryUsage()` once in the Node.js process serving Nest requests and observe five
points using the fixed `kind` values `rss`, `heap_used`, `heap_total`, `external`, and
`array_buffers`, respectively mapped to `rss`, `heapUsed`, `heapTotal`, `external`, and
`arrayBuffers`. The values SHALL be reported independently without summation because
`arrayBuffers` is included in `external` and the memory categories overlap.

#### Scenario: One consistent memory sample per collection
- **WHEN** a metric reader collects runtime gauges
- **THEN** all five memory points come from one `process.memoryUsage()` result
- **AND** each point reports the corresponding byte value with its fixed `kind` attribute

### Requirement: Outstanding SSE operations observed by lifecycle

The application SHALL expose the observable gauge `dial.chat.sse.active`, exported by Prometheus as `dial_chat_sse_active`, with only the fixed `kind` values `client_channel`, `conversation_watch`, `generation_attach`, and `conversation_titles`. Client-channel subscribe and conversation-watch operations SHALL count from before asynchronous setup until their handlers settle. Generation attach operations SHALL count until subscription cleanup, including after the handler returns. Title-stream operations SHALL count from admission through request-owned asynchronous cleanup, including pending queue/read detachment. Cleanup SHALL release each operation's contribution at most once. Ordinary completion-response delivery SHALL NOT contribute to this SSE gauge. Ownership SHALL be tracked through `apps/chat-api/src/telemetry/runtime-metrics.ts`.

#### Scenario: Subscribe or watch setup is pending

- **WHEN** a client-channel subscription or conversation watch is awaiting upstream setup
- **THEN** its kind's gauge includes the operation
- **AND** a client disconnect alone does not remove it while the asynchronous handler is pending

#### Scenario: Subscribe or watch settles

- **WHEN** the asynchronous handler completes or fails
- **THEN** its contribution is removed exactly once

#### Scenario: Attached generation outlives the handler

- **WHEN** a generation attach handler returns with its subscription still active
- **THEN** `generation_attach` continues to include that subscription
- **AND** its contribution is removed exactly once when subscription cleanup runs

#### Scenario: Shutdown releases attached generation subscriptions

- **WHEN** the application shuts down with registered generations and attached subscriptions
- **THEN** the generations emit a stopped terminal event
- **AND** the attached subscriptions run their cleanup and release their gauge contributions

#### Scenario: Title stream is still cleaning up

- **WHEN** its HTTP connection closes but request-owned cancellation has not settled
- **THEN** `conversation_titles` includes the operation until cleanup settles
- **AND** repeated close/abort/finally paths remove its contribution only once

### Requirement: Generation gauge reflects the physical registry

The application SHALL expose the observable gauge `dial.chat.generations.active`, exported by
Prometheus as `dial_chat_generations_active`, with exactly one bounded application attribute
`state`, taking only the fixed generation lifecycle values `active`, `cancel_requested`,
`finalizing`, and `settling`. It SHALL report the number of entries physically retained in the
generation registry, broken down by that state and including entries that are cancelling,
finalizing, or retained pending an unsettled persistence write. Entry insertion, removal,
replacement, and shutdown SHALL keep the gauge consistent with registry ownership. The gauge
SHALL NOT claim to count upstream tasks that outlive their registry entries.

A released entry contributes nothing, so the `released` lifecycle value SHALL NOT be reported.

A falling gauge value SHALL NOT be documented or interpreted as evidence that conversations were
durably persisted. It reports retention only. `state="settling"` specifically means an entry whose
terminal write has not settled within the finalization bound and which therefore still owns its
registry key — the operational signal that ownership is being retained, as
`generation-registry` requires.

The gauge SHALL continue to carry no user, conversation, deployment, session, or Kubernetes pod
identifier, and its instrumentation SHALL continue to retain no request, credential, stream, or
per-user key.

#### Scenario: Generation remains registered during persistence
- **WHEN** a stopped or aborted generation is still registered while persistence is pending
- **THEN** it continues to contribute to the generation gauge, reported as `state="finalizing"`

#### Scenario: A retained entry awaiting an unsettled write is distinguishable from live work
- **GIVEN** a generation's terminal write has not settled within the finalization bound
- **WHEN** runtime metrics are collected
- **THEN** the entry is reported as `state="settling"` and is not counted as `state="active"`

#### Scenario: Registry entry released or replaced
- **WHEN** an entry is removed on completion, error, stale cancellation reaching settlement, or shutdown
- **THEN** the removed entry no longer contributes to the gauge
- **AND** a new entry registered for the same registry key after release does not double count the key

#### Scenario: A falling gauge is not evidence of successful persistence
- **WHEN** the gauge value decreases
- **THEN** neither the metric description nor the operational documentation asserts that the corresponding conversations were durably persisted

#### Scenario: Runtime metrics do not contain unbounded identifiers
- **WHEN** runtime memory and active-operation gauges are collected
- **THEN** their application attributes contain only the specified fixed `kind` and `state` values, where applicable
- **AND** they contain no user, conversation, deployment, or Kubernetes pod identifiers

### Requirement: Title delivery and Core-read latency are measured separately

The BFF SHALL expose the following OpenTelemetry instruments under the existing metrics exporter enablement:

| Instrument                                            | Type / unit         | Measurement                                                                                     |
| ----------------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------- |
| `dial.chat.conversation_titles.first_result.duration` | Histogram / seconds | Stream admission to the first successful title frame accepted by the response writer            |
| `dial.chat.conversation_titles.read.duration`         | Histogram / seconds | Actual SDK title-body read duration, once per coalesced read, with fixed `outcome: success, failed, cancelled` |
| `dial.chat.conversation_titles.queue.duration`        | Histogram / seconds | Global read admission duration, with fixed `outcome: admitted, rejected, cancelled`             |
| `dial.chat.conversation_titles.results`               | Counter             | Item outcome frames accepted by the writer, with fixed `outcome: resolved, unavailable, failed` |

The three histograms SHALL use the explicit seconds boundaries `CONVERSATION_TITLE_DURATION_BOUNDARIES` in `apps/chat-api/src/telemetry/conversation-title-metrics.ts` (5 ms to 60 s) rather than SDK defaults; changing them SHALL use a new metric name. First-result latency SHALL record once only for a stream that delivers a title; an unavailable/error-only stream SHALL not manufacture a zero-latency success. These metrics SHALL have no ID/title/token/user/deployment/URL labels and SHALL retain no request or credential objects. Metrics failures SHALL not change request behavior. Overall HTTP response duration SHALL retain its existing meaning and SHALL not be relabeled as time to first title. No browser analytics or new feature flag SHALL be introduced.

#### Scenario: One fast and one slow title

- **WHEN** the first title is emitted while a second read is still pending
- **THEN** first-result latency is recorded immediately and independently of eventual response duration

#### Scenario: Two streams coalesce an upstream read

- **WHEN** two streams share one actual SDK read and both deliver its title
- **THEN** read duration is recorded once, while each stream records its own emitted outcome and first-result timing when applicable

#### Scenario: No title can be delivered

- **WHEN** a stream emits only unavailable/error outcomes or closes before its first title
- **THEN** no successful first-result sample is recorded, and cleanup/lifecycle instrumentation still settles

### Requirement: OpenTelemetry packages declared where they are imported

Every workspace project that imports an `@opentelemetry/*` package, whether as a value or as a type only, SHALL declare that package in its own `package.json`. Production source imports go in `dependencies`, and imports made only from specs go in `devDependencies`. It SHALL NOT rely on the package arriving transitively through another `@opentelemetry/*` dependency. An experimental (`0.x`) package SHALL be declared at the same `^0.<minor>.0` range as the other experimental OpenTelemetry packages in that manifest, and a stable package at the same `^<major>.<minor>.0` range as the other stable ones. A project SHALL NOT declare an `@opentelemetry/*` package that none of its files import. A package that the SDK pulls in transitively stays installed without a declaration. This applies today to `apps/chat-api/package.json` and `apps/mcp-app-sandbox/package.json`. Both import the `Instrumentation` type from `@opentelemetry/instrumentation` in `src/telemetry/otel-sdk.ts`, so both declare it in `dependencies`. `apps/chat-api` imports nothing from `@opentelemetry/sdk-trace-node`, so it does not declare it.

#### Scenario: Type-only import is declared

- **WHEN** `apps/chat-api/src/telemetry/otel-sdk.ts` or `apps/mcp-app-sandbox/src/telemetry/otel-sdk.ts` imports a type from `@opentelemetry/instrumentation`
- **THEN** the `dependencies` of that app's `package.json` list `@opentelemetry/instrumentation` at the range of the app's other experimental OpenTelemetry packages
- **AND** `npm run knip` reports no unlisted `@opentelemetry/*` import in either app

#### Scenario: Transitive-only package is not declared

- **WHEN** no file of `apps/chat-api` imports `@opentelemetry/sdk-trace-node`
- **THEN** `apps/chat-api/package.json` does not declare it
- **AND** `package-lock.json` still installs it as a dependency of `@opentelemetry/sdk-node`, so tracing behaves exactly as before

