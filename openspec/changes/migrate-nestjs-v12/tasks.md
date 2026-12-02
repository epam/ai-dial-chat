Slicing strategy: risk-first. The highest-risk unknown is whether `@nx/webpack`'s CommonJS
bundling still builds and boots against v12's ESM-shipped packages (design.md Risks 1 and 2), so
that is proven immediately after the version bump, before any behavioral verification work.
Everything after is a vertical slice per migration-guide risk area called out in design.md's D2.

**Applied (2026-12-02).** Rebased on `development` and finished sections 3, 9 and 10. The four
v12 behavior changes found while applying are decided in design.md (D2 *ConsoleLogger* and D6):
`structuredParams: false` in `NestOtelLogger`, the bare `*path` not-found template mapped to
`unmatched`, the lifecycle listener prepended, and the swagger `allOf` form expected in the
usage-history schema spec.

Running `nx test chat-api` locally with `MANAGED_CONFIG_*` set in `apps/chat-api/.env.local`
adds about 200 failures unrelated to this change: `nx test` loads that file, and fixtures that
build `new ConfigService({})` read it from `process.env`. Use `NX_LOAD_DOT_ENV_FILES=false`.

## 0. Prerequisites (outside this change)

- [x] 0.1 Nx on 24.x on `development`. It has been on 24.1.0 since #10082.
- [x] 0.2 An Nx 24.1 release whose `@nx/nest` peers `@nestjs/core`/`@nestjs/common` at
  `<13.0.0`: `@nx/nest@24.1.0`, from
  [nrwl/nx#36937](https://redirect.github.com/nrwl/nx/pull/36937) (merged 2026-11-04). Its
  optional `upgrade-to-nest-12` migration is not used (design.md D4).

## 1. Bump `@nestjs/*` versions

Do not use `nest upgrade` (design.md D1) or `nx migrate --run-migration=@nx/nest:upgrade-to-nest-12`
(design.md D4); every version below is hand-edited.

- [x] 1.1 Run `npm exec nx run-many -t build --projects=chat-api,mcp-app-sandbox` once
  beforehand to capture a pre-migration baseline build (sanity check that both apps build clean
  before touching dependencies).
- [x] 1.2 Re-resolve the current release of every package in design.md D5's table
  (`npm view <package>@latest version`) and update the table if any moved since 2026-12-01.
- [x] 1.3 Hand-edit the manifests to D5's floors, with the identical range for a package in every
  manifest that declares it:
  - root `package.json`: `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`,
    `@nestjs/swagger`, `@nestjs/cache-manager` (`dependencies`); `@nestjs/testing`,
    `@nestjs/schematics` (`devDependencies`);
  - `apps/chat-api/package.json`: the same `dependencies` plus `@nestjs/config`;
    `@nestjs/testing` (`devDependencies`);
  - `apps/mcp-app-sandbox/package.json`: `@nestjs/common`, `@nestjs/core`,
    `@nestjs/platform-express`, `@nestjs/config` (`dependencies`).

  Leave `cache-manager` (`^7.2.9`) unchanged.
- [x] 1.4 Refresh the lockfile (design.md D5): drop the top-level `node_modules/@nestjs/*`
  entries from `package-lock.json`, for example with
  `jq '.packages |= with_entries(select(.key | test("^node_modules/@nestjs/") | not))'`, then run
  `npm install`. Without this step npm keeps `@nestjs/config@4.0.4` and fails with `ERESOLVE`.

### Verification

- `npm install` completes without an unresolved peer-dependency error. `EBADENGINE` warnings for
  `@nestjs/schematics` / `@angular-devkit/*` on a local Node below 24.15 are expected
  (design.md Risks).
- `npm ls @nestjs/core @nestjs/common @nestjs/config` shows a single 12.x copy each, apart from
  the v11 copies nested under `@openapitools/openapi-generator-cli`.
- The resolved versions match D5's table.

## 2. Build and boot smoke both apps (risk-first check)

- [x] 2.1 Run `npm exec nx build chat-api` and `npm exec nx build mcp-app-sandbox`; if either
  fails on an ESM/CommonJS resolution error for a `@nestjs/*` submodule, add the failing module
  to `NESTJS_RESOLVE_ALIASES` in `apps/chat-api/webpack.shared.js` following the existing
  pattern (do not change `apps/chat-api`'s module system or `tsconfig` module target to resolve
  this).
- [x] 2.2 Boot `apps/chat-api` (`npm run start:api`) and `apps/mcp-app-sandbox`
  (`npm run start:mcp-app-sandbox`) locally. Confirm each process starts without a runtime
  `require`/`import` resolution error, then stop it.
- [x] 2.3 Confirm the bundle still holds a single `class-transformer` copy after the
  `@nestjs/mapped-types` 2 → 12 move (design.md D2), using #9752's checks:
  - the built `chat-api` bundle contains no `class-transformer/esm5` reference;
  - the bundle boots with a valid `CATALOG_CREATION_ROLES` JSON value
    (`'{"schemas":{"<id>":["<role>"]}}'`) and logs "Nest application successfully started"
    instead of `CATALOG_CREATION_ROLES must be a JSON object`.

  If either check fails, extend the `class-transformer` alias as design.md Risks describes.

  Result (2026-12-01): both checks pass. The first one is weak on its own: the bundle keeps no
  module paths and loads `class-transformer`, `class-validator` and every `@nestjs/*` package
  as external `require`s, so which copy is used is decided by Node's resolution at runtime. The
  boot check is the one that counts. It passed through `npm run start:api` and through
  `node dist/main.js` with
  `{"types":{"skill":["authors"]},"schemas":{"demo-schema":["team-A"]}}`. A negative control
  (`{"types":{"bogus":["x"]}}`) failed with `Environment validation failed`, which shows the
  value reaches validation, so the passing boot means the inherited `@Transform` ran.

### Verification

- `npm exec nx build chat-api`
- `npm exec nx build mcp-app-sandbox`
- `npm run build:quiet` (affected-build smoke covering both apps' dependents)

## 3. Verify `ConsoleLogger` / OTel log-bridge behavior unchanged

- [x] 3.1 Re-read `apps/chat-api/src/telemetry/nestjs-otel-logger.ts` against v12's
  `ConsoleLogger` `structuredParams: true` default; confirm no call site passes a trailing plain
  object after the message (per design.md D2, none did on 2026-10-22). Result (2026-12-02): more
  than 30 call sites now do, some with plain objects. `NestOtelLogger` passes
  `structuredParams: false` (design.md D2), and
  "prints a plain object after the message as a separate console entry" covers it.
- [x] 3.2 If `apps/chat-api/src/telemetry/tests/nestjs-otel-logger.spec.ts` does not already assert the
  emitted `severityNumber`/`severityText`/`attributes`/`body` shape for a representative
  `log`/`warn`/`error` call, add that assertion; otherwise confirm it still passes unmodified.
  The severity and `logger.name` tests already assert that shape and pass unmodified.
- [x] 3.3 Keep the HTTP lifecycle metrics contract across v12's routing changes (design.md D6):
  map the bare `*path` not-found template to `unmatched` in `resolveRouteTemplate`, and attach
  the lifecycle listener with `server.prependListener`. `http-lifecycle.integration.spec.ts`
  passes again; `http-metrics.spec.ts` covers the bare and the full wildcard template, and
  `http-lifecycle-listener.spec.ts` registers its handler before the listener, as `main.ts`
  does.

### Verification

- `npm run test:file -- apps/chat-api/src/telemetry/tests/nestjs-otel-logger.spec.ts`
- `npm run test:file -- apps/chat-api/src/telemetry/tests/http-lifecycle-listener.spec.ts`
  (covers the same bootstrap logger wiring)

## 4. Verify `@nestjs/config` v12 validation behavior unchanged

- [x] 4.1 Re-read `apps/chat-api/src/config/environment.config.ts` and its `ConfigModule.forRoot`
  wiring in `apps/chat-api/src/app/app.module.ts` against v12's Standard Schema option shape;
  confirm the plain `class-validator`-based `validate` function (not the Joi-specific
  `validationSchema` option) is unaffected, per design.md D2. Both apps pass only `isGlobal`,
  `envFilePath` and `validate`; no `validationSchema`/`validationOptions` is used. In
  `@nestjs/config` 12.1.1, `validate` keeps its signature and is now awaited.
- [x] 4.2 If no existing spec test covers the "missing required environment variable fails
  startup" scenario for the required `DIAL_CORE_URL`/`AUTH_SESSION_SECRET`/
  `AUTH_CALLBACK_BASE_URL` (`chat-api-backend` "Environment variable validation at startup";
  `DIAL_API_KEY` and `THEMES_CONFIG_URL` are optional), add one; otherwise confirm it still
  passes unmodified against the bumped `@nestjs/config`. None existed: the tests called
  `validate()` directly, which never exercises `@nestjs/config`. Added
  "validate through ConfigModule.forRoot" to `apps/chat-api/src/config/tests/validation.spec.ts`.
  It compiles a `ConfigModule.forRoot({ envFilePath, validate })` testing module with every
  required variable, then once without each one, and expects `Environment validation failed`.

### Verification

- `npm run test:file -- apps/chat-api/src/config/tests/validation.spec.ts`
- `npm run test:file -- apps/chat-api/src/config/validation.spec.ts`
- `npm run test:file -- apps/chat-api/src/config/tests/environment-composition.spec.ts`

## 5. Verify `@nestjs/cache-manager` v12 wiring and TTL/eviction behavior unchanged

- [x] 5.1 Re-read `CacheModule.registerAsync` in `apps/chat-api/src/app/app.module.ts` and the
  factory in `apps/chat-api/src/app/cache.config.ts` against v12's `CacheManagerOptions` type;
  confirm `cache-manager@^7.2.9` and `keyv@5.6.0` already clear v12's `>=6`/`>=5` floors (per
  design.md Context) and no store-level code change is required.
- [x] 5.2 Confirm the existing "Bounded shared application cache" and "In-memory caching for
  theme configuration" test coverage (LRU eviction at capacity, default/override TTL, zero-TTL,
  background sweep, shutdown cleanup) still passes unmodified against the bumped
  `@nestjs/cache-manager`.

