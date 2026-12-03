## Why

`apps/chat-api/src/applications/applications.service.ts` is 985 lines and is refactoring plan item B13 (P1). One class holds four unrelated jobs:

- **Two long write methods.** `createApplication` (applications.service.ts:216, 169 lines) builds the DIAL Core body, runs the create-only next-free-path loop and clears three caches in one body. `updateApplication` (applications.service.ts:386, 188 lines) reads the stored body, runs the duplicate-identity check, merges the update and clears caches in one body. About 130 of those lines are pure body construction with no I/O.
- **The Quick App version flow.** `forkApplicationVersion` (applications.service.ts:808), `rollbackSnapshot` (applications.service.ts:888) and `commitApplicationVersion` (applications.service.ts:919) are about 180 lines with their own failure model (copy, stamp, delete-on-failure; swap two bodies, roll back on failure).
- **Shared resource primitives used by another domain.** `resolveOwnApplication`, `readApplication`, `writeApplication` and `invalidateAfterWrite` are public because `apps/chat-api/src/publish/` calls them: `OrgUnitCopyService` (org-unit-copy.service.ts:179), `ApplicationPublishPreparationService` (application-publish-preparation.service.ts:323) and `ApplicationPublishCopyService` (application-publish-copy.service.ts:89). Those services inject the whole `ApplicationsService` to reach four methods.
- **The read side.** `listApplications` and `listApplicationFolders`, about 55 lines.

The spec `apps/chat-api/src/applications/tests/applications.service.spec.ts` is 2645 lines and 117 tests. Its `describe` blocks already follow the seams above (`createApplication`, `updateApplication`, `deleteApplication`, the fork/commit tests in `personal folders and versions`, `resolveOwnApplication`), but in one file. Application create and the Quick App save flow are still active product areas (resource save panel, org-unit copy), so every change to them merges into this one file.

## What Changes

The change follows the earlier service splits that kept a thin facade: `share-service-decomposition`, `prompts-service-decomposition`, `skills-service-decomposition` and the scheduled-tasks split (`openspec/changes/archive/2026-10-30-split-scheduled-tasks-service/design.md`). The facade model is `apps/chat-api/src/skills/skills.service.ts` (bound-property delegation). Inside the methods it follows `split-publish-service` (B18): named private stages, risk-first slices, and spec edits limited to call shapes.

1. **Spec split first, against the unchanged service.** Move the 117 tests verbatim into one spec per owner, with shared helpers in a `tests/applications.fixtures.ts`. No production code changes in this slice, so the move is proven green before any code moves.
2. **`ApplicationResourceService`** (new `application-resource.service.ts`) owns the bucket and resource resolution (`getUserBucket`, `resolveApplicationResource`, `resolveOwnApplication`), the conditional read and write (`readApplication`, `writeApplication`), the post-write invalidation (`invalidateAfterWrite`), the duplicate name and version check (`assertNoDuplicateIdentity`) and the `applications:list:{userSub}` key.
3. **`ApplicationVersionService`** (new `application-version.service.ts`) owns `forkApplicationVersion`, `commitApplicationVersion` and the private `rollbackSnapshot`, moved unchanged.
4. **Create and update become named stages.** The body construction moves to two pure functions in `utils/application-body-mapping.ts`. The create-only path loop, the update identity check and each method's cache invalidation become private stages with their log text unchanged.
5. **`ApplicationsWriteService`** (new `applications-write.service.ts`) owns `createApplication`, `updateApplication`, `deleteApplication` and `moveApplication`.
6. **`ApplicationsService` becomes a facade.** It keeps its file, its name, its module export and every public method `ApplicationsController` calls, so the controller, its spec and the OpenAPI document do not change. It keeps the two reads (`listApplications`, `listApplicationFolders`) and delegates the rest.
7. **Publish callers inject `ApplicationResourceService`** directly (the narrowest service, as `skills-service-decomposition` requires for cross-domain use). `ApplicationsModule` also exports it, and the facade drops the four resource methods. This slice is last because `refactor/split-publish-service` (B18) edits the same publish files.

There is no behaviour change: the same endpoints, DTOs, `operationId`s, DIAL Core requests and their order, status codes, error bodies, log message text, cache keys and TTLs. The one visible difference is the Nest logger context of the moved log lines (design D8).

### Non-goals

- Any change to an endpoint, DTO, OpenAPI document, the generated client, the frontend or a lib.
- Merging the four different post-write cache-invalidation blocks (create, update, delete, `invalidateAfterWrite`). Each has its own log text and failure handling, so merging them would change log lines.
- Changing the publish services beyond their injected type and import (B18 owns their structure).
- Rewriting the moved tests to drive the new services directly. They keep driving the facade, as in the scheduled-tasks split.

