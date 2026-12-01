# Spec: applications-service-decomposition

## Purpose

Structural contract of the applications domain in `apps/chat-api/src/applications/`: the `ApplicationsService` facade that `ApplicationsController` injects serves the two reads and delegates every other method to `ApplicationResourceService` (shared resource primitives), `ApplicationVersionService` (the Quick App fork/commit flow) or `ApplicationsWriteService` (create, update, delete, move), and other domains inject the resource service directly, so each concern can change on its own while the REST contract, DIAL Core requests, cache keys and errors stay unchanged.

## Requirements

### Requirement: Applications domain service ownership map

The applications domain (`apps/chat-api/src/applications/`) SHALL be split into three injectable services and a facade. Each SHALL own a separate set of responsibilities:

- `ApplicationResourceService`, in a new `application-resource.service.ts`, SHALL own:
  - resolving the caller's bucket and an application's resource: `getUserBucket`, `resolveApplicationResource` and `resolveOwnApplication`;
  - the conditional read and write of a stored application: `readApplication` returns the normalized body and its ETag; `writeApplication` sends `If-Match` and turns a `412` into `409`;
  - the best-effort cache invalidation after a write: `invalidateAfterWrite`;
  - the duplicate name and version check: `assertNoDuplicateIdentity`;
  - the `applications:list:{userSub}` cache key, as the one exported builder every applications service uses.
- `ApplicationVersionService`, in a new `application-version.service.ts`, SHALL own the Quick App version flow: `forkApplicationVersion`, `commitApplicationVersion` and the private `rollbackSnapshot`.
- `ApplicationsWriteService`, in a new `applications-write.service.ts`, SHALL own `createApplication`, `updateApplication`, `deleteApplication` and `moveApplication`.
- `ApplicationsService` (`apps/chat-api/src/applications/applications.service.ts`) SHALL stay the facade that `ApplicationsController` injects. It SHALL own the two reads, `listApplications` and `listApplicationFolders`. It SHALL delegate every other public method to exactly one of `ApplicationsWriteService` and `ApplicationVersionService`, with bound-property delegation as in `apps/chat-api/src/skills/skills.service.ts`. It SHALL hold no logic beyond the two reads and the delegation.

`ApplicationVersionService` and `ApplicationsWriteService` SHALL reach the shared resource operations only through `ApplicationResourceService`. Neither SHALL depend on the other or on the facade.

`ApplicationsController` (`apps/chat-api/src/applications/applications.controller.ts`) SHALL keep calling the same `ApplicationsService` methods with the same arguments. The handler names, decorators, `operationId`s and DTOs SHALL NOT change, so `libs/chat-api-client/openapi.json` stays byte-identical.

The facade, `ApplicationResourceService` and `ApplicationVersionService` SHALL each be under 400 lines. `ApplicationsWriteService` SHALL be under 500 lines; its four write methods are kept together rather than trimmed to a line count (design D10).

#### Scenario: Facade delegates a write call

- **WHEN** `ApplicationsController.createApplication` calls `ApplicationsService.createApplication(sub, at, body)`
- **THEN** the facade delegates to `ApplicationsWriteService.createApplication` with the same arguments and returns its result unchanged

#### Scenario: Facade delegates a version call

- **WHEN** `ApplicationsController.commitApplicationVersion` calls `ApplicationsService.commitApplicationVersion(sub, at, applicationName, body)`
- **THEN** the facade delegates to `ApplicationVersionService.commitApplicationVersion` with the same arguments and returns its result unchanged

#### Scenario: Facade serves the listing itself

- **WHEN** `ApplicationsService.listApplications(userSub, accessToken)` is called
- **THEN** the facade reads through `withCachedDialRequest` under the key from the resource service's builder, with the 30-second TTL, and no other applications service is called

#### Scenario: OpenAPI contract is unchanged

- **WHEN** the OpenAPI document is regenerated after the split
- **THEN** `libs/chat-api-client/openapi.json` has no difference

### Requirement: Cross-domain callers use the application resource service

Other domains that need an application resource operation SHALL inject `ApplicationResourceService`, never the `ApplicationsService` facade:

- `OrgUnitCopyService` (`apps/chat-api/src/publish/org-unit-copy.service.ts`) uses `resolveOwnApplication` and `invalidateAfterWrite`;
- `ApplicationPublishPreparationService` (`apps/chat-api/src/publish/application-publish-preparation.service.ts`) uses `resolveOwnApplication`;
- `ApplicationPublishCopyService` (`apps/chat-api/src/publish/application-publish-copy.service.ts`) uses `readApplication`, `writeApplication` and `invalidateAfterWrite`.

`ApplicationsModule` (`apps/chat-api/src/applications/applications.module.ts`) SHALL export both `ApplicationsService` and `ApplicationResourceService`. The facade SHALL NOT expose `resolveOwnApplication`, `readApplication`, `writeApplication` or `invalidateAfterWrite`. `PublishModule` SHALL keep importing `ApplicationsModule` unchanged.

The `DialApplication` type SHALL live in a new `apps/chat-api/src/applications/types/dial-application.ts`. The publish services SHALL import it from there.

#### Scenario: Org-unit copy resolves the source through the resource service

- **WHEN** an own application is copied into an org unit
- **THEN** `OrgUnitCopyService` calls `ApplicationResourceService.resolveOwnApplication` with the same headers, application id and session bucket as before the split, and after a successful copy calls `ApplicationResourceService.invalidateAfterWrite` with the same ids and context

#### Scenario: Publish copy writes through the resource service

