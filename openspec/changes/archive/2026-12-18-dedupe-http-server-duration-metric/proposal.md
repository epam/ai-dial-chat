## Why

chat-api exports `http.server.request.duration` from two meters at once. The intended source is
`MetricsInterceptor` (meter `dial-chat-api`). `@opentelemetry/instrumentation-http@0.223.0` adds a
second one (meter `@opentelemetry/instrumentation-http`). That breaks the `observability-telemetry`
requirement "No duplicate HTTP metric sources". The duplicate already exists on `development` and
does not depend on the CommonJS → ESM bundling change, where it was found.

Verified on 2026-12-18 against the built bundle (`node apps/chat-api/dist/main.js`, Prometheus
exporter). After `GET /api/v1/auth/providers` (200), `GET /api/v1/client-config` (400),
`GET /api/v1/celebrations` (503) and two unmatched paths (404), the scrape contained:

```text
# HELP http_server_request_duration Duration of HTTP server requests.
# TYPE http_server_request_duration histogram
http_server_request_duration_count{http_request_method="GET",url_scheme="http",network_protocol_version="1.1",http_response_status_code="404",otel_scope_name="@opentelemetry/instrumentation-http",…} 2
… 400, 200, 503 (error_type="503") series from the same scope …
# HELP http_server_request_duration Duration of inbound HTTP requests handled by the application.
# TYPE http_server_request_duration histogram
http_server_request_duration_count{http_request_method="GET",http_route="/api/v1/client-config",http_response_status_code="400",otel_scope_name="dial-chat-api",…} 1
… /api/v1/auth/providers 200, /api/v1/celebrations 503 …
```

Why the library records it: in `instrumentation-http@0.223.0`, `_updateMetricInstruments()` always
creates the stable-semconv `http.server.request.duration` and `http.client.request.duration`
histograms, and `_closeHttpSpan()` records on them for every request it instruments. The
`HttpInstrumentationConfig` has no option that turns the metrics off. So the existing scenario "HttpInstrumentation's own metrics feature is not enabled" rests on a feature
toggle that does not exist, and nothing in `apps/chat-api/src/telemetry/otel-sdk.ts` prevents the
second source.

Impact, corrected against the runtime evidence:

- **Double counting / mixed percentiles.** A query without an `otel_scope_name` filter sums both
  series and mixes their buckets. The two series also count different populations: the library
  counts requests rejected before Nest interceptors run (404s from the not-found handler, guard
  rejections such as 401), which `MetricsInterceptor` never sees. So the totals cannot be
  reconciled. The example dashboard (`docs/examples/dashboards/01-bff-http-handlers.json`)
  filters on `otel_scope_name="dial-chat-api"` and is not affected. Operator-written queries and
  alerts are.
- **Two metric families with one name in the exposition.** The Prometheus exporter writes two
  `# HELP`/`# TYPE` blocks for `http_server_request_duration`. Strict text-format parsers may
  reject a repeated `TYPE` line for the same family. This was not verified against a real
  Prometheus server here, so it is a risk, not a confirmed failure.
- **Not confirmed from the original report:** the library series does *not* ignore the
  `/api/health` exclusion (`ignoreIncomingRequestHook` in `buildInstrumentations` skips the span
  and therefore the data point; the health 200 was absent from the library series), and its labels
  are bounded (method, scheme, protocol version, status, `error_type`; no path or route). So it does
  not add cardinality.

## What Changes

- `apps/chat-api/src/telemetry/otel-sdk.ts` passes an SDK View to `NodeSDK` that applies the `DROP`
  aggregation to the instrument `http.server.request.duration` of the meter
  `@opentelemetry/instrumentation-http`. Nothing else from the instrumentation changes: server and
  client spans, `traceparent` propagation, and `http.client.request.duration` all stay.
- The `observability-telemetry` requirement "No duplicate HTTP metric sources" is reworded around
  the real mechanism, an SDK view that drops the library's server histogram, instead of an
  instrumentation metrics toggle that does not exist. It also gains scenarios for the scrape result
  and for the retained client histogram.
- New tests prove the deduplication end to end: real `HttpInstrumentation`, `MetricsInterceptor`
  and a Prometheus scrape. They also prove that `initializeOpenTelemetry` wires the views into the
  SDK.
