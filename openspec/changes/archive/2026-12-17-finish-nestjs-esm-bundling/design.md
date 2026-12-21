## Context

`apps/chat-api` and `apps/mcp-app-sandbox` build through `nx:run-commands` → `webpack-cli build`
with `NxAppWebpackPlugin` (`target: 'node'`, `compiler: 'tsc'`, `optimization: false`). The
plugin's default `externalDependencies: 'all'` adds `webpack-node-externals` with
`importType: 'commonjs'`. As a result, the bundle `dist/main.js` holds only first-party code and
loads every package with `require()`. Docker images run `npm ci --omit=dev` against the pruned
`dist/package.json` and start `node apps/<app>/dist/main.js`. Nx `serve` (`@nx/js:node`) runs
the same file.

Both apps compile with the base `module: nodenext` and no `"type"` field, so TypeScript emits
CommonJS. Nest 12 packages are ESM-only (`@nestjs/core@12.6.3`: `"type": "module"`) and load
through Node 24's `require(esm)`. The test suite runs under Vitest, which executes source as ESM.
`apps/chat-api/tsconfig.spec.json` and `apps/mcp-app-sandbox/tsconfig.spec.json` already use
`module: esnext` / `moduleResolution: bundler`.

The NestJS 12 migration (archived `openspec/changes/archive/2026-12-02-migrate-nestjs-v12/design.md`)
kept CommonJS on purpose and added no stub. This change is the follow-up that issue asked for.

### Findings this design is built on (scratch builds, 2026-12-17)

Each finding was reproduced with throwaway webpack configs that reuse the real
`NxAppWebpackPlugin` options, run with `NX_TASK_TARGET_PROJECT=@epam/chat-api`. Nothing was
committed.

1. **Stubs are inert.** The production build with `NESTJS_RESOLVE_ALIASES` and the build with
   `resolve.alias: {}` produce byte-identical `main.js` (same webpack hash `f93821edb333cb42`).
   Externals are matched on the raw request before resolution, so no alias, including
   `class-transformer$` from #9752, is ever consulted.
2. **TS→ESM is safe for decorators.** `module: esnext` source bundled to CJS boots. The single
   `forwardRef` (`ConversationPersistenceService` → `ConversationNamingService`) and
   `emitDecoratorMetadata` raise no TDZ error.
3. **Hybrid ESM** (`output.module`, Nx externals unchanged) boots after the `__dirname` fix.
   Externals become `createRequire(import.meta.url)(…)`, so packages still go through
   `require(esm)`.
4. **Native ESM** (externals with `importType: 'module'`) boots after three source fixes:
   - `__dirname` in a default parameter is not rewritten by webpack's `node.__dirname`
     (`static-assets.ts`);
   - `ajv/dist/2020` fails ESM resolution because ajv has no `exports` map
     (`snapshot-acceptance.ts`);
   - the named JSON import `{ version }` in `app-version.ts` triggers webpack's
     "only default export is available soon" warning.
5. **OTel in native ESM.** Without a loader hook the Prometheus scrape has no
   `@opentelemetry/instrumentation-http` data points at all, server or client. A server span
   still exists: the `traceparent` response header is present. With
   `register('@opentelemetry/instrumentation/hook.mjs', …)` before the app graph loads, the
   `http.server.*` and `http.client.*` data points match the CommonJS bundle, and SIGTERM still
   shuts down cleanly.
6. **A CommonJS launcher works.** A `dist/main.js` that calls `register(...)` and then
   `import('./app.mjs')` gives result 5. The entry point stays where it is.
7. **Dual-package identity holds.** `class-validator` and `class-transformer` have no `exports`
   map, so `import` resolves to the same `cjs` main that `@nestjs/mapped-types` reads through
   `class-transformer/cjs/storage`: one metadata storage. `openid-client`'s `index.mjs`
   re-exports the CJS module. `@nestjs/cache-manager@12` recognises Keyv by duck typing
   (`isKeyvInstance`) and has no `instanceof` check. `rxjs` resolves `node` → `cjs` in both
   modes.