- **WHEN** an application is published with private dependencies and its temporary copy is rewritten
- **THEN** `ApplicationPublishCopyService` reads and writes the copy through `ApplicationResourceService.readApplication` and `writeApplication`, with the same `If-Match` ETag as before the split

### Requirement: Create and update run as ordered named stages

`ApplicationsWriteService.createApplication` SHALL run these stages in this order:

1. resolve the caller's bucket through `ApplicationResourceService.getUserBucket` with the context `get user bucket`;
2. when `createOnly` is set, run the duplicate check through `ApplicationResourceService.assertNoDuplicateIdentity`;
3. build the DIAL Core body with a pure builder in `apps/chat-api/src/applications/utils/application-body-mapping.ts`;
4. save at the next free path in a private stage. A create-only save sends `If-None-Match: *`, re-runs the duplicate check after a `412` and tries at most `MAX_CREATE_PATH_ATTEMPTS` paths. Any other save sends no conditional header and makes one attempt;
5. clear the applications list and deployments list caches in a private stage that logs a failure and does not rethrow it.

`ApplicationsWriteService.updateApplication` SHALL run these stages in this order:

1. resolve the resource;
2. read the stored body;
3. when the name or the version changes, run the duplicate check in a private stage;
4. merge the update with a pure builder in `apps/chat-api/src/applications/utils/application-body-mapping.ts`;
5. save;
6. clear the applications list, deployments list and deployment details caches in a private stage that logs a failure and does not rethrow it.

The two body builders SHALL be pure functions with no I/O. Each SHALL keep the field rules it moves:

- the create builder keeps hoisting `applicationProperties` unless `preserveApplicationProperties` is set;
- the update builder replaces `applicationProperties` verbatim, without hoisting;
- the Quick App `features` rules stay as they are: on create, `skills_supported: true` and, without explicit `features`, `system_prompt_supported: false`; on update, `skills_supported: true` is re-asserted;
- the update builder treats an empty `iconUrl` as clearing the icon.

`createApplication` and `updateApplication` SHALL each be at most 60 lines. `deleteApplication` and `moveApplication` move without change.

#### Scenario: Duplicate check still runs before the body is built

- **WHEN** a create-only request names an agent whose name and version already exist in the target folder
- **THEN** the caller receives `409` with `code` `name-taken-agent`, and `saveCustomApplication` is not called

#### Scenario: Create-only save moves on to the next free path

- **WHEN** DIAL Core answers `412` for the first create-only path and the fresh duplicate check passes
- **THEN** the next path from `buildNextFreeLeaf` is tried with `If-None-Match: *`, and the response `id` is `applications/{bucket}/{encoded path}` of the path that was saved

#### Scenario: Quick App update keeps its own application properties

- **WHEN** a Quick App is updated with `applicationProperties` whose `features` holds `timestamp: false`
- **THEN** the saved body carries that `application_properties` verbatim and a top-level `features.skills_supported` of `true`

#### Scenario: A cache failure after a write does not fail the write

- **WHEN** an update is saved and clearing the deployment details cache then throws
- **THEN** the failure is logged, and the caller receives the `UpdatedApplicationDto` `{ id }` with no error

### Requirement: Applications module wiring is proven by a testing module

`ApplicationsModule` SHALL register `ApplicationsService`, `ApplicationResourceService`, `ApplicationVersionService` and `ApplicationsWriteService` as providers. It SHALL keep importing `DeploymentsModule` and `ResourceIdentityModule`. `apps/chat-api/src/applications/tests/applications.service.spec.ts` SHALL hold a test that builds those four providers with `Test.createTestingModule`, using value providers for `DialClientService`, `CACHE_MANAGER`, `DeploymentsService`, `DeploymentsDetailsService` and `ResourceIdentityService`, and that resolves the facade.

#### Scenario: Testing module resolves the facade

- **WHEN** the testing module compiles with the four applications providers and the five value providers
- **THEN** `ApplicationsService` resolves, and a delegated call such as `deleteApplication` reaches the `deleteCustomApplication` mock of the provided `DialClientService`

### Requirement: Behaviour equivalence across the applications split

The split SHALL NOT change any observable contract of the applications endpoints (list, list folders, create, update, delete, move, fork and commit) or of the publish flows that use the application resource operations. This covers:

- the DIAL Core requests, their headers (including `If-None-Match`, `If-Match` and bearer auth) and their order;
- the response bodies and status codes, including the `409` duplicate-identity bodies and the `ApplicationErrorCode` save errors from `throwApplicationSaveError`;
- the cache keys `applications:list:{userSub}`, `deployments:list:{userSub}` with its interface variants, and `deployments:details:{userSub}:{applicationId}`, with the 30-second list TTL;
- the log levels and log message text.

No cache is added or removed. The Nest logger context of a moved log line SHALL be the class that now owns it.

The tests from the former single applications service spec SHALL keep their assertions unchanged. They SHALL be moved into one spec per owner under `apps/chat-api/src/applications/tests/`, with shared helpers in a fixtures file.

#### Scenario: Moved tests pass with call-shape edits only

- **WHEN** the moved tests run after the split
- **THEN** all 117 pass, and their diff from the former spec only touches imports, the two service constructions, the shared helpers and the receiver of `resolveOwnApplication` and `invalidateAfterWrite`

#### Scenario: Commit keeps its write order and rollback

- **WHEN** a Quick App version is committed and restoring the source then fails
- **THEN** the snapshot is written first, rolled back to its pre-edit body, the edits stay in the source, and the caller receives the mapped error, exactly as before the split

