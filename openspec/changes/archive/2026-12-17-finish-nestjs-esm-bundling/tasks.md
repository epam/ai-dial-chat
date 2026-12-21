Slicing strategy: **risk-first**, after one independent contract slice. Slice 1 pins the 400
contract, which does not depend on the module format and is cheap. Slice 2 proves the riskiest
part end to end on `chat-api`: native ESM build, launcher, and boot. Slice 3 checks the
telemetry and interop risks from design.md before anything widens. The dev loop, the second app,
images and docs follow. Every slice leaves both apps buildable and bootable.

## 1. Pin the global validation error contract (design D6)

- [x] 1.1 Create `apps/chat-api/src/common/pipes/global-validation.pipe.ts` exporting
  `createGlobalValidationPipe()` and `flattenValidationErrors`, moved verbatim from
  `apps/chat-api/src/main.ts`: same options, same warn log without `value`, same
  `BadRequestException(string[])`. Do not set `errorFormat` or `maxErrorMessagesLength`. Add JSDoc
  explaining why the custom factory exists: no submitted values in logs, and a flat `string[]` for
  `getApiErrorDetails`.
- [x] 1.2 Replace the inline `new ValidationPipe({...})` in `apps/chat-api/src/main.ts` with
  `createGlobalValidationPipe()`. Remove the `validationLogger` constant and any import that
  becomes unused (`BadRequestException`, `ValidationPipe`, the `ValidationError` type; keep
  `Logger` if `main.ts` still uses it).
- [x] 1.3 Unit tests in `apps/chat-api/src/common/pipes/tests/global-validation.pipe.spec.ts`:
  `flattenValidationErrors` flattens nested children with dotted property paths and never includes
  `value`. The factory's exception has the flat, unprefixed message list.
- [x] 1.4 E2E (supertest) in `apps/chat-api/src/common/pipes/tests/global-validation.e2e.spec.ts`.
  Use a test-only controller and DTO (required `name: string`, nested `child` with `name: string`,
  no other fields). Register `createGlobalValidationPipe()` and `TraceparentErrorFilter`. Enable
  `AsyncHooksContextManager` + `W3CTraceContextPropagator`, and wrap requests in an active span
  through a test middleware, as `apps/chat-api/src/common/filters/tests/traceparent-error.filter.spec.ts`
  does. Assert the exact body (`toEqual`) for: missing `name`; unknown property `bogus`
  (`"property bogus should not exist"`); nested `child.name` failure without a path prefix;
  `traceparent` present with an active span and absent without one.
- Verification:
  - `npm run test:file -- apps/chat-api/src/common/pipes/tests/global-validation.pipe.spec.ts`
  - `npm run test:file -- apps/chat-api/src/common/pipes/tests/global-validation.e2e.spec.ts`
  - `npm run test:file -- apps/chat-api/src/common/filters/tests/traceparent-error.filter.spec.ts`
  - `npm run verify:changed`

## 2. Native ESM bundle for chat-api, behind the CJS launcher (design D1–D4)

- [x] 2.1 `apps/chat-api/tsconfig.app.json`: set `module: "esnext"` and
  `moduleResolution: "bundler"`. Keep `composite`, decorators, `esModuleInterop` and
  `resolveJsonModule`.
- [x] 2.2 ESM source fixes:
  - `apps/chat-api/src/app/static-assets.ts`: default `baseDir` to `import.meta.dirname` in
    `resolveFrontendRootPath` and `resolveOverlaySandboxRootPath`;
  - `ajv/dist/2020` → `ajv/dist/2020.js` in
    `apps/chat-api/src/app-config/managed-runtime/snapshot-acceptance.ts` and
    `apps/chat-api/src/app-config/tests/managed-config/studio-contract.fixtures.ts`;
  - `apps/chat-api/src/common/utils/app-version.ts`: default JSON import instead of
    `{ version }`.
