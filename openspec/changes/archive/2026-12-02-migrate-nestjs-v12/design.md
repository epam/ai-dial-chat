## Context

`apps/chat-api` and `apps/mcp-app-sandbox` are both on NestJS 11: `@nestjs/common`/
`@nestjs/core`/`@nestjs/platform-express`/`@nestjs/testing` at `^11.2.8`, plus `@nestjs/config`
`^4.0.4`, `@nestjs/swagger` `^11.4.1`, `@nestjs/cache-manager` `^3.1.3`, and
`@nestjs/schematics` `^11.0.0`. NestJS 12 is `latest` (`12.6.3` as of 2026-12-01); v11 moved to
`legacy`. The workspace is on Nx `24.1.0`, TypeScript `6.0.3` (`~6.0.2`), and Vitest for both
apps' tests. The issue's table also lists `@nestjs/serve-static` and `@nestjs/throttler`, but
#10090 removed both as unused. The SPA is served by `createFrontendMiddleware`
(`apps/chat-api/src/app/static-assets.ts`) on plain `express.static`.
Full scope and the upstream checklist live in
[epam/ai-dial-chat#8904](https://github.com/epam/ai-dial-chat/issues/8904), which mirrors
NestJS's own [migration guide](https://docs.nestjs.com/migration-guide).

Both apps are built through `@nx/webpack`'s `NxAppWebpackPlugin` with `compiler: 'tsc'`,
producing a CommonJS bundle — neither app goes through the Nest CLI's own build/serve path, so
the CLI's `--webpack`/Rspack-default deprecation does not apply here. `apps/chat-api/main.ts`
boots via `NestFactory.create` with a custom `NestOtelLogger` (extends `ConsoleLogger`),
`ValidationPipe`, URI versioning, Helmet, and Swagger. `apps/chat-api/webpack.shared.js`
declares `NESTJS_RESOLVE_ALIASES`. It disables dynamic-require modules the app never uses
(`@nestjs/websockets/socket-module`, `@nestjs/microservices*`, `class-transformer/storage`,
`@fastify/static`). It also pins `class-transformer$` to its CJS build, so the app and
`@nestjs/mapped-types` share one metadata storage (#9752). There is no `@nestjs/terminus`, no
GraphQL, and no microservices transport. The health endpoint (`apps/chat-api/src/health/*`,
referenced from `chat-api-backend`'s "Health check endpoint" requirement) is a plain controller,
not a Terminus health indicator, so v12's Terminus `HealthIndicatorService` migration does not
apply.

The shared in-memory cache (`AppModule`'s `CacheModule.registerAsync`,
`apps/chat-api/src/app/cache.config.ts`) and every service that injects `CACHE_MANAGER` (21
non-test files under `apps/chat-api/src` on 2026-12-01) depend on the exact LRU/TTL/eviction
contract specified in `chat-api-backend`'s "Bounded shared application cache" and "In-memory
caching for theme configuration" requirements. `cache-manager` is already at `^7.2.9` (v12
floor: `>=6`) and `keyv` resolves to `5.6.0` (v12 floor: `>=5`), so those two packages need no
version bump themselves — only `@nestjs/cache-manager` does.

## Goals / Non-Goals

**Goals:**

- Move `apps/chat-api` and `apps/mcp-app-sandbox` from NestJS 11 to 12 with zero externally
  observable behavior change: same HTTP contracts, same 400/404/502/503 error shapes, same
  cache TTL/eviction semantics, same OTel log-bridge output, same env-validation fail-fast
  behavior.
- Land the full companion-package bump in one change (`@nestjs/swagger`,
  `@nestjs/cache-manager`, `@nestjs/config`, `@nestjs/schematics`)
  rather than staggering it, per the issue's rationale for avoiding a larger future jump.
- Hand-edit every manifest (D1, D4) to the floors in D5, then hand-verify the behavioral risk
  areas.

**Non-Goals:**

- Migrating `apps/chat-api`/`apps/mcp-app-sandbox` to ESM (`"type": "module"`). v12's core
  packages ship as ESM but remain consumable from CommonJS via Node's `require(esm)`
  interop — per the issue and the migration guide, staying CommonJS is explicitly supported
  "for as long as you like." The webpack bundles keep emitting CommonJS.
- Adopting `@nestjs/observe` or any other v12-only feature (native observability,
  `HttpExceptionOptions.errorCode`, `routeConflictPolicy`/`routeResolutionStrategy`,
  `StandardSchemaValidationPipe`). The issue lists these as future-unblocked capabilities, not
  scope for this migration.
- Changing CI's Node major version, or adding an `engines` field / `.nvmrc` for local dev. CI
  already pins Node 24 in `.github/workflows/pr.yml` and `release.yml`, and the resolved minor
  clears `@nestjs/schematics`' v12 floor.
- Upgrading Nx. It is already on 24.1.0 on `development`: the 23 → 24 move and #10082's
  24.0.7 → 24.1.0 landed as their own changes.

## Decisions

**D1 — Hand-edit every `package.json` version; `nest upgrade` does not work in this repo.**
Originally planned as `nest upgrade --dry-run` then apply. Verified not viable on 2026-09-21:
`UpgradeAction` resolves the `@nestjs/schematics:upgrade` schematic through
`@angular-devkit/schematics`' `NodeWorkflow`, which does plain Node module resolution for
`@nestjs/schematics` starting at `process.cwd()`. This repo already has
`@nestjs/schematics@^11.0.0` installed at the root, so that resolution finds the old v11
collection instead of the v12 copy `npx @nestjs/cli@latest` fetches for itself. The v11
collection has no `upgrade` schematic, since that schematic is new in v12. Reproduced the failure
(`Error: Schematic "upgrade" not found in collection "@nestjs/schematics"`) against this repo's
root, and reproduced success with the identical command against an isolated scratch directory
with no pre-existing `@nestjs/schematics` install — confirming the cause. No ordering avoids
this: the schematic that would bump `@nestjs/schematics` to v12 can only run once
`@nestjs/schematics` is already v12.

**D2 — Verify, don't rewrite, the behavior each migration-guide risk item touches.** For each
item below, the plan is: read the current behavior, read what v12 changes, and add a
**regression test** (or confirm an existing one already covers it) rather than proactively
rewriting code that isn't broken. This list also covers the judgment items from `@nx/nest`'s
paired migration prompt (`ai-instructions-for-nest-12.md` in 24.1.0), so that prompt does not
need to run (D4).

- *ConsoleLogger*: v12 defaults `structuredParams` to `true`, so a plain object passed *after*
  the message is merged into one structured entry. `NestOtelLogger`
  (`apps/chat-api/src/telemetry/nestjs-otel-logger.ts`) always calls
  `super.log/warn/debug/verbose/fatal/error()` before emitting its own OTel record. The
  2026-10-22 audit found no trailing plain object, but on 2026-12-01 more than 30 call sites
  pass a non-string argument after the message, and some are plain objects (DIAL SDK error
  bodies in `conversation-listing.service.ts` and `prompts-personal.service.ts`). Decided
  (2026-12-02): `NestOtelLogger` passes `structuredParams: false`, which keeps the v11 console
  format (the object printed as its own entry). The OTel record is built from the message alone,
  so it is the same either way. `nestjs-otel-logger.spec.ts` asserts the console format and
  already asserted the OTel record's `severityNumber`/`severityText`/`attributes`/`body`.
- *`@nestjs/config`*: `apps/chat-api/src/config/environment.config.ts` passes a
  `class-validator`-decorated `EnvironmentVariables` class to `ConfigModule.forRoot({ validate })`
  using a plain validator function, not the Joi-specific `validationSchema` option — the part
  v12 actually reshapes. The plain-function `validate` signature is unaffected, so no code change
  is expected here; the existing "Environment variable validation at startup" scenarios (a missing
  `DIAL_CORE_URL`/`AUTH_SESSION_SECRET`/`AUTH_CALLBACK_BASE_URL` fails fast) are the regression
  test.
- *`@nestjs/cache-manager`*: `CacheModule.registerAsync` in `apps/chat-api/src/app/app.module.ts`
  and the `cache.config.ts` factory are re-verified against v12's docs for a signature change;
  `cache-manager@^7.2.9` and `keyv@5.6.0` already clear v12's floors, so no store-level change is
  expected. The existing "Bounded shared application cache" scenarios (LRU eviction, TTL
  overrides, zero-TTL, background sweep, shutdown cleanup) gate this — see `specs/chat-api-backend`.
- *`@nestjs/mapped-types` and the `class-transformer` pin*: `@nestjs/swagger` 12 brings
  `@nestjs/mapped-types` `12.0.1`, which is ESM (`"type": "module"`). It still reads
  `class-transformer/cjs/storage` (falling back to `class-transformer/storage`), but now through
  `createRequire(import.meta.url)` instead of a CommonJS `require`. Whether webpack still routes
  that lookup to the copy the `class-transformer$` alias pins is unverified. If it does not, the
  bundle holds two metadata storages again, and `EnvironmentVariables` (composed with
  `IntersectionType`) inherits no `@Transform`. Vitest loads a single copy, so no unit test
  catches it. The check is the bundle-level reproduction from #9752: no `class-transformer/esm5`
  reference in the built bundle, and the bundle boots with a valid `CATALOG_CREATION_ROLES` JSON
  value. A numeric variable is not a valid probe, because `validation.ts` runs
  `plainToInstance` with `enableImplicitConversion: true`.
- *Lifecycle-hook ordering*: v12 runs hooks in module-hierarchy order within each phase. The
  phases themselves keep their order: every `onModuleInit` before any `onApplicationBootstrap`,
  every `onModuleDestroy` before any `onApplicationShutdown`. Implementers on 2026-12-01:
  - `onModuleInit`: `app-config/config-registry/env-config.provider.ts`,
    `app-config/managed-runtime/shadow-comparison.ts`, `auth/keys/keys.service.ts`, and
    `auth/providers/provider-registry.service.ts` (OIDC discovery; `main.ts` sets up the proxy
    agent before `NestFactory.create` for it);
  - `onApplicationBootstrap`: `app-config/managed-runtime/managed-runtime.service.ts`;
  - `onModuleDestroy`: `managed-runtime.service.ts`, `shadow-comparison.ts`, and
    `conversations/generation/conversation-generation.service.ts` (flushes in-flight saves);
  - `onApplicationShutdown`: `telemetry/telemetry-shutdown.service.ts` in both apps.

  The audit looks for a hook that relies on another module's hook in the same phase having run
  first.
- *`@Optional()` on subclasses*: guard check. One usage exists: `ConversationGenerationService`'s
  constructor (`GENERATION_SHUTDOWN_FLUSH_MS`). No class extends it, so v12's non-inheritance
  does not affect it.
- *Generic `ArgumentMetadata` in custom pipes*: guard check only. As of 2026-12-01 neither app
  has a `PipeTransform` implementation; the only pipe is the built-in `ValidationPipe`.

**D3 — Regenerate the OpenAPI spec and `chat-api-client` as a required step, not an
afterthought.** `@nestjs/swagger` v12 can change generated `operationId`s or DTO schema shape.
`npm run openapi` + `npm run openapi:check` run as part of this change's verification, and any
diff in the generated client gets reviewed line-by-line before merge (the client is generated,
not hand-edited, per `AGENTS.md`'s library-isolation exception for `libs/chat-api-client`).

**D4 — Do not run `@nx/nest:upgrade-to-nest-12`.** The 2026-10-22 plan meant to bump the root
core packages with this optional migration. Read from the released `@nx/nest@24.1.0` code, it
would add nothing here:

- It bumps only packages **declared in the root `package.json`**, to the first release that
  accepts NestJS 12: `^12.0.1` for the core packages and `^12.0.0` for the add-ons
  (`addDependenciesToPackageJson` never lowers a range that is already higher). Here it would
  touch the root `common`/`core`/`platform-express`/`schematics`/`testing` and
  `cache-manager`/`swagger`. It would not touch `@nestjs/config`, which only the app manifests
  declare, or either app manifest.
- Its TypeScript 5 → 6 bump and its Jest rewiring are no-ops: we are on TypeScript 6.0.3, and
  both apps test with Vitest.
- Every range it writes is raised again by D5's floors.
- Its paired AI prompt covers CI Node for Jest (not applicable), generic `ArgumentMetadata`,
  hook ordering, `@Optional()` on subclasses, opt-in packages (only `@nestjs/config` is present,
  without `validationSchema`), and the `ConsoleLogger` default. All of these are already in D2.
- The prompt also says not to change the webpack build setup. That matches the mitigation
  below: an alias is added only if the build actually fails.

**D5 — Floors match the resolved versions; refresh the stale lock entries.**

- *Floors*: each `@nestjs/*` range is raised to the version the refreshed lockfile resolves, as
  #9676 did for v11 (`^11.2.8` everywhere). A package declared in more than one manifest carries
  the identical range in each. Snapshot on 2026-12-01 (re-resolve at apply time; 12.x minors
  shipped every one to two weeks through October and November):

  | Package                                                      | Range      | Declared in             |
  | ------------------------------------------------------------ | ---------- | ----------------------- |
  | `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express` | `^12.6.3`  | root, both apps         |
  | `@nestjs/testing`                                            | `^12.6.3`  | root, `chat-api` (dev)  |
  | `@nestjs/schematics`                                         | `^12.0.17` | root (dev)              |
  | `@nestjs/swagger`                                            | `^12.1.3`  | root, `chat-api`        |
  | `@nestjs/cache-manager`                                      | `^12.0.5`  | root, `chat-api`        |
  | `@nestjs/config`                                             | `^12.1.1`  | both apps               |

- *Lockfile*: after the manifests are edited, `npm install` fails with `ERESOLVE`. npm keeps the
  locked `@nestjs/config@4.0.4`, which peers `@nestjs/common` `^10.0.0 || ^11.0.0`, instead of
  moving it to the manifests' `^12` range. Verified on 2026-12-01 with a lockfile-only run in a
  scratch worktree on top of #10090: dropping the top-level `node_modules/@nestjs/*` entries from
  `package-lock.json` and installing again resolves cleanly. The run resolved `common`/`core`/
  `platform-express`/`testing` `12.6.3`, `config` `12.1.1`, `swagger` `12.1.3`, `cache-manager`
  `12.0.5`, `schematics` `12.0.17`, and `mapped-types` `12.0.1`. No installed third-party package
  peers on `@nestjs/*`. The only v11 copies left are nested under
  `@openapitools/openapi-generator-cli` (`@nestjs/common`/`core` `11.2.3`, plus `@nestjs/axios`
  `4.0.1`, which the drop moves from the top level to under it).

**D6 — Keep the v11 telemetry and schema contracts across three v12 behavior changes found
while applying.** Each was caught by an existing test, and each fix keeps the behavior that test
describes instead of changing the expectation, except the last, which is a pure schema-form
change.

- *Unmatched routes*: with a global prefix, v12's Express adapter mounts the not-found handler
  on a prefix router as `router.all('*path', …)`, so an unmatched `/api/...` request reaches
  telemetry with `req.route.path === '*path'` and was recorded as
  `http.route="*path"`, `dial.chat.http.transport_kind="ordinary"`. `resolveRouteTemplate`
  (`apps/chat-api/src/telemetry/http-metrics.ts`) maps that bare template to the bounded
  `unmatched` literal. A real route is registered with its full path (the deployment proxy's
  is `/api/v1/deployments/:id/*path`), so it never equals the bare value.
- *Lifecycle listener order*: v12 skips the `await` before a handler with no guards and nothing
  to pipe, so the handler runs synchronously inside the Express app's own `'request'` listener.
  `attachHttpLifecycleListener` used `server.on('request', …)` after `NestFactory.create`, so it
  ran after the handler: the start time was taken late and a response `error` emitted during the
  handler was missed. It now uses `server.prependListener('request', …)`, which restores the
  "observes the request before Express" ordering its design (D1 of the archived
  `complete-bff-http-observability` change) already assumed.
- *Swagger `allOf` wrapping*: `@nestjs/swagger` 12 wraps a `$ref` that has a sibling `example`
  in `allOf: [{ $ref }]`, because OpenAPI 3.0 ignores siblings of a bare `$ref`. This changes
  the `period` parameter of `GET /api/v1/user/usage/history` and `GET /api/v1/user/usage/totals`.
  `user-usage-history-response.schema.spec.ts` now expects the wrapped form, as the same file
  already does for the `reason` and `budget` properties. The generated client is unchanged.

## Risks / Trade-offs

- [Risk] `@nx/webpack`'s CommonJS bundling of ESM-shipped v12 packages fails to build or fails at
  runtime (`ERR_REQUIRE_ESM` or similar), since Node's `require(esm)` interop has edge cases
  (e.g. packages without a usable default export shape). → Mitigation: build and boot-smoke both apps immediately after the package bump,
  before touching any behavioral code; if a specific `@nestjs/*` submodule fails to resolve under
  bundled CommonJS, add it to `NESTJS_RESOLVE_ALIASES` in `webpack.shared.js` following the
  existing pattern, rather than changing the module system.
- [Risk] The bundle splits `class-transformer` into two copies again through ESM
  `@nestjs/mapped-types` 12, silently dropping every env `@Transform` (D2). → Mitigation: the
  bundle-level check from #9752 runs in the build slice, before any behavioral work. If it fails,
  extend the alias so `class-transformer/cjs/storage` and the pinned index resolve to one copy.
- [Risk] `@nestjs/schematics`' v12 Node floor (`^22.22.3 || ^24.15.0 || >=26`) is narrower than
  the app runtime's floor. Local dev Node is `v24.14.0` on 2026-12-01, which misses it, so
  `npm install` prints `EBADENGINE` for `@nestjs/schematics@12.0.17` and
  `@angular-devkit/core`/`schematics@22.2.7`. This is non-fatal: the repo has no `.npmrc` and no
  `engine-strict`. → Mitigation: this only affects local `nest g`/schematics usage, not the
  deployed runtime or the package bump. CI is not affected: `node-version: 24` resolves to the
  newest 24.x (`v24.23.0` on 2026-12-01). Do not raise the local dev Node floor as part of this
  change.
- [Risk] The D5 snapshot goes stale before apply. → Mitigation: tasks 1.2 and 1.4 re-resolve the
  current releases and confirm the installed tree, rather than copying the table.
- [Risk] `@nestjs/config` v12's Standard Schema shift silently changes error formatting or
  timing for the *shape* of validation even though the `validate` function itself is untouched
  (e.g. a wrapper Nest applies around the function's thrown error). → Mitigation: the existing
  "Missing required variable prevents startup" scenario is the regression test; run it against
  the bumped package before merge, not just after.
- [Risk] Regenerated Swagger output changes an `operationId` or DTO shape that
  `libs/chat-api-client` consumers depend on. → Mitigation: `npm run openapi:check` is designed
  to fail the build on unreviewed spec drift; treat any diff it reports as a blocking finding to
  resolve explicitly, not to suppress.
- [Trade-off] Bumping every companion package in one change (rather than one PR per package)
  is more to review at once, but matches the issue's own reasoning: staggering the bump risks
  landing in a longer-unsupported state and repeating this verification work per package for
  packages that are tightly version-coupled to `@nestjs/core` anyway.

## Migration Plan

1. Re-resolve the current releases and hand-edit the three manifests to D5's floors (D1, D4).
2. Drop the stale `@nestjs/*` lock entries and install (D5).
3. Build and boot-smoke `chat-api` and `mcp-app-sandbox`, including the `class-transformer`
   bundle check, before any behavioral verification. This is the fastest signal on the
   ESM/CommonJS bundling risk.
4. Work through the rest of the D2 list (ConsoleLogger, `@nestjs/config`,
   `@nestjs/cache-manager`, lifecycle ordering) and the `@Optional()` / `ArgumentMetadata` guard
   checks.
5. Regenerate and review the OpenAPI spec / `chat-api-client` diff.
6. Run the full verification suite from the issue's checklist (test/lint/build for both apps,
   `openapi`/`openapi:check`, `validate:docs`, manual smoke of auth/session, SSE streaming, file
   endpoints, static serving).
7. Update `docs/architecture.md` and the root `README.md`, plus `apps/chat-api/README.md` if
   anything env- or script-facing changed.

**Rollback**: this is a dependency-version bump with no data migration and no persisted schema
change — revert is a straight `git revert` of the version-bump commit(s); no rollback
choreography beyond normal deploy rollback is needed.

## Open Questions

- ~~Does the CI-pinned Node 24 resolve to a minor that clears `@nestjs/schematics`' `^24.15.0`
  floor?~~ Resolved: yes, `v24.22.1` on 2026-10-22 and `v24.23.0` on 2026-12-01.
- ~~When does Nx 24.1 ship, and does it keep D4's migration shape?~~ Resolved: Nx 24.1.0 shipped
  with [nrwl/nx#36937](https://redirect.github.com/nrwl/nx/pull/36937) (merged 2026-11-04), and
  the migration is not used (D4).

## Status: Applied (2026-12-02)

- **2026-09-21** — the first apply attempt was reverted. `npm install` failed with `ERESOLVE`
  because `@nx/nest@23.2.1` capped its `@nestjs/core`/`@nestjs/common` peers at `<12.0.0`. The
  user chose to wait for an upstream fix rather than take a scoped npm `overrides` entry or
  `--legacy-peer-deps`. That attempt also found that `nest upgrade` cannot work here (D1). It
  also corrected the throttler range: `6.5.0`'s peers stop at `@nestjs/core` `^11`, so the v12
  line starts at `^6.7.0`. That is moot now: #10090 removed `@nestjs/throttler` and
  `@nestjs/serve-static` as unused.
- **2026-10-22** — still blocked. The fix
  ([nrwl/nx#36937](https://redirect.github.com/nrwl/nx/pull/36937)) was approved but retargeted
  to Nx 24.1, so the plan moved behind an Nx 24 upgrade.
- **2026-11-04** — #36937 merged (tracking issue
  [nrwl/nx#36936](https://redirect.github.com/nrwl/nx/issues/36936) closed). Nx 24.1.0 is the
  `latest` release, and `development` moved to it in #10082.
- **2026-12-01** — re-checked and unblocked. `@nx/nest@24.1.0` peers `@nestjs/core`/
  `@nestjs/common` at `>=10.0.0 <13.0.0` and depends on `@nestjs/schematics` `>=11.0.0 <13.0.0`.
  The lockfile-only resolution in D5 is clean. The `overrides` fallback is no longer needed.
  Start at `tasks.md` section 1.
- **2026-12-02** — rebased on `development` (which had moved the v11 floors to `^11.2.8` and the
  DIAL SDK to `0.4.0-dev.6`), re-resolved D5's table (unchanged) and refreshed the lockfile the
  same way. Decided the four open behavior changes (D2 *ConsoleLogger*, D6) and finished
  sections 3, 9 and 10 of `tasks.md`.
