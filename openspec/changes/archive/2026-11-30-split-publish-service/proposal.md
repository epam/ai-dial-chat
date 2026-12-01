## Why

`apps/chat-api/src/publish/publish.service.ts` is 972 lines and refactoring plan item B18 (P1). Two methods carry most of it:

- `publish()` (publish.service.ts:177) is 173 lines and takes 9 positional parameters: `accessToken, bucket, entityType, entityId, folderPath, version, author, publishCredentials?, userSub = bucket`. It runs every phase in one body: target resolution, icon lookup, the title and version, dependency preparation, the request body, the `createPublication` call with its cleanup, the target-taken rejection check, cache invalidation and the result.
- `unpublish()` (publish.service.ts:483) is 133 lines with 6 positional parameters. It repeats the title, the `createPublication` call, the error mapping and the cache invalidation that `publish()` does.

Callers and mocks pass arguments by position. `publish.controller.spec.ts` asserts `service.publish` with eight `toHaveBeenCalledWith` lists, and `publish.service.spec.ts` (2345 lines) calls `service.publish(...)` 30 times. Adding one more parameter would touch every one of them. The publish flow is still active product territory: eight archived publish changes landed in November. Each new feature grows these two methods, and they cause merge conflicts.

`apps/chat-api/src/publish/org-unit-copy.service.ts` (633 lines) is the second consumer of the same inputs. `copyApplication` (org-unit-copy.service.ts:359, 146 lines) computes the same target resource name, reads the icon with `readPublishableApplicationIconUrl`, and calls `ApplicationPublishPreparationService.plan` with the same six positional arguments (`userSub, accessToken, bucket, entityId, folderPath, targetResourceName`) that `publish()` passes to `prepare`. Dependency resolution itself is already shared: both paths go through `ApplicationPublishPreparationService.plan`. What is not shared is the argument list, so the two call shapes can drift.

## What Changes

The work lands in small slices, each green on its own. Slice 1 is a separate PR-sized step.

1. **`PublishRequest` parameter object (slice 1).** `PublishService.publish` takes one `PublishRequest` with these named fields: `accessToken`, `bucket`, `userSub`, `entityType`, `entityId`, `folderPath`, `version`, `author` and `publishCredentials`. `PublishController.publish` builds the object from the session user, the path params and the DTO, keeping `resolveDisplayAuthor(author, claims)` in the controller. The interface lives in a new `apps/chat-api/src/publish/publish-request.ts`. The model is `StreamCompletionRequest` (`apps/chat-api/src/conversations/streaming/stream-completion-request.ts`), which B12 introduced the same way. The service logic does not change.
2. **`publish()` becomes named stages.** The order is: resolve the target (`resolvePublication`), prepare the dependencies (the existing `prepareApplicationPublication`), submit (`submitPublication`, which keeps the copy cleanup in its `finally`), classify a rejection (`throwPublishRejection`, which wraps `isTargetTakenRejection` and `mapDialHttpStatus`), invalidate the caches (`invalidatePublishCaches`) and build the result. In the plan these stages were called "resolve-target → check-collision → submit". In the code the collision check runs after Core rejects the request, not before submitting it. The split keeps that order and does not add a pre-submit read (see design D2).
3. **`unpublish()` gets an `UnpublishRequest` object and the same stage shape.** The stages are: access check, target resolution (`findPublishedTargetUrl` plus the derived fallback), published-file resources, submit, and invalidation. Submitting a body to `createPublication` and mapping the failure become one private helper that both flows call, each with its own log and exception text.
4. **One shared application-publication scope.** `ApplicationPublishPreparationService.prepare`, `plan` and `stage` take one `ApplicationPublicationScope` object instead of their positional caller and target arguments. `PublishService` and `OrgUnitCopyService.copyApplication` each build it once from what they already resolved.
5. **`copyApplication` becomes named stages.** The stages are: plan and rights check, icon, staging copy, dependency copies, and the transfer to the target. The order of Core calls and the rollback and invalidation behaviour stay as they are.

There is no behaviour change. The DIAL Core request bodies, headers, call order, status codes, error bodies, log lines, cache keys and TTLs all stay the same. No endpoint, DTO, OpenAPI operation, handler name or env var changes.

### Non-goals

