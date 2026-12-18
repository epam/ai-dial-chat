## Why

The NestJS 12 migration (Issue #8904, `0ca643508`) kept `apps/chat-api` and `apps/mcp-app-sandbox`
on a CommonJS webpack bundle. Nest 12 ships ESM-only, so today the bundle loads every `@nestjs/*`
package through Node's `require(esm)` interop. That works only while no dependency in the tree
uses top-level await (`ERR_REQUIRE_ASYNC_MODULE`). It also leaves production on different
module semantics than the test suite, which Vitest already runs as ESM. The same follow-up issue
asks to pin the 400 validation-error body, which no test covers today.

What investigation found (2026-12-17, all reproducible from the scratch builds described in
`design.md`):

- **The webpack resolve stubs are dead code.** `NESTJS_RESOLVE_ALIASES` in
  `apps/chat-api/webpack.shared.js:8` never applies. `NxAppWebpackPlugin` keeps every
  `node_modules` package external, so webpack never parses `@nestjs/core`. Building `chat-api`
  with the aliases and with an empty alias map gives byte-identical bundles (same webpack hash).
  The migration added no new stub.
- **A native ESM bundle is feasible.** `chat-api` built as `.mjs`, with every package loaded
  through `import`, boots after three source fixes: `__dirname` in
  `apps/chat-api/src/app/static-assets.ts:73`, the extensionless deep import
  `ajv/dist/2020` in `apps/chat-api/src/app-config/managed-runtime/snapshot-acceptance.ts:1`, and
  the named JSON import in `apps/chat-api/src/common/utils/app-version.ts:9`.
- **OpenTelemetry HTTP instrumentation needs the ESM loader hook.** Under native ESM, every
  `@opentelemetry/instrumentation-http` data point disappears from the Prometheus scrape, so
  outbound Node `http`/`https` calls go unmeasured. The server span and the `traceparent`
  response header stay. When `@opentelemetry/instrumentation/hook.mjs` is registered before the
  app module graph loads, the data points match the CommonJS bundle again.
- **The 400 body is not Nest's default.** `apps/chat-api/src/main.ts:175` sets its own
  `exceptionFactory`, which returns `{ statusCode, message: string[], error }` with constraint
  messages that carry no parent-path prefix. None of the 78 `ValidationPipe` instances in test code
  (specs and test fixtures) sets that factory. The production shape is untested.
- **Nest 12's new `errorFormat` / `maxErrorMessagesLength` options do not apply to `chat-api`.**
  `ValidationPipe` reads them only inside its built-in factory, and `chat-api` replaces that factory.
  `errorFormat: 'grouped'` would also break the UI: `getApiErrorDetails`
  (`libs/chat-hooks/src/api-error/api-error.ts:146`) only accepts `message: string | string[]`.

## What Changes

- Both Nest apps emit a native ES module bundle (`dist/app.mjs`). Every external package is loaded
  through `import`, not `require`. The source `package.json` files do not gain `"type": "module"`.
  App code switches to `module: esnext` / `moduleResolution: bundler` in each
  `tsconfig.app.json`, matching the convention the Vite apps and libs already use.
- `dist/main.js` stays the entry point but becomes a small CommonJS launcher. It registers
  OpenTelemetry's ESM loader hook, then dynamically imports `./app.mjs`. Docker `CMD`, the Nx
  `serve` targets, the README smoke test, and the `bff-docker-image` spec keep
  `node apps/<app>/dist/main.js` unchanged.
- ESM fixes in source: `__dirname` → `import.meta.dirname`, `ajv/dist/2020` →
  `ajv/dist/2020.js`, and default-only JSON imports (including `import * as packageJson` in
  `apps/mcp-app-sandbox/src/telemetry/otel-sdk.ts:22`, which under strict ESM would silently fall
  back to the hardcoded service name and `unknown` version).
- Remove `NESTJS_RESOLVE_ALIASES`, and `apps/chat-api/webpack.shared.js` when nothing in it is
  still needed. `NESTJS_IGNORED_WARNINGS` is kept only if a build without it still emits those
  warnings.
- Convert `apps/chat-api/webpack.hmr.config.js` (`npm run start:api:dev`) to the same ESM output.
- Extract the global `ValidationPipe` options into one exported factory and use it in `main.ts`
  and in a new e2e test. The test pins the 400 body for a missing field, a `forbidNonWhitelisted`
  rejection and a nested-field rejection, and checks that `TraceparentErrorFilter` appends
  `traceparent`. The current body stays as it is: the custom factory and `string[]` messages are
  kept, and `errorFormat` is not set.
- Drop the stale `vi.mock('@cacheable/memory')` CommonJS workaround in
  `apps/chat-api/src/app/tests/cache.config.spec.ts`. Its premise (an `instanceof Keyv` check in Nest
  and a CommonJS Keyv in the bundle) stops being true. `@nestjs/cache-manager@12` detects Keyv by
  duck typing (`isKeyvInstance`), and the bundle will load the ESM entry.

No HTTP contract, environment variable, or user-visible behavior changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `chat-api-backend`: adds a requirement that both Nest apps run as a native ES module bundle with
  no webpack resolve stubs, and a requirement that pins the global validation 400 response body.
- `observability-telemetry`: "Telemetry initialization order" gains the ESM mechanism. The
  OpenTelemetry ESM loader hook is registered before the application module graph loads, `main.ts`
  imports only the telemetry bootstrap statically and loads the application graph
  (`bootstrap.ts`) from a separate chunk after the SDK has started, and the OTLP exporters' own
  requests are recognised by their tracing-suppressed context.

## Non-goals

- Adding `"type": "module"` to `apps/chat-api/package.json` or `apps/mcp-app-sandbox/package.json`.
  With `module: nodenext` that forces `.js` extensions on every relative import, which the repo's
  TypeScript rules forbid. It also turns `webpack*.js`, `vitest.config.ts` and the swc-node
  generator scripts into ESM.
- Replacing webpack / `compiler: 'tsc'` with Rspack or swc. Nest 12 deprecates webpack only in the
  Nest CLI's own build, which neither app uses (migration design.md, D4). It is a build-speed
  question and belongs in its own change.
- Changing the 400 body (adopting `errorFormat`, adding a message cap, adding path prefixes). The
  decision is recorded in design.md. A cap would be a separate, deliberate contract change.
- The pre-existing overlap between `@opentelemetry/instrumentation-http`'s
  `http.server.request.duration` and `MetricsInterceptor` (visible in today's CJS bundle too). It
  is unrelated to the module format and gets its own issue.
- `apps/mcp-app-sandbox`'s `ValidationPipe`: the app has no request DTOs (only env validation in
  `apps/mcp-app-sandbox/src/config/validation.ts`), so there is no 400 body to pin.

## Alternatives considered

| Option | Correctness | Risk / effort | Benefit | Verdict |
| --- | --- | --- | --- | --- |
| A. Stay CommonJS, only delete the dead stubs (baseline) | Unchanged | Minimal | No ESM benefit; prod/test semantics still differ | Rejected as the end state: it leaves the `require(esm)` risk in place; its stub removal is part of D |
| B. ESM app code, externals still loaded through `createRequire` (hybrid) | Boots; OTel works without a hook | Low | Prod/test parity for app code only; deps still go through `require(esm)`, so top-level await in a dependency still breaks | Rejected: keeps the main risk ESM is meant to remove |
| C. `"type": "module"` + `nodenext` with `.js` extensions | Correct | High: every relative import, config files and scripts | Same as D | Rejected: violates `.claude/rules/all-ts.md`, large diff |
| D. Native `.mjs` bundle behind a CJS `main.js` launcher with the OTel ESM hook | Boots; OTel metrics present; clean SIGTERM shutdown (verified) | Medium: loader hook plus three source fixes | Real ESM for app and deps; entry point unchanged | **Picked** |

## Acceptance criteria

- `npm exec nx build chat-api` and `npm exec nx build mcp-app-sandbox` emit `dist/main.js`
  (launcher) and `dist/app.mjs` (ESM). `app.mjs` loads `node_modules` packages only through
  `import` (no `createRequire` external), and both builds pass with no resolve alias configured.
- `node apps/chat-api/dist/main.js` and `node apps/mcp-app-sandbox/dist/main.js` boot and exit
  cleanly on SIGTERM. With `OTEL_SDK_DISABLED=false OTEL_METRICS_EXPORTER=prometheus`, `chat-api`
  exposes an `http.client.request.duration` data point from `@opentelemetry/instrumentation-http`
  for its startup OIDC discovery call, which proves the hook patches ESM-loaded modules.
- `npm run start:api` and `npm run start:api:dev` start the API. Both Docker images build and
  start in the PR `docker_build_images` job.
- A new e2e spec, using the production `ValidationPipe` factory and `TraceparentErrorFilter`,
  asserts the exact 400 body for a missing field, an unknown field (`property x should not exist`)
  and a nested field, including `traceparent` when a span is active.
- `npm run openapi:check` and the `chat-api`/`mcp-app-sandbox` test, lint and typecheck targets
  pass. `npm run validate:docs` and `npm run validate:specs` pass.

## Impact

- **Code:** `apps/chat-api/src/main.ts` and `apps/mcp-app-sandbox/src/main.ts` (now only the
  telemetry import and a dynamic `import()` of a new `bootstrap.ts` that holds the former entry
  code), `apps/chat-api/src/telemetry/excluded-paths.ts`, `apps/chat-api/src/app/static-assets.ts`,
  `apps/chat-api/src/app-config/managed-runtime/snapshot-acceptance.ts`,
  `apps/chat-api/src/common/utils/app-version.ts`,
  `apps/mcp-app-sandbox/src/telemetry/otel-sdk.ts`, a new launcher source per app, a new
  validation-pipe factory under `apps/chat-api/src/common/`, and test fixtures that import
  `ajv/dist/2020`.
- **Build:** both `webpack.config.js` files, `apps/chat-api/webpack.hmr.config.js`, the shared
  `tools/webpack-telemetry-entry-guard.cjs` plugin with its `node --test` spec and PR step,
  `apps/chat-api/webpack.shared.js` (removed or trimmed), and both `tsconfig.app.json` files. The
  swc-node generator scripts (`openapi-spec.ts`, `managed-config-schema.ts`) keep working: a probe
  with a `module: esnext` tsconfig still ran as CommonJS.
- **Runtime/deploy:** the image entry point is unchanged. A deployment that runs `app.mjs`
  directly, bypassing `main.js`, would lose instrumentation of outbound Node `http`/`https` calls.
  The design doc and the READMEs say so.
- **Dependencies:** none added. `import-in-the-middle` already comes in through
  `@opentelemetry/instrumentation@0.223.0`.
- **Docs:** `docs/architecture.md` (backend runtime format), `apps/chat-api/README.md`
  (HMR section, production build note; the smoke-test commands are unchanged), `apps/mcp-app-sandbox/README.md` (the telemetry-first-import note).
- **i18n / UI / libs:** no user-visible strings, no UI, no `libs/*` change.
- **Rollback:** not breaking for callers. Revert the commit. The entry point and image layout are
  unchanged, so no deployment change is needed in either direction.
