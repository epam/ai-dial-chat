## Context

`apps/chat-api` and `apps/mcp-app-sandbox` are both NestJS servers built by `NxAppWebpackPlugin` (`target: 'node'`, `compiler: 'tsc'`, `optimization: false`) into `dist/main.js`, and both deploy through `nx run <app>:prune` (`@nx/js:prune-lockfile` + `@nx/js:copy-workspace-modules`) in their Dockerfiles. Each `main.ts` imports `./telemetry/otel-sdk` as its first statement. That module calls `initializeOpenTelemetry()` at module evaluation, so the Node SDK patches `http`/`https`/`undici` before Nest, Express or the DIAL SDK are `require()`d. `optimization: false` keeps webpack from reordering module evaluation (see `openspec/changes/archive/2026-08-05-add-observability-support/design.md` Risks).

The four telemetry files in each app were compared one pair at a time. The full difference table is in `proposal.md`. In short:

- `otel-config.ts`: byte-identical (pure `OTEL_*` parsing, enums `SingleSignalExporter`/`MetricsExporter`).
- `telemetry-shutdown.service.ts`: byte-identical (Nest `OnApplicationShutdown` → `shutdownOpenTelemetry()`).
- `otel-sdk.ts`: same assembly; differs in Undici instrumentation, resource fallbacks, Prometheus host `??` vs `||`, start-error handling, shutdown timer cleanup, chat-api's runtime-metrics/upstream-timing hooks, and chat-api's test-only exporter overrides.
- `excluded-paths.ts`: different path sets (`/api/health` + `/metrics` vs `/metrics`) and matching (exact vs query stripped).
- Specs: `otel-config.spec.ts` and `otel-sdk-shutdown.spec.ts` byte-identical. `excluded-paths.spec.ts` follows each app's paths. `otel-sdk-runtime.spec.ts` tests different things (chat-api: runtime-metrics ordering around `sdk.start()`/shutdown; sandbox: `buildResource` fallback and empty `buildMetricReaders`).

Other facts that constrain the design:

- **Boundaries.** `eslint.config.mjs` allows `type:backend` (chat-api) to import only `type:backend` and `type:fixture` (both sandboxes and `tools/*-consumer-fixture`) to import only `type:shared`/`type:ui`/`type:hooks`. No lib carries `type:backend` today, and no workspace lib is consumed by either server (`docs/architecture.md` notes "chat-api cannot import that lib" for `chat-shared`).
- **Env ownership.** Neither app validates `OTEL_*` in Nest config: `apps/chat-api/src/config/env/*.env.ts` and `apps/mcp-app-sandbox/src/config/` contain no `OTEL_` variable. They are read from `process.env` before `ConfigModule` exists, and `apps/chat-api/README.md` "Observability" says so explicitly.
- **Other chat-api consumers.** `request-timing.ts` and `http-lifecycle-listener.ts` call `parseOtelConfig`; `request-timing.ts`, `http-lifecycle-listener.ts` and `common/interceptors/metrics.interceptor.ts` call `isExcludedFromTelemetry`; `prometheus-endpoint.spec.ts` calls `buildMetricReaders`.
- **Deploy manifest.** `@nx/js:prune-lockfile` writes `dist/package.json` from the app's own `package.json` (`getPackageJson` reads `<projectRoot>/package.json`) and rewrites only workspace packages listed there to `file:./workspace_modules/...`. Whatever the bundle leaves as an external `require()` must be in the app manifest.
- **Webpack externals.** With `externalDependencies: 'all'` (default), `NxAppWebpackPlugin` externalizes everything found in `node_modules` via `webpack-node-externals`, allowlisting only *non-buildable* workspace libs and only when the workspace is a TS-solution setup (`getNonBuildableLibs` in `@nx/webpack`'s `apply-base-config`). In Docker, `npm ci` symlinks every `libs/*` package into `node_modules`, so a lib that is not allowlisted would become `require('@epam/…')` at runtime and fail on `.ts` sources.

## Goals / Non-Goals

**Goals:**

- One implementation of OTEL config parsing, SDK assembly, path filtering and bounded shutdown, used by both servers.
- Every per-app difference is a named option with that app's current value. Two exceptions are aligned on purpose (D6).
- Startup order and the `main.ts` first-import invariant unchanged in both apps.
- Boundary rules stay narrow: no new `depConstraints` edge.

**Non-Goals:** see `proposal.md` Non-goals. In addition, the lib is not a general Node-telemetry framework: it covers exactly what the two apps do today.

## Decisions

### D1. An internal `type:backend` lib at `libs/server-telemetry`

Package `@epam/ai-dial-server-telemetry`, `private: true`, `license: Apache-2.0`, a `description`, `nx.tags: ["type:backend"]` and **no** `publishable` tag. `validate-docs.mjs` then applies only the checks every lib gets (README with H1 = package name, `description`, `license`) and skips the publish-contract checks. Nothing selects it for `build:publishable`/`publish`, which run on `--projects=tag:publishable`.

It is the first unpublished lib. `.claude/rules/libs.md` is written for published host-facing libs (peers table, `exports`/`styles.css`, packed fixtures), and none of those rules apply to a server-only, bundled-from-source lib. The lib README says so in its Overview, and `docs/architecture.md` lists it in a separate "internal" row.

*Alternatives:* `tools/` module (relative cross-project import is forbidden by Nx and breaks `rootDir: src`); app-owned module imported by the other app (Nx forbids app imports); publishable lib (no external consumer). Full comparison in `proposal.md`.

### D2. Retag `apps/mcp-app-sandbox` to `type:backend`; no new edge

`type:backend` → `type:backend` already exists, so after the retag both servers may import the lib and the lib may import nothing frontend. The sandbox imports no workspace lib today (`grep "from '@epam" apps/mcp-app-sandbox/src` is empty), so it loses no allowed edge it uses. `apps/chat-overlay-sandbox` and the consumer fixtures stay `type:fixture`, unchanged.

*Alternatives:* a new `type:server` tag (extra tag and two constraint edits for the same graph); `type:fixture` → `type:backend` (opens the edge for every fixture).

### D3. The lib never reads `process.env`; apps pass `env` in

Today `initializeOpenTelemetry(env = process.env)` defaults to `process.env` at module scope. In the lib, `startOpenTelemetry(options)` requires `options.env` and nothing in the lib names `process.env`. Each app's `src/telemetry/otel-sdk.ts` passes `process.env`. The lib still interprets the OpenTelemetry-specification variable names (`OTEL_SDK_DISABLED`, `OTEL_TRACES_EXPORTER`, `OTEL_LOGS_EXPORTER`, `OTEL_METRICS_EXPORTER`, `OTEL_SERVICE_NAME`, `OTEL_EXPORTER_PROMETHEUS_HOST`, `OTEL_EXPORTER_PROMETHEUS_PORT`). That is the vocabulary of the OTel SDK it wraps: `@opentelemetry/sdk-node` and the OTLP exporters read further `OTEL_*` variables from `process.env` themselves, which no wrapper can change. Duplicating the parser in each app to avoid naming these keys would recreate the byte-identical copy this change removes.

This is recorded as a narrow isolation exception in `.claude/rules/libs.md` "Narrow isolation exceptions", with the AGENTS.md count updated. It applies only to `libs/server-telemetry`, only to `OTEL_*` names defined by the OpenTelemetry specification, and only when read from the `env` record the host passes. It does not cover reading `process.env`, app-owned variables or defaults the host owns (service name, version, paths).

Env *validation* ownership is unchanged: neither app adds `OTEL_*` to its Nest `EnvironmentVariables`, because the bootstrap runs before `ConfigModule`.

### D4. Bootstrap stays a per-app first-import module; options, not callbacks after the fact

Each app keeps `src/telemetry/otel-sdk.ts` as the first import of `main.ts` (same file name, so the `main.ts` comments, chat-api README and `observability-telemetry` spec scenario keep their meaning). That module imports the lib, builds options and calls `startOpenTelemetry(...)` at module evaluation. Calling the lib directly from `main.ts` would break ordering: ES imports are hoisted, so the call would run after `@nestjs/*` had already been evaluated.

Lib API (exported from `libs/server-telemetry/src/index.ts`):

```ts
export interface OpenTelemetryBootstrapOptions {
  env: Readonly<Record<string, string | undefined>>;
  defaultServiceName: string;        // used when OTEL_SERVICE_NAME is unset/empty
  serviceVersion: string;
  isExcludedRequest: (url: string | undefined) => boolean;
  /* Invoked only when the SDK is enabled: constructing an Instrumentation enables it. */
  createInstrumentations?: () => Instrumentation[];   // appended after HttpInstrumentation
  /* Runs after sdk.start() when at least one metrics exporter is active; returns its stopper. */
  onMetricsStarted?: () => () => void;
  /* Runs first in shutdownOpenTelemetry, before the stopper and the SDK flush. */
  beforeShutdown?: () => void;
  /* Absent: a start failure is rethrown (chat-api). Present: caught and reported (sandbox). */
  onStartError?: (error: unknown) => void;
}
startOpenTelemetry(options): void
shutdownOpenTelemetry(timeoutMs = 5000, shutdownFn?): Promise<void>
parseOtelConfig(env), SingleSignalExporter, MetricsExporter, OtelConfig
createTelemetryPathFilter(paths: readonly string[], options?: { ignoreQueryString?: boolean })
buildResource, buildInstrumentations, buildSpanProcessors, buildLogRecordProcessors, buildMetricReaders
TelemetryShutdownService   // @Injectable, OnApplicationShutdown → shutdownOpenTelemetry()
```

`createInstrumentations` is a factory, not an array, on purpose. `InstrumentationBase`'s constructor enables (patches) the module unless `enabled: false` is passed. chat-api today constructs `UndiciInstrumentation` only after the `disabled` check, so an eager array would patch `undici` with telemetry off. That would break the "byte-identical when disabled" requirement.

Per-app values:

| Option | `apps/chat-api` | `apps/mcp-app-sandbox` |
| --- | --- | --- |
| `defaultServiceName` / `serviceVersion` | `name`/`version` of `apps/chat-api/package.json` (`@epam/chat-api`) | of `apps/mcp-app-sandbox/package.json` (`mcp-app-sandbox`) |
| `isExcludedRequest` | `createTelemetryPathFilter(['/api/health', '/metrics'])` (exact) | `createTelemetryPathFilter(['/metrics'], { ignoreQueryString: true })` |
| `createInstrumentations` | `() => [new UndiciInstrumentation()]` | omitted |
| `onMetricsStarted` | `initializeRuntimeMetrics` | omitted |
| `beforeShutdown` | `stopUpstreamRequestTiming` | omitted |
| `onStartError` | omitted (rethrow) | `console.error('OpenTelemetry failed to start; continuing without it', error)` |

chat-api's `excluded-paths.ts` stays, holding its path list and exporting `isExcludedFromTelemetry` built by the lib factory, because three chat-api modules import it. The sandbox's path list moves into its `otel-sdk.ts`. The unreachable `|| 'chat-api'` / `?? 'unknown'` fallbacks disappear: both manifests always carry `name` and `version`, and the resource uses `env.OTEL_SERVICE_NAME || defaultServiceName` as both apps do today.

The runtime-metrics stopper and the upstream-timing stop keep chat-api's current order: `beforeShutdown` → previous `onMetricsStarted` stopper → SDK shutdown race. Re-initialisation still calls a previous stopper before installing a new one, as `otel-sdk.ts` does today.

### D5. `TelemetryShutdownService` lives in the lib

It is byte-identical in both apps and depends only on `@nestjs/common` and the lib's own `shutdownOpenTelemetry`, which already knows the app's hooks from `startOpenTelemetry`. Both `app.module.ts` files import it from the lib. The lib needs `experimentalDecorators`/`emitDecoratorMetadata` in its tsconfig, as both apps already have. The class is bundled into each app, so each app has its own module-level SDK singleton, the same as today.

### D6. Two intentional alignments

- **Empty `OTEL_EXPORTER_PROMETHEUS_HOST`.** The lib uses `||`. chat-api with `OTEL_EXPORTER_PROMETHEUS_HOST=` (empty, e.g. a Helm value left blank) now binds `127.0.0.1` instead of every interface. That is what `prometheus-metrics-endpoint` "Prometheus host and port configuration" describes ("unless an operator explicitly opts in"). A parameter for `??` vs `||` would preserve a security-negative accident.
- **Shutdown timer cleared.** The lib clears the race timer in `finally`. The only observable effect is that chat-api no longer keeps the event loop alive for up to 5 s after a fast flush.

Both are listed in the proposal for sign-off. If reviewers reject either, the fallback is an option with the old chat-api value; the plan does not depend on it.

### D7. Bundling: non-buildable, source-exported, inlined into each `dist/main.js`

The lib has a `tsconfig.lib.json` used only for `typecheck` (declarations to `out-tsc`) and **no** build target: its `package.json` `exports["."]` points at `./src/index.ts` (with the repo's `@epam/source` condition and `types`/`default` to the same file). `@nx/js/typescript` therefore infers no `build`, and `@nx/webpack` treats it as a non-buildable workspace lib to allowlist and bundle. Bundling keeps the init order provable from one file (`dist/main.js`) and keeps the lib out of `workspace_modules`.

The first slice is a spike that proves this before any code moves:

1. Scaffold the lib with one export, import it from `apps/mcp-app-sandbox/src/telemetry/otel-sdk.ts`, run `nx build mcp-app-sandbox`, and check `dist/main.js`: the lib's code is inlined, there is no `require("@epam/ai-dial-server-telemetry")`, and the lib module is evaluated before `@nestjs/core`.
2. Run `nx run mcp-app-sandbox:prune` and check that `dist/package.json` does not list the lib.

If the allowlist does not apply (the workspace is not detected as a TS-solution setup, or the symlink is externalized anyway), the fallbacks in order are:

- (a) add the lib to a `resolve.alias` in both `webpack.config.js` files (chat-api's `webpack.shared.js` already centralises aliases) and keep it out of externals with a narrow externals wrapper that bundles `@epam/ai-dial-server-telemetry`;
- (b) mirror that alias in `vitest.config.*` if Vitest cannot resolve the workspace package.

The spike records which applied in this design before the next slice.

TypeScript: add the lib to the root `tsconfig.json` references and each app's `tsconfig.app.json`/`tsconfig.spec.json` `references` (what `nx sync` maintains), plus a `tsconfig.base.json` `paths` entry only if the spike shows `tsc -b` needs it.

### D8. Dependencies: the lib declares what it imports; apps keep runtime installs

- **Lib `dependencies`**, at the exact ranges the apps declare: the `@opentelemetry/*` packages it imports (`exporter-logs-otlp-http`, `exporter-metrics-otlp-http`, `exporter-prometheus`, `exporter-trace-otlp-http`, `instrumentation`, `instrumentation-http`, `resources`, `sdk-logs`, `sdk-metrics`, `sdk-node`, `sdk-trace-base`, `semantic-conventions`) and `@nestjs/common`. `@nx/dependency-checks` in the lib's `eslint.config.mjs` (as other libs do) keeps this list honest.
- **App manifests keep** every one of those packages. The bundle `require()`s them at runtime and `prune-lockfile` builds the deploy manifest from the app manifest only. chat-api additionally keeps `@opentelemetry/instrumentation-undici` (its bootstrap imports it) and everything its app-specific telemetry imports.
- **B19 interplay.** B19 declares `@opentelemetry/instrumentation` in both app manifests. B21 keeps those entries (runtime installers) and adds the same range to the lib. If B19 changes any `@opentelemetry/*` range, B21 copies the final range into the lib. "One package, one range" stays true by construction.
- **Knip** (advisory) will report the apps' runtime-only entries as unused once only the lib imports them. Add them to the two apps' `WORKSPACE_OVERRIDES` as an ignore with a comment pointing here, rather than deleting entries the deploy needs.

### D9. Tests: one copy in the lib, app tests only for app choices

- Move to `libs/server-telemetry/src/tests/`: `otel-config.spec.ts` (identical copies), `otel-sdk-shutdown.spec.ts` (identical copies, plus a case that the timer is cleared), the sandbox's `buildResource`/`buildMetricReaders` cases (parametrised on `defaultServiceName`), and new cases for the `||` host fallback, `createInstrumentations` not being called when disabled, `onStartError` present/absent, hook order on shutdown, and `createTelemetryPathFilter` exact vs query-stripped.
- Keep in chat-api: `otel-sdk-runtime.spec.ts` (runtime metrics after `start`, stopped once before exporter shutdown; now mocking `@opentelemetry/sdk-node` under the lib), `excluded-paths.spec.ts` (its path set), `prometheus-endpoint.spec.ts` (import from the lib).
- Keep in the sandbox: one `excluded-paths`-equivalent spec for its `/metrics` + query-string behaviour, and one bootstrap test asserting it passes its package name.
- The lib gets a `vitest.config.mts` with `env: { OTEL_SDK_DISABLED: 'true' }`, like both apps, so a developer's `.env` cannot start a real SDK in workers.

## Risks / Trade-offs

- [Webpack externalizes the lib in Docker and the container fails at `require`] → D7 spike plus a `prune` check, verified with `dist/main.js` inspection. Fallback (a) is explicit and local to the two webpack configs.
- [Init order regresses because the bootstrap now goes through another module] → The lib entry has no side effects; the side effect stays in each app's `otel-sdk.ts`, still first in `main.ts`. `optimization: false` is untouched. The spike checks evaluation order in `dist/main.js`.
- [Instrumentation patched while disabled] → `createInstrumentations` is a factory, called after the `disabled` check, with a lib test.
- [Behaviour change slips through as "refactor"] → D6 lists exactly two, both covered by spec deltas and tests; everything else has per-app parity tests.
- [First unpublished lib confuses tooling] → Untagged `publishable`, so publish, install-matrix and publish-contract checks skip it; README states it is internal; `docs/architecture.md` lists it separately.
- [`validate:lib-duplicates` flags the sandbox's enums once the lib defines them] → The sandbox's `otel-config.ts` is deleted in the same slice that adds the lib's enums.
- [Worktree tooling: `node_modules` is a junction to the main checkout, whose `@epam/*` symlinks point at the main checkout's `libs/`, and the new lib has no symlink there] → In a worktree, verify with aliases or `NX_WORKSPACE_ROOT_PATH` and fallbacks (tasks.md). The authoritative bundling check runs in a real checkout or CI (`npm ci` creates the link). Never run `npm install` against the junctioned `node_modules`.

## Migration Plan

No data or config migration. Deploy is unchanged: same images, same env, same port. Rollback is reverting the commits; the lib has no consumers outside the two apps.

## Open Questions

See `proposal.md` "Open questions": the D6 alignments, the package name, and the sandbox's `type:fixture` label. The D7 spike outcome is recorded here when slice 1 is done.
