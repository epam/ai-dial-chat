## Why

The OpenTelemetry bootstrap is copied between the two NestJS servers. `apps/chat-api/src/telemetry/otel-config.ts` and `apps/mcp-app-sandbox/src/telemetry/otel-config.ts` are byte-identical, `telemetry-shutdown.service.ts` is byte-identical, `otel-sdk.ts` is the same SDK assembly with drifted details, and `otel-config.spec.ts` / `otel-sdk-shutdown.spec.ts` are byte-identical in both apps' `telemetry/tests/`. The copies have already drifted in ways nobody chose (refactoring plan item B21, P3, audit of 2026-11-30):

| Concern | `apps/chat-api` | `apps/mcp-app-sandbox` |
| --- | --- | --- |
| Instrumentations | HTTP + Undici (`otel-sdk.ts:60`) | HTTP only |
| Excluded paths | `/api/health`, `/metrics`, exact match on the raw URL (`excluded-paths.ts:12`) | `/metrics`, query string stripped (`excluded-paths.ts:6`, `:14`) |
| `service.name` fallback | `packageJson.name \|\| 'chat-api'` | `packageJson?.name ?? 'mcp-app-sandbox'` |
| `service.version` | `packageJson.version` | `packageJson?.version ?? 'unknown'` |
| Prometheus host default | `OTEL_EXPORTER_PROMETHEUS_HOST ?? '127.0.0.1'` (`otel-sdk.ts:98`): an empty value binds every interface | `\|\| '127.0.0.1'` (`otel-sdk.ts:91`): an empty value stays on loopback |
| SDK start failure | thrown, so the process fails to boot | caught, logged with `console.error`, app continues (`otel-sdk.ts:124`) |
| Shutdown timer | left pending after a fast shutdown (`otel-sdk.ts:147`) | cleared in `finally` (`otel-sdk.ts:150`) |
| Lifecycle hooks | runtime metrics start after `sdk.start()`; upstream timing and runtime metrics stop before shutdown | none |
| Test-only exporter overrides | `buildSpanProcessors`/`buildLogRecordProcessors` accept one | not supported |

A fix to one copy (the Prometheus host fallback, the shutdown timer) does not reach the other. One module removes the drift.

## What Changes

