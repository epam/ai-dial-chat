# Design

## Context

See `proposal.md` (Why) for the motivation.

- `apps/chat-api/src/main.ts` creates the app with `NestFactory.create(AppModule, { logger })`. The global prefix and URI versioning are set before `listen()`, so routes register, and conflicts are detected, with their final `/api/v1/...` paths.
- `apps/chat-api/src/openapi-spec.ts` boots `AppModule` separately, with `logger: false`, to write `libs/chat-api-client/openapi.json`. It isn't run in CI. `npm run openapi:check` only scans the generated client for `any`.
- NestJS 12.6.3 provides `routeConflictPolicy` (`RouteConflictPolicy` in `@nestjs/common`, per-kind `'off' | 'warn' | 'error'`) and `routeResolutionStrategy`. These are also accepted by `TestingModule.createNestApplication(options)`. `'error'` gathers every conflict into one exception at init. There is no per-route allowlist.
- `ToolsetsModule` (`apps/chat-api/src/toolsets/toolsets.module.ts`) registers `ToolsetsController` and `McpAppController`, both under `toolsets`. Only `ToolsetsController#listToolsetFolders` conflicts.
- Existing pattern for a spec that builds part of the app with the real prefix and versioning: `apps/chat-api/src/custom-api/tests/custom-api-openapi.spec.ts`.
- Controller and Swagger conventions follow `apps/chat-api/AGENTS.md`, with `apps/chat-api/src/themes/theme.controller.ts` as the reference controller.

## Goals / Non-Goals

**Goals:**

- One definition of each policy level, used by `main.ts`, `openapi-spec.ts` and the CI spec.
- The CI gate discovers controllers on its own, so it can't fall out of date as modules are added.
- The toolset folder listing moves without renaming the generated method.

**Non-Goals:**

- Custom conflict detection, or deep imports of Nest internals.
- Any change to how requests are handled for routes that aren't in conflict.

## Decisions

### D1. Policy module in `apps/chat-api/src/app/route-conflict-policy.ts`

The module exports two `RouteConflictPolicy` constants:

- `BOOT_ROUTE_CONFLICT_POLICY = { duplicate: 'error', shadow: 'warn' }`, used by `main.ts`.
- `STRICT_ROUTE_CONFLICT_POLICY = { duplicate: 'error', shadow: 'error' }`, used by `openapi-spec.ts` and the CI spec.

Neither file sets `routeResolutionStrategy`, so it stays at the `'declaration'` default.

- *Why two levels:* a shadow doesn't stop requests from being served, so failing a production boot over one would be disproportionate. CI and code generation are where a developer can fix it.
- *Alternative, an env var such as `ROUTE_CONFLICT_SHADOW`:* rejected. Route shape is a build-time property, not something to change per deployment, and an env var would need validation, a template entry and docs for no operational benefit.
- *Alternative, `'specificity'`:* rejected (see the proposal's Alternatives considered). It also changes the order of every literal/param pair in the app, which is a broader runtime change than this issue needs.

### D2. `ToolsetFoldersController` at `@Controller({ path: 'toolset-folders', version: '1' })`

The new controller lives in `apps/chat-api/src/toolsets/` and is registered in `ToolsetsModule`. It has one `@Get()` handler, `listToolsetFolders`, which keeps the existing `@ApiOperation({ operationId: 'listToolsetFolders' })`, `@ApiDialCoreErrors()`, the `@ApiResponse` set and `ListResourceFoldersQueryDto`, and delegates to `ToolsetsService.listToolsetFolders`. It carries `@ApiTags('toolsets')`, so the generator keeps the method on `ToolsetsApi`, and the app wrapper `apps/chat/src/server-api/toolsets.ts` compiles unchanged. The handler, its "registered before" comment and its controller tests are removed from `ToolsetsController`.

- *Alternative, keeping it in `ToolsetsController`:* not possible, because the controller path prefix applies to every handler on it.
- *Authorization:* unchanged. The global session guard applies, and the handler reads only `req.user.at` for the caller's bucket.

### D3. CI gate: `apps/chat-api/src/app/tests/route-conflicts.spec.ts`

1. **Collect controllers.** Walk `AppModule`'s Nest module metadata recursively (`imports` of static modules and of `DynamicModule` objects, plus each module's `controllers`), skipping modules already visited. This avoids hand-maintaining a list, which a new controller would silently miss.
2. **Build a testing module.** Call `Test.createTestingModule({ controllers })` with `.useMocker(createProviderStub)`, so no provider, configuration, cache or OIDC discovery is instantiated. The stub is a callable proxy whose every property is itself and whose calls return `undefined`, because some controller constructors read configuration (`HealthController` calls `config.get`). Guards and interceptors referenced by decorators get the same stubbed dependencies.
3. **Create and initialise the app.** Call `createNestApplication({ routeConflictPolicy: STRICT_ROUTE_CONFLICT_POLICY, logger: false })`, then `setGlobalPrefix('api')` and `enableVersioning({ type: VersioningType.URI })`, matching `main.ts`. Then call `app.init()`.
4. **Assert.** `init()` resolves on the current tree.
5. **Prove the gate works.** A second case adds a fixture controller that declares `@Get('folders')` and then `@Get(':name')` under one path. It asserts that `init()` rejects with a message naming both handlers. A third case does the same with a duplicate.