8. **Generator scripts are unaffected.** `node -r @swc-node/register` with a
   `module: esnext` tsconfig still runs a `.ts` file as CommonJS (`__dirname` defined), so
   `openapi-spec.ts` and `managed-config-schema.ts` keep working with the changed
   `tsconfig.app.json`.

## Goals / Non-Goals

**Goals:**

- Production and dev bundles of both apps run as native ES modules. Packages are loaded through
  `import`, so a dependency with top-level await can load, and production module semantics match
  Vitest.
- `node apps/<app>/dist/main.js` stays the only entry point. Images, `serve`, docs and
  `bff-docker-image` keep it unchanged.
- OpenTelemetry HTTP/Undici instrumentation keeps working with no new runtime flag.
- No webpack resolve stubs remain.
- The global 400 validation body is defined in one place and pinned by an e2e test that uses the
  production configuration.

**Non-Goals:** see the proposal (no `"type": "module"`, no Rspack/swc, no 400 body change, no
fix for the pre-existing `http.server.request.duration` overlap, no sandbox validation work).

## Decisions

### D1 — Native `.mjs` application bundle, packages loaded through `import`

Each app's `webpack.config.js` sets `experiments.outputModule`,
`output: { module: true, chunkFormat: 'module', library: { type: 'module' }, filename: 'app.mjs' }`
and `externalsType: 'module'`. It replaces Nx's CommonJS externals with
`nodeExternals({ importType: 'module', modulesDir: <workspace>/node_modules })`, passing
`externalDependencies: 'none'` and `mergeExternals: true` to `NxAppWebpackPlugin` so the plugin
keeps the config's externals. Each `tsconfig.app.json` sets `module: esnext` /
`moduleResolution: bundler`. That is the convention the Vite apps and libs already use, and it
keeps extensionless relative imports (`.claude/rules/all-ts.md`).

- *Alternative: hybrid (Finding 3).* Lower risk, and OTel works without a hook. Rejected because
  packages still go through `require(esm)`, which leaves the top-level-await failure mode in place,
  and production would still pick dependencies' `require` entries while Vitest picks `import`
  entries.
- *Alternative: `"type": "module"` + `nodenext`.* Rejected: it forces `.js` on every relative import
  and turns `webpack*.js`, `vitest.config.ts` and the swc-node scripts into ESM.
- *Why `nodeExternals` and not Nx's `externalDependencies` list:* Nx emits `commonjs <request>`
  for list entries (`apply-base-config.js`). `webpack-node-externals` keeps today's "every
  installed package is external" behaviour and only changes how each is loaded.

### D2 — CommonJS launcher `dist/main.js` registers the OTel ESM hook

A static launcher, `apps/<app>/launcher/main.js`, is outside `src` so neither `tsc` nor
webpack compiles it. Production configs copy it to `dist/main.js` through `NxAppWebpackPlugin`'s
`assets` option. It:

1. calls `require('node:module').register('@opentelemetry/instrumentation/hook.mjs', pathToFileURL(__filename))`;
2. `import('./app.mjs')`, and on rejection logs the error and exits with code 1.

Node treats `main.js` as CommonJS as long as no `package.json` between it and the filesystem root
declares `"type": "module"`. `dist` has none after `build`. The pruned manifest `prune-lockfile`
writes into `dist` for the image is not checked yet; the Docker slice inspects it. `@opentelemetry/instrumentation` is a direct
dependency of both apps, so the hook resolves from `dist` in the image after
`npm ci --omit=dev`. The hook makes the instrumentations' patches reach ESM-loaded modules. It
does not by itself start the SDK before the application's packages are evaluated: D8 does that.
The observability-telemetry delta spec records both.