- Add an internal, **unpublished** Nx library `libs/server-telemetry` (`@epam/ai-dial-server-telemetry`, tagged `type:backend`, no `publishable` tag, no build target, bundled from source into each app's webpack output). It holds the code both apps share: `OTEL_*` parsing (`parseOtelConfig`, `SingleSignalExporter`, `MetricsExporter`), resource/processor/reader builders, a path-filter factory, `startOpenTelemetry(options)`, `shutdownOpenTelemetry()` and the Nest `TelemetryShutdownService`.
- The lib never reads `process.env`. Each app's `src/telemetry/otel-sdk.ts` stays the first import of its `main.ts`, passes `process.env` and the app's own values (default service name and version from its `package.json`, the excluded paths, extra instrumentations as a factory, lifecycle hooks, start-error policy) into `startOpenTelemetry`, and re-exports what the app's other modules use.
- Each difference in the table becomes a bootstrap option with the app's current value, except two that are aligned on purpose (see Behaviour below).
- Delete `apps/mcp-app-sandbox/src/telemetry/{otel-config,excluded-paths,telemetry-shutdown.service}.ts` and `apps/chat-api/src/telemetry/{otel-config,telemetry-shutdown.service}.ts`; the sandbox's `otel-sdk.ts` and chat-api's `otel-sdk.ts`/`excluded-paths.ts` shrink to the per-app configuration. Duplicated specs move to the lib once (`otel-config.spec.ts`, `otel-sdk-shutdown.spec.ts`); app-specific specs stay in the app (chat-api runtime-metrics lifecycle, both apps' excluded-path sets).
- Retag `apps/mcp-app-sandbox` from `type:fixture` to `type:backend`. It is a deployed NestJS server, imports no workspace lib today, and `type:backend` may import only `type:backend`, so this needs **no** new `depConstraints` edge. `tools/module-boundaries.spec.mjs` gains probes for the new edges.
- Record a narrow isolation exception for the lib (it interprets the OpenTelemetry specification's `OTEL_*` variables from an `env` record the app passes in) in `.claude/rules/libs.md` and the AGENTS.md exception list.
- Docs in the same change: lib README, `docs/architecture.md` (tree, Libraries table, backend bootstrap bullet, Module boundary rules table), `apps/chat-api/README.md` and `apps/mcp-app-sandbox/README.md` observability sections, `docs/observability.md` if wording changes.

### Behaviour

Zero behaviour change for every variable, default, exporter, instrumentation, excluded path, resource attribute and the startup order, except two alignments that take the sandbox's stricter variant for chat-api, called out for review:

1. An empty `OTEL_EXPORTER_PROMETHEUS_HOST` falls back to `127.0.0.1` in chat-api too, instead of binding every interface. This matches the documented default and the "explicit opt-in" intent of `prometheus-metrics-endpoint`.
2. The shutdown timeout timer is cleared once shutdown settles, so a chat-api process is not held open by a pending timer after a fast flush.

The SDK start-failure policy stays per app (chat-api rethrows, the sandbox logs and continues). It becomes an `onStartError` option, not an alignment.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `observability-telemetry`: the bootstrap is shared by `apps/chat-api` and `apps/mcp-app-sandbox` through one library, with per-app parameters, initialization order kept per app, an empty Prometheus host treated as unset, and the shutdown timer cleared.
- `prometheus-metrics-endpoint`: an empty `OTEL_EXPORTER_PROMETHEUS_HOST` is treated as unset (loopback) in both apps.
- `workspace-module-boundaries`: `apps/mcp-app-sandbox` and `libs/server-telemetry` join `type:backend`; `type:ui` no longer means "every other project under `libs/`".
- `chat-api-code-conventions`: the `SingleSignalExporter`/`MetricsExporter` string enums live in `libs/server-telemetry`, not in `apps/chat-api/src/telemetry/otel-config.ts`.

## Non-goals

- No new telemetry signal, metric, span attribute, env variable or exporter, and no change to chat-api's app-specific telemetry (`runtime-metrics.ts`, `request-timing.ts`, `http-lifecycle-*`, `nestjs-otel-logger.ts`, `traceparent.middleware.ts`).
- No unification of the excluded-path matching (exact vs. query-stripped). Each app keeps its current rule.
- No `OTEL_*` validation in chat-api's `EnvironmentVariables`. Today neither app validates these variables at boot: they are read before Nest's `ConfigModule` exists, and that stays.
- No publishing of the new lib and no change to `@opentelemetry/*` versions. Dependency cleanup is the sibling change `chat-api-dependency-cleanup` (B19).

## Acceptance criteria

- No file under `apps/*/src/telemetry/` defines `parseOtelConfig`, `SingleSignalExporter`, `MetricsExporter`, `shutdownOpenTelemetry` or `TelemetryShutdownService`. `npm run validate:lib-duplicates` passes.
- With no `OTEL_*` variable set, neither app constructs an SDK, an instrumentation or a listener; with each documented variable set, the resulting `NodeSDK` options match today's per app (lib unit tests plus each app's bootstrap test).
- `src/telemetry/otel-sdk.ts` is still the first import of both `main.ts` files, and the built `dist/main.js` of each app inlines the lib (no runtime `require` of `@epam/ai-dial-server-telemetry`) and evaluates it before `@nestjs/core`.
- `nx build`, `nx test` and `nx lint` pass for `@epam/chat-api`, `mcp-app-sandbox` and `@epam/ai-dial-server-telemetry`; `npm run lint:boundaries:test`, `npm run validate:docs` and `npm run validate:specs` pass.
- `nx run chat-api:prune` and `nx run mcp-app-sandbox:prune` output a `package.json` that still lists every `@opentelemetry/*` package the bundle requires.

## Alternatives considered

| Option | Verdict |
| --- | --- |
| **A. Leave the copies (baseline)** | Rejected: the drift table shows the cost is already real, and every OTEL fix has to be made twice. |
| **B. Internal `type:backend` lib, bundled from source (chosen)** | One owner, normal Nx project, fits the existing tag (`type:backend` → `type:backend`) once the sandbox is retagged. Risk is bundling, retired by the first slice. |
| C. Lib tagged with a new `type:server` tag | Equivalent result, but adds a tag and a `depConstraints` entry to both `type:backend` and `type:fixture`, and leaves the sandbox labelled a fixture. |
| D. Keep `type:fixture` on the sandbox and allow `type:fixture` → `type:backend` | Widens the edge for `apps/chat-overlay-sandbox` and every `tools/*-consumer-fixture` as well. |
| E. Shared module under `tools/` imported by relative path | Nx forbids relative imports across project boundaries, and both apps' `tsconfig.app.json` set `rootDir: src`. |
| F. chat-api owns the module, sandbox imports it | Nx forbids importing an app. |
| G. Publishable lib | Nothing outside this repo needs it; it would carry the full `libs.md` publish contract (build, `dist` exports, packed tests) for no consumer. |

## Rollback

Not a breaking change: no env var, endpoint or package contract changes. Revert the commits. The lib is not published, so nothing outside this repo depends on it.

## Impact

- **Code:** `apps/chat-api/src/telemetry/`, `apps/chat-api/src/app/app.module.ts`, `apps/chat-api/src/common/interceptors/metrics.interceptor.ts` (import path only), `apps/mcp-app-sandbox/src/telemetry/`, `apps/mcp-app-sandbox/src/app/app.module.ts`, both apps' `package.json` (tag), `webpack.config.js` and `vitest.config.*` (only if the bundling slice needs an alias), new `libs/server-telemetry/`, `tsconfig.base.json`/`tsconfig.json` (reference/path), `tools/module-boundaries.spec.mjs`, `knip.ts` (apps keep runtime-only `@opentelemetry/*` entries).
- **Dependencies:** no version changes. The lib declares the `@opentelemetry/*` and `@nestjs/common` packages it imports, at the apps' ranges. Both app manifests keep declaring every package the bundle `require()`s, because `@nx/js:prune-lockfile` builds the deploy manifest from the app's own `package.json`. Lands after B19 in the same PR, on top of B19's manifests.
- **Containers:** none expected. The root `Dockerfile`, `apps/chat-api/Dockerfile` and `apps/mcp-app-sandbox/Dockerfile` already copy `libs/*/package.json` before `npm ci` and run `nx run <app>:prune`. The bundling slice confirms this.
- **Shared libs / scope creep:** adds a lib and a boundary retag, and touches AGENTS.md and `.claude/rules/libs.md` (one exception bullet). No frontend lib or host provider changes.
- **i18n:** none; no user-visible strings.

## Open questions

1. Accept the two chat-api alignments (empty Prometheus host → loopback, cleared shutdown timer), or keep both as options? The plan assumes accept.
2. Package name `@epam/ai-dial-server-telemetry`: does the `@epam/ai-dial-*` prefix suggest a public package for an unpublished lib? The alternative is an unprefixed internal name.
3. Should the sandbox keep a `type:fixture` label for any reason not visible in lint (CI selection, release tooling)? Nothing in the repo reads it besides `eslint.config.mjs`, the docs and the boundaries spec.