### Acceptance criteria

- `applications.service.ts`, `application-resource.service.ts` and `application-version.service.ts` are each under 400 lines, and `applications-write.service.ts` is under 500 (design D10). `createApplication` and `updateApplication` are each at most 60 lines.
- `ApplicationsController` and `apps/chat-api/src/applications/tests/applications.controller.spec.ts` are unchanged, and `libs/chat-api-client/openapi.json` has no diff.
- No publish service imports `ApplicationsService` after the last slice; each injects `ApplicationResourceService`.
- The 117 moved tests pass in their new files. Only their imports and the two service constructions change, plus `service.resolveOwnApplication` and `applicationsService.invalidateAfterWrite` calls retargeted to the resource service in the last slice. No assertion changes.
- One new `Test.createTestingModule` test resolves the facade and its three collaborators from the providers `ApplicationsModule` registers.

### Alternatives considered

1. **Named stages and pure body builders only, no new services (baseline, B18's choice).** Lowest risk. It fixes the long methods but leaves about 780 lines in one class and the publish domain still depends on the whole service. Slice 4 delivers this part alone if the later slices stall.
2. **The plan's two services, `ApplicationsWriteService` and `ApplicationVersionService`.** The version service holds as planned. The write service alone cannot hold the shared primitives: the version flow and the publish domain need `resolveOwnApplication`, `readApplication`, `writeApplication`, `invalidateAfterWrite` and `assertNoDuplicateIdentity` too, so either the version service would depend on the write service or the primitives would stay in the facade. Rejected as stated.
3. **Three services plus a facade (chosen).** The third service, `ApplicationResourceService`, is the shared dependency of the other two and of the publish domain, which is the `PromptsResourceService` shape from `prompts-service-decomposition`.
4. **No facade: inject the three services into `ApplicationsController`.** Removes a delegation layer but rewrites the controller and its spec for no behaviour gain, and every earlier backend split kept the facade. Rejected.

### Rollback

The change is internal to `chat-api`, keeps behaviour and has no data, cache-key or contract migration. Each slice is one commit. Reverting a commit restores the previous wiring.

### Clarifying questions

- Is the Nest logger context change of the moved log lines (design D8) acceptable, as it was for the scheduled-tasks split? The default answer in this plan is yes.
- Should the publish rewiring (slice 6) wait for `refactor/split-publish-service` to merge? The default answer in this plan is yes.

## Capabilities

### New Capabilities

- `applications-service-decomposition`: the structural contract of the applications domain service: the ownership map of the facade and its three services, the cross-domain dependency on the resource service, the create and update stages and their order, the module wiring and behaviour equivalence across the split.

### Modified Capabilities

- `applications-listing`: the requirement "Applications domain structure" says `ApplicationsService` injects `DeploymentsService` and `DeploymentsDetailsService` and that the module exports only `ApplicationsService`. After the split the facade injects neither, and the module also exports `ApplicationResourceService`.
- `applications-write-api`: the requirement "Delete application endpoint" says `ApplicationsModule` imports `DeploymentsModule` "so `ApplicationsService` can constructor-inject `DeploymentsService`". After the split the injecting services are `ApplicationsWriteService` and `ApplicationResourceService`. The endpoint behaviour does not change.

## Impact

- **Code:** `apps/chat-api/src/applications/`.
  - Edited: `applications.service.ts`, `applications.module.ts`, `utils/application-body-mapping.ts`, and the comments in `dto/update-application.dto.ts` that name `ApplicationsService.updateApplication`.
  - New: `application-resource.service.ts`, `application-version.service.ts`, `applications-write.service.ts` and `types/dial-application.ts`.
- **Publish domain (last slice only):** `application-publish-copy.service.ts`, `application-publish-preparation.service.ts` and `org-unit-copy.service.ts` change their injected type and import. Their four spec files change the matching `as unknown as` cast. `PublishModule` does not change.
- **Tests:** `tests/applications.service.spec.ts` is split into five spec files plus a fixtures file. `utils/tests/application-body-mapping.spec.ts` gains direct tests for the two body builders.
- **Unaffected:** endpoints, `operationId`s, `libs/chat-api-client`, the frontend, libs, env vars, i18n (no new strings), a11y and RTL (no UI), feature flags and telemetry.
- **Docs:** none. `docs/architecture.md` names the `applications/` domain, not its services.