- *Alternative: `node --import <register>.mjs dist/app.mjs`* (OTel's documented form).
  Rejected: both Dockerfiles, the root `Dockerfile`, Nx `serve`, `bff-docker-image`, the README
  smoke test and any operator-overridden command would need the flag. Forgetting it silently drops
  outbound instrumentation, while the launcher makes the default path correct.
- *Alternative: a TS entry with top-level `await import('./main')` bundled by webpack, instead of
  the launcher.* Rejected for registering the hook: `register()` must run before the bundle's
  first package import, and only a file the bundler never touches guarantees that. The same
  dynamic-import split is used inside the bundle for a different purpose, starting the SDK before
  the application graph (D8), where a build-time guard checks the chunk layout.
- *Alternative: no hook.* Rejected by Finding 5.

### D3 — Source fixes required by ESM

- `static-assets.ts`: default `baseDir` to `import.meta.dirname` in `resolveFrontendRootPath`
  and `resolveOverlaySandboxRootPath`. `app.mjs` sits in the same `dist` folder `main.js`
  occupied, so the candidate paths are unchanged. The existing `static-assets.spec.ts` cases
  pass `baseDir` explicitly and are unaffected.
- `ajv/dist/2020` → `ajv/dist/2020.js` in `snapshot-acceptance.ts` and
  `studio-contract.fixtures.ts`.
- JSON: `app-version.ts` switches to a default import. `apps/mcp-app-sandbox/src/telemetry/otel-sdk.ts`
  switches `import * as packageJson` to a default import. Under strict ESM, the namespace form
  exposes only `default`, so `name`/`version` would silently fall back to
  `'mcp-app-sandbox'`/`'unknown'`.
- Guard: each app's ESLint config gets `no-restricted-globals` for `__dirname`, `__filename` and
  `require` in `src/**/*.ts`, excluding `*.spec.ts`, test fixtures, and the two swc-node
  generator scripts (`openapi-spec.ts`, `managed-config-schema.ts`), which stay CommonJS on
  purpose (Finding 8).

### D4 — Delete the resolve stubs and `webpack.shared.js`

Inventory of what `webpack.shared.js` held and why each entry is no longer needed:

| Removed entry | What it was for |
| --- | --- |
| alias `@nestjs/websockets/socket-module` | Nest's optional WebSocket module, which `@nestjs/core` loads only if installed |
| alias `@nestjs/microservices/microservices-module` | Nest's optional microservices initialisation |
| alias `@nestjs/microservices` | the dynamic load of the microservices package |
| alias `class-transformer/storage` | the fallback path to older class-transformer versions' metadata storage |
| alias `class-transformer$` | pinned one CommonJS copy so metadata inherited through `@nestjs/mapped-types` matched (#9752) |
| alias `@fastify/static` | Nest's unused Fastify static-file integration |
| ignored warning: critical dependency (expression in `require`) | emitted while webpack parsed Nest internals |
| ignored warning: `file-type` export not found | emitted while webpack parsed a Nest import of `file-type` |

Every entry matched code inside `node_modules`. With all packages external, webpack never parses
Nest's internal imports, so none of them is consulted (Finding 1). A CommonJS rebuild without the
aliases and both warning masks produced a byte-identical `main.js` (SHA-256
`c82b218404644769db4613d3ea0bc02a769076773a43ea6f08d858f5673a629d`). The class-transformer
identity that `class-transformer$` used to guarantee holds under ESM by package layout
(Finding 7).

`NESTJS_RESOLVE_ALIASES` is removed (Finding 1). `NESTJS_IGNORED_WARNINGS` is removed if the ESM
build emits neither warning. Both match code inside `node_modules`, which is never parsed. If a
warning still appears, the pattern stays next to its only consumer, with a comment naming the
module that emits it. `webpack.shared.js` is then deleted.

### D5 — Dev watch config (`webpack.hmr.config.js`)

It gets the same output and externals as D1 (`ts-loader` stays, `transpileOnly`). A small inline
plugin emits `launcher/main.js` as `main.js` with `compilation.emitAsset`, because
`copy-webpack-plugin` is only a transitive dependency. `RunScriptWebpackPlugin` keeps
`name: 'main.js'`, so dev also goes through the launcher.

### D6 — One exported factory for the global `ValidationPipe`; keep the current body

Move `flattenValidationErrors` and the pipe construction from `main.ts` into
`apps/chat-api/src/common/pipes/global-validation.pipe.ts` as `createGlobalValidationPipe()`. It
uses the same options and the same `exceptionFactory`: the warn log of `{ property, constraints }`
without `value`, and `BadRequestException(string[])`. `main.ts` calls it. A new
`apps/chat-api/src/common/pipes/tests/global-validation.e2e.spec.ts` boots a Nest app with a
test-only controller and DTO (required string, nested object, no extra fields). It registers the
factory and `TraceparentErrorFilter`, and wraps requests in an active span the way
`traceparent-error.filter.spec.ts` does (`AsyncHooksContextManager` + `trace.setSpan`). It then
asserts the exact bodies from the `chat-api-backend` delta spec.

Decision on Nest 12's `errorFormat` / `maxErrorMessagesLength`: **not adopted**. Both are read
only by Nest's built-in factory, so with a custom factory they do nothing. Switching to the
built-in factory to use them would change messages (nested paths gain prefixes), and `'grouped'`
would break `getApiErrorDetails`. A message cap is a separate contract change.

- *Alternative: migrate all 78 hand-written test pipes to the factory.* Out of scope. The
  contract spec is the guard, and those tests check status codes, not bodies.

### D7 — Drop the stale Keyv CommonJS mock

`cache.config.spec.ts` mocks `@cacheable/memory` with its CommonJS entry "as the backend bundle
does". After D1 the bundle loads the ESM entry and Nest 12 duck-types Keyv (Finding 7), so the
mock is removed and the spec runs against the real ESM entry, as production now does.

### D8 — `main.ts` starts the SDK, then loads the application chunk

`observability-telemetry` requires the SDK to start before Nest, Express or an HTTP client is
loaded. In an ES module chunk webpack emits every package import as a static `import` at the
top of the file, so with `main.ts` importing Nest directly, `@nestjs/core`, `express`,
`openid-client` and `undici` were all evaluated before `initializeOpenTelemetry()` ran in the
module body (found by the re-review: `NestFactory` and those packages were loaded at
`sdk.start()`). `optimization: false` keeps module order but cannot move a package import below
module code.

Each app's former `main.ts` body moves to `src/bootstrap.ts`. `main.ts` keeps only
`import './telemetry/otel-sdk'` and `await import(/* webpackChunkName: "bootstrap" */ './bootstrap')`.
Webpack emits `bootstrap.ts`'s graph as `dist/bootstrap.mjs` (`output.chunkFilename: '[name].mjs'`
in both configs and the watch config), so its package imports are evaluated when the dynamic
import runs, after `sdk.start()`. Modules both chunks use, such as `otel-sdk.ts` itself, stay in
the entry chunk and are shared, so `shutdownOpenTelemetry()` still sees the started SDK. A
rejected top-level await rejects the launcher's `import('./app.mjs')`, which logs and exits 1.

`tools/webpack-telemetry-entry-guard.cjs` (`TelemetryEntryGuardPlugin`) checks the layout on
every production and watch build: it fails the compilation when a chunk with the runtime holds an
external other than `@opentelemetry/*` or a Node built-in. Its `node --test` spec compiles a
split and a static fixture; the PR workflow runs it.

- *Alternative: start the SDK in the launcher.* Rejected: the SDK singleton would live in a second
  bundle, separate from the `shutdownOpenTelemetry()` the application calls.
- *Alternative: drop the loader hook once loading is deferred.* The re-review's experiment showed
  OIDC tracing still working without the hook after deferral, but it covered local HTTP only, and
  the hook is what instruments packages that import `http` as ES modules. Kept; revisit
  separately with HTTPS, watch and container runs.

### D9 — Exporter requests are recognised by their context, not their destination

The first filter for the exporters' own POSTs compared an outbound request's scheme, host and port
with every configured OTLP endpoint. It also dropped the span, `traceparent` and client metric of
any other request to that origin, such as OIDC discovery behind the gateway that also fronts the
collector, and of requests to the endpoint of a signal whose exporter was `none`.

The SDK already marks its exports: `BatchSpanProcessor`, `BatchLogRecordProcessor` and
`PeriodicExportingMetricReader` call the exporter inside `suppressTracing(context.active())`.
`ignoreOutgoingRequestHook` therefore returns `isTracingSuppressed(context.active())`
(`isTelemetryExportRequest` in `apps/chat-api/src/telemetry/excluded-paths.ts`).
`@opentelemetry/core` moves from `devDependencies` to `dependencies` because the bundle now
imports it. Unit tests drive each of the three SDK export paths with a fake exporter and assert
the flag is set inside them, so an OpenTelemetry upgrade that drops the suppression fails a test.
The sandbox keeps outgoing instrumentation off (it makes no outbound requests).

- *Alternative: match method plus the exact export URL of each enabled signal.* Rejected: it
  re-implements the exporters' URL resolution (shared endpoint plus `/v1/<signal>`, per-signal
  overrides, defaults), and a POST from the application to that URL would still be dropped.