- Splitting `publish.service.spec.ts` along the new seams. B16 (`split-backend-mega-specs`) owns spec splitting. This change only updates the call shapes and adds a `buildPublishRequest` fixture helper.
- Moving the read side (`getPublishHistory`, `getBucketPublications`, `canUnpublish` and the `list*Publications` helpers) into its own service. This is recorded as a follow-up in design.md.
- Changing `checkPublishTarget`, `canUnpublish`, `OrgUnitCopyService.copyIntoOrgUnit` or `ConversationPublishService`.
- Adding a pre-submit collision check to `publish()`.

### Acceptance criteria

- `PublishService.publish` and `PublishService.unpublish` each take a single request object. No caller or spec passes them positional arguments.
- `publish()` and `unpublish()` are each at most 40 lines, and no method in `publish.service.ts` is longer than 60 lines.
- `ApplicationPublishPreparationService.prepare`, `plan` and `stage` take an `ApplicationPublicationScope`. `PublishService` and `OrgUnitCopyService` both build one, and neither passes the scope's fields positionally.
- `copyApplication` is at most 60 lines.
- Every existing `createPublication` body assertion in `publish.service.spec.ts`, `unpublish.service.spec.ts` and `org-unit-copy.service.spec.ts` passes unchanged. Only the call shapes of `publish`, `unpublish`, `plan`, `prepare` and `stage` change in the specs.
- `npm exec nx test chat-api`, `npm exec nx lint chat-api` and `npm exec nx build chat-api` pass after every slice. `npm run openapi:check` reports no diff after slice 1 and slice 3, the slices that touch the controller.

### Alternatives considered

1. **Parameter object only (baseline).** Low risk, and it fixes the positional call sites. It leaves a 173-line `publish()` and the duplication between `publish()` and `unpublish()`. This is slice 1 of the chosen option, so it can still ship alone if later slices stall.
2. **Parameter objects plus named stages inside the same services (chosen).** Each stage already has its own scenarios in `publish.service.spec.ts`: target-exists, the dependency fallback, `publishCredentials`, cache invalidation and the empty-body guard. So the behaviour is pinned before the move. Module wiring and providers do not change.
3. **New injectable collaborators, as in the scheduled-tasks split (`PublicationSubmitter`, `PublicationReader`).** This would cut the file size most. It would also change `PublishModule` providers and the `createService` factories in four spec files at a time when the publish flow is changing often. Deferred to a follow-up for the read side only. The write side is about 350 lines and stays readable once the stages exist.

### Rollback

The change is internal to `chat-api`, preserves behaviour, and has no data, cache-key or contract migration. Each slice is its own commit, and reverting a commit restores the previous signatures.

## Capabilities

### New Capabilities

- `publish-service-decomposition`: the structural contract of the publish write path. It covers the request objects of `publish` and `unpublish`, the named stages and their order, the shared `createPublication` submit helper, the `ApplicationPublicationScope` that both `PublishService` and `OrgUnitCopyService` use, and behaviour equivalence across the split. It follows `share-service-decomposition` and `prompts-service-decomposition`.

### Modified Capabilities

- `catalog-publish-api`: the requirement "Publish endpoint proxies DIAL Core's Publication API" currently says that `PublishService.publish`'s "signature … SHALL remain unchanged". It now says that the controller passes the resolved author as the `author` field of a `PublishRequest`. The `displayAuthor: author` mapping and the observable behaviour stay as they are.

## Impact

- **Code:** `apps/chat-api/src/publish/` only.
  - Edited: `publish.service.ts`, `publish.controller.ts`, `application-publish-preparation.service.ts` and `org-unit-copy.service.ts`.
  - New: `publish-request.ts`.
  - `PublishModule` and `ConversationPublishService` do not change.
- **Tests:** call shapes change in `publish.service.spec.ts`, `unpublish.service.spec.ts`, `publish.controller.spec.ts`, `unpublish.controller.spec.ts`, `application-publish-preparation.service.spec.ts` and `org-unit-copy.service.spec.ts`. No assertion on a Core request, a result or an error changes.
- **Unaffected:** endpoints, `operationId`s, `libs/chat-api-client`, the frontend, libs, env vars, i18n (no new strings), a11y and RTL (no UI), feature flags and telemetry.
- **Docs:** none. `docs/architecture.md` names the publish domain and its endpoints, not method signatures.