- [x] 2.3 Add `apps/chat-api/launcher/main.js`, a CommonJS launcher of under 15 lines with a header
  comment pointing to design D2. It registers `@opentelemetry/instrumentation/hook.mjs` with
  `node:module`'s `register(…, pathToFileURL(__filename))`, then `import('./app.mjs')`. On
  rejection it calls `console.error` and `process.exit(1)`. Make sure the workspace ESLint config
  lints it as CommonJS.
- [x] 2.4 `apps/chat-api/webpack.config.js`:
  - `experiments.outputModule`; `output.module`, `chunkFormat: 'module'`,
    `library.type: 'module'`, `filename: 'app.mjs'`; `externalsType: 'module'`;
  - `externals: [nodeExternals({ importType: 'module', modulesDir: <workspace node_modules> })]`;
  - `NxAppWebpackPlugin` with `externalDependencies: 'none'`, `mergeExternals: true`, and an
    `assets` entry that copies `./launcher/main.js` to `dist/main.js`;
  - remove the `NESTJS_RESOLVE_ALIASES` alias.
- [x] 2.5 Build without `ignoreWarnings`. If neither `NESTJS_IGNORED_WARNINGS` pattern appears,
  delete it. Otherwise inline only the pattern still needed, with a comment naming the module
  that emits it. Delete `apps/chat-api/webpack.shared.js` once nothing imports it.
- [x] 2.6 ESLint guard (design D3): in `apps/chat-api/eslint.config.mjs`, add
  `no-restricted-globals` for `__dirname`, `__filename` and `require` on `src/**/*.ts`. Exclude
  `*.spec.ts`, `src/**/tests/**`, `src/openapi-spec.ts` and `src/managed-config-schema.ts`, which
  stay CommonJS under swc-node.
- Verification:
  - `npm run test:file -- apps/chat-api/src/app/tests/static-assets.spec.ts`
  - `npm exec nx build chat-api`, then check: `dist/main.js` and `dist/app.mjs` exist; `app.mjs`
    has no `createRequire`, no `require("` for a package, and no inlined `node_modules` module.
    The app-local `apps/chat-api/node_modules/https-proxy-agent` stays an external, as it is
    today. No build warning.
  - Boot: `node apps/chat-api/dist/main.js` logs "Nest application successfully started", and
    `curl /api/health` returns 200.
  - Failure path: temporarily rename `dist/app.mjs`, then confirm the launcher prints the error
    and exits non-zero.
  - `npm run openapi && npm run openapi:check` (swc-node scripts with the new tsconfig).
  - `npm exec nx lint chat-api`, `npm run typecheck:affected`
  - `npm run verify:changed`, `npm run build:quiet`

## 3. Prove telemetry and interop on the ESM bundle (design Risks)

- [x] 3.1 Telemetry smoke from `apps/chat-api/README.md` ("Production smoke test"), with
  `OTEL_METRICS_EXPORTER=prometheus`. Check that the scrape has an `http.client.request.duration`
  point from `@opentelemetry/instrumentation-http` for the OIDC discovery host, that a traced route
  returns a `traceparent` header, and that SIGTERM exits cleanly within the documented bound.
  Repeat with `node dist/app.mjs` and confirm the client point is missing. That is the documented
  unsupported mode.
  - Result (2026-12-17, Windows, Node 24.16): through `dist/main.js` the scrape has
    `http_client_request_duration` for the OIDC discovery host (`keycloak…:443`), a traced
    route returns `traceparent`, `/api/health` is 200. `node dist/app.mjs` boots with no client
    point. SIGTERM cannot be sent gracefully on Windows (`kill` terminates); the graceful
    shutdown is checked in the Linux container in 7.2.
- [x] 3.2 Exporter self-measurement. Run with an OTLP exporter pointing at an unreachable
  endpoint. If its POSTs appear as `http.client.request.duration` points, add an
  `ignoreOutgoingRequestHook` to `buildInstrumentations` in
  `apps/chat-api/src/telemetry/otel-sdk.ts` that skips the configured
  `OTEL_EXPORTER_OTLP_ENDPOINT` (and per-signal endpoint) origins, with unit tests in
  `apps/chat-api/src/telemetry/tests/`. If they do not appear, record the result here and skip
  the change.
  - Result: the ESM bundle recorded the OTLP exporter's POSTs to the unreachable
    `127.0.0.1:4399` as client points; the CommonJS bundle on `development` did not. Added
    `collectOtlpExporterOrigins` / `isOtlpExporterRequest` in
    `apps/chat-api/src/telemetry/excluded-paths.ts` and the hook in `buildInstrumentations(env)`,
    tested in `telemetry/tests/excluded-paths.spec.ts` (no `otel-sdk.spec.ts` exists). After the
    change only the OIDC host remains.
  - Superseded by 10.1: the origin match also hid other requests to the collector's origin.
