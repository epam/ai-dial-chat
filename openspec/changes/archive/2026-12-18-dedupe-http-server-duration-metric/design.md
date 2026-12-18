## Context

`apps/chat-api/src/telemetry/otel-sdk.ts` builds a `NodeSDK` from small exported builders
(`buildResource`, `buildInstrumentations`, `buildSpanProcessors`, `buildLogRecordProcessors`,
`buildMetricReaders`). `buildInstrumentations` registers `HttpInstrumentation` for spans,
`traceparent` propagation and the `http.client.request.duration` histogram, and
`UndiciInstrumentation` for `fetch`.

`MetricsInterceptor` (`apps/chat-api/src/common/interceptors/metrics.interceptor.ts`) records the
application's `http.server.request.duration` on the `dial-chat-api` meter
(`apps/chat-api/src/telemetry/http-metrics.ts`), labelled with the matched route template.

`@opentelemetry/instrumentation-http@0.223.0` always creates and records its own
`http.server.request.duration` on the `@opentelemetry/instrumentation-http` meter, with no
configuration switch (see `proposal.md` for the code path and the runtime scrape). The app-level
rules for chat-api live in `apps/chat-api/AGENTS.md`. This change touches only telemetry bootstrap
and adds no endpoint, env variable or DTO.

## Goals / Non-Goals

**Goals:**

- One emitter of `http.server.request.duration`: `MetricsInterceptor`.
- Keep everything else `HttpInstrumentation` produces: spans, propagation,
  `http.client.request.duration`.
- A test that fails if a dependency upgrade renames the library's meter or instrument and the
  duplicate silently comes back.

**Non-Goals:**

- Changing `MetricsInterceptor`, its labels, or the `dial.chat.http.*` family.
- `apps/mcp-app-sandbox` telemetry, which has a single source already.

## Decisions

### D1. Drop the library histogram with an SDK View, selected by meter and instrument name

Add an exported builder next to the existing ones:

```ts
export const HTTP_INSTRUMENTATION_SCOPE = '@opentelemetry/instrumentation-http';

export const buildMetricViews = (): ViewOptions[] => [
  {
    meterName: HTTP_INSTRUMENTATION_SCOPE,
    instrumentName: METRIC_HTTP_SERVER_REQUEST_DURATION,
    aggregation: { type: AggregationType.DROP },
  },
];
```

and pass `views: buildMetricViews()` to `new NodeSDK(...)` in `initializeOpenTelemetry`.

- The selector needs **both** `meterName` and `instrumentName`. An instrument name alone would
  also drop `MetricsInterceptor`'s histogram, which uses the same name on the `dial-chat-api` meter.
- `METRIC_HTTP_SERVER_REQUEST_DURATION` comes from `@opentelemetry/semantic-conventions`, which the
  file already imports, and is the constant the instrumentation itself uses. No string is copied.
- `AggregationType`/`ViewOptions` come from `@opentelemetry/sdk-metrics`, which is already an
  import of this module, so the entry-chunk rule in `tools/webpack-telemetry-entry-guard.cjs` is
  unaffected.
- The view applies to every reader (Prometheus and OTLP), because NodeSDK hands views to the single
  `MeterProvider`.

Alternatives: dropping the series at the exporter or the collector (operator burden, no help for
the in-process scrape); wrapping or patching the instrumentation's private `_recordServerDuration`
(breaks on upgrade, touches internals); making the library the single source (loses `http.route`,
needs a breaking delta spec). See `proposal.md` "Alternatives considered".

### D2. Guard the selector against upgrades in a test, not with runtime lookups

The scope string is a constant in `otel-sdk.ts`. Reading `new HttpInstrumentation().instrumentationName`
at runtime would construct a second instrumentation instance just to read a name. Instead, a test
asserts `HTTP_INSTRUMENTATION_SCOPE === new HttpInstrumentation({ enabled: false }).instrumentationName`
(verified true for 0.223.0). An upgrade that renames the scope then fails CI.

### D3. Prove the behavior with a real scrape, plus a wiring check

- **Integration spec** (new, `apps/chat-api/src/telemetry/tests/http-metric-dedup.integration.spec.ts`),
  following `trace-propagation.spec.ts` (real `HttpInstrumentation` registered with
  `registerInstrumentations`, a minimal Nest app, a local upstream server) and
  `prometheus-endpoint.spec.ts` (`buildMetricReaders` plus `getFreePort`, scrape over loopback).
  It builds a `MeterProvider` with `views: buildMetricViews()` and the Prometheus reader, sets it
  as the global provider, and hands it to the instrumentation. Then it boots a Nest app with
  `MetricsInterceptor` as a global interceptor, sends one inbound request to a routed endpoint
  whose handler makes one outbound `http` call to the local upstream, and scrapes. It asserts:
  - every `http_server_request_duration` sample carries `otel_scope_name="dial-chat-api"`;
  - exactly one `# TYPE http_server_request_duration` line exists;
  - an `http_client_request_duration` sample with
    `otel_scope_name="@opentelemetry/instrumentation-http"` exists.
  It also asserts the D2 scope equality. Cleanup follows the existing specs: disable the
  instrumentations, call `metrics.disable()`, shut down the exporter and close the servers.
- **Wiring check** in `otel-sdk-runtime.spec.ts`. Its `NodeSDK` mock currently ignores constructor
  arguments. Capture them and assert `views` equals `buildMetricViews()` when
  `initializeOpenTelemetry` runs. Without this, the integration spec would prove the view works,
  but not that the SDK receives it.

A negative control (without the view, the library series is present) is not added as a test. It
would only pin the library's current behavior and turn red the day the library stops emitting the
metric, which is harmless. The runtime evidence in `proposal.md` records it instead.

## Risks / Trade-offs

- [The library renames its meter or the stable-semconv instrument on upgrade, so the view stops
  matching and the duplicate returns] → the D2 equality test and the integration scrape both fail.
- [An operator query relied on the library's server series, for example to count 404s or guard
  rejections] → `dial_chat_http_response_duration` already covers the full transport lifecycle,
  including those requests. Release note in the proposal's Impact section.
- [A view that matched more than intended could drop `MetricsInterceptor`'s histogram] → the
  selector requires the meter name, and the integration spec asserts the `dial-chat-api` series is
  present.
- [Under the ESM bundle the instrumentation also patches modules loaded through the loader hook]
  → views act on the meter and are independent of how `http` was patched. The spec-level scenario
  "Outbound Node http/https calls instrumented in the ES module bundle" keeps guarding client
  metrics.

## Migration Plan

Ship in one commit with the docs update. No env or config change. Rollback is a revert.

## Open Questions

None blocking. Whether a strict Prometheus server rejects the current double `TYPE` block was not
verified. The fix removes the condition either way.