### Verification

- `npm run test:file -- apps/chat-api/src/app/tests/cache.config.spec.ts`
- `npm run test:file -- apps/chat-api/src/themes/tests/theme.service.spec.ts`
- `npm run test:file -- apps/chat-api/src/scheduled-tasks/tests/scheduled-tasks.service.spec.ts`

## 6. Audit lifecycle-hook ordering, `@Optional()`, and custom pipes

- [x] 6.1 Re-list the lifecycle-hook implementers under `apps/chat-api/src/**` and
  `apps/mcp-app-sandbox/src/**` (design.md D2 has the 2026-12-01 list). For each `onModuleInit`
  and `onModuleDestroy` implementer, confirm it does not rely on another module's hook in the
  same phase having run first, since v12 runs each phase in module-hierarchy order. Pay most
  attention to `ProviderRegistryService.onModuleInit` (OIDC discovery) against the env/config
  providers, and to `ConversationGenerationService.onModuleDestroy` (save flush) against
  `TelemetryShutdownService.onApplicationShutdown`.

  Result (2026-12-01): no hook depends on another one in the same phase.
  - What v12 changes: module order is unchanged (`getModulesToTriggerHooksOn` sorted by
    distance, reversed for destroy). Inside a module, v11 started every provider's hook at once
    (`Promise.all`). v12 groups the providers by `hierarchyLevel` and runs the levels one after
    another, so a provider's dependencies finish their hook first.
  - `EnvConfigProvider`, `KeysService` and `ProviderRegistryService` read only `ConfigService`.
  - `ShadowComparison` subscribes in `onModuleInit`. `ManagedRuntimeService` emits snapshots
    only from the schedulers that `onApplicationBootstrap` starts, so the subscription always
    comes first.
  - `ConversationGenerationService`'s flush does not use the cache. `@nestjs/cache-manager` 12
    disconnects its stores in `onApplicationShutdown`, after the `onModuleDestroy` drain, as
    does `TelemetryShutdownService`.
