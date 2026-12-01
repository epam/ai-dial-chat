## Status: Ready to apply

Unblocked on 2026-12-01. The `@nx/nest` peer cap that held this change since 2026-09-21 is
gone: [nrwl/nx#36937](https://redirect.github.com/nrwl/nx/pull/36937) merged on 2026-11-04 and
shipped in Nx 24.1.0, and `development` has been on Nx 24.1.0 since #10082. `@nx/nest@24.1.0`
peers `@nestjs/core`/`@nestjs/common` at `>=10.0.0 <13.0.0`. A lockfile-only `npm install` with
every `@nestjs/*` package at its current release resolves without `ERESOLVE` once the stale
lock entries are dropped (design.md D5). Full history: design.md "Status".

## Why

`@nestjs/common`/`@nestjs/core`/`@nestjs/platform-express`/`@nestjs/testing` are at `^11.2.8` in
the root `package.json`, `apps/chat-api/package.json`, and `apps/mcp-app-sandbox/package.json`.
NestJS 11 moved to the `legacy` dist-tag once v12 shipped (`12.6.3` is `latest` as of
2026-12-01), so the project is on an unsupported line for security fixes and new
companion-package releases. Related packages (`@nestjs/config` `^4.0.4`, `@nestjs/swagger`
`^11.4.1`, `@nestjs/cache-manager` `^3.1.3`, `@nestjs/schematics` `^11.0.0`) drift further
behind the longer this waits, and later jumping
straight from v11 to v13+ would be a larger, riskier change than migrating one major now.
Tracked in [epam/ai-dial-chat#8904](https://github.com/epam/ai-dial-chat/issues/8904).

## What Changes

- Bump `@nestjs/common`, `@nestjs/core`, and `@nestjs/platform-express` to v12 in the root
  `package.json`, `apps/chat-api/package.json`, and `apps/mcp-app-sandbox/package.json`;
  `@nestjs/testing` in the root and `apps/chat-api/package.json`; `@nestjs/schematics` in the
  root.
- Bump `@nestjs/swagger` (`^11.4.1`) and `@nestjs/cache-manager` (`^3.1.3`) to v12 in the root
  and `apps/chat-api/package.json`, and `@nestjs/config` (`^4.0.4`) to v12 in both app manifests.
- Each floor is the version the refreshed lockfile resolves, and a package carries the same range
  in every manifest that declares it (design.md D5). On 2026-12-01 that is `^12.6.3` for the core
  packages and `@nestjs/testing`, `^12.0.17` for `schematics`, `^12.1.3` for `swagger`, `^12.1.1`
  for `config`, and `^12.0.5` for `cache-manager`.
- `@nestjs/serve-static` and `@nestjs/throttler`, both in the issue's table, are out of scope:
  #10090 removed them as unused.
- Hand-edit all three manifests. Neither `nest upgrade` nor `@nx/nest`'s optional
  `upgrade-to-nest-12` migration is used (design.md D1, D4). Drop the stale `@nestjs/*` lock
  entries so npm can resolve the new ranges (design.md D5).
- Hand-verify every risk area the [migration guide](https://docs.nestjs.com/migration-guide) and
  the issue call out:
  - ESM-shipped core packages under `@nx/webpack`'s CommonJS bundling (the dynamic-module
    aliases in `apps/chat-api/webpack.shared.js`);
  - `@nestjs/mapped-types` 2 → 12 (pulled in by `@nestjs/swagger` 12) against the
    `class-transformer$` single-copy pin in the same file;
  - `ConsoleLogger`'s structured-params default in
    `apps/chat-api/src/telemetry/nestjs-otel-logger.ts`;
  - `@nestjs/config` v12's Standard Schema option shape in
    `apps/chat-api/src/config/environment.config.ts`;
  - `@nestjs/cache-manager` v12's wiring in `apps/chat-api/src/app/app.module.ts` /
    `apps/chat-api/src/app/cache.config.ts`;
  - the regenerated Swagger/OpenAPI output and the `chat-api-client` build;
  - `@Optional()` non-inheritance (one usage, no subclass: guard check only);
  - lifecycle-hook ordering across the module hierarchy.
- **BREAKING** (internal/tooling only, not user-facing): raises the minimum Node.js runtime to
  `>=20.19.0 <21 || >=22.12.0 <23 || >=24` and the `@nestjs/schematics` CLI floor to
  `^22.22.3 || ^24.15.0 || >=26`. CI pins `node-version: 24` (`.github/workflows/pr.yml`,
  `release.yml`), which `actions/setup-node` resolves to the newest 24.x (`v24.23.0` on
  2026-12-01), so CI already clears the schematics floor and needs no change. A local Node below
  24.15 gets a non-fatal `EBADENGINE` warning on install.
- No externally observable HTTP behavior changes: environment-variable fail-fast validation,
  `ValidationPipe`'s `{ whitelist: true, forbidNonWhitelisted: true, transform: true }` contract
  and its 400 error body shape, the shared in-memory cache's TTL/LRU/eviction semantics, and the
  OTel log-bridge output must all remain identical after the upgrade. These become explicit,
  testable acceptance criteria (see Capabilities) because the migration guide flags each of them
  as a behavior-risk area, not because any of them are intentionally changing.

## Capabilities

### New Capabilities

_None._ This is a framework-version migration; no new user-facing capability is introduced.

### Modified Capabilities

- `chat-api-backend`: adds one new requirement pinning the backend to a supported NestJS major
  version. Today no spec states a floor, so the running framework version is implicit; this
  change makes it explicit and testable. This is an `ADDED` requirement — every existing
  requirement in this capability (env validation, `ValidationPipe` shape, cache TTL/eviction,
  health check, etc.) is already version-agnostic behavior, so none of that text changes.
  `observability-telemetry`'s existing "Application log export through OpenTelemetry" /
  "Console output preserved" scenario already specifies that console output must stay unchanged
  regardless of implementation, which is what guards against v12's `ConsoleLogger`
  structured-params change — no delta needed there.

## Impact

- **Code**: root `package.json` and `package-lock.json`; `apps/chat-api/package.json`;
  `apps/mcp-app-sandbox/package.json`; `apps/chat-api/webpack.shared.js` (only if the build
  needs another alias); `apps/chat-api/src/main.ts`;
  `apps/chat-api/src/telemetry/nestjs-otel-logger.ts`;
  `apps/chat-api/src/config/environment.config.ts`; `apps/chat-api/src/app/app.module.ts`;
  `apps/chat-api/src/app/cache.config.ts`; every `apps/chat-api/src/**/*.controller.ts` (Swagger
  decorator/regeneration surface only, no route changes).
- **Generated API client**: `npm run openapi` + `npm run openapi:check` must be re-run;
  `libs/chat-api-client` build/lint must pass with the regenerated spec.
- **Dependencies**: `@nestjs/*` packages across root, `apps/chat-api`, and `apps/mcp-app-sandbox`.
  Transitively, `@nestjs/mapped-types` moves `2.1.1` → `12.0.1`. `cache-manager` (`^7.2.9`,
  v12 floor `>=6`) and `keyv` (`5.6.0`, floor `>=5`) need no version change.
  `@openapitools/openapi-generator-cli` keeps its own nested `@nestjs/common`/`core` `11.2.3`
  and `@nestjs/axios` `4.0.1`. That is expected: it is a dev-time generator, never bundled.
- **CI/tooling**: none. Nx is already on 24.1.0, and the Node 24 pin in
  `.github/workflows/pr.yml` / `release.yml` already satisfies `@nestjs/schematics`' v12 floor.
- **Docs**: `docs/architecture.md` (the NestJS mentions in the tech-stack table, the system
  diagram, the backend section intro, and the Decision Log's backend-framework row), and the
  root `README.md` tech-stack list. `apps/chat-api/README.md` only if an env or script surface
  changes (expected: none).
- **i18n**: none — no user-visible strings are added or changed.
