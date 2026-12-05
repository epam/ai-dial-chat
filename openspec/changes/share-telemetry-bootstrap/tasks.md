Slicing strategy: **risk-first, then vertical.** Slice 1 proves the one unknown (webpack bundles a workspace lib into a NestJS app, preserving init order, and prune stays correct) with a throwaway export before any code moves. Slice 2 is the sandbox, the smaller consumer, end to end. Slice 3 is chat-api. Slices 4–5 are boundaries and docs.

Prerequisite: the sibling change `chat-api-dependency-cleanup` (B19) has landed on this branch. Copy the `@opentelemetry/*` ranges from the post-B19 app manifests.

Nx project names: `@epam/chat-api`, `mcp-app-sandbox`, new `@epam/ai-dial-server-telemetry`.

Worktree note (applies to every Verification below): `node_modules` is a junction to the main checkout. Its `@epam/*` links point at the main checkout's `libs/`, and the new lib has no link there. Never run `npm install`/`npm ci` and never delete `node_modules`. Run Nx with `NX_WORKSPACE_ROOT_PATH=C:/tmp/b19 NX_DAEMON=false`. If Nx misbehaves, use these fallbacks:

- tests: `npx vitest run --config apps/chat-api/vitest.config.ts <file>` / `--config apps/mcp-app-sandbox/vitest.config.mts` / `--config libs/server-telemetry/vitest.config.mts`
- types: `npx tsc -p libs/server-telemetry/tsconfig.lib.json --noEmit`, `npx tsc -p apps/mcp-app-sandbox/tsconfig.app.json --noEmit`, `npx tsc -p apps/chat-api/tsconfig.app.json --noEmit`
- build: `cd apps/<app> && npx webpack-cli build --config-node-env=production`

The authoritative bundling/prune check (1.4–1.5) must also pass in CI or a clean checkout where `npm ci` creates the `node_modules/@epam/ai-dial-server-telemetry` link.

## 1. Spike: an internal backend lib bundles into a Nest app (risk-first)

- [ ] 1.1 Scaffold `libs/server-telemetry/` by hand, mirroring an existing lib's layout without the publish contract:
  - `package.json`: `name` `@epam/ai-dial-server-telemetry`, `version` `0.0.1`, `description`, `license` `Apache-2.0`, `private: true`, `nx.tags: ["type:backend"]`, no `publishable`, `exports["."]` → `./src/index.ts` under `@epam/source`, `types` and `default`, `sideEffects: false`.
  - `tsconfig.json` + `tsconfig.lib.json` (typecheck only, declarations to `out-tsc`, `experimentalDecorators`/`emitDecoratorMetadata`) + `tsconfig.spec.json`.
  - `eslint.config.mjs` with `@nx/dependency-checks`, as `libs/chat-hooks/eslint.config.mjs` has.
  - `vitest.config.mts` with `env: { OTEL_SDK_DISABLED: 'true' }`.
  - `src/index.ts` exporting one probe constant.

  Add the lib to the root `tsconfig.json` `references`. Use `nx g` only if the `nx-generate` skill confirms it produces no build target and no publish metadata.
- [ ] 1.2 Retag `apps/mcp-app-sandbox/package.json` `nx.tags` from `type:fixture` to `type:backend` (design D2).
- [ ] 1.3 Import the probe from `apps/mcp-app-sandbox/src/telemetry/otel-sdk.ts` (temporary) and add the lib to the sandbox's `tsconfig.app.json`/`tsconfig.spec.json` `references`.
- [ ] 1.4 Build the sandbox and inspect `apps/mcp-app-sandbox/dist/main.js`:
  - the probe's module is inlined;
  - there is no `require("@epam/ai-dial-server-telemetry")`;
  - the lib module is evaluated before `@nestjs/core`.

  If any check fails, apply design D7 fallback (a), then (b), and re-check.
- [ ] 1.5 Run `nx run mcp-app-sandbox:prune` and confirm that `apps/mcp-app-sandbox/dist/package.json` does not list the lib and `dist/workspace_modules` does not contain it.
- [ ] 1.6 Record in `design.md` D7 which mechanism applied and the evidence (a grep of `dist/main.js`). Remove the probe import.