- [x] 3.3 Boot time. Compare 5 cold boots of the CJS bundle on `development` with 5 of the ESM
  bundle, measuring time to "Nest application successfully started". If the median regresses by
  more than 20 %, restrict the hook to `http`, `https` and `undici` through iitm's `include` data
  in `apps/chat-api/launcher/main.js`, and repeat 3.1. Record the numbers here.
  - Result (median of 5, time to "Nest application successfully started"): CJS 2461–2616 ms;
    ESM with the unrestricted hook 3847 ms (+47 %); ESM with `include: ['http', 'https', 'undici']`
    2796 ms (+14 %); ESM without hook 2292 ms. The include list is in the launcher, and 3.1 was
    repeated with it (client point present).
- [x] 3.4 Named-export audit. Use a throwaway node script outside the repository, not committed. For every
  `import * as` external namespace in `dist/app.mjs`, collect the named properties the bundle
  reads and check each against the real export keys from `await import(pkg)`. Fix any missing
  name with a default import at the source. Record the result here.
  - Result: 60 external packages, 219 named reads, 0 missing when resolved with ESM
    conditions from `dist`. (Resolving with `require` conditions falsely flags
    `openid-client`'s `custom`/`generators`, which its `index.mjs` re-exports.)
- Verification:
  - `npm run test:file -- apps/chat-api/src/telemetry/tests/otel-sdk.spec.ts` (only if 3.2
    changed code)
  - `npm run verify:changed`

## 4. Dev loop: watch config and Nx serve (design D5)

- [x] 4.1 `apps/chat-api/webpack.hmr.config.js`: same ESM output and module externals as 2.4
  (`ts-loader` stays). Add a small inline plugin that emits `launcher/main.js` as `main.js` with
  `compilation.emitAsset`. Keep `RunScriptWebpackPlugin({ name: 'main.js', autoRestart: true })`.
  Remove the alias spread.
- Verification:
  - `npm run start:api:dev` boots. An edit to a controller restarts the process, and
    `/api/health` answers after the restart.
  - `npm run start:api` boots (`@nx/js:node` runs `dist/main.js`).

## 5. Same change for mcp-app-sandbox

- [x] 5.1 `apps/mcp-app-sandbox/tsconfig.app.json`: `module: "esnext"`,
  `moduleResolution: "bundler"`.
- [x] 5.2 `apps/mcp-app-sandbox/src/telemetry/otel-sdk.ts`: default JSON import instead of
  `import * as packageJson`. Add a test to
  `apps/mcp-app-sandbox/src/telemetry/tests/otel-sdk-runtime.spec.ts`, where `buildResource` is already tested, asserting
  that `buildResource` reports the real package name and version, not the fallbacks.
- [x] 5.3 Add `apps/mcp-app-sandbox/launcher/main.js` (same content as 2.3), and the ESM output,
  externals and launcher asset in `apps/mcp-app-sandbox/webpack.config.js`.
  - Result: the sandbox has the same exporter self-measurement as 3.2 (POSTs to the OTLP
    endpoint showed up as `http_client_request_duration`). The sandbox makes no outbound
    requests, so `buildInstrumentations` now sets `disableOutgoingRequestInstrumentation: true`,
    with a test in `otel-sdk-runtime.spec.ts`. After it: route 200 with an allowlisted
    `Referer`, server points present, no client points.
- [x] 5.4 ESLint guard as in 2.6, in `apps/mcp-app-sandbox/eslint.config.mjs`.
- Verification:
  - `npm run test:file -- apps/mcp-app-sandbox/src/telemetry/tests/otel-sdk-runtime.spec.ts`
  - `npm exec nx build mcp-app-sandbox` emits `dist/main.js` and `dist/app.mjs`.
    `npm run start:mcp-app-sandbox` boots, and its route answers.
  - `npm exec nx lint mcp-app-sandbox`, `npm run verify:changed`

## 6. Remove the stale Keyv CommonJS mock (design D7)

- [x] 6.1 In `apps/chat-api/src/app/tests/cache.config.spec.ts`, delete the
  `vi.mock('@cacheable/memory', …createRequire…)` block and its comment.
- Verification:
  - `npm run test:file -- apps/chat-api/src/app/tests/cache.config.spec.ts`
  - `npm run test:file -- apps/chat-api/src/content-sources/tests/content-sources.service.spec.ts`
    and `npm run test:file -- apps/chat-api/src/content-sources/tests/content-sources-admission.e2e.spec.ts`
    (both build the second Keyv store through `createContentSourcesCaches`)

## 7. Docker images

- [x] 7.1 Run `npm exec nx run chat-api:prune` and `npm exec nx run mcp-app-sandbox:prune`.
  Confirm the pruned `dist/package.json` has no `"type"` field and lists
  `@opentelemetry/instrumentation`, so the launcher stays CommonJS and its hook resolves after
  `npm ci --omit=dev`.
  - Result: both pruned `dist/package.json` files have no `"type"` and list
    `@opentelemetry/instrumentation@^0.223.0`.
- [x] 7.2 Build and run `apps/chat-api/Dockerfile`, the root `Dockerfile` and
  `apps/mcp-app-sandbox/Dockerfile` locally with their unchanged `CMD`. Each container must
  reach "Nest application successfully started".
  - Result: all three images build and boot with the unchanged `CMD`. BFF: `/api/health` 200,
    an OIDC `http_client_request_duration` point, `docker stop` exits 0 in ~6.3 s, the same as
    the CommonJS bundle mounted into the same image. Sandbox: route 200 with an allowlisted
    `Referer`, exit 0. Root: `/api/health` 200 and the SPA at `/` 200 (static-assets path via
    `import.meta.dirname`), exit 0. The CI jobs run on the PR.
- Verification:
  - The PR `docker_build_images` job and the root image job are green.

## 8. Docs (same commit as the code they describe)

- [x] 8.1 `docs/architecture.md`: in the backend section (`apps/chat-api` entry), state that both
  Nest apps ship a native ES module bundle (`dist/app.mjs`) started through the CommonJS launcher
  `dist/main.js`, which registers the OTel ESM hook. Note that packages load through `import`,
  with no resolve stubs.
- [x] 8.2 `apps/chat-api/README.md`: update the "Development mode with webpack HMR" section and
  the production build note (`main.js` is the launcher, `app.mjs` the bundle; running `app.mjs`
  directly loses outbound HTTP instrumentation). The smoke-test commands stay unchanged.
- [x] 8.3 `apps/mcp-app-sandbox/README.md`: extend the telemetry note (`optimization: false` plus
  first import) with the launcher's loader hook.
- [x] 8.4 Add a comment above `createGlobalValidationPipe()` that links the decision against
  `errorFormat` to this change's design D6.
- Verification:
  - `npm run validate:docs`
  - `npm run validate:specs`

## 9. Close out

- [x] 9.1 Draft the follow-up issue text for the user to file (do not fix here, and do not post it
  without the user's go-ahead): `@opentelemetry/instrumentation-http@0.223.0` emits
  `http.server.request.duration` next to `MetricsInterceptor`. This contradicts the
  `observability-telemetry` requirement "No duplicate HTTP metric sources" and already happens in
  the CommonJS bundle.
- [x] 9.2 Run the `code-review-and-quality` review, including the existing-spec conformance gate
  for `chat-api-backend`, `observability-telemetry`, `bff-docker-image`,
  `trace-error-body-enrichment` and `external-service-authentication`.
  - Result: the review's one blocking finding (the include list missing `node:https`, used by
    `jose`) was a false positive. iitm adds the `node:` form of every builtin in a static
    `include` list, and a probe confirmed that jose's `node:https` import is hooked with the
    list and not hooked without it. Its nit was fixed: `webpack.hmr.config.js` now watches
    `launcher/main.js`. The conformance gate was run by hand (`spec-impact` only diffs
    commits): every spec citing a changed file was checked, and no requirement is broken
    outside the two delta specs.
- [x] 9.3 `npm run verify:full` once.
  - Result (local, Windows): `typecheck:full` and every `lint` target pass. `format:check`
    fails only on `.github/instructions/docs.instructions.md` and
    `react-event-handler-naming.instructions.md`, which are untouched here and already unformatted
    on `development`, so `verify:full` stopped before `test:full`, which was then run on its own.
    The chat-api suite segfaults on this machine under the `threads` pool, on clean `development`
    too. With `--pool=forks` it passes 13321 of 13322: one timing flake in
    `request-timing.integration.spec.ts` (8 ms against a 10 ms bound) that passes alone, 3 of 3 here
    and 2 of 2 on `development`. The 3 `libs/chat-hooks` failures in
    `deployment-endpoint-url.spec.ts` fail identically on clean `development`; no lib is changed.
    CI is the authoritative full run.

## 10. Re-review fixes (`nestjs-esm-review.md`, design D8/D9)

- [x] 10.1 Replace the origin-based OTLP filter with the exporter's own marker (design D9):
  `ignoreOutgoingRequestHook` returns `isTelemetryExportRequest()`
  (`isTracingSuppressed(context.active())`) from `apps/chat-api/src/telemetry/excluded-paths.ts`;
  `collectOtlpExporterOrigins` / `isOtlpExporterRequest` are removed. `@opentelemetry/core`
  moves to `dependencies`. Tests in `apps/chat-api/src/telemetry/tests/excluded-paths.spec.ts`
  drive the batch span processor, batch log record processor and periodic metric reader with a
  fake exporter and assert the flag inside each export.
- [x] 10.2 Start the SDK before the application graph (design D8): the former `main.ts` body of
  both apps moves to `src/bootstrap.ts`; `main.ts` keeps the telemetry import and
  `await import('./bootstrap')`; `output.chunkFilename: '[name].mjs'` in both
  `webpack.config.js` files and `apps/chat-api/webpack.hmr.config.js`.
- [x] 10.3 Guard the layout: `tools/webpack-telemetry-entry-guard.cjs` in all three webpack
  configs, `tools/webpack-telemetry-entry-guard.spec.mjs` (`npm run webpack:telemetry-entry:test`),
  run by the PR workflow.
- [x] 10.4 Move the inventory of removed `webpack.shared.js` entries into design D4.
- Verification:
  - Result (2026-12-17, Windows, Node 24): both builds emit `main.js`, `app.mjs` and
    `bootstrap.mjs`. `app.mjs` imports only `@opentelemetry/*` and `node:*`; every Nest,
    Express, openid-client and undici import is in `bootstrap.mjs`. A static `@nestjs/common`
    import added to the sandbox `main.ts` fails its build with the guard's error.
  - Result: live smoke through `node dist/main.js` with OIDC discovery and the OTLP collector on
    one origin (`OTEL_TRACES_EXPORTER=otlp`, `OTEL_METRICS_EXPORTER=prometheus`), in three runs:
    shared `OTEL_EXPORTER_OTLP_ENDPOINT`, per-signal `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`, and
    with `OTEL_LOGS_EXPORTER=otlp`. Each time the discovery GET carried `traceparent` and has a
    client point, the collector received the trace (and log) POSTs, no POST client point exists,
    and `GET /api/v1/auth/login/okta?bogus=1` returned the pinned 400 body with the inbound
    trace ID in `traceparent`.
  - Result: `npm run start:api:dev` boots through the launcher with `bootstrap.mjs` emitted and
    `/api/health` answers 200, also after a rebuild; the sandbox boots with the SDK enabled.
  - Not re-run: Docker images and the full chat-api suite; CI covers them.
