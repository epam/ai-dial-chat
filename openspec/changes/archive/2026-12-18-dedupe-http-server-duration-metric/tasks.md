Slicing strategy: risk-first, one vertical slice. Prove the view against a real
`HttpInstrumentation` and a Prometheus scrape first, then wire it into the SDK and update the docs.
Rules for chat-api work: `apps/chat-api/AGENTS.md`.

## 1. Metric view and end-to-end proof

- [x] 1.1 In `apps/chat-api/src/telemetry/otel-sdk.ts`, export `HTTP_INSTRUMENTATION_SCOPE`
  (`'@opentelemetry/instrumentation-http'`) and `buildMetricViews(): ViewOptions[]`. The builder
  returns one view: `meterName: HTTP_INSTRUMENTATION_SCOPE`,
  `instrumentName: METRIC_HTTP_SERVER_REQUEST_DURATION` (from `@opentelemetry/semantic-conventions`),
  `aggregation: { type: AggregationType.DROP }`. Add a block comment that says why both selectors
  are needed and that the library has no metrics switch (design D1). Import only from
  `@opentelemetry/sdk-metrics` and `@opentelemetry/semantic-conventions`.
  - Verification: `npm exec nx lint chat-api`.
- [x] 1.2 Add `apps/chat-api/src/telemetry/tests/http-metric-dedup.integration.spec.ts` (design D3),
  following `trace-propagation.spec.ts` and `prometheus-endpoint.spec.ts`. It covers: real
  `HttpInstrumentation` with a `MeterProvider` built from `buildMetricViews()` and the Prometheus
  reader from `buildMetricReaders`; a minimal Nest app with `MetricsInterceptor` as a global
  interceptor; one inbound request whose handler makes one outbound `http` call to a local
  upstream; a loopback scrape. Tests (behavior-named):
  - `it('exports http_server_request_duration only from the dial-chat-api meter')`: every
    sample has `otel_scope_name="dial-chat-api"`, and there is exactly one
    `# TYPE http_server_request_duration` line;
  - `it('keeps the instrumentation http_client_request_duration for outbound calls')`;
  - `it('selects the meter name the installed HttpInstrumentation reports')`:
    `HTTP_INSTRUMENTATION_SCOPE === new HttpInstrumentation({ enabled: false }).instrumentationName`.
  Clean up the instrumentations, `metrics.disable()`, the exporter and the servers in `afterAll`.
  - Verification: `npm run test:file -- apps/chat-api/src/telemetry/tests/http-metric-dedup.integration.spec.ts`
    and `npm run test:file -- apps/chat-api/src/telemetry/tests/trace-propagation.spec.ts`
    (unchanged, still green).
- [x] 1.3 Pass `views: buildMetricViews()` to `new NodeSDK(...)` in `initializeOpenTelemetry`
  (`apps/chat-api/src/telemetry/otel-sdk.ts`). In
  `apps/chat-api/src/telemetry/tests/otel-sdk-runtime.spec.ts`, capture the `NodeSDK` mock's
  constructor options and add `it('passes the metric views that drop the instrumentation server histogram to the SDK')`.
  - Verification: `npm run test:file -- apps/chat-api/src/telemetry/tests/otel-sdk-runtime.spec.ts`,
    then `npm run verify:changed`, then `npm exec nx build chat-api`, because the telemetry entry
    chunk is guarded at build time.

## 2. Docs

- [x] 2.1 In `docs/observability.md` "Metric contracts", note that
  `http_server_request_duration` comes only from the `dial-chat-api` scope (the
  `@opentelemetry/instrumentation-http` server histogram is dropped by an SDK view), and list the
  retained `http_client_request_duration_{bucket,sum,count}` with its labels. In the chat-api
  telemetry section of `apps/chat-api/README.md` (where `HttpInstrumentation` is described), add
  one sentence on the view and on using `dial_chat_http_response_duration` to count requests
  rejected before Nest interceptors run.
  - Verification: `npm run validate:docs`.

