# publication-reader-service Specification

## Purpose

Defines `PublicationReaderService`, the read side of the chat-api publish domain extracted from `PublishService`: which reads it owns, how `PublishService`, `PublishController` and `VersionStatusesService` reach it, the caches it shares with the write side, how the module wiring is tested, and that the extraction kept behaviour and the HTTP contract unchanged.

## Requirements
### Requirement: PublicationReaderService owns the publish read side

`PublicationReaderService` in `apps/chat-api/src/publish/publication-reader.service.ts` SHALL hold every read of the caller's DIAL Core publications that `apps/chat-api/src/publish/publish.service.ts` held before. Its public methods SHALL be `getPublishHistory(accessToken, bucket, entityType, entityId)`, `getBucketPublications(accessToken, bucket)`, `listResolvedPublications(accessToken, bucket, context, isCandidate?)` and `findPublishedTargetUrl(accessToken, bucket, sourceUrl, folderPath, version)`. Its private methods SHALL be `listSourcePublications`, `listPublications` and `fetchPublication`. Each body, JSDoc block and comment SHALL move verbatim with the same signature, so `listResolvedPublications` and `findPublishedTargetUrl` change only from private to public. The module-level `getPublishedVersion` helper SHALL move with them.

The service SHALL be `@Injectable()`. Its constructor SHALL take only `DialClientService` and `@Inject(CACHE_MANAGER)`, and it SHALL declare `private readonly logger = new Logger(PublicationReaderService.name)`. It SHALL NOT call `createPublication` or write any cache entry other than the two it fills, and it SHALL NOT inject `PublishService`.

`PublishService` SHALL NOT keep a copy of any moved method. `splitEntityNameAndVersion` SHALL move unchanged to `apps/chat-api/src/publish/publish-target.util.ts`, which both services import. No file SHALL import `publish.service.ts` from `publication-reader.service.ts`.

#### Scenario: Reader is constructed without write-side collaborators

- **WHEN** `PublicationReaderService` is constructed
- **THEN** it receives only `DialClientService` and the cache manager, and none of `AdminRoleService`, `ApplicationPublishPreparationService`, `FilesListingService` or `PublishService`

#### Scenario: Publish history reads through the reader

- **WHEN** `getPublishHistory('token-abc', 'bucket-123', CatalogEntityType.Toolset, 'toolsets/bucket-123/tool-abc123__1.2.0')` is called on the reader with an empty cache
- **THEN** it calls `getPublications` once with `{ url: 'publications/bucket-123/' }`, re-reads each candidate with `getPublication`, and caches the mapped entries under `publish-history:bucket-123:toolset:toolsets/bucket-123/tool-abc123__1.2.0` for 60 seconds, as `PublishService.getPublishHistory` did apart from the `{bucket}` segment of the key described below

### Requirement: Read callers inject the narrowest service

`VersionStatusesService` (`apps/chat-api/src/publish/version-statuses.service.ts`) SHALL inject `PublicationReaderService` instead of `PublishService` and SHALL call `getBucketPublications` on it.

`PublishService` SHALL inject `PublicationReaderService` as its last constructor parameter. `canUnpublish` SHALL read through `PublicationReaderService.listResolvedPublications`, and the unpublish target stage `resolveUnpublishTarget` SHALL call `PublicationReaderService.findPublishedTargetUrl`. Both SHALL pass the same arguments as before.

`PublishService` SHALL expose `getPublishHistory` as a property bound to the reader's method, following the pattern of `apps/chat-api/src/skills/skills.service.ts`. As a result `PublishController` (`apps/chat-api/src/publish/publish.controller.ts`) and its handler names, decorators and `operationId`s do not change. `PublishService` SHALL NOT expose `getBucketPublications`.

#### Scenario: Version statuses read through the reader

- **WHEN** `GET /api/v1/catalog/application/{entityId}/version-statuses` is served for an entity in the caller's own bucket
- **THEN** `VersionStatusesService` calls `PublicationReaderService.getBucketPublications` once with the caller's token and bucket, and does not depend on `PublishService`

#### Scenario: Publish history endpoint is unchanged

- **WHEN** `GET /api/v1/catalog/toolset/{entityId}/publish-history` is called
- **THEN** `PublishController.getPublishHistory` calls `PublishService.getPublishHistory`, which returns the reader's result unchanged, and `libs/chat-api-client/openapi.json` has no diff

