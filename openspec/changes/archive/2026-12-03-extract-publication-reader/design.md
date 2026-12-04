## Context

The proposal gives the motivation. This document records the code on `origin/development` (`bc17f22a4`) and the choices for the extraction.

### Method inventory of `apps/chat-api/src/publish/publish.service.ts` (1121 lines)

The constructor injects `DialClientService`, `CACHE_MANAGER`, `AdminRoleService`, `ApplicationPublishPreparationService` and `FilesListingService`. The logger is `new Logger(PublishService.name)`.

| Method | Visibility | Lines (with JSDoc) | Side | Collaborators |
| --- | --- | ---: | --- | --- |
| `publish` | public | 32 | write | stages below |
| `resolvePublication`, `submitPublication`, `createPublicationOrThrow`, `throwPublishRejection`, `invalidatePublishCaches`, `toPublishResult`, `prepareApplicationPublication` | private | 285 | write | `dialClient`, `cacheManager`, `applicationPublishPreparation` |
| `checkPublishTarget` | public | 38 | write (pre-submit check) | `dialClient` |
| `isTargetTakenRejection` | private | 29 | write | `dialClient` |
| `unpublish` | public | 50 | write | stages below |
| `assertCanUnpublish`, `resolveUnpublishTarget`, `submitUnpublication`, `toUnpublishResult`, `buildPublishedFileDeleteResources` | private | 170 | write | `dialClient`, `filesListingService`, **`findPublishedTargetUrl`** |
| `canUnpublish` | public | 62 | write (access rule, own cache) | `adminRoleService`, `cacheManager`, **`listResolvedPublications`** |
| `getPublishHistory` | public | 53 | read | `withCachedDialRequest`, `listSourcePublications` |
| `getBucketPublications` | public | 29 | read | `withCachedDialRequest`, `listResolvedPublications` |
| `listSourcePublications` | private | 37 | read | `listPublications`, `fetchPublication` |
| `listResolvedPublications` | private | 20 | read | `listPublications`, `fetchPublication` |
| `listPublications` | private | 30 | read | `dialClient.getPublications` |
| `findPublishedTargetUrl` | private | 51 | read | `listSourcePublications` |
| `fetchPublication` | private | 29 | read | `dialClient.getPublication` |

The read side is lines 866–1120, which is 255 lines including blank lines. It uses only `dialClient` and `cacheManager`.

Module-level helpers:

| Helper | Used by |
| --- | --- |
| `historyCacheKey` | `getPublishHistory` (read), `invalidatePublishCaches` (write) |
| `bucketPublicationsCacheKey`, `BUCKET_PUBLICATIONS_TTL_MS` | `getBucketPublications` (read); the key is also used by `invalidatePublishCaches` (write) |
| `splitEntityNameAndVersion` | `getPublishHistory`, `getPublishedVersion` (read); `toPublicationTitle` (write) |
| `getPublishedVersion` | `getPublishHistory`, `findPublishedTargetUrl` (read only) |
| `TARGET_EXISTS_PATTERN`, `unpublishAccessCacheKey`, `UNPUBLISH_ACCESS_TTL_MS`, `toPublicationTitle` | write only |

### Call graph across the seam

From write to read there are exactly two edges: `canUnpublish → listResolvedPublications` and `resolveUnpublishTarget → findPublishedTargetUrl`. From read to write there are none. The read methods never call a write method, and no write method is called on the read path. So the split creates no cycle at the DI level. At the file level it creates none either, as long as `splitEntityNameAndVersion` leaves `publish.service.ts` (D3).

### Injectors of `PublishService`

| Injector | Methods used |
| --- | --- |
| `PublishController` (`publish.controller.ts`) | `publish`, `checkPublishTarget`, `unpublish`, `canUnpublish`, `getPublishHistory` |
| `VersionStatusesService` (`version-statuses.service.ts`) | `getBucketPublications` only |

`PublishModule` does not export `PublishService`, so no other domain injects it. `ConversationPublishService` is a separate class with its own `getPublishHistory`, and it does not change. The read side serves two endpoints: `GET /api/v1/catalog/{entityType}/{entityId}/publish-history` (`getCatalogPublishHistory`), and, through `VersionStatusesService`, `GET /api/v1/catalog/{entityType}/{entityId}/version-statuses`. It also serves the unpublish-access and unpublish endpoints indirectly.

### Specs

Measured with `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run --config vitest.config.ts src/publish` from `C:\tmp\b22\apps\chat-api` on `bc17f22a4`: 26 files, 630 tests, all passing.

