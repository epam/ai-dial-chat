# Tasks

Slicing strategy: **vertical, ordered by dependency**. Slice 1 removes the only known shadow end to end (BFF route → generated client → app wrapper), so the later slices can switch the strict policy on against a clean tree. Slice 2 wires the policy into boot and OpenAPI generation. Slice 3 adds the CI gate and the docs. Each slice is green on its own.

## 1. Move the toolset folder listing to `GET /api/v1/toolset-folders`

- [x] 1.1 Add `ToolsetFoldersController` in `apps/chat-api/src/toolsets/toolset-folders.controller.ts`, with `@ApiTags('toolsets')`, `@Controller({ path: 'toolset-folders', version: '1' })` and one `@Get()` handler `listToolsetFolders`. Move the existing `@ApiOperation({ operationId: 'listToolsetFolders' })`, `@ApiDialCoreErrors()`, the `@ApiResponse` set (200 `ResourceFoldersResponseDto`, 400, 401, 502, 503) and the `ListResourceFoldersQueryDto` query over from `ToolsetsController`, and delegate to `ToolsetsService.listToolsetFolders(at, query.path ?? '')`. Register it in `controllers` in `apps/chat-api/src/toolsets/toolsets.module.ts`. Verification: the file compiles under `npm exec nx lint chat-api`.
- [x] 1.2 Remove the `@Get('folders')` handler and its "Registered before `:toolsetName`" comment from `apps/chat-api/src/toolsets/toolsets.controller.ts`. Move the `describe('GET /api/v1/toolsets/folders')` block from `apps/chat-api/src/toolsets/tests/toolsets.controller.spec.ts` into a new supertest spec, `apps/chat-api/src/toolsets/tests/toolset-folders.controller.spec.ts`. It covers: 200 for the root and for a nested `path`, 400 for `path=../other` with no service call, 401 and 503 when the service rejects (the global `SessionGuard` is not part of a controller-level spec), and that `/api/v1/toolsets/folders` no longer reaches the listing. Add a case to `toolsets.controller.spec.ts` showing that `GET /api/v1/toolsets/folders` calls `getToolset` with toolset name `folders`. Verification: `npm run test:file -- apps/chat-api/src/toolsets/tests/toolset-folders.controller.spec.ts` and `npm run test:file -- apps/chat-api/src/toolsets/tests/toolsets.controller.spec.ts`.
- [x] 1.3 Regenerate the client: run `npm run openapi` and `npm run openapi:check`, then `npm exec nx build chat-api-client` and `npm exec nx lint chat-api-client`. Verification: in `libs/chat-api-client/openapi.json`, operation `listToolsetFolders` sits under `/api/v1/toolset-folders` and `/api/v1/toolsets/folders` is gone. In `libs/chat-api-client/src/generated/src/apis/ToolsetsApi.ts`, `listToolsetFolders` keeps its name and request type. No generated file is hand-edited.
- [x] 1.4 Confirm that `apps/chat/src/server-api/toolsets.ts` (`listToolsetFolders` → `toolsetsApi.listToolsetFolders`) and `apps/chat/src/server-api/api-client.ts` need no source change. No new singleton is needed, because the method stays on `ToolsetsApi`. Verification: `npm run test:file -- apps/chat/src/hooks/toolsets/tests/toolset-requests.spec.ts` and `npm run test:file -- apps/chat/src/pages/ApplicationEditor/toolset/tests/ToolsetApplicationEditor.spec.tsx` pass.
- [x] 1.5 Slice check: run `npm run verify:changed`.

## 2. Route-conflict policy at boot and in OpenAPI generation

- [x] 2.1 Add `apps/chat-api/src/app/route-conflict-policy.ts`, exporting `BOOT_ROUTE_CONFLICT_POLICY` (`{ duplicate: 'error', shadow: 'warn' }`) and `STRICT_ROUTE_CONFLICT_POLICY` (`{ duplicate: 'error', shadow: 'error' }`), both typed `RouteConflictPolicy` from `@nestjs/common`. Give each a JSDoc saying why it has that level (design D1). Verification: `npm exec nx lint chat-api`.
- [x] 2.2 Pass `routeConflictPolicy: BOOT_ROUTE_CONFLICT_POLICY` to `NestFactory.create` in `apps/chat-api/src/main.ts`, keeping the existing `logger` option. Don't set `routeResolutionStrategy`. Verification: `npm exec nx build chat-api` succeeds, and starting the API (`npm run start:api`) logs no route-conflict warning.
- [x] 2.3 Pass `routeConflictPolicy: STRICT_ROUTE_CONFLICT_POLICY` to `NestFactory.create` in `apps/chat-api/src/openapi-spec.ts`. Verification: `npm run openapi` still writes an unchanged `libs/chat-api-client/openapi.json` (`git diff --exit-code libs/chat-api-client/openapi.json` after slice 1 is committed).
- [x] 2.4 Slice check: run `npm run verify:changed`.

## 3. CI route-conflict gate and docs

- [x] 3.1 Add `apps/chat-api/src/app/tests/route-conflicts.spec.ts` (design D3). It collects every controller by walking `AppModule`'s module metadata (static `imports`, `DynamicModule` imports and `controllers`, de-duplicated), builds `Test.createTestingModule({ controllers }).useMocker(createProviderStub)` (a callable stub, because `HealthController`'s constructor calls `config.get`), and creates the app with `{ routeConflictPolicy: STRICT_ROUTE_CONFLICT_POLICY, logger: false }` plus `setGlobalPrefix('api')` and `enableVersioning({ type: VersioningType.URI })`. Cases:
  - the application's routes initialise with no duplicate or shadow;
  - a fixture controller declaring `@Get('folders')` before `@Get(':name')` makes init reject, naming both handlers;
  - a fixture with two identical `@Get(':id')` handlers makes init reject as a duplicate;
  - the collected controllers include `ToolsetFoldersController` and `ToolsetsController`, which proves the walk reaches nested modules.

  Verification: `npm run test:file -- apps/chat-api/src/app/tests/route-conflicts.spec.ts`. Temporarily re-adding `@Get('folders')` to `ToolsetsController` locally makes the first case fail.
- [x] 3.2 Document the rule in `apps/chat-api/AGENTS.md`, in the controller conventions section. Cover: the boot policy (duplicate = error, shadow = warn), the CI gate in `apps/chat-api/src/app/tests/route-conflicts.spec.ts`, the guidance not to mix a literal segment with a user-chosen `:param` at the same position (give a collection-level route its own path, as `toolset-folders` does), and the allowlist fallback from design D4. Add a one-line pointer in `.claude/rules/nestjs-best-practices.md` TL;DR. Verification: `npm run validate:docs`.
- [x] 3.3 Slice check: run `npm run verify:changed`, then `npm run validate:specs` (the deltas cite only existing paths).

## 4. Integration

- [x] 4.1 Run `npm run verify:full` once, and `npm run spec:impact` to confirm that only `toolset-write-api` and `chat-api-backend` are flagged and both have deltas in this change.

## Workflow follow-up

- Close Issue #10134 with a link to the PR.
- Archive the change (`opsx:archive`) after merge, syncing the `chat-api-backend` and `toolset-write-api` deltas into the main specs.
