## Why

`apps/chat-api/src/publish/publish.service.ts` is 1121 lines. It is item B22 of the local refactoring plan. Its last 255 lines are a read side that writes nothing:

- `getPublishHistory` (publish.service.ts:870) backs `GET /api/v1/catalog/{entityType}/{entityId}/publish-history` through `PublishController.getPublishHistory` (publish.controller.ts:415).
- `getBucketPublications` (publish.service.ts:929) is called only by `VersionStatusesService` (version-statuses.service.ts:75). That service injects the whole `PublishService` (version-statuses.service.ts:31) to reach this one method.
- The private helpers behind them: `listSourcePublications` (:956), `listResolvedPublications` (:994), `listPublications` (:1014), `findPublishedTargetUrl` (:1045) and `fetchPublication` (:1100).

Two write-side methods also read through these helpers. `canUnpublish` (:818) calls `listResolvedPublications` (:841), and `resolveUnpublishTarget` (:649) calls `findPublishedTargetUrl` (:663). The read side needs only `DialClientService` and `CACHE_MANAGER`. The write side also needs `AdminRoleService`, `ApplicationPublishPreparationService` and `FilesListingService`.

The tests are spread the same way. 19 of the 88 cases in `tests/publish.service.spec.ts` (2274 lines) test the read side, in the `getPublishHistory` and `getBucketPublications` blocks. So do 11 of the 37 cases in `tests/unpublish.service.spec.ts`, in four `PublishService.getPublishHistory …` blocks.

## What Changes

The change follows the B13 split (`openspec/changes/archive/2026-12-01-split-applications-service/`). The controller keeps calling one service through a bound property, and service-to-service callers inject the narrowest service (`skills.service.ts:26` is the binding model). It also follows the B18 split (`openspec/changes/archive/2026-11-30-split-publish-service/`) and the verbatim spec moves with a name-sameness proof from `openspec/changes/archive/2026-12-02-split-view-specs-after-extraction/`.

1. **New `PublicationReaderService`** in the new `apps/chat-api/src/publish/publication-reader.service.ts`, registered in `PublishModule`. It holds the seven read methods, moved verbatim. Its public methods are `getPublishHistory`, `getBucketPublications`, `listResolvedPublications` and `findPublishedTargetUrl`. Its constructor takes `DialClientService` and `CACHE_MANAGER`. It owns the two caches it fills, and exports their key builders so `PublishService` can still clear them.
2. **`PublishService` keeps the write side.** That is `publish`, `checkPublishTarget`, `unpublish`, `canUnpublish` and their private stages. It injects the reader for `canUnpublish` and the unpublish target lookup, and exposes `getPublishHistory` as a bound property, so `PublishController` and its spec do not change.
3. **`VersionStatusesService` injects `PublicationReaderService`** in place of `PublishService`.
4. **`splitEntityNameAndVersion`** moves from `publish.service.ts` to `publish-target.util.ts`, because both services need it. Leaving it in either service file would create an import cycle between the two files.
5. **Tests.** The 30 read-side cases move verbatim into two new specs that drive the reader. Only the class name in the outer `describe` changes, and a before/after name comparison proves it (design D6). The specs that still construct `PublishService` pass it a reader built from the same mocks. One wiring test is added.

There is no behaviour change. The endpoints, DTOs, `operationId`s, DIAL Core requests and their order, status codes, error bodies, cache keys, TTLs and log message text all stay the same. The only visible difference is the Nest logger context of the moved log lines (design D7).

### Non-goals

- Moving `canUnpublish`, which is an access rule with its own cache, or splitting the unpublish flow out of `PublishService`. `PublishService` stays at about 826 lines (design D8).
- Making `PublishController` inject the reader directly. That is left as a follow-up (Open Questions).
- Splitting the rest of `publish.service.spec.ts` (B16).
- Any endpoint, OpenAPI, generated-client, frontend or lib change.
- Fixing the cache-key scope of the publish history, which is recorded as an open question.

### Acceptance criteria

- `publish.service.ts` is at most 830 lines, `publication-reader.service.ts` is at most 330 lines, and `publish-target.util.ts` is at most 440 lines. These are measured on a scratch draft (design D8). Each slice records the real counts.
- No file outside the change imports `PublishService` only to read. `VersionStatusesService` injects `PublicationReaderService`.
- `PublishController`, `tests/publish.controller.spec.ts` apart from its one `new PublishService(…)` call, `tests/version-statuses.service.spec.ts` and `libs/chat-api-client/openapi.json` have no diff.
- The test count under `src/publish` is 630 before the change and 631 after it (one wiring test added). The 30 moved cases pass with the same names except the class token, and the 600 others keep their names. No assertion changes.
- Typecheck, ESLint and `openspec validate --strict` pass, and `npm run validate:specs` passes.

### Alternatives considered

1. **No split, private stages only (baseline).** The read side is already made of small methods, so nothing would change. Rejected.
2. **Make `PublishService` a pure facade over a reader and a writer, as B13 did.** That adds a third class and moves every write method for no caller benefit. `PublishService` is already the writer. Rejected.
3. **Inject the reader into `PublishController` as well.** This removes the one binding. It also edits the controller, its three controller specs (`publish`, `unpublish`, `org-unit-copy`) and its DI. B13 left its controller unchanged for the same reason. Deferred.
4. **Chosen: the reader plus a writer that keeps one bound read for the controller.** The service-to-service caller uses the narrowest service.

### Rollback

The change is internal to `chat-api` and has no data, cache-key or contract migration. Each slice is one commit, and reverting the commits restores the old wiring.

### Clarifying questions

These are answered by default in design "Open Questions": whether the logger context change is accepted, whether the class token in the moved `describe` titles may change, and whether the history cache-key scope is a bug to fix separately.

## Capabilities

### New Capabilities

- `publication-reader-service`: the structural contract of the publish read side. It covers what `PublicationReaderService` owns, who injects it, the shared cache keys, the module wiring, and behaviour equivalence across the extraction, including the test move.

### Modified Capabilities

- `publish-service-decomposition`: the requirement "Publish and unpublish share one submit helper" names `findPublishedTargetUrl` as a stage of `unpublish`. After the change that stage calls `PublicationReaderService.findPublishedTargetUrl`.
- `project-unpublish-flow`: the requirement "chat-hooks decides who is offered Unpublish" says both server-side caches "already exist in `PublishService`". After the change the history cache is in `PublicationReaderService`, and the unpublish-access cache stays in `PublishService`.

## Impact

- **Code:** in `apps/chat-api/src/publish/`, the edited files are `publish.service.ts`, `publish.module.ts`, `version-statuses.service.ts` and `publish-target.util.ts`, and the new file is `publication-reader.service.ts`.
- **Tests:** in `apps/chat-api/src/publish/tests/`, `publication-reader.service.spec.ts` and `publication-reader-history.service.spec.ts` are new. `publish.service.spec.ts` and `unpublish.service.spec.ts` lose the moved blocks and gain one constructor argument. `unpublish-access.service.spec.ts` and `publish.controller.spec.ts` gain one constructor argument each.
- **Unaffected:** endpoints, `operationId`s, `libs/chat-api-client`, the frontend, libs, env vars, feature flags and telemetry. There are no new user-visible strings, so there is no i18n, a11y or RTL impact. No shared lib or global provider is touched.
- **Docs:** none. `docs/architecture.md` lists the `publish/` domain, but it does not list `PublishService` or the providers of the read side, and `apps/chat-api/README.md` names neither.
