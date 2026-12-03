## Context

The proposal gives the motivation. This document records the code as it is on `origin/development` and the choices for the split.

### Method inventory of `apps/chat-api/src/applications/applications.service.ts` (985 lines)

The constructor injects five dependencies: `DialClientService`, `CACHE_MANAGER`, `DeploymentsService`, `DeploymentsDetailsService` and `ResourceIdentityService`. The logger is `new Logger(ApplicationsService.name)`. The file also exports `type DialApplication = components['schemas']['Application']`.

| Method | Visibility | Lines | Responsibility | Collaborators used |
| --- | --- | ---: | --- | --- |
| `assertNoDuplicateIdentity` | private | 46 (+16 JSDoc) | duplicate name and version check against the fresh deployments list | `identityService.listFreshDeployments`, `identityService.assertUnique` |
| `getUserBucket` | private | 16 | `getUserBucket` SDK call, error mapping, empty-bucket `502` | `dialClient` |
| `resolveApplicationResource` | private | 14 | parse an `applications/{bucket}/{path}` id, or the caller's bucket plus the encoded name | `getUserBucket` |
| `listApplications` | public | 29 | cached list, key `applications:list:{userSub}`, TTL 30 s | `withCachedDialRequest`, `dialClient`, `cacheManager` |
| `createApplication` | public | 169 | inline bucket lookup, optional duplicate check, body build (hoisting, locales, Quick App `features`), create-only next-free-path loop with `If-None-Match`, list cache invalidation | `dialClient`, `cacheManager`, `deploymentsService`, `assertNoDuplicateIdentity` |
| `updateApplication` | public | 188 | resolve, read stored body, conditional duplicate check, merge body (icon clear, Quick App `features`, verbatim `application_properties`), save, three cache invalidations | `dialClient`, `cacheManager`, `deploymentsService`, `deploymentsDetailsService`, `assertNoDuplicateIdentity`, `getUserBucket` |
| `deleteApplication` | public | 52 | resolve, delete, list cache invalidation (failure logged with `warn`) | `dialClient`, `cacheManager`, `deploymentsService` |
| `resolveOwnApplication` | public | 14 (+8 JSDoc) | resolve and `assertOwnBucket` | `getUserBucket` |
| `invalidateAfterWrite` | public | 24 (+6 comment) | list, deployments and per-id details invalidation, swallowed | `cacheManager`, `deploymentsService`, `deploymentsDetailsService` |
| `readApplication` | public | 18 | read, `normalizeStoredApplication`, ETag | `dialClient` |
| `writeApplication` | public | 27 | save with optional `If-Match`; `412` becomes `409` | `dialClient` |
| `listApplicationFolders` | public | 25 | folders of the caller's bucket | `getUserBucket`, `listDialResourceFolders` |
| `moveApplication` | public | 45 | resolve own, duplicate check, `moveResource`, invalidate | `resolveOwnApplication`, `assertNoDuplicateIdentity`, `transferDialResource`, `invalidateAfterWrite` |
| `forkApplicationVersion` | public | 75 (+7 JSDoc) | copy to `{folder}/{name}__{version}`, stamp the version, delete the copy if stamping fails | `resolveOwnApplication`, `assertNoDuplicateIdentity` (source kept), `transferDialResource`, `readApplication`, `writeApplication`, `dialClient.deleteCustomApplication`, `invalidateAfterWrite` |
| `rollbackSnapshot` | private | 19 (+4 comment) | best-effort undo of the first commit write | `writeApplication` |
| `commitApplicationVersion` | public | 66 (+11 JSDoc) | read both bodies with ETags, write the snapshot, then the source, roll back on failure | `resolveOwnApplication`, `readApplication`, `writeApplication`, `rollbackSnapshot`, `invalidateAfterWrite` |

### The fork and commit version flow

A Quick App "save as a new version" runs in three calls:

1. `POST …/versions` (`forkApplicationVersion`) copies the stored application to `{folderPath}/{name}__{version}` with `copyResource`. It reads the copy with its ETag and writes it back with `displayVersion` set, using `If-Match`. If either step fails, it deletes the copy and ignores a failed delete. The duplicate check runs with `excludeSource = false`, because the source stays in place.
2. The embedded editor saves its edits to the source application. This happens outside the BFF flow.
3. `POST …/versions/commit` (`commitApplicationVersion`) checks that `snapshotId` is a full id in the caller's bucket. It reads both bodies with their ETags. It writes the source's edited body to the snapshot (with the snapshot's version) first, then the snapshot's pre-edit body to the source (with the source's version). If the second write fails, `rollbackSnapshot` writes the pre-edit body back to the snapshot without `If-Match` and swallows a failure. The edits are duplicated in that case, but never lost.

The flow depends only on the resource primitives (resolve own, read, write, invalidate, duplicate check) and on two direct SDK calls: `transferDialResource` and `deleteCustomApplication`.

### Shared private helpers and who uses them

- `getUserBucket`: `resolveApplicationResource`, `resolveOwnApplication`, `updateApplication` and `listApplicationFolders`. `createApplication` has an inline copy with the same context string and the same exceptions.
- `resolveApplicationResource`: `updateApplication`, `deleteApplication`.
- `resolveOwnApplication`: `moveApplication`, fork, commit, and two publish services.
- `assertNoDuplicateIdentity`: create, update, move, fork.
- `readApplication` and `writeApplication`: fork, commit, `rollbackSnapshot`, and `ApplicationPublishCopyService`.
- `invalidateAfterWrite`: move, fork, commit, and two publish services.
- The literal `applications:list:${userSub}` appears five times: list, create, update, delete and `invalidateAfterWrite`.

### Callers of `ApplicationsService`

| Caller | Methods used |
| --- | --- |
| `ApplicationsController` (`applications.controller.ts`) | `listApplications`, `listApplicationFolders`, `moveApplication`, `forkApplicationVersion`, `commitApplicationVersion`, `createApplication`, `updateApplication`, `deleteApplication` |
| `OrgUnitCopyService` (`publish/org-unit-copy.service.ts`) | `resolveOwnApplication`, `invalidateAfterWrite` |
| `ApplicationPublishPreparationService` (`publish/application-publish-preparation.service.ts`) | `resolveOwnApplication`; also imports `type DialApplication` |
| `ApplicationPublishCopyService` (`publish/application-publish-copy.service.ts`) | `readApplication`, `writeApplication`, `invalidateAfterWrite`; also imports `type DialApplication` |

No other production code imports it. The task brief named toolsets, but `toolsets/` does not use `ApplicationsService`. `ApplicationsModule` is imported by `AppModule` and `PublishModule`. The specs that mock it are:

- `applications.controller.spec.ts`, through `Test.createTestingModule` with `{ provide: ApplicationsService, useValue }`;
- `publish/tests/application-publish-copy.service.spec.ts`;
- `publish/tests/application-publish-preparation.service.spec.ts`, with two casts;
- `publish/tests/org-unit-copy.service.spec.ts`;
- `publish/tests/dependencies/org-unit-copy-contract.spec.ts`.

The four publish specs build their service with `new` and cast a plain mock object `as unknown as ApplicationsService`.

### The 2645-line spec

`tests/applications.service.spec.ts` has 117 tests and helpers at the top: `okResponse`, `errResponse`, `DEPENDENT_RESOURCE_BODY`, `makeDeps`, `makeToolsetsListing`, `makeIdentity` and `makeService`. `makeService` builds the service with `new ApplicationsService(...)`. Its blocks are:

| Block | Tests | Owner after the split |
| --- | ---: | --- |
| `listApplications` | 10 | facade |
| `createApplication` (with nested `duplicate identity`) | 41 | write |
| `updateApplication` (with nested `duplicate identity`) | 32 | write |
| `deleteApplication` | 7 | write |
| top-level `updateApplication + GET .../details cache interaction (regression)` | 4 | write (3 update round trips), resource (the `invalidateAfterWrite` fencing test) |
| `personal folders and versions`, nested inside the regression block | 20 | facade (1 folders test), write (4 move tests), version (3 fork-identity tests, 6 fork tests, 6 commit tests) |
| `resolveOwnApplication` | 3 | resource |

The spec reads the private field `service['dialClient']` 27 times, and `personal folders and versions` defines local helpers (`client`, `withBucket`, `appResponse`). No test spies on `Logger`.

### Constraints

- Zero observable behaviour change. `apps/chat-api/AGENTS.md` §4, §8 and §10 and `.claude/rules/nestjs-best-practices.md` govern services, modules and logging.
- Controller handler names drive the `operationId`s, so the controller must not change.
- `refactor/split-publish-service` (B18) is not merged into `origin/development` yet. It edits `org-unit-copy.service.ts`, `application-publish-preparation.service.ts` and their specs, which are the files the cross-domain rewiring touches.
- Verification in a junctioned worktree: `nx` is unreliable, and `node_modules` resolves the libs to the main checkout. Each slice is verified with Vitest, `tsc` and `eslint` directly (tasks.md). A failure that also appears on the base commit is environmental. On the base commit, `apps/chat-api/src/openapi-spec.ts` run directly exits 1 without output in this worktree, so the OpenAPI byte-identity check is left to CI's `openapi` job unless it runs locally.

## Goals / Non-Goals

**Goals:**

- One owner per responsibility: resource primitives, version flow, writes, and reads plus delegation.
- `createApplication` and `updateApplication` each at most 60 lines. Every applications service file under 400 lines.
- Cross-domain callers depend on the narrowest service.
- The tests are split by owner with no assertion edits.

**Non-Goals:**

- Controller, DTO, OpenAPI or client changes.
- Unifying the four cache-invalidation blocks (D6).
- Changing the publish services beyond their injected type and import.
- Retargeting the moved tests from the facade to the new services (D9).

## Decisions

### D1. Three services and a facade, not the plan's two

The plan named `ApplicationsWriteService` and `ApplicationVersionService`. The inventory shows a third group that both of them need: `resolveOwnApplication`, `readApplication`, `writeApplication`, `invalidateAfterWrite` and `assertNoDuplicateIdentity`. The publish domain also needs four of them. With only two services, either the version service would depend on the write service (a write service that also serves reads and the publish domain), or the primitives would stay in the facade, which makes the facade a business class again. So the third service, `ApplicationResourceService`, owns them. This is the same shape as `PromptsResourceService` in `prompts-service-decomposition`.

```ts
@Injectable()
export class ApplicationResourceService {
  constructor(
    private readonly dialClient: DialClientService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    private readonly deploymentsService: DeploymentsService,
    private readonly deploymentsDetailsService: DeploymentsDetailsService,
    private readonly identityService: ResourceIdentityService,
  ) {}
  getUserBucket(authHeaders, context): Promise<string>;
  resolveApplicationResource(authHeaders, applicationName): Promise<DialApplicationResource>;
  resolveOwnApplication(authHeaders, applicationName, userBucket?): Promise<DialApplicationResource>;
  readApplication(authHeaders, resource, context): Promise<{ body: DialApplication; etag: string | undefined }>;
  writeApplication(authHeaders, resource, body, context, ifMatch?): Promise<void>;
  invalidateAfterWrite(userSub, applicationIds, context): Promise<void>;
  assertNoDuplicateIdentity(userSub, accessToken, bucket, candidate, sourceId?, excludeSource = true): Promise<void>;
}
export const getApplicationsListCacheKey = (userSub: string): string =>
  `applications:list:${userSub}`;

@Injectable()
export class ApplicationVersionService {
  constructor(dialClient: DialClientService, resources: ApplicationResourceService) {}
  forkApplicationVersion(...); commitApplicationVersion(...); // private rollbackSnapshot
}

@Injectable()
export class ApplicationsWriteService {
  constructor(
    dialClient: DialClientService,
    resources: ApplicationResourceService,
  ) {}
  createApplication(...); updateApplication(...); deleteApplication(...); moveApplication(...);
}

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly dialClient: DialClientService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    private readonly resources: ApplicationResourceService,
    private readonly writes: ApplicationsWriteService,
    private readonly versions: ApplicationVersionService,
  ) {}
  listApplications(...); listApplicationFolders(...); // own reads
  createApplication = this.writes.createApplication.bind(this.writes); // … and the rest
}
```

The signatures do not change. Methods that were private become public on the resource service. Each moved method body is copied verbatim, with only `this.x` replaced by `this.resources.x`. `getApplicationsListCacheKey` replaces the five template literals and produces the same string.

Alternative: put the primitives in a module of plain functions that take `dialClient`, `cacheManager` and the other services as arguments. Rejected. Every caller, the publish services included, would have to pass five collaborators, and `invalidateAfterWrite` and `assertNoDuplicateIdentity` need injected services anyway.

### D2. Why `moveApplication` sits in the write service

Move is a personal-folder write: it resolves an own application, checks identity and calls `moveResource`. It does not touch versions. It lands with create, update and delete. A separate folders service holding `listApplicationFolders` and `moveApplication` would be a fourth class for 70 lines. Rejected.

### D3. The facade keeps the reads and binds the rest

`listApplications` and `listApplicationFolders` are 54 lines and need only `dialClient`, `cacheManager` and `resources.getUserBucket`. A separate listing service would add a class and a test file to remove 54 lines. The facade keeps them, as the scheduled-tasks facade kept `listScheduledTasks`. Delegation uses bound properties, as `apps/chat-api/src/skills/skills.service.ts` does. Bound properties keep the method types without restating parameters, and the controller and its mock-based spec cannot tell them from methods.

Keeping `dialClient` on the facade also keeps the 27 `service['dialClient']` reads in the moved tests working. The fixture passes one `dialClient` mock to every collaborator, so the facade's field is the same object the services call.

### D4. Cross-domain rewiring is the last slice and narrows the facade

Slices 2–5 keep `resolveOwnApplication`, `readApplication`, `writeApplication` and `invalidateAfterWrite` bound on the facade, so the publish domain keeps compiling unchanged while code moves. Slice 6 then:

- changes the injected type in `OrgUnitCopyService`, `ApplicationPublishPreparationService` and `ApplicationPublishCopyService` to `ApplicationResourceService`, keeping the field name `applicationsService` so no call line changes;
- changes their `type DialApplication` import to `apps/chat-api/src/applications/types/dial-application.ts`;
- adds `ApplicationResourceService` to `ApplicationsModule.exports`;
- removes the four bindings and the `DialApplication` re-export from the facade;
- changes the `as unknown as ApplicationsService` casts in the four publish specs. The mock objects stay as they are.

This follows "Cross-domain dependencies use the narrowest exported service" in `skills-service-decomposition`. B18 edits the same publish files, so slice 6 starts after B18 merges or is rebased onto it. Each edit is one import and one constructor type, so a rebase stays small. If B18 is delayed, slices 1–5 still ship, and the facade bindings keep the publish domain working.

Alternative: leave the publish domain on the facade permanently. Rejected. The facade would keep four methods that no controller calls, and the publish domain would depend on every applications write.

### D5. Create and update stages; the body builders are pure functions

Two module-level arrow functions go into `apps/chat-api/src/applications/utils/application-body-mapping.ts`, next to `hoistApplicationFields` and `normalizeStoredApplication`:

- `buildCreatedApplicationBody(body: CreateApplicationBodyDto, version: string): DialApplication` takes the code from the hoist through `maxInputAttachments` verbatim, including the Quick App comment block;
- `mergeUpdatedApplicationBody(stored: DialApplication, body: UpdateApplicationBodyDto): DialApplication` takes the code from `composeLocalizedFields` through `application_properties` verbatim, including the comments on icon clearing, Quick App `features` and verbatim properties.

The file already holds the body-shape rules and has a spec. `utils/tests/application-body-mapping.spec.ts` gains direct tests for the two builders (create Quick App `features` defaults with and without explicit `features`, `preserveApplicationProperties`, update icon clearing, verbatim `applicationProperties`). The JSDoc on `HoistedApplicationFields` says update hoists too, which has not been true since update stopped hoisting. It is corrected in the same slice, because the slice edits that file.

The private stages in the write service are:

| Stage | From | Notes |
| --- | --- | --- |
| `saveAtNextFreePath(userSub, accessToken, bucket, body, dialBody, version)` | the create loop | returns `{ appPath, encodedPath }`; the `412` re-check, `ConflictException` text and `throwApplicationSaveError` context stay unchanged |
| `invalidateAfterCreate(userSub, appPath)` | the create `try`/`catch` | same `Promise.all`, debug line and swallow context |
| `assertUpdateKeepsIdentity(userSub, accessToken, authHeaders, bucket, path, stored, body)` | the update name and version comparison | still calls `getUserBucket` for the caller's own bucket, as today |
| `readStoredApplication(authHeaders, bucket, path, applicationName)` | the update read of the stored body | added in slice 4 to keep `updateApplication` within 60 lines; same request, `get application …` context and logger |
| `invalidateAfterUpdate(userSub, applicationName)` | the update `try`/`catch` | same sequential order, debug line and swallow context |
| `invalidateAfterDelete(userSub, applicationName)` | the delete `try`/`catch` | keeps its `warn` (it does not use `handleDialFetchError`) |

The order inside create stays: bucket, then the optional duplicate check, then the body build. The builder is pure and `composeLocalizedFields` does not throw, so the order is not observable today. It is kept anyway, so that a builder that later validates cannot change which error a request with two problems gets.

`createApplication` replaces its inline bucket lookup with `resources.getUserBucket(authHeaders, 'get user bucket')`. The SDK call, the context string, `mapDialHttpStatus` and the `BadGatewayException('DIAL Core returned an empty bucket')` are identical. Both run inside the same outer `try`, so `handleDialFetchError(err, 'create application', …)` sees the same exceptions.

The stages land in slice 4, inside the old class, before the class moves in slice 5. This is B18's approach. If slice 5 stalls, slice 4 alone still fixes the long methods.

### D6. The four invalidation blocks stay separate

Create, update, delete and `invalidateAfterWrite` clear overlapping caches but differ in order (`Promise.all` against sequential), in log text, and in failure handling (`handleDialFetchError` swallow against a plain `warn`). Any merge would change a log line or the order of cache deletes seen by a concurrent reader. They become named stages (D5) and keep their bodies.

### D7. Module wiring

```ts
@Module({
  imports: [DeploymentsModule, ResourceIdentityModule],
  controllers: [ApplicationsController],
  providers: [ApplicationsService, ApplicationResourceService, ApplicationsWriteService, ApplicationVersionService],
  exports: [ApplicationsService, ApplicationResourceService], // ApplicationResourceService from slice 6
})
```

`CACHE_MANAGER` and `DialClientService` are global, as today. `PublishModule` and `AppModule` do not change. No spec compiles `ApplicationsModule` today, so slice 2 adds one `Test.createTestingModule` test that registers the providers with value providers for the five external dependencies and resolves the facade. That test catches a missing `@Inject(CACHE_MANAGER)` or an unresolved type, which `as never` casts in the fixtures would hide. Booting `AppModule` (CI's OpenAPI job) proves the real module.

### D8. Logging

Each new class declares `private readonly logger = new Logger(<Class>.name)` (`apps/chat-api/AGENTS.md` §4 and §10). Message text and levels are moved unchanged. The Nest context of a moved line changes from `ApplicationsService` to the owning class, for example `[ApplicationVersionService] DIAL Core returned 412 for commit application version …`. The same trade-off was accepted in the scheduled-tasks split (its design D8). No test spies on `Logger`, and no dashboard filters on this context. Keeping the old context would need a string literal or a shared logger instance, which breaks the AGENTS.md rule. This is the only observable difference, and it is listed as an open question.

### D9. Test layout: a shared fixture, then verbatim block moves

`tests/applications.fixtures.ts` exports:

- the top-level helpers, moved unchanged;
- `client`, `withBucket` and `appResponse`, lifted from `personal folders and versions`, and `entry`, lifted from its nested `fork and move duplicate identity` block, so both blocks can be split by owner. The names stay the same, so the test bodies do not change;
- `makeIntegrationDeps`, lifted from the regression block so the fencing test can move;
- `createApplicationsService(dialClient, cacheManager, deploymentsService, deploymentsDetailsService, identity)`, which keeps the old constructor's positional order.

The factory first returns `{ service }` with `new ApplicationsService(...)`. From slice 2 on, it builds the real collaborators and returns `{ service, resources }`. `makeService` and `makeIntegrationDeps` call it, so each production slice edits only the factory. These are the only two places the spec constructs the service.

| Moved block | New file |
| --- | --- |
| `listApplications`; the folders test; the new wiring test (slice 2) | `tests/applications.service.spec.ts` (stays) |
| `createApplication`, `deleteApplication`, the move tests (with the move-identity test) | `tests/applications-write.service.spec.ts` |
| `updateApplication`; the three update round-trip tests of the regression block | `tests/applications-update.service.spec.ts` |
| the fork-identity tests, the fork tests, the commit tests | `tests/application-version.service.spec.ts` |
| `resolveOwnApplication`; the `invalidateAfterWrite` fencing test | `tests/application-resource.service.spec.ts` |

Create and update are each over 600 test lines, so one write spec would be about 1900 lines. The update tests get their own file, named for the flow. `publish/tests/unpublish.service.spec.ts` sets the precedent: it covers `PublishService.unpublish` in its own file. The moved tests keep driving the facade, because their assertions are about Core calls, caches and errors, as in the scheduled-tasks split. In slice 6 the `resolveOwnApplication` and fencing tests switch their receiver to `resources`, because the facade stops exposing those methods. That is the only receiver change.

Slice 1 is test-only and runs against the unchanged service. Its check is "117 before, 117 after" plus the same test names (tasks.md 1.6).

### D10. Expected sizes

| File | Today | Expected |
| --- | ---: | ---: |
| `applications.service.ts` (facade) | 985 | ~130 |
| `application-resource.service.ts` | — | ~260 |
| `application-version.service.ts` | — | ~220 |
| `applications-write.service.ts` | — | ~370 |
| `utils/application-body-mapping.ts` | 98 | ~240 |
| `types/dial-application.ts` | — | ~5 |

The write service estimate is closest to the 400 target. Slice 5 checks it. If it lands above 400, the stated lever is to move `moveApplication` next to `listApplicationFolders` in the facade, recorded in the PR. Adding a fourth service is not the lever.

Outcome (slice 5): with `moveApplication` the write service is 463 lines. The lever was first applied (move in the facade, plus a one-line class comment, giving 399), then reverted: it put write logic in the facade, contradicting D2 and D3, and the 399 margin would break on the next edit. `moveApplication` stays in `ApplicationsWriteService` as D2 says, the class comment is kept, and the write-service target is relaxed to under 500 lines. The 400 target still holds for the facade (128), the resource service and the version service. The move tests are in `tests/applications-write.service.spec.ts` and drive the facade.

Review follow-up: the write service still held a second copy of the read primitive and three hand-rolled cache invalidations beside `invalidateAfterWrite`. The update path now reads through `ApplicationResourceService.readApplication`, and create, update and delete invalidate through `invalidateAfterWrite` (create and delete with no details ids, update with the application name; an optional success message keeps the former debug lines). `CACHE_MANAGER`, `DeploymentsService` and `DeploymentsDetailsService` are no longer injected into the write service. A delete whose invalidation fails is now logged through `handleDialFetchError` with `swallow`, like every other write, instead of `logger.warn`. The file is 371 lines, so the write-service target is back to under 400.

## Risks / Trade-offs

- **[Risk] A wrong constructor order in the fixture compiles under `as never`.** → `createApplicationsService` takes typed parameters and casts once, and the slice-2 wiring test resolves real providers.
- **[Risk] A bound property is read before the constructor assigns the collaborator.** Class fields run after parameter properties under the repository's TS settings, and `SkillsService` relies on the same order. → The wiring test calls a bound method through the resolved facade.
- **[Risk] A body field is reordered or dropped during the builder extraction.** → The builder bodies move verbatim, and the existing `saveCustomApplication` body assertions (41 create and 32 update tests) pin them.
- **[Risk] Merge conflict with B18 in the publish files.** → Slice 6 is last, gated on B18, and limited to one import and one type per file.
- **[Risk] Logger context drift (D8).** → Accepted and recorded. The message text is unchanged.
- **[Risk] Local verification gives false failures in the junctioned worktree.** → Each slice compares a failure against the base commit before treating it as a regression. CI runs the full `nx` suite and the OpenAPI job.
- **[Trade-off] Facade bindings for the resource methods exist for slices 2–5 only.** This keeps each slice green without touching the publish domain early.
- **[Trade-off] The moved tests test the facade, not each service directly.** They pin behaviour, and retargeting them is a follow-up.

## Migration Plan

There is no deploy step or data migration. Each slice is one commit on `chore/split-applications-service`, verified on its own (tasks.md). Rollback is reverting the slice's commit. Slices 1–5 can ship without slice 6.

## Open Questions

- Is the logger context change (D8) acceptable? The plan assumes yes, by the scheduled-tasks precedent.
- Should slice 6 wait for B18 to merge, or rebase on `refactor/split-publish-service`? The plan assumes it waits.
- Should the moved tests later drive `ApplicationsWriteService` and `ApplicationVersionService` directly instead of through the facade? This is not needed for this change, and is recorded as a follow-up. To keep that move cheap, `makeService()` and `makeIntegrationDeps()` return the shared `dialClient` mock, and `client()`/`withBucket()` take it instead of reading the facade's private `dialClient` field.