- *Why not boot the real `AppModule`:* that wires the real providers (OIDC discovery, DIAL clients, cache), which is slow and depends on the environment. Route registration needs only controller metadata. The spec still imports `AppModule` to walk it, and awaiting `ConfigModule.forRoot` runs env validation, so the spec stubs the same placeholder `DIAL_CORE_URL`, `AUTH_SESSION_SECRET` and `AUTH_CALLBACK_BASE_URL` values `openapi-spec.ts` uses.
- *Why not rely on `openapi-spec.ts`:* CI doesn't run it. It still gets the strict policy (D1), so a developer regenerating the client hits the same gate locally.
- *Risk: a module that adds controllers only at runtime is missed.* None does today. The fixture cases prove the gate itself works, and the walk covers both static and dynamic module metadata.

### D4. Fallback if a shadow must ever stay (not implemented now)

`'error'` has no allowlist. If a future shadow is intentional, the CI spec switches to `shadow: 'warn'` with a capturing `logger`, and compares the shadow warnings it collects against a checked-in allowlist (route pair plus reason). It fails on any new shadow and on any stale allowlist entry. This needs only public API, so a deep import of the internal `RouteConflictDetector` (`@nestjs/core/router/route-conflict-detector`) isn't needed. The boot policy stays at `'warn'` either way.

## Risks / Trade-offs

- [A tab running an old bundle during a rolling deploy calls `GET /api/v1/toolsets/folders` and gets a toolset `404`] → The folder picker shows its error or empty state until the tab reloads. Frontend and BFF ship in one image. The user chose to accept this over an alias.
- [A controller constructor uses an injected provider at construction time] → Happened with `HealthController` (`config.get`); the callable provider stub returns `undefined` for any call. A constructor that needs a real value gets an explicit stub for that provider in the spec.
- [A Nest minor release changes detector behaviour or false-positive rate] → The policy uses only public options. A false positive switches the spec to the D4 fallback, with no loosening of the boot policy.
- [`/applications/folders` and `/files/folders` keep the old naming, so the API is inconsistent] → They have no parametric sibling today. The CI gate forces the same decision if one is added.

## Migration Plan

1. Land the policy module, the boot and OpenAPI wiring, the new controller, the removal of the old route, the regenerated client and the CI spec in one PR. The PR stays green only when the shadow is gone.
2. Deploy as usual. No data migration and no configuration change.
3. Rollback: revert the PR. Removing the policy restores Nest's `'off'` default, and the old route returns with the reverted client.