## 3. Close

- [x] 3.1 Run the existing-spec conformance gate (`node scripts/spec-impact.mjs --json --base origin/development`)
  and confirm the modified `observability-telemetry` requirement and the other candidate specs
  hold. Then run `npm run validate:specs`, `openspec validate dedupe-http-server-duration-metric`,
  and one `npm run verify:full`.
  - Result (2026-12-18, Windows, after `npm ci`):
    - Existing specs: 5 checked (`observability-telemetry`, `bff-http-lifecycle-metrics`,
      `bff-auth-session-metrics`, `bff-overview-dashboard`, `mcp-app-proxy-api`), no violation.
      `spec-impact` listed none, because nothing was committed yet, so the candidates were found
      by grepping the changed names.
    - `validate:specs` (0 errors) and `openspec validate --strict` pass.
    - `verify:full`: `typecheck:full` and lint pass. Three failures are unrelated to this change
      and reproduce without it:
      - `format:check` fails on 18 unmodified `.github/instructions/*.md` files;
      - a `chat-hooks` test (`deployment-endpoint-url.spec.ts`) spawns `/bin/sh`, which Windows
        does not have;
      - the `chat-api` vitest threads run aborts without a summary under nx, also on a tree
        without this change. With `--pool=forks` the suite passes 13740 of 13741; the one failure,
        a concurrency test in `usage-history.service.rollup.spec.ts`, passes on its own.
    - The change's own specs pass. The `chat-api` build passes, and a scrape of the built bundle
      shows one `http_server_request_duration` family, all from `dial-chat-api`.

## 4. Review follow-up

- [x] 4.1 Spec scope: `MetricsInterceptor` records only requests that reach it. The delta spec
  modifies "Request duration and count metric": guard rejections and unmatched paths are observed
  by `dial.chat.http.response.duration`, and the never-recorded scenario "Unmatched route uses
  bounded fallback" is replaced. The scrape scenario of "No duplicate HTTP metric sources" is
  limited to requests that reach the interceptor and asserts a count of `1`. No runtime change.
- [x] 4.2 `apps/chat-api/src/telemetry/tests/http-metric-dedup.integration.spec.ts` asserts
  `http_server_request_duration_count` for `/ping` is `1` (verified to fail when the request is sent
  twice). The comment now says when each source records (interceptor `tap` vs. span close on
  `finish`), and the scrape also waits for supertest's own client point.
  - Verification: `npm run test:file -- apps/chat-api/src/telemetry/tests/http-metric-dedup.integration.spec.ts`.
- [x] 4.3 `http.client.request.duration` has two disjoint sources. `UndiciInstrumentation`
  (0.33.0) records it for `fetch` under `@opentelemetry/instrumentation-undici`, next to
  `instrumentation-http` for Node `http`/`https`. The delta spec ("No duplicate HTTP metric
  sources": description and emitter list) and the new `docs/observability.md` section "HTTP
  duration sources" name both scopes.
- [x] 4.4 The "rejected before the interceptor" scenario is now tested.
  `http-metric-dedup.integration.spec.ts` sends a guard-rejected (`403`) and an unmatched (`404`)
  request and asserts that no `http_server_request_duration` series has those statuses; this test
  also fails without the view. `http-lifecycle.integration.spec.ts` asserts that the guard and
  unmatched cases record exactly `1` on `dial.chat.http.response.duration` instead of `find`.
- [x] 4.5 The count test is renamed to "records the routed request once on the dial-chat-api
  histogram", which is what it checks.
  - Verification: `npm run test:file -- apps/chat-api/src/telemetry/tests/http-metric-dedup.integration.spec.ts apps/chat-api/src/telemetry/tests/http-lifecycle.integration.spec.ts apps/chat-api/src/telemetry/tests/otel-sdk-runtime.spec.ts apps/chat-api/src/telemetry/tests/trace-propagation.spec.ts`.
