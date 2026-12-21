## MODIFIED Requirements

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
