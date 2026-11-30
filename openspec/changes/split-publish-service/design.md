## Context

The proposal gives the motivation. This document records the shape of the code today and the choices for the split.

**`apps/chat-api/src/publish/publish.service.ts` (972 lines)**

| Method                           | Lines | Shape today                                                                                                          |
| -------------------------------- | ----: | -------------------------------------------------------------------------------------------------------------------- |
| `publish`                        |   173 | 9 positional params, last is `userSub = bucket`; one `try`/`finally` around body build + `createPublication`         |
| `prepareApplicationPublication`  |    29 | 7 positional params, forwards 6 of them to `ApplicationPublishPreparationService.prepare`                            |
| `checkPublishTarget`             |    24 | separate endpoint; the only pre-submit target read                                                                   |
| `isTargetTakenRejection`         |    22 | post-rejection classification: status 400/409 + Core message or `existsQuietly`                                      |
| `unpublish`                      |   133 | 6 positional params (`user: SessionUser, …, author`); repeats title, `createPublication`, error mapping, invalidation |
| `buildPublishedFileDeleteResources` |  23 | best-effort listing of an application's published files                                                             |
| `canUnpublish`                   |    47 | admin / own-bucket / cached publisher lookup                                                                         |
| read side (`getPublishHistory`, `getBucketPublications`, `list*Publications`, `findPublishedTargetUrl`, `fetchPublication`) | ~250 | Core list + per-publication reads |

The only production caller of `publish` and `unpublish` is `PublishController` (`apps/chat-api/src/publish/publish.controller.ts`). `VersionStatusesService` uses only `getBucketPublications`. `ConversationPublishService` is a separate service and does not use `PublishService`.

**`apps/chat-api/src/publish/org-unit-copy.service.ts` (633 lines)**

`copyApplication` is 146 lines and already takes a `CopyApplicationParams` object. Inside it calls:

- `preparation.plan(userSub, accessToken, userBucket, entityId, folderPath, leaf, true)`;
- `refusesFolderReference`;
- `readPublishableApplicationIconUrl`;
- `resourceExists`;
- `findMissingWriteNamespaces`;
- `copyIcon`;
- `preparation.stage(userSub, accessToken, userBucket, entityId, plan, stagedIcon)`;
- one transfer per planned dependency, then `transferToTarget` and `preparation.deleteCopy`.

`copyIntoOrgUnit` computes `targetName` with the same `resolvePublishTarget(...).targetResourceName` that `publish` uses.

**Dependency resolution is already shared.** `ApplicationPublishPreparationService.plan` is the one place where dependencies are resolved, through `PublishDependenciesService.getDependencies` or `getDependenciesStrict`, `selectPublishableDependencies`, `getPublishedDependencyTargetUrl` and the target existence reads. `prepare` (used by publish) calls `plan` and then `stage`. `OrgUnitCopyService` calls `plan` and `stage` directly. The plan item's "share dependency resolution" therefore reduces to sharing the argument shape: today both callers pass the same six values positionally, in a slightly different order of meaning (`bucket` versus `userBucket`, `targetResourceName` versus `leaf`).

**Tests**

- `apps/chat-api/src/publish/tests/publish.service.spec.ts` is 2345 lines. It has 30 positional `service.publish(...)` calls, and some rely on the `userSub = bucket` default.
- `publish.controller.spec.ts` asserts `service.publish` with 8 positional `toHaveBeenCalledWith` lists.
- `unpublish.service.spec.ts` has about 20 `unpublish(` calls, and `unpublish.controller.spec.ts` has 3 assertions.
- `org-unit-copy.service.spec.ts` reads arguments by index 7 times (`plan.mock.calls[0][6]` and `[0][3]`, `stage.mock.calls[0][5]` and `[0][3]`) and has 2 positional `toHaveBeenCalledWith` lists.
- `application-publish-preparation.service.spec.ts` has 20 positional `plan`, `prepare` and `stage` calls.

**Constraints**

- The change has zero observable behaviour change. `apps/chat-api/AGENTS.md` and `.claude/rules/nestjs-best-practices.md` govern the controller and service conventions.
- Handler names drive `operationId`s, so they stay as they are.
- The publish flow is still changing often, so each slice must be small enough to rebase.

## Goals / Non-Goals

**Goals:**

- Named request objects for `publish` and `unpublish`, built in the controller (slice 1 on its own).
- `publish` and `unpublish` read as ordered stages of at most 40 lines each, with no method in `publish.service.ts` longer than 60 lines.
- One `createPublication` submit helper shared by both flows.
- One `ApplicationPublicationScope` passed to `ApplicationPublishPreparationService` by both `PublishService` and `OrgUnitCopyService`.
- `copyApplication` read as ordered stages of at most 60 lines.

**Non-Goals:**

- Splitting the specs along the new seams. B16 owns that (see D7).
- Extracting the read side into its own provider (see D8).
- Any change to `checkPublishTarget`, `canUnpublish`, `copyIntoOrgUnit`'s public signature, `PublishModule` providers, DTOs or OpenAPI.

## Decisions