Verification: `npm exec nx build mcp-app-sandbox`, `npm exec nx typecheck @epam/ai-dial-server-telemetry`, `npm exec nx lint mcp-app-sandbox`, `npm exec nx lint @epam/ai-dial-server-telemetry`, `npm run lint:boundaries:test`, `npm run validate:docs` (fails until a README exists, so add a stub README in 1.1 with H1 `@epam/ai-dial-server-telemetry`).

## 2. Move the shared code into the lib and switch the sandbox (vertical slice 1)

- [ ] 2.1 Move `apps/mcp-app-sandbox/src/telemetry/otel-config.ts` unchanged to `libs/server-telemetry/src/otel-config.ts` (byte-identical to chat-api's copy).
- [ ] 2.2 Create `libs/server-telemetry/src/path-filter.ts` with `createTelemetryPathFilter(paths, { ignoreQueryString })`. The default is exact match (chat-api's rule); `ignoreQueryString: true` strips `?…` (the sandbox's rule).
- [ ] 2.3 Create `libs/server-telemetry/src/otel-sdk.ts` from chat-api's `otel-sdk.ts` minus its app imports, implementing `OpenTelemetryBootstrapOptions` exactly as design D4 specifies:
  - `env` is required and nothing in the lib names `process.env`;
  - `createInstrumentations` is called only when the SDK is enabled;
  - `onMetricsStarted`/`beforeShutdown` keep chat-api's order;
  - `onStartError` absent means rethrow;
  - the Prometheus host uses `||`;
  - the shutdown timer is cleared in `finally`;
  - the exporter-override parameters are kept;
  - there is no module-level self-start.
- [ ] 2.4 Create `libs/server-telemetry/src/telemetry-shutdown.service.ts` (moved, unchanged body; it imports `shutdownOpenTelemetry` from `./otel-sdk`) and export everything listed in design D4 from `libs/server-telemetry/src/index.ts`, with JSDoc on each export.
- [ ] 2.5 Declare the lib's `dependencies` (design D8) at the exact post-B19 app ranges, and confirm `@nx/dependency-checks` passes.
- [ ] 2.6 Lib tests in `libs/server-telemetry/src/tests/`:
  - move `otel-config.spec.ts` and `otel-sdk-shutdown.spec.ts` (one copy each);
  - add `otel-sdk.spec.ts` covering: resource with and without `OTEL_SERVICE_NAME`; empty `buildMetricReaders`; an empty `OTEL_EXPORTER_PROMETHEUS_HOST` falling back to `127.0.0.1`; `createInstrumentations` not called when disabled and appended after HTTP when enabled; `onStartError` absent rethrows and present is called without throwing; hook order on shutdown; no pending timer after a fast shutdown;
  - add `path-filter.spec.ts` covering exact vs query-stripped matching.
- [ ] 2.7 Rewrite `apps/mcp-app-sandbox/src/telemetry/otel-sdk.ts` as the per-app bootstrap (design D4 table, sandbox column), calling `startOpenTelemetry` at module evaluation. Keep it the first import of `apps/mcp-app-sandbox/src/main.ts` and keep its ordering comment.
- [ ] 2.8 Switch `apps/mcp-app-sandbox/src/app/app.module.ts` to `TelemetryShutdownService` from `@epam/ai-dial-server-telemetry`. Delete `apps/mcp-app-sandbox/src/telemetry/{otel-config,excluded-paths,telemetry-shutdown.service}.ts` and `apps/mcp-app-sandbox/src/telemetry/tests/{otel-config,otel-sdk-shutdown}.spec.ts`.
- [ ] 2.9 Replace the sandbox's remaining specs with app-choice tests in `apps/mcp-app-sandbox/src/telemetry/tests/`: `/metrics` and `/metrics?x=y` excluded, `/` not excluded, and the bootstrap passes `mcp-app-sandbox` as the default service name. Drop `otel-sdk-runtime.spec.ts`, whose cases moved to the lib.
- [ ] 2.10 Architecture guard: confirm `libs/server-telemetry/src` has no `process.env`, no app import, no `/api` path literal other than in tests, no `@epam/ai-dial-chat-api-client` and no frontend lib (`grep -rn "process.env\|apps/\|@epam/ai-dial-chat" libs/server-telemetry/src`).

Verification:

- `npm run test:file -- libs/server-telemetry/src/tests/otel-config.spec.ts libs/server-telemetry/src/tests/otel-sdk.spec.ts libs/server-telemetry/src/tests/otel-sdk-shutdown.spec.ts libs/server-telemetry/src/tests/path-filter.spec.ts`
- `npm run test:file -- apps/mcp-app-sandbox/src/telemetry/tests/`
- `npm exec nx run-many -t test,lint,typecheck -p @epam/ai-dial-server-telemetry mcp-app-sandbox`
- `npm exec nx build mcp-app-sandbox` and the 1.4 checks again
- `npm run validate:lib-duplicates`
- `npm run verify:changed` once at slice end

## 3. Switch chat-api (vertical slice 2)

- [ ] 3.1 Rewrite `apps/chat-api/src/telemetry/otel-sdk.ts` as the per-app bootstrap (design D4 table, chat-api column):
  - `createInstrumentations: () => [new UndiciInstrumentation()]`;
  - `onMetricsStarted: initializeRuntimeMetrics`;
  - `beforeShutdown: stopUpstreamRequestTiming`;
  - no `onStartError`.

  Keep the module's first-import comment and `apps/chat-api/src/main.ts` unchanged. Re-export only what chat-api modules still import (`shutdownOpenTelemetry` if any).
- [ ] 3.2 Rewrite `apps/chat-api/src/telemetry/excluded-paths.ts` to keep `TELEMETRY_EXCLUDED_PATHS` (`/api/health`, `/metrics`) and export `isExcludedFromTelemetry = createTelemetryPathFilter([...TELEMETRY_EXCLUDED_PATHS])`. Its callers `request-timing.ts`, `http-lifecycle-listener.ts` and `common/interceptors/metrics.interceptor.ts` keep their imports unchanged.
- [ ] 3.3 Point `apps/chat-api/src/telemetry/request-timing.ts` and `http-lifecycle-listener.ts` at `parseOtelConfig`/`SingleSignalExporter` from `@epam/ai-dial-server-telemetry`. Switch `apps/chat-api/src/app/app.module.ts` to the lib's `TelemetryShutdownService`. Delete `apps/chat-api/src/telemetry/{otel-config,telemetry-shutdown.service}.ts` and `apps/chat-api/src/telemetry/tests/{otel-config,otel-sdk-shutdown}.spec.ts`. Add the lib to `apps/chat-api/tsconfig.app.json`/`tsconfig.spec.json` `references`.
- [ ] 3.4 Update chat-api tests that imported the moved code: `apps/chat-api/src/telemetry/tests/prometheus-endpoint.spec.ts` (`buildMetricReaders`, `MetricsExporter` from the lib) and `apps/chat-api/src/telemetry/tests/otel-sdk-runtime.spec.ts` (keep its four behaviours: runtime metrics registered after `start`, not with `none`/`prometheus,none`/unsupported, not when disabled, removed once before exporter shutdown; mock `@opentelemetry/sdk-node` as the lib resolves it). Keep `excluded-paths.spec.ts` as is.
- [ ] 3.5 Parity check: the remaining chat-api telemetry specs pass unchanged (`traceparent.middleware.spec.ts`, `trace-propagation.spec.ts`, `http-lifecycle*.spec.ts`, `request-timing*.spec.ts`, `runtime-metrics.spec.ts`, `common/interceptors` metrics specs).
- [ ] 3.6 Knip: in `knip.ts` `WORKSPACE_OVERRIDES` for `apps/chat-api` and `apps/mcp-app-sandbox`, ignore the `@opentelemetry/*` entries that only the bundled lib imports, with a comment citing design D8. Keep those manifest entries: the deploy installs them. Run `npm run knip:production` and compare with the pre-change output.

Verification:

- `npm run test:file -- apps/chat-api/src/telemetry/tests/ apps/chat-api/src/common/interceptors/`
- `npm exec nx run-many -t test,lint -p @epam/chat-api`
- `npm exec nx build @epam/chat-api`: inspect `apps/chat-api/dist/main.js` as in 1.4 (lib inlined, evaluated before `@nestjs/core`, `instrumentation-undici` and `@opentelemetry/*` remain external)
- `npm exec nx run @epam/chat-api:prune`: `apps/chat-api/dist/package.json` lists every `@opentelemetry/*` the bundle requires and not the lib
- typecheck per the repo's typecheck rule (run `nx` `^typecheck`, then `tsc -p apps/chat-api/tsconfig.app.json --noEmit`)
- `npm run validate:lib-duplicates`
- `npm run build:quiet` and `npm run verify:changed` once at slice end

## 4. Module boundaries

- [ ] 4.1 In `tools/module-boundaries.spec.mjs` add:
  - "the MCP sandbox cannot import a frontend lib" (`apps/mcp-app-sandbox` → `@epam/ai-dial-chat-shared`, `/type:backend/`);
  - "the server telemetry lib cannot import a frontend lib" (`libs/server-telemetry` → `@epam/ai-dial-chat-shared`, `/type:backend/`);
  - "both servers may import the server telemetry lib" (0 errors from `apps/chat-api` and `apps/mcp-app-sandbox`).

  `eslint.config.mjs` `depConstraints` stay unchanged (design D2). Only its explanatory comment changes, if it names the sandbox.

Verification: `npm run lint:boundaries:test` (= `node --test tools/module-boundaries.spec.mjs`; needs a project graph, so run one `nx show projects` first in the worktree), `npm exec nx run-many -t lint -p @epam/chat-api mcp-app-sandbox @epam/ai-dial-server-telemetry`.

## 5. Docs and rules (same change)

- [ ] 5.1 Write `libs/server-telemetry/README.md`:
  - H1 `@epam/ai-dial-server-telemetry`;
  - Overview: internal, unpublished, bundled into `apps/chat-api` and `apps/mcp-app-sandbox`, and why `libs.md`'s publish contract does not apply;
  - Installation: a workspace dependency snippet, with no stylesheet;
  - Peer Dependencies: none;
  - API sections for `startOpenTelemetry` with the options table, `shutdownOpenTelemetry`, `TelemetryShutdownService`, `parseOtelConfig` and enums, `createTelemetryPathFilter`, with examples that compile against the real signatures;
  - the first-import rule and why calling the lib from `main.ts` directly breaks ordering.
- [ ] 5.2 In `.claude/rules/libs.md` "Narrow isolation exceptions", add the `OTEL_*` vocabulary exception (design D3: scope, limits, justification pointer to this change's design). Update the AGENTS.md "Library isolation" sentence that counts and lists the narrow exceptions.
- [ ] 5.3 Update `docs/architecture.md`:
  - repo tree / libs count;
  - Libraries table: a row for `@epam/ai-dial-server-telemetry` marked internal;
  - backend bootstrap bullet: the bootstrap goes through the shared lib;
  - Module boundary rules table: `type:backend` = `apps/chat-api`, `apps/mcp-app-sandbox`, `libs/server-telemetry`; `type:fixture` loses `apps/mcp-app-sandbox`; `type:ui` = every other feature lib.
- [ ] 5.4 Update `apps/chat-api/README.md` "Observability": the bootstrap and parsing live in `libs/server-telemetry`, and an empty `OTEL_EXPORTER_PROMETHEUS_HOST` means loopback. Update `apps/mcp-app-sandbox/README.md` "Observability" with the same pointer. Update `docs/observability.md` only if a sentence there becomes false.
- [ ] 5.5 Update `openspec/config.yaml` only if it lists libs or tags that changed (its tag list is per kind and stays valid).

Verification: `npm run validate:docs`, `npm run validate:specs`, `npm run spec:impact` (advisory; expect `observability-telemetry`, `prometheus-metrics-endpoint`, `workspace-module-boundaries`, `chat-api-code-conventions` covered by this change's deltas), `npm run format:check` on the touched files.

## 6. Close

- [ ] 6.1 Run `openspec validate share-telemetry-bootstrap` and `npm run verify:full` once.
- [ ] 6.2 Five-axis review (`code-review-and-quality` skill) with the diff tables from `proposal.md` as the parity checklist.
- [ ] 6.3 Follow-up, out of scope here: consider unifying excluded-path matching (query stripping) across both apps in a separate change.
