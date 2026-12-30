# Spec: publish-service-decomposition

## Purpose

Structural contract of the publish write path in `apps/chat-api/src/publish/`: `PublishService.publish` and `unpublish` take one request object and run as ordered, named stages over a shared `createPublication` submit helper, and `PublishService` and `OrgUnitCopyService` pass one `ApplicationPublicationScope` to `ApplicationPublishPreparationService`, so new publish features extend a stage instead of a 170-line method while the DIAL Core requests, results, errors, logs and caches stay unchanged.

## Requirements

### Requirement: Publish and unpublish take one request object

`PublishService.publish` (`apps/chat-api/src/publish/publish.service.ts`) SHALL take a single `PublishRequest` object and no positional parameters. The fields SHALL be `accessToken`, `bucket`, `userSub`, `entityType`, `entityId`, `folderPath`, `version` (optional), `author` and `publishCredentials` (optional). `PublishService.unpublish` SHALL take a single `UnpublishRequest` object. Its fields SHALL be `user` (the `SessionUser`), `entityType`, `entityId`, `folderPath`, `version` (optional) and `author`. Both interfaces SHALL live in `apps/chat-api/src/publish/publish-request.ts`.

`PublishController.publish` and `PublishController.unpublish` (`apps/chat-api/src/publish/publish.controller.ts`) SHALL build these objects from the session user, `CatalogEntityParamsDto` and the request body DTO. The controller SHALL keep resolving the author, with `resolveDisplayAuthor(author, claims)` for publish and `getUserDisplayName(user.claims)` for unpublish. The controller SHALL take `userSub` from the session `sub`.

`userSub` SHALL be a required field. The former positional default `userSub = bucket` SHALL be dropped, because the controller always supplies `sub`. Specs that relied on the default SHALL set `userSub` explicitly.

The handler names, decorators, `operationId`s and DTOs SHALL NOT change, so `libs/chat-api-client/openapi.json` stays byte-identical.

#### Scenario: Controller passes named fields to publish

- **WHEN** `POST /api/v1/catalog/toolset/{entityId}/publish` is called with `folderPath`, `version`, `author` and `publishCredentials: true`
- **THEN** `PublishService.publish` is called once with one `PublishRequest` whose `accessToken`, `bucket` and `userSub` come from the session user, whose `entityType` and `entityId` come from the path, whose `author` is the `resolveDisplayAuthor` result, and whose `publishCredentials` is `true`

#### Scenario: Controller passes named fields to unpublish

- **WHEN** `POST /api/v1/catalog/application/{entityId}/unpublish` is called with `folderPath` and `version`
- **THEN** `PublishService.unpublish` is called once with one `UnpublishRequest` whose `user` is the session user and whose `author` is `getUserDisplayName(user.claims)`

#### Scenario: OpenAPI contract is unchanged

- **WHEN** `npm run openapi:check` runs after the request objects are introduced
- **THEN** it reports no difference in `libs/chat-api-client/openapi.json`

### Requirement: Publish runs as ordered named stages

`PublishService.publish` SHALL only orchestrate private stages and SHALL hold no request-body construction, Core call or cache key of its own. It SHALL run the stages in this order:

1. **Resolve the target.** `resolvePublication` computes the public target folder, `sourceUrl`, `targetResourceName` and `targetUrl` (through `resolvePublishTarget` in `apps/chat-api/src/publish/publish-target.util.ts`), the application icon (`readPublishableApplicationIconUrl`), the publication title and the publication version.
2. **Prepare the dependencies.** `prepareApplicationPublication` answers `503` (`ServiceUnavailableException`) when DIAL Core's dependency listing fails (a `DependencyListingError`), with no copy and no publication. It rethrows `ApplicationBeingPublishedException`. Any other failure is logged and the application is published without its dependencies.
3. **Submit.** `submitPublication` builds the `createPublication` body and sends it. It deletes the temporary application copy in a `finally`, whatever the outcome.
4. **Classify a rejection.** For a non-ok response or an `error`, `throwPublishRejection` throws `createTargetExistsConflict()` when `isTargetTakenRejection` confirms the target is taken. Otherwise it returns the result of `mapDialHttpStatus`.
5. **Invalidate.** `invalidatePublishCaches` clears the entity's history key, the history key of each published dependency and the bucket-publications key.
6. **Build the result.** The `PublishResultDto` is built from the publication or from the request fallbacks.

The collision check SHALL stay a classification of Core's rejection. `publish` SHALL NOT read the target before submitting. The pre-submit check remains the separate `checkPublishTarget` endpoint.

`publish` SHALL be at most 40 lines, and no method in `publish.service.ts` SHALL be longer than 60 lines.

#### Scenario: Copy is cleaned up when Core rejects the publication

- **WHEN** an application with private dependencies is published and `createPublication` answers 400 with "Target resource already exists"
- **THEN** the temporary copy is deleted, the caller receives the `target-exists` conflict, and no cache key is cleared

#### Scenario: No pre-submit target read

- **WHEN** a toolset is published to a folder where its target already exists
- **THEN** `createPublication` is called before any metadata read of the target, and the target is read only after Core rejects the request with 400 or 409

#### Scenario: Failed dependency listing stops the publish

- **WHEN** `ApplicationPublishPreparationService.prepare` throws a `DependencyListingError`
- **THEN** `publish` answers `503`, no application copy is made and `createPublication` is not called

#### Scenario: Dependency preparation failure still publishes