### D1. Request objects are plain interfaces in `publish-request.ts`, built in the controller

`PublishRequest`, `UnpublishRequest` and `ApplicationPublicationScope` are TypeScript `interface`s in a new `apps/chat-api/src/publish/publish-request.ts`. The model is `StreamCompletionRequest` in `apps/chat-api/src/conversations/streaming/stream-completion-request.ts` from B12. They are not class DTOs: they never cross HTTP, so they need no `class-validator` or Swagger metadata. Validation stays on `CatalogEntityParamsDto`, `PublishCatalogEntityDto` and `UnpublishCatalogEntityDto`.

```ts
export interface PublishRequest {
  accessToken: string;
  bucket: string;
  userSub: string;
  entityType: CatalogEntityType;
  entityId: string;
  folderPath: string;
  version?: string;
  /** Already resolved by the controller (`resolveDisplayAuthor`). */
  author: string;
  publishCredentials?: boolean;
}

export interface UnpublishRequest {
  user: SessionUser;
  entityType: CatalogEntityType;
  entityId: string;
  folderPath: string;
  version?: string;
  author: string;
}

export interface ApplicationPublicationScope {
  userSub: string;
  accessToken: string;
  bucket: string;
  entityId: string;
  folderPath: string;
  targetResourceName: string;
}
```

- `userSub` is required. The controller has always passed `sub`, so the `= bucket` default was reachable only from specs. A `buildPublishRequest(overrides)` helper at the top of `publish.service.spec.ts` sets `userSub: TEST_BUCKET`, so assertions that relied on the default keep their expected values.
- `UnpublishRequest` keeps `user: SessionUser` and does not flatten it, because `canUnpublish(user, …)` needs the whole user (admin role check).
- Alternative: a single shared `CatalogEntityCaller` type spread into each request. Rejected because it adds a layer for 3 fields.

### D2. The collision check stays a post-rejection classification

The plan describes the stages as "resolve-target → check-collision → submit". In the code there is no pre-submit collision check. `publish` submits first. Only on a 400 or 409 does `isTargetTakenRejection` match Core's message or read the target with `existsQuietly`. The UI's pre-check is the separate `GET …/publish-target` endpoint (`checkPublishTarget`).

A pre-submit read would add a Core round trip to every publish. It would also introduce a race window and change behaviour for targets the caller cannot read, which currently answer 409 from Core. So the stage order follows the code: resolve → prepare → submit → classify rejection → invalidate → result. The `throwPublishRejection` stage wraps `isTargetTakenRejection` and `mapDialHttpStatus` unchanged.

### D3. Stages are private methods of the existing services; no new providers

The stages of `publish`:

| Stage                                                       | Returns / does                                                                                          |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `resolvePublication(request)`                               | `ResolvedPublication { publicTargetFolder, sourceUrl, targetResourceName, targetUrl, iconUrl, title, publicationVersion }` |
| `prepareApplicationPublication(request, resolved)`          | existing fallback logic, now taking the request plus resolved target                                    |
| `submitPublication(request, resolved, prepared)`            | builds body (same spread order and conditional keys), calls the submit helper, cleanup in `finally`     |
| `throwPublishRejection(request, resolved, result)`          | `createTargetExistsConflict()` or `mapDialHttpStatus` (returns `never`)                                 |
| `invalidatePublishCaches(request.entityType, request.entityId, request.bucket, prepared)` | same three `cacheManager.del` groups, same order                                     |
| `toPublishResult(request, publicationVersion, publication)` | the `PublishResultDto` literal                                                                          |

`unpublish` gets `resolveUnpublishTarget(request)`, which returns `{ sourceUrl, publicTargetFolder, targetUrl, publishedTargetUrl, title, publicationVersion }`, and reuses `buildPublishedFileDeleteResources` and the submit helper.

`ResolvedPublication` is a module-private interface in `publish.service.ts`.

Alternative: new injectable collaborators, as the scheduled-tasks split did. Rejected for now. Every stage needs the same `dialClient`, `cacheManager` and `logger`, and new providers would change the `createService` factories in four spec files while the publish flow is under active development.

### D4. One submit helper; each flow keeps its own text

`private async createPublicationOrThrow(accessToken, body, failure: { log: string; message: string })` wraps the `createPublication` call and its `catch`. It logs `failure.log` at `error` with the stack and throws `BadGatewayException(failure.message)`. It returns the raw result. Handling a non-ok result stays in each flow, because publish classifies target-taken and unpublish does not.

The title expression `` `${entityName} ${publicationVersion}`.trim() `` and the version fallback `version || resourceVersion` become one module helper, `toPublicationTitle(sourceUrl, version)`, which returns `{ title, publicationVersion }` and is used by both resolve stages.

### D5. `ApplicationPublicationScope` is the shared input; `plan` stays the single resolver

`prepare(scope)`, `plan(scope, isStrict = false)` and `stage(scope, plan, iconUrl?)` replace the positional forms. `stage` ignores `folderPath` and `targetResourceName`. Passing one scope is still simpler than two overlapping argument lists, and it removes the `bucket` versus `userBucket` and `targetResourceName` versus `leaf` renaming.