- `docs/observability.md` and the chat-api README telemetry section say that the library's server
  histogram is dropped and its client histogram is kept.

Non-goals:

- Making `@opentelemetry/instrumentation-http` the single source and removing the metric from
  `MetricsInterceptor`. See "Alternatives".
- `apps/mcp-app-sandbox`. It registers `HttpInstrumentation` but has no own server histogram, so
  the library is its only source and nothing there is duplicated.
- The `dial.chat.http.*` lifecycle family (`bff-http-lifecycle-metrics`). It is unchanged.

Alternatives considered:

1. **SDK View with `DROP` (chosen).** A few lines in the SDK setup. Keeps route-template labels and
   the existing dashboards, and is easy to revert. Verified in a scratch harness against the
   installed `sdk-node@0.223.0` / `sdk-metrics@2.12.0`: with the view, the library's server series
   disappears, while `http.client.request.duration` and the `dial-chat-api` server series remain.
2. **Library as the single source.** Loses `http.route` (the library sees requests before routing),
   changes label names and populations that dashboards rely on, and needs a delta spec that
   removes `MetricsInterceptor` recording. Rejected as a larger, breaking change.
3. **Filter the duplicate in the collector or Prometheus relabeling.** Pushes the fix to every
   operator, and does nothing for the in-process exposition. Rejected.
4. **Remove `HttpInstrumentation`.** Loses inbound/outbound spans, propagation and client metrics
   that other requirements depend on. Rejected.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `observability-telemetry`: the requirement "No duplicate HTTP metric sources" now names the
  mechanism (an SDK view drops `@opentelemetry/instrumentation-http`'s `http.server.request.duration`
  and keeps its `http.client.request.duration`) and adds scrape-level scenarios. The behavior the
  requirement asks for is the same; only the false "toggle not enabled" scenario is replaced.
- `observability-telemetry`: the requirement "Request duration and count metric" now states its
  real scope, added after review. `MetricsInterceptor` records only requests that reach it, so
  guard rejections and unmatched paths (`404` from the not-found handler) get no point there; they
  are observed by `dial.chat.http.response.duration`. Its scenario "Unmatched route uses bounded
  fallback" described a point that is never recorded for an unmatched path. It is replaced by a
  scenario for the lifecycle metric and one for the interceptor's defensive `unmatched` fallback.
  Runtime code is unchanged; this aligns the spec with behavior that predates the change (verified
  on the built bundle: `404`s appear only in the lifecycle series).

## Impact

- Code: `apps/chat-api/src/telemetry/otel-sdk.ts` (model: the existing `buildMetricReaders` /
  `buildInstrumentations` builders in the same file). The webpack entry guard
  (`tools/webpack-telemetry-entry-guard.cjs`) still passes: the only imports are
  `@opentelemetry/sdk-metrics` (already imported) and `@opentelemetry/semantic-conventions`.
- Tests: a new integration spec under `apps/chat-api/src/telemetry/tests/` and an extension of
  `otel-sdk-runtime.spec.ts`.
- Docs: `docs/observability.md`, `apps/chat-api/README.md`.
- Operators: series with `otel_scope_name="@opentelemetry/instrumentation-http"` for
  `http_server_request_duration` stop appearing. A query or alert that relied on that scope (for
  example to count 404s or guard rejections) must switch to `dial_chat_http_response_duration`,
  which already observes the full transport lifecycle. Mention this in the release notes.
- No API, DTO, OpenAPI, i18n, UI, RTL, feature-flag or cache impact.
- Rollback: revert the commit. The view is the only runtime change, and removing it brings the
  library series back exactly as before.

## Acceptance criteria

- One inbound request to a routed, non-excluded endpoint produces `http_server_request_duration`
  series only with `otel_scope_name="dial-chat-api"`, and the scrape contains a single
  `# TYPE http_server_request_duration` line.
- An outbound call still produces `http_client_request_duration` from
  `@opentelemetry/instrumentation-http`, and inbound/outbound spans with `traceparent` propagation
  are unchanged (the existing `trace-propagation.spec.ts` passes unmodified).
- An automated test covers the deduplication and the SDK wiring of the views.
- The modified `observability-telemetry` requirement holds and `openspec validate` passes.