## Risks / Trade-offs

- [A CommonJS package's named export is invisible to Node's `cjs-module-lexer`, so an
  `import { x } from 'pkg'` is `undefined` at runtime] → `webpack-node-externals` + `externalsType:
  'module'` compiles named imports to namespace property reads. Boot plus the request smoke
  exercise startup wiring, not every path. Mitigation: the apply slice greps `app.mjs` for every
  external namespace's named property reads and checks each against the CJS package's
  `module.exports` keys in a small node script; a mismatch is fixed with a default import.
- [`import-in-the-middle` wraps every ESM module: startup cost and known incompatibilities] →
  Measure boot time CJS vs ESM in the smoke slice. If boot regresses by more than 20 %, restrict
  the hook to the instrumented modules with `register(..., { data: { include: ['http', 'https',
  'undici'] } })` (iitm's include list) and re-check Finding 5.
- [With the hook, the OTLP exporter's own POSTs show up as `http.client.request.duration` points
  (seen in the probe for `localhost:4318`)] → They did; D9 filters them by the exporter's context.
- [Someone runs `node dist/app.mjs` directly] → It boots, but outbound `http`/`https`
  instrumentation is lost. Both READMEs document that `main.js` is the entry point.
- [Pruned `dist/package.json` gains `"type"` in a future Nx version, turning `main.js` into ESM] →
  The launcher uses only `require`/`__filename`, so it would fail loudly at boot. The PR
  `docker_build_images` job and the smoke boot catch it. Renaming it to `main.cjs` is the fallback,
  but it would need a `bff-docker-image` delta.
- [`@nx/js:node` serve runs the launcher through its own dynamic-import wrapper] → Verified
  shape: it already supports a dynamic import of a CJS file. `npm run start:api` is in the
  verification list.
- [Trade-off] Two files in `dist` instead of one, and a hand-written JS launcher outside type
  checking. Kept to fewer than 15 lines, linted, and covered by the boot smoke.

## Migration Plan

1. Land in one PR: build changes, source fixes, launcher, validation factory and e2e, docs.
2. No operator action: the image entry, port, env and pruned-install flow are unchanged.
3. **Rollback:** revert the PR. No data, API, or deployment-shape change exists in either
   direction.

## Open Questions

- None that block apply. Two items are settled during apply by measurement, with the thresholds
  above: whether the iitm include list is needed, and whether the exporter-request filter is
  needed.