- **WHEN** `ApplicationPublishPreparationService.prepare` throws an error that is neither a `DependencyListingError` nor an `ApplicationBeingPublishedException`
- **THEN** `submitPublication` sends the application's original `sourceUrl` with no dependency resources, exactly as before the split

### Requirement: Publish and unpublish share one submit helper

Both `publish` and `unpublish` SHALL call `createPublication` through one private helper of `PublishService`. The helper sends the body with `getBearerAuthHeaders(accessToken)`. When the call throws, it logs at `error` with the caller's message and stack and then throws `BadGatewayException`, using the caller's message (`Failed to publish to DIAL Core` or `Failed to submit unpublish request to DIAL Core`). Each flow SHALL keep its own log text, exception text and rejection handling: publish keeps the target-taken classification and unpublish keeps plain `mapDialHttpStatus`.

`unpublish` SHALL run as named stages in this order: access check (`canUnpublish`, which throws `ForbiddenException` before any Core write), target resolution (`PublicationReaderService.findPublishedTargetUrl` in `apps/chat-api/src/publish/publication-reader.service.ts`, with the derived fallback when it answers `undefined`), published-file `DELETE` resources (`buildPublishedFileDeleteResources`), submit, and invalidation. `unpublish` SHALL be at most 40 lines.

#### Scenario: Unexpected Core failure keeps each flow's message

- **WHEN** `createPublication` throws a network error during an unpublish
- **THEN** the caller receives `BadGatewayException` with the message `Failed to submit unpublish request to DIAL Core`, and the error log names the entity type and id as before

#### Scenario: Unpublish target lookup goes through the reader

- **WHEN** an unpublish is requested for a folder whose publication can be read
- **THEN** `PublishService` resolves the `DELETE` target with `PublicationReaderService.findPublishedTargetUrl`, passing the session token and bucket, the entity id, the folder and the version

#### Scenario: Refused unpublish makes no Core write

- **WHEN** `canUnpublish` answers `false`
- **THEN** `unpublish` throws `ForbiddenException` with `You can only unpublish resources you published`, and `createPublication` is not called

### Requirement: Application publication scope is shared by publish and org-unit copy

`ApplicationPublishPreparationService.prepare`, `plan` and `stage` (`apps/chat-api/src/publish/application-publish-preparation.service.ts`) SHALL each take one `ApplicationPublicationScope` object as their first argument instead of the positional caller and target fields. Its fields SHALL be `userSub`, `accessToken`, `bucket`, `entityId`, `folderPath` and `targetResourceName`. `plan` SHALL take only the scope and SHALL always read the dependencies strictly, for both callers: a failed listing is thrown, never read as "no dependencies". `stage` SHALL keep `plan` and the optional `iconUrl` as separate arguments. The interface SHALL live in `apps/chat-api/src/publish/publish-request.ts`. `PublishService` SHALL build the scope from its `PublishRequest` and the resolved target. `OrgUnitCopyService.copyApplication` (`apps/chat-api/src/publish/org-unit-copy.service.ts`) SHALL build it from its own source, folder and target name. Dependency resolution SHALL stay in `plan`, which both callers already use. Neither caller SHALL resolve dependencies itself.

`OrgUnitCopyService.copyApplication` SHALL run as named stages: the plan with the folder-reference refusal, the icon, the existence and namespace checks, the staging copy, the dependency copies, and the transfer to the target. The order of Core calls and the rollback and invalidation behaviour SHALL stay as they are. `copyApplication` SHALL be at most 60 lines.

#### Scenario: Publish and copy build the same scope

- **WHEN** the same own application is published to `Team` and copied into the org unit `Team` with the same version
- **THEN** `ApplicationPublishPreparationService.plan` receives scopes whose `entityId`, `folderPath` and `targetResourceName` are equal, and both reads are strict

#### Scenario: Org-unit copy call order is unchanged

- **WHEN** an application with one missing toolset dependency and an own icon is copied into an org unit
- **THEN** the steps happen in the same order as before the split: the dependency read, the icon read, the target existence check, the namespace write check, the icon copy, the staging write, the dependency copy, the transfer to the target and the staging delete

### Requirement: Behaviour equivalence across the publish split

The decomposition SHALL NOT change any observable contract of the publish, unpublish, publish-target, publish-history, version-statuses or copy-to-org-unit endpoints. This covers:

- the request bodies, headers and call order sent to DIAL Core;
- the response bodies and status codes, including the `PublishConflictDto` codes `target-exists` and `publish-in-progress`;
- the cache keys (the history key built by `historyCacheKey`, `publish:bucket-publications:{bucket}` and `unpublish-access:{bucket}:{entityType}:{entityId}`) and their TTLs. The decomposition kept the history key as `publish-history:{entityType}:{entityId}`; the cross-bucket fix later added `{bucket}` to it, so one bucket's cached history is never served to another (see the `catalog-publish-api` requirement "Publish history endpoint derives history from Core publications, not chat-api storage");
- the log levels and log text.

No cache is added or removed.

#### Scenario: Existing body assertions pass unchanged

- **WHEN** the existing `createPublication` body, result and `cacheManager.del` assertions in `publish.service.spec.ts`, `unpublish.service.spec.ts` and `org-unit-copy.service.spec.ts` run after the split
- **THEN** they pass with no edit other than the call shape of `publish`, `unpublish`, `plan`, `prepare` or `stage`