| Spec | Lines | `it` occurrences | Executed | Read-side blocks (executed) |
| --- | ---: | ---: | ---: | --- |
| `tests/publish.service.spec.ts` | 2274 | 81 | 88 | `PublishService > getPublishHistory` (14), `PublishService > getBucketPublications` (5) |
| `tests/unpublish.service.spec.ts` | 933 | 32 | 37 | `PublishService.getPublishHistory with pending removals` (2), `… with approved removals` (4), `… list scope` (3, one `it.each`), `… response shape` (2) |
| `tests/unpublish-access.service.spec.ts` | 247 | 12 | 12 | none; `canUnpublish` stays in `PublishService` |
| `tests/version-statuses.service.spec.ts` | 275 | 12 | 12 | none; it mocks the injected service `as never` |
| `tests/publish.controller.spec.ts` | 863 | — | 42 | none; one integration block builds a real `PublishService` (`new PublishService(…)`) |

The read blocks moving out of `publish.service.spec.ts` are 19 occurrences and 19 executed tests. Those moving out of `unpublish.service.spec.ts` are 9 occurrences and 11 executed tests. Together that is 30 executed tests. The read blocks use only `okResponse`, `errResponse`, `TEST_BUCKET`, `TOOLSET_ID`, `makeCacheManager` and `makeService`, and they destructure `{ service, dialClient, cacheManager }`. No read case spies on `Logger`. The `Logger.prototype` spies in `publish.service.spec.ts` are all in the dependency-publishing describe, which stays.

`PublishService` is constructed with `new` in five places: `publish.service.spec.ts` (`makeService` and the dependency describe), `unpublish.service.spec.ts`, `unpublish-access.service.spec.ts` and `publish.controller.spec.ts`. `unpublish.controller.spec.ts` and `org-unit-copy.controller.spec.ts` provide `PublishService` as a value, so they do not change.

### Constraints