- `PublishService` builds the scope once, in `prepareApplicationPublication`, from the request and `resolved.targetResourceName`.
- `OrgUnitCopyService.copyApplication` builds it once from `CopyApplicationParams`, with `entityId` set to the full id from `toDialResourceUrl` and `targetResourceName` set to `targetName`.

The seven index-based assertions in `org-unit-copy.service.spec.ts` become field reads: `plan.mock.calls[0][0].entityId` and `plan.mock.calls[0][1]` for `isStrict`.

Alternative: move the `resolvePublishTarget` and icon read into a shared `resolveApplicationTarget` helper used by both services. Rejected. `copyIntoOrgUnit` resolves the target name only when a version is given (otherwise it uses `getResourceLeaf`), and it reads the icon after the folder-reference refusal. Merging the two would reorder Core calls.

### D6. `copyApplication` stages

The stages are:

1. `planCopy(scope)`: `plan` with `isStrict`, then `refusesFolderReference`.
2. `readIcon`.
3. The early single transfer when there are no dependencies and no icon.
4. `resolveCopyWriteAccess`: `resourceExists`, then `findMissingWriteNamespaces`, which returns `mayWriteFiles`.
5. `copyIcon` (existing).
6. `stage`.
7. `copyPlannedDependencies(plan, transfer, headers)`, which returns `CopiedDependency[]` and keeps the conflict-then-exists reuse.
8. `transferToTarget`, with the existing `catch` (invalidate copied dependencies) and `finally` (`deleteCopy`).

The `try`/`catch`/`finally` stays in `copyApplication`, so rollback and invalidation keep their scope.

### D7. `publish.service.spec.ts` is not split in this change

B16 (`split-backend-mega-specs`) owns splitting the spec and has already chosen `conversation-streaming.service.spec.ts` as its first target. Splitting `publish.service.spec.ts` here would mix a structural test move into a refactor whose safety comes from tests that stay unchanged. This change only edits call shapes and adds `buildPublishRequest` (in `publish.service.spec.ts`) and `buildUnpublishRequest` (in `unpublish.service.spec.ts`). The existing top-level `describe` blocks (`publish`, `checkPublishTarget`, `getPublishHistory`, `getBucketPublications`, and "publishing an application with its dependencies") already line up with the new stages, which leaves B16 a clean seam. No new test file is needed: every stage is private and is already covered through `publish` or `unpublish`.

### D8. File size: honest expectation and follow-up

The stages remove the duplication between `publish` and `unpublish` (title, submit, invalidation) but add method signatures and JSDoc. Expected size of `publish.service.ts` is about 900 to 940 lines. The goal of this change is method size and call shape, not file size.

The larger file cut is the read side: `getPublishHistory`, `getBucketPublications`, `listSourcePublications`, `listResolvedPublications`, `listPublications`, `fetchPublication`, `findPublishedTargetUrl` and `canUnpublish`'s list lookup, about 300 lines in total. It could become a `PublicationsReaderService` provider. That would change `PublishModule` and `VersionStatusesService`, so it is recorded as a follow-up task, not done here.

## Risks / Trade-offs

- **[Risk] Merge conflicts with in-flight publish features.** → Slice 1 lands alone and touches only signatures. Each later slice is one commit that can be rebased on its own. Check `openspec list` for active publish changes before starting each slice.
- **[Risk] A positional spec call is silently reinterpreted.** Vitest does not type-check, so a `publish(token, bucket, …)` left in a spec would run and fail confusingly, or pass against a mock. → TypeScript rejects extra positional arguments to a one-parameter method. Run `npm exec nx typecheck chat-api` after each slice.
- **[Risk] Reordered spreads change the Core body.** Body key order is not semantic for JSON, but the `toHaveBeenCalledWith` body assertions pin the content. → Move the body literal verbatim into `submitPublication`, and do not edit the body assertions.
- **[Risk] Dropping the `userSub = bucket` default changes cache scoping for a caller that omitted it.** → The only production caller passes `sub`. Specs set it explicitly through `buildPublishRequest`.
- **[Risk] Log context or text drift.** → The stages stay in the same classes, so `Logger` contexts are unchanged. Log strings move verbatim, and the spec's `logger.warn` and `logger.error` assertions pin them.
- **[Trade-off] The file barely shrinks (D8).** It is accepted for now and the read-side extraction is a follow-up.

## Migration Plan

There is no deploy step or data migration. Each slice is its own commit on one branch, and the slices are verified independently (see tasks.md). Rollback is reverting the slice's commit. Slice 1 can ship and stay alone if later slices are deferred.

## Open Questions

- Should the follow-up read-side extraction (D8) be scheduled as part of B18 or as its own item? The recommendation is its own item after B16 splits the spec.
- Should `ApplicationPublicationScope` also replace the positional arguments of `hasFolderInCopiedApplications(userSub, accessToken, plan)` and `deleteCopy(userSub, accessToken, copy)`? They take only the caller fields, so the default answer is no, to keep the slice small.
