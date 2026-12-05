## ADDED Requirements

### Requirement: One shared telemetry bootstrap for both servers
`apps/chat-api` and `apps/mcp-app-sandbox` SHALL start, configure and shut down OpenTelemetry through the single library `libs/server-telemetry` (`@epam/ai-dial-server-telemetry`). Neither app SHALL keep its own copy of `OTEL_*` parsing, SDK assembly, bounded shutdown or the Nest shutdown provider: `parseOtelConfig`, `SingleSignalExporter`, `MetricsExporter`, `startOpenTelemetry`, `shutdownOpenTelemetry`, `createTelemetryPathFilter` and `TelemetryShutdownService` SHALL be defined only in `libs/server-telemetry/src`.

The library SHALL NOT read `process.env`. Each app's `src/telemetry/otel-sdk.ts` SHALL pass `process.env` and the app-owned values to `startOpenTelemetry`:

| Option | `apps/chat-api` | `apps/mcp-app-sandbox` |
| --- | --- | --- |
| default `service.name` / `service.version` | its `package.json` `name` / `version` | its `package.json` `name` / `version` |
| requests excluded from tracing | `/api/health`, `/metrics`, exact match on the raw URL | `/metrics`, query string ignored |
| instrumentations beyond HTTP server/client | Undici | none |
| after the SDK starts with metrics enabled | start runtime metrics | nothing |
| before shutdown | stop upstream request timing, then runtime metrics | nothing |
| SDK start failure | rethrown | logged, app continues without telemetry |

Additional instrumentations SHALL be created only after the SDK is found enabled, so that a disabled SDK patches no module.

RTL: none. Feature flag: none (gated by `OTEL_SDK_DISABLED`). i18n: none. Memoisation: none. Accessibility: none. Cache: none.

#### Scenario: No duplicated bootstrap remains
- **WHEN** `apps/chat-api/src` and `apps/mcp-app-sandbox/src` are searched after the change
- **THEN** neither defines `parseOtelConfig`, `SingleSignalExporter`, `MetricsExporter`, `shutdownOpenTelemetry` or `TelemetryShutdownService`
- **AND** `npm run validate:lib-duplicates` passes

#### Scenario: Disabled SDK constructs nothing in either app
- **WHEN** either app starts with no `OTEL_*` variable set
- **THEN** no SDK, exporter, processor, instrumentation or Prometheus listener is constructed
- **AND** chat-api's Undici instrumentation factory is not called

#### Scenario: Per-app service identity
- **WHEN** the SDK is enabled and `OTEL_SERVICE_NAME` is unset
- **THEN** chat-api reports `service.name` `@epam/chat-api` and the sandbox reports `service.name` `mcp-app-sandbox`, each with its own package version

#### Scenario: Per-app excluded paths
- **WHEN** tracing is enabled and the sandbox receives `GET /metrics?x=y`
- **THEN** no server span is created
- **AND WHEN** chat-api receives `GET /api/health`
- **THEN** no server span is created, as before

#### Scenario: Per-app start-failure policy
- **WHEN** constructing or starting the Node SDK throws
- **THEN** chat-api's bootstrap rethrows the error
- **AND** the sandbox logs `OpenTelemetry failed to start; continuing without it` and starts without telemetry

## MODIFIED Requirements

### Requirement: Telemetry initialization order
The OpenTelemetry SDK bootstrap SHALL execute before any Nest, Express, or outbound HTTP/fetch
client module is loaded, so that HTTP and Undici instrumentation can patch Node's core modules
before they are first used. This SHALL hold in both `apps/chat-api` and `apps/mcp-app-sandbox`,
with the shared library bundled into each app's `dist/main.js` rather than loaded at runtime from
`node_modules`.

#### Scenario: Bootstrap import position
- **WHEN** `apps/chat-api/src/main.ts` is loaded
- **THEN** the telemetry bootstrap module is the first import in the file, preceding
  `reflect-metadata`, `@nestjs/common`, `cookie-parser`, `helmet`, and the application module

#### Scenario: Sandbox bootstrap import position
- **WHEN** `apps/mcp-app-sandbox/src/main.ts` is loaded
- **THEN** the telemetry bootstrap module is the first import in the file, preceding
  `@nestjs/common`, `@nestjs/core`, `helmet`, and the application module

#### Scenario: Shared library is inlined in the bundle
- **WHEN** either app is built with `nx build`
- **THEN** its `dist/main.js` contains the shared library's code and no runtime `require` of
  `@epam/ai-dial-server-telemetry`
- **AND** the library module is evaluated before `@nestjs/core`

#### Scenario: Outbound propagation available on first request
- **WHEN** the SDK is enabled and the application handles its first inbound HTTP request that
  triggers an outbound HTTP or fetch call
- **THEN** the outbound call carries a W3C `traceparent` header derived from the inbound request's
  trace context

### Requirement: Graceful shutdown of telemetry processors
The application SHALL flush and shut down trace, metric, and log processors when the Nest
application receives a shutdown signal, bounded by an internal timeout so a hung exporter cannot
block process termination. The timeout timer SHALL be cleared once shutdown settles, so it never
holds the process open after a fast flush.

#### Scenario: Normal shutdown
- **WHEN** the Nest application shuts down (e.g. on `SIGTERM`)
- **THEN** the telemetry shutdown routine is invoked via Nest's `OnApplicationShutdown` lifecycle
- **AND** it resolves before the process exits

#### Scenario: Slow exporter during shutdown
- **WHEN** a configured exporter takes longer than the internal shutdown timeout to flush
- **THEN** the shutdown routine resolves once the timeout elapses instead of waiting indefinitely

#### Scenario: Fast shutdown leaves no pending timer
- **WHEN** the SDK shutdown resolves before the timeout
- **THEN** the shutdown routine resolves and no timeout timer remains scheduled