- [x] 6.2 Confirm `@Optional()` is still used only in `ConversationGenerationService`'s
  constructor and that no class extends it (guard check — no code change expected).
- [x] 6.3 Grep both apps for custom `PipeTransform` implementations using `ArgumentMetadata`
  (v12 makes it generic); none existed on 2026-12-01, so this is a guard check only.

### Verification

- `npm exec nx test chat-api`
- `npm exec nx test mcp-app-sandbox`

## 7. Regenerate OpenAPI spec and `chat-api-client`

- [x] 7.1 Run `npm run openapi` and review the diff in `libs/chat-api-client/openapi.json` for
  any `operationId` or DTO schema change introduced by the `@nestjs/swagger` v12 bump.
  Result (2026-12-01): no `operationId` or DTO schema changed. Two parameter schemas changed
  form:
  - the `interface_type` array query parameter of `GET /api/v1/deployments` now carries its
    `example` (`["chat", "mcp"]`);
  - the `period` query parameter of `GET /api/v1/user/usage/history` now wraps its enum
    reference as
    `allOf: [{ $ref: UsageHistoryPeriod }]` with a sibling `example: "month"`. OpenAPI 3.0
    ignores siblings of a bare `$ref`, which is why swagger 12 wraps it. The same applies to
    `GET /api/v1/user/usage/totals`, added on `development` since; its schema spec already
    accepted both forms. `user-usage-history-response.schema.spec.ts` now expects the wrapped
    form (design.md D6).

  The generated client sources are byte-identical.