#### Scenario: Unpublish refines its target through the reader

- **WHEN** an unpublish of a toolset whose folder holds an older published version is requested
- **THEN** `PublishService.unpublish` sends the `DELETE` for the `targetUrl` that `PublicationReaderService.findPublishedTargetUrl` read off the folder's publication, and falls back to the derived target when that lookup answers `undefined`

### Requirement: Read caches stay shared with the write side

The reader SHALL fill the history cache key built by `historyCacheKey` (TTL 60 s) and `publish:bucket-publications:{bucket}` built by `bucketPublicationsCacheKey` (TTL 60 s), and `publication-reader.service.ts` SHALL export both builders. The extraction kept the history key as `publish-history:{entityType}:{entityId}`; the cross-bucket fix later added `{bucket}` to it, so one bucket's cached history is never served to another (see the `catalog-publish-api` requirement "Publish history endpoint derives history from Core publications, not chat-api storage"). `PublishService.invalidatePublishCaches` SHALL use those exported builders to delete the same keys in the same order as before, on every successful publish and unpublish. The `unpublish-access:{bucket}:{entityType}:{entityId}` key and its 60 s TTL SHALL stay in `PublishService`. The extraction itself SHALL NOT add, remove or rename a cache key, TTL or invalidation event.

#### Scenario: Publish clears what the reader cached

- **WHEN** a toolset is published successfully by a caller whose bucket is `bucket-123`
- **THEN** `PublishService` deletes `publish-history:bucket-123:toolset:{entityId}` and then `publish:bucket-publications:bucket-123`, and the next `PublicationReaderService.getPublishHistory` for that entity reads DIAL Core again

### Requirement: Publish module wiring is proven by a testing module

`PublishModule` (`apps/chat-api/src/publish/publish.module.ts`) SHALL register `PublicationReaderService` as a provider. Its imports and exports SHALL stay as they are. A `Test.createTestingModule` test in `apps/chat-api/src/publish/tests/publication-reader.service.spec.ts` SHALL register `PublishService`, `PublicationReaderService` and `VersionStatusesService`, with value providers for their external dependencies. It SHALL resolve `PublishService` and `VersionStatusesService`, and SHALL show that both reach the one `getPublications` mock through the same reader instance.

#### Scenario: Wiring test resolves both read callers

- **WHEN** the wiring test compiles the testing module and calls `PublishService.getPublishHistory` and `VersionStatusesService.getVersionStatuses` for an own-bucket entity
- **THEN** both calls reach the provided `getPublications` mock, and no provider fails to resolve

### Requirement: Behaviour equivalence across the reader extraction

The extraction SHALL NOT change any observable contract of the publish, unpublish, unpublish-access, publish-target, publish-history, version-statuses or copy-to-org-unit endpoints. This covers the DIAL Core requests and their order, the response bodies, the status codes, the error messages, the cache keys and TTLs, and the log levels and log text. The one accepted difference SHALL be the Nest logger context of the moved log lines, which becomes `PublicationReaderService` instead of `PublishService`.

The read-side test cases SHALL move verbatim. The `getPublishHistory` and `getBucketPublications` blocks of `apps/chat-api/src/publish/tests/publish.service.spec.ts` (19 cases) SHALL move into `apps/chat-api/src/publish/tests/publication-reader.service.spec.ts`. The `PublishService.getPublishHistory with pending removals`, `… with approved removals`, `… list scope` and `… response shape` blocks of `apps/chat-api/src/publish/tests/unpublish.service.spec.ts` (11 cases) SHALL move into `apps/chat-api/src/publish/tests/publication-reader-history.service.spec.ts`. In those 30 full test names, only the leading class token SHALL change, from `PublishService` to `PublicationReaderService`. The remaining specs SHALL change only how they construct `PublishService` (one extra reader argument built from the same mocks). No assertion SHALL change.

#### Scenario: Moved case names match after the class token

- **WHEN** the before and after Vitest JSON reports are compared with the leading `PublishService` token of the 30 moved names mapped to `PublicationReaderService`
- **THEN** the comparison prints `30 30 SAME`, the 600 names that were not moved compare `600 600 SAME`, and every status is `passed`

#### Scenario: Read failure still maps to a 502

- **WHEN** DIAL Core answers `getPublications` with 500 during `getPublishHistory` or `getBucketPublications`
- **THEN** the reader throws `BadGatewayException`, as `PublishService` did before the extraction

