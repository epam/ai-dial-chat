## MODIFIED Requirements

### Requirement: Telemetry initialization order
The OpenTelemetry SDK bootstrap SHALL execute before any Nest, HTTP adapter (Fastify), or outbound HTTP/fetch
client module is loaded, so that HTTP and Undici instrumentation can patch Node's core modules
before they are first used.

Because the application bundle is an ES module (see the `chat-api-backend` capability, "Nest
applications run as a native ES module bundle"), the CommonJS launcher `dist/main.js` SHALL
register `@opentelemetry/instrumentation`'s ESM loader hook (`hook.mjs`, backed by
`import-in-the-middle`) with `node:module`'s `register` before it imports `app.mjs`. The hook
SHALL be limited to the modules the instrumentations patch (`http`, `https`, `undici`) through
its `include` option, so it does not wrap every ES module the application loads. Inside
`app.mjs`, `main.ts` SHALL import the telemetry bootstrap module as its only static import and
SHALL load the application graph (`apps/chat-api/src/bootstrap.ts`: Nest, Fastify, the DIAL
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
- **AND** `./bootstrap`, which imports `reflect-metadata`, `@nestjs/common`,
  the Fastify adapter and its native plugins, and the application module, is loaded by a dynamic `import()` after it

#### Scenario: SDK starts before application packages are evaluated
- **WHEN** `node apps/chat-api/dist/main.js` starts with the SDK enabled
- **THEN** `sdk.start()` runs before `@nestjs/core`, `fastify`, `openid-client` or `undici` is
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