- [x] 7.2 Run `npm run openapi:check`; resolve any reported drift explicitly rather than
  regenerating over it without review.
- [x] 7.3 Build and lint `libs/chat-api-client` against the regenerated spec.

### Verification

- `npm run openapi`
- `npm run openapi:check`
- `npm exec nx build chat-api-client`
- `npm exec nx lint chat-api-client`

## 8. CI Node-version floor check

- [x] 8.1 Confirm the Node 24 minor resolved by `actions/setup-node` in
  `.github/workflows/pr.yml` / `release.yml` satisfies `@nestjs/schematics`' v12 floor
  (`^22.22.3 || ^24.15.0 || >=26`). Confirmed: `node-version: 24` resolves to the newest 24.x,
  `v24.22.1` on 2026-10-22 and `v24.23.0` on 2026-12-01. No workflow change needed.

### Verification

- Re-confirm in the CI log of the implementation PR (`node -v` in the setup-node step).

## 9. Update documentation

- [x] 9.1 Update every NestJS 11 mention in `docs/architecture.md` to NestJS 12: the
  Monorepo & Tooling tech-stack table, the system diagram's `apps/chat-api` box, the backend
  section intro, and the Decision Log's backend-framework row.
- [x] 9.2 Update the root `README.md` tech-stack list's NestJS version reference.
- [x] 9.3 Update `apps/chat-api/README.md` if any env variable or npm script surface changed as
  part of this migration (expected: none). None changed.

### Verification

- `npm run validate:docs`

## 10. Full verification pass

- [x] 10.1 Run the complete non-mutating verification suite once, after all prior slices pass
  individually. Result (2026-12-02): `typecheck:full`, `nx run-many -t lint --all` and
  `test:full` pass, as do `openapi:check`, `validate:docs`, `validate:specs` and the builds of
  `chat-api`, `mcp-app-sandbox` and `chat-api-client`. Locally `format:check` flags only files
  excluded through `.git/info/exclude`.
- [ ] 10.2 Manually smoke-test the booted `chat-api`: auth/session (login, refresh, logout), SSE
  streaming of a conversation reply, file upload/download endpoints, and static serving of the
  built `chat` app through `createFrontendMiddleware` (`apps/chat-api/src/app/static-assets.ts`).
  Partial (2026-12-02), on the built bundle with OTel Prometheus metrics on: the app boots,
  `/health` and `/api/health` return 200, `/` serves the built `chat` `index.html`, an
  unauthenticated `GET /api/v1/user/usage/totals` returns 401, and an unmatched
  `/api/v1/...` request returns 404 and is recorded as `http.route="unmatched"`. Login,
  refresh, logout, SSE streaming and file endpoints still need a browser session against DIAL.

### Verification

- `npm run verify:full`