- Zero observable behaviour change. Services, modules and logging follow `apps/chat-api/AGENTS.md` §4, §8 and §10. Controller handler names drive the `operationId`s, so the controller must not change.
- No spec compiles `PublishModule`, and there is no `chat-api` e2e project. `AppModule` boots only through `apps/chat-api/src/openapi-spec.ts` (CI's `openapi` job) and the app build. D5 adds a wiring test for that reason.
- Verification in this junctioned worktree, measured while planning:
  - The typecheck config from tasks.md, which emits declarations to the session scratchpad, was proven with a `TS2322` probe in `src/publish/tests/zz-probe.spec.ts`. On base it reports exactly five `^src/` errors: two in `src/net/proxy-agent.setup.ts`, and one each in `src/prompts/tests/prompt-name.dto.spec.ts`, `src/telemetry/nestjs-otel-logger.ts` and `src/user-budgets/user-budgets.service.ts`. None is in `src/publish/`, and all five are environmental (lib versions resolved through the junction). The run takes about 25 s.
  - `npx eslint` on `publish.service.ts`, `version-statuses.service.ts`, `publish.module.ts` and the two service specs is clean on base.
  - `SWC_NODE_PROJECT=apps/chat-api/tsconfig.app.json node -r @swc-node/register apps/chat-api/src/openapi-spec.ts`, the first step of `npm run openapi`, exits 1 with no output on base. B13 recorded the same result. The OpenAPI byte-identity check therefore falls back to CI unless it runs locally (tasks 4.3).
- `restore-publish-access-rules` is the only other active change that names `publish.service.ts`. Its open tasks are review and `verify:full` only, so it does not conflict.

## Goals / Non-Goals

**Goals:**

- One owner for the publish read side, injected by callers that only read.
- `publish.service.ts` at most 830 lines and `publication-reader.service.ts` at most 330 lines, as measured on a draft (D8).
- The read tests are next to the reader and drive it directly. They move verbatim, with a name proof.

**Non-Goals:**

- Moving `canUnpublish` or the unpublish flow (D8, Open Questions).
- Editing `PublishController`, its specs or the OpenAPI document.
- Fixing anything the inventory turned up (Open Questions).
- Splitting the rest of `publish.service.spec.ts` (B16).

## Decisions

### D1. The reader's shape

```ts
export const historyCacheKey = (entityType: CatalogEntityType, entityId: string) =>
  `publish-history:${entityType}:${entityId}`;
export const bucketPublicationsCacheKey = (bucket: string) =>
  `publish:bucket-publications:${bucket}`;

@Injectable()
export class PublicationReaderService {
  private readonly logger = new Logger(PublicationReaderService.name);
  constructor(
    private readonly dialClient: DialClientService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {}
  getPublishHistory(accessToken, bucket, entityType, entityId): Promise<PublishHistoryEntryDto[]>;
  getBucketPublications(accessToken, bucket): Promise<StatusPublication[]>;
  listResolvedPublications(accessToken, bucket, context, isCandidate?); // was private
  findPublishedTargetUrl(accessToken, bucket, sourceUrl, folderPath, version): Promise<string | undefined>; // was private
  private listSourcePublications(…); private listPublications(…); private fetchPublication(…);
}
```

Each body moves verbatim, with its JSDoc and comments. `BUCKET_PUBLICATIONS_TTL_MS` and `getPublishedVersion` move as module-level constants. `listResolvedPublications` and `findPublishedTargetUrl` become public because `PublishService` calls them. The other three stay private.

The reader owns the two caches it fills. Their key builders are exported from its file, so the writer's invalidation and the reader's cached read cannot drift apart. This is the same choice B13 made with `getApplicationsListCacheKey`.

Alternative: put the keys in a separate `publication-cache-keys.ts`. Rejected, because a third file holding two one-line functions adds nothing. The writer imports the reader's file anyway.

### D2. `PublishService` injects the reader and keeps one bound read

- The constructor gains `private readonly publicationReader: PublicationReaderService` as its **last** parameter. Each `new PublishService(…)` in a spec then only appends one argument.
- `canUnpublish` calls `this.publicationReader.listResolvedPublications(…)`. Its local type annotation becomes `Awaited<ReturnType<PublicationReaderService['listResolvedPublications']>>`. `resolveUnpublishTarget` calls `this.publicationReader.findPublishedTargetUrl(…)`. Both pass the same arguments as before.
- `getPublishHistory = this.publicationReader.getPublishHistory.bind(this.publicationReader);` with a one-line comment, following `apps/chat-api/src/skills/skills.service.ts`. Under the TS settings of `vitest.config.ts` and the app build, class fields run after parameter properties, and `SkillsService` and the B13 facade rely on the same order. `vitest.config.mts` compiles native class fields and breaks such bindings on base, so tasks use `vitest.config.ts`.
- The class JSDoc stops saying the service "reads their publish history". It points to `PublicationReaderService` instead.

This is how B13 settled the question: the controller keeps one service (B13 D3), and service-to-service callers inject the narrowest service (B13 D4, and "Cross-domain dependencies use the narrowest exported service" in `skills-service-decomposition`). `VersionStatusesService` is such a caller. The controller is not, so it keeps `PublishService`. The alternative of injecting the reader into the controller is in proposal "Alternatives" 3 and in Open Questions.

During slices 1–2 only, `PublishService` also binds `getBucketPublications`. That keeps `VersionStatusesService` compiling until slice 3 rewires it and removes the binding.

### D3. `splitEntityNameAndVersion` moves to `publish-target.util.ts`

Both sides use it: the writer through `toPublicationTitle`, and the reader through `getPublishHistory` and `getPublishedVersion`. If it stayed in `publish.service.ts`, the reader file would import the writer file while the writer file imports the reader class. That cycle can leave decorator metadata `undefined` at load time. `publish-target.util.ts` already holds `getResourceName` and `getVersionedTargetResourceName` and already imports `RESOURCE_VERSION_SEPARATOR` and `safeDecodeURIComponent`, so the helper moves there unchanged as an exported `const` arrow function. Its JSDoc says "see the module doc comment below", and that phrase becomes "see `PublishService`'s class comment". `publish-target.util.ts` imports nothing from either service, so there is no cycle. The helper keeps no direct test, as it has none today. The read and title cases pin it.

### D4. Module and consumer wiring

`PublishModule.providers` gains `PublicationReaderService`. Its imports, controllers and exports do not change, and `CACHE_MANAGER` and `DialClientService` are global, as today. `VersionStatusesService` changes its constructor field to `private readonly publicationReader: PublicationReaderService` and its one call site. `tests/version-statuses.service.spec.ts` passes its mock `as never`, so it needs no edit. The local variable there stays named `publishService`, since renaming it is not required (scope discipline).

### D5. The wiring test

There is no module spec, and `as never` fixtures would hide a missing `@Inject(CACHE_MANAGER)` or an unregistered provider. So `tests/publication-reader.service.spec.ts` gains one `describe('PublishModule reader wiring')` test. It uses `Test.createTestingModule` with `PublishService`, `PublicationReaderService` and `VersionStatusesService`, and value providers for `DialClientService`, `CACHE_MANAGER`, `AdminRoleService`, `ApplicationPublishPreparationService`, `FilesListingService`, `DeploymentsService` and `ToolsetsListingService`. It resolves both services and calls `PublishService.getPublishHistory` and `VersionStatusesService.getVersionStatuses` for an own-bucket application. It asserts that both reach the one `getPublications` mock. B13 slice 2 sets the precedent. Booting `AppModule` (CI's `openapi` job) proves the real module.

### D6. The test move, and how sameness is proven

- **Two target files, each a verbatim cut of one source.** `tests/publication-reader.service.spec.ts` takes the `getPublishHistory` and `getBucketPublications` blocks of `publish.service.spec.ts` with that file's header helpers. `tests/publication-reader-history.service.spec.ts` takes the four `PublishService.getPublishHistory …` blocks of `unpublish.service.spec.ts` with that file's helpers. The two sources build different `dialClient` mocks: `unpublish.service.spec.ts` has no `getPublication`. Merging them into one file would force one fixture to change. Keeping two files leaves every moved line byte-identical except the factory. The sizes are about 660 and 300 lines; one file would be about 950.
- **Fixtures.** Each new `makeService` builds `new PublicationReaderService(dialClient, cacheManager as never)` and returns `{ service, dialClient, cacheManager }`, so the moved bodies, which call `service.getPublishHistory` and `service.getBucketPublications`, do not change. Only the helpers the moved blocks use are copied, because `noUnusedLocals` rejects the rest.
- **Names.** The `it` titles and the inner `describe` titles stay the same. Only the class token changes. `describe('PublishService', …)` becomes `describe('PublicationReaderService', …)`, and `describe('PublishService.getPublishHistory …')` becomes `describe('PublicationReaderService.getPublishHistory …')`. A file named for the reader whose tests report as `PublishService > getBucketPublications` would point at a method `PublishService` no longer has. This is a choice, and it is listed in Open Questions.
- **Proof** (scratch script, not committed). It is the `split-view-specs-after-extraction` D5 script with a prefix map:

  ```js
  const names = (f, map) => require(f).testResults.flatMap((r) => r.assertionResults.map((a) =>
    [...a.ancestorTitles, a.title].join(' > '))).map((n) => (map ? n.replace(/^PublishService(?= > |\.getPublishHistory )/, 'PublicationReaderService') : n)).sort();
  ```

  It compares the moved 30 (before, mapped) with the two new files (after), and the other 600 before with after. It must print `30 30 SAME` and `600 600 SAME`, with every status `passed`. The `it` occurrence counts must also match: the new files hold 19 + 9, `publish.service.spec.ts` goes from 81 to 62, and `unpublish.service.spec.ts` goes from 32 to 23.
- **Fixture-only edits elsewhere.** `publish.service.spec.ts` (two constructions), `unpublish.service.spec.ts`, `unpublish-access.service.spec.ts` and `publish.controller.spec.ts` append `new PublicationReaderService(dialClient, cacheManager as never)` built from the mocks already in scope. In `publish.controller.spec.ts` the inline cache-manager object becomes a `const` so both services share it. These edits are needed for the unpublish target cases (`removes the copy actually published in the folder …`) and the `canUnpublish` cases. Those cases set `getPublications` on the shared `dialClient` and must still reach it through the reader. No assertion changes.

### D7. Logging

The reader declares its own logger (AGENTS.md §4 and §10). Message text and levels move unchanged. The Nest context of the moved lines changes from `PublishService` to `PublicationReaderService`. That includes the `mapDialHttpStatus` error for a failed list, the `Skipping publication …` warnings, and `Could not read published target …; deriving it instead`, even when an unpublish or an unpublish-access check triggers them. B13 D8 and the scheduled-tasks split accepted the same trade-off. No test spies on these lines.

### D8. Measured sizes

These sizes were measured on a scratch draft: the line ranges cut with `sed`, and the reader header written out. The imports will be adjusted in the slice.

| File | Today | Draft | Target |
| --- | ---: | ---: | ---: |
| `publish.service.ts` | 1121 | 828 before import cleanup (−14 imports, +12 reader import, constructor parameter, binding) → ~826 | ≤ 830 |
| `publication-reader.service.ts` | — | 319 | ≤ 330 |
| `publish-target.util.ts` | 416 | +22 | ≤ 440 |
| `tests/publish.service.spec.ts` | 2274 | ~1675 | record |
| `tests/unpublish.service.spec.ts` | 933 | ~681 | record |
| `tests/publication-reader.service.spec.ts` | — | ~660 + wiring test | record |
| `tests/publication-reader-history.service.spec.ts` | — | ~300 | record |

`PublishService` stays above 800 lines. The rest is write-side: publish (about 420 lines), unpublish (about 220) and `canUnpublish` (62). Moving more is a separate plan item. If a target is missed only because of moved code plus required boilerplate, the slice records the measured number. It does not reshape code to fit.

## Risks / Trade-offs

- **[Risk] A spec still constructs `PublishService` with five arguments, so the reader is `undefined` at runtime under an `as never` cast.** → The constructor gains a required parameter, so every `new PublishService(…)` with five arguments fails the typecheck with `TS2554`, whatever the arguments are cast to. Each construction site is listed in D6, and the unpublish and `canUnpublish` cases exercise the reader at runtime.
- **[Risk] The binding is read before the reader is assigned.** → The same order as `SkillsService`. The wiring test and the `publish.controller.spec.ts` integration block call it through a resolved instance.
- **[Risk] An import cycle between the two service files.** → `splitEntityNameAndVersion` moves to `publish-target.util.ts` (D3). Tasks check that `publication-reader.service.ts` does not import `publish.service`.
- **[Risk] The invalidation keys drift from the cached keys.** → One exported builder per key (D1), and the existing `cacheManager.del` assertions in `publish.service.spec.ts` stay.
- **[Trade-off] The logger context changes (D7).** Accepted, as in B13.
- **[Trade-off] The class token in 30 test names changes (D6).** It is proven by a mapped comparison rather than a literal one.

## Migration Plan

There is no deploy step or data migration. The work is three slices, each one commit on `chore/extract-publication-reader` and green on its own (tasks.md). Rollback is reverting the commits.

## Open Questions

- **Is the change of the Nest logger context of the moved lines (D7) acceptable?** The plan assumes yes, by the B13 precedent.
  - **Resolved (user):** accepted. The moved log lines report the `PublicationReaderService` context.
- **May the class token in the 30 moved test names change (D6)?** The plan assumes yes. If the names must stay byte-identical, the new files keep `describe('PublishService', …)`, which is misleading, and the comparison runs without the map.
  - **Resolved (user):** yes. The leading class token of the 30 moved names becomes `PublicationReaderService`, and the name proof maps that token (D6).
- **Possible bug, not fixed here: the publish-history cache key is not scoped to the caller.** `getPublishHistory` reads the **caller's** bucket publications (`getPublicationsListScope(bucket)`), but it caches the result under `publish-history:{entityType}:{entityId}`, which has no bucket in it. The bucket-publications and unpublish-access keys include the bucket ("Keyed by the caller's bucket, so one caller's answer is never served to another"). For 60 s, a second caller asking for the same `entityId` gets the first caller's mapped history, including folders and display authors. An owner can also get an empty list cached by another caller. `catalog-publish-api` fixes the key format, so a fix changes a spec and the behaviour, and needs its own change. This change keeps the key as it is.
  - **Resolved (user):** keep the behaviour in this change. It becomes a separate `fix` change right after B22, recorded as a follow-up in tasks 4.7: the key `publish-history:{entityType}:{entityId}` (built by `historyCacheKey`, now in `publication-reader.service.ts`) has a 60 s TTL; within it, any caller asking for the same entity gets the first caller's mapped history (folders, versions, `publishedBy` display authors, `publishCredentials`) read from the first caller's own bucket, or an empty list. The fix adds the caller's bucket to the key and so edits `catalog-publish-api` (the caching paragraph and the publish invalidation requirement), `catalog-unpublish-api` (the invalidation requirement), `application-publish-dependencies`, `project-unpublish-flow` and `publish-service-decomposition`, which cite the key. A bucket-scoped key also means a publish or unpublish clears only the acting caller's entry, so the fix must decide how other callers' entries are invalidated (or accept them going stale for the TTL).
- **Should `PublishController` inject `PublicationReaderService` directly in a follow-up and drop the binding?** That would edit the controller and three controller specs. It is deferred, as B13 deferred its equivalent.
  - **Resolved (user):** deferred; a follow-up plan item only (tasks 4.7).
- **Does `canUnpublish` belong with the reader?** It reads publications, but it is an authorization rule that uses `AdminRoleService` and its own cache, and `catalog-unpublish-api` names `PublishService.canUnpublish` in `publish.service.ts`. It stays for now. Moving it, or the unpublish flow, is the lever for getting `PublishService` below 800 lines, and is a separate plan item.
  - **Resolved (user):** stays in `PublishService`; moving it or the unpublish flow to bring `PublishService` under 800 lines is a later plan item (tasks 4.7).
