Slicing strategy: **risk-first refactor slices**. Each slice is one commit that is green on its own, with no behaviour change. Slice 1 (the parameter object) lands and can ship alone, because it is the change most likely to conflict with in-flight publish work. Slices 2–5 build on it in dependency order. No slice edits a `createPublication` body, result or `cacheManager` assertion. If one would need to, stop: the refactor has changed behaviour.

Per-slice verification (named "standard checks" below). Run tests from `C:\` (upper-case drive letter) to avoid the double-Vitest issue:

- `npm run test:file -- <files named in the task>`
- `npm exec nx typecheck chat-api`
- `npm exec nx lint chat-api`
- `npm exec nx test chat-api`
- `npm run verify:changed` once at the end of the slice

## 1. Slice 1 — `PublishRequest` / `UnpublishRequest` parameter objects

- [x] 1.1 Before starting, run `openspec list`. Rebase on any active publish change that edits `apps/chat-api/src/publish/publish.service.ts` or `publish.controller.ts`.
- [x] 1.2 Create `apps/chat-api/src/publish/publish-request.ts` with the `PublishRequest` and `UnpublishRequest` interfaces from design D1. Add JSDoc on each field and use extensionless relative imports (`./dto/catalog-entity-params.dto`, `../auth/session/session.types`).
- [x] 1.3 Change `PublishService.publish` in `apps/chat-api/src/publish/publish.service.ts` to `publish(request: PublishRequest)`. Destructure at the top so the body below is unchanged. Remove the `userSub = bucket` default. Move the `@param` JSDoc onto the interface fields.
- [x] 1.4 Change `PublishService.unpublish` to `unpublish(request: UnpublishRequest)` in the same way. The body is unchanged.
- [x] 1.5 In `apps/chat-api/src/publish/publish.controller.ts`, make `publish` and `unpublish` build the request objects (`userSub: sub`, `author: resolveDisplayAuthor(author, claims)` and `author: getUserDisplayName(user.claims)`). Handler names, decorators and parameter decorators stay unchanged.
- [x] 1.6 Update the call shapes only:
  - Add a `buildPublishRequest(overrides)` helper to `apps/chat-api/src/publish/tests/publish.service.spec.ts` (with defaults `userSub: TEST_BUCKET`, the current token and author) and convert all 30 `service.publish(...)` calls.
  - Add `buildUnpublishRequest` to `apps/chat-api/src/publish/tests/unpublish.service.spec.ts` and convert its calls.
  - Convert the `toHaveBeenCalledWith` lists in `apps/chat-api/src/publish/tests/publish.controller.spec.ts` (8) and `apps/chat-api/src/publish/tests/unpublish.controller.spec.ts` (3) to single-object expectations.
- [x] 1.7 Verification: run the standard checks with `npm run test:file -- apps/chat-api/src/publish/tests/publish.service.spec.ts apps/chat-api/src/publish/tests/unpublish.service.spec.ts apps/chat-api/src/publish/tests/publish.controller.spec.ts apps/chat-api/src/publish/tests/unpublish.controller.spec.ts`. Then run `npm exec nx build chat-api` and `npm run openapi && npm run openapi:check`, and confirm that `libs/chat-api-client/openapi.json` has no diff.
- [x] 1.8 Commit: `refactor(chat-api): pass publish and unpublish a request object`.

## 2. Slice 2 — `publish()` as ordered stages

- [x] 2.1 In `apps/chat-api/src/publish/publish.service.ts`, add the module helper `toPublicationTitle(sourceUrl, version)`, which returns `{ title, publicationVersion }`, and the module-private `ResolvedPublication` interface (design D3/D4).
- [x] 2.2 Extract `resolvePublication(request)`: `getPublicTargetFolder`, `resolvePublishTarget`, `readPublishableApplicationIconUrl` and the title. The `sourceUrl` encoding comment moves with it.
- [x] 2.3 Change `prepareApplicationPublication` to take `(request, resolved)`. The fallback logic and log text stay unchanged.
- [x] 2.4 Extract the private `createPublicationOrThrow(accessToken, body, failure)` (design D4).
- [x] 2.5 Extract `submitPublication(request, resolved, prepared)`. Move the body literal verbatim (the conditional `publishCredentials` spread, the icon resource and the dependency resources, with no `rules`) and keep the `finally` cleanup.
- [x] 2.6 Extract `throwPublishRejection(request, resolved, result)` (return type `never`), wrapping `isTargetTakenRejection`, the warn log, `createTargetExistsConflict()` and `mapDialHttpStatus`. Do not add a pre-submit read (design D2).
- [x] 2.7 Extract `invalidatePublishCaches(entityType, entityId, bucket, prepared)` (same `cacheManager.del` order) and `toPublishResult(...)`. Make sure `publish` is at most 40 lines.
- [x] 2.8 Verification: run the standard checks with `npm run test:file -- apps/chat-api/src/publish/tests/publish.service.spec.ts`. Confirm that the spec file's diff for this slice is empty.
- [x] 2.9 Commit: `refactor(chat-api): split publish into resolve, submit and rejection stages`.

## 3. Slice 3 — `unpublish()` as ordered stages on the shared submit helper

- [x] 3.1 Extract `resolveUnpublishTarget(request)` in `apps/chat-api/src/publish/publish.service.ts`. It returns `sourceUrl`, `publicTargetFolder`, `publishedTargetUrl`, the derived-fallback `targetUrl`, the title and `publicationVersion`, and uses `toPublicationTitle`.
- [x] 3.2 Extract `assertCanUnpublish(request)` (the existing `canUnpublish` call, warn log and `ForbiddenException`).
- [x] 3.3 Route the unpublish `createPublication` call through `createPublicationOrThrow` with the existing log and message text. Keep plain `mapDialHttpStatus` for a non-ok result.
- [x] 3.4 Extract the unpublish cache invalidation (history key, then bucket-publications key) and the `UnpublishResultDto` builder. Make sure `unpublish` is at most 40 lines and no method in the file is longer than 60 lines.
- [x] 3.5 Verification: run the standard checks with `npm run test:file -- apps/chat-api/src/publish/tests/unpublish.service.spec.ts apps/chat-api/src/publish/tests/unpublish-access.service.spec.ts apps/chat-api/src/publish/tests/publish.service.spec.ts`. Confirm that the diff of every spec file is empty.
- [x] 3.6 Commit: `refactor(chat-api): split unpublish into stages sharing the publication submit`.

## 4. Slice 4 — shared `ApplicationPublicationScope`

- [x] 4.1 Add the `ApplicationPublicationScope` interface to `apps/chat-api/src/publish/publish-request.ts` (design D1/D5).
- [x] 4.2 In `apps/chat-api/src/publish/application-publish-preparation.service.ts`, change the signatures to `prepare(scope)`, `plan(scope, isStrict = false)` and `stage(scope, plan, iconUrl?)`. The bodies read from `scope`. `hasFolderInCopiedApplications`, `deleteCopy` and `cleanup` stay unchanged.
- [x] 4.3 In `PublishService.prepareApplicationPublication`, build the scope once from the request and `resolved.targetResourceName`.
- [x] 4.4 In `OrgUnitCopyService.copyApplication` (`apps/chat-api/src/publish/org-unit-copy.service.ts`), build the scope once from `CopyApplicationParams`, with `entityId` set to the full id and `targetResourceName` set to `targetName`. Pass it to `plan` and `stage`.
- [x] 4.5 Update the call shapes only:
  - the 20 positional calls in `apps/chat-api/src/publish/tests/application-publish-preparation.service.spec.ts`;
  - the 2 `toHaveBeenCalledWith` lists and 7 index reads in `apps/chat-api/src/publish/tests/org-unit-copy.service.spec.ts` (`mock.calls[0][0].entityId`, `mock.calls[0][1]` for `isStrict`, `mock.calls[0][2]` for `stage`'s `iconUrl`);
  - the `prepare` expectations in `apps/chat-api/src/publish/tests/publish.service.spec.ts`.
- [x] 4.6 Verification: run the standard checks with `npm run test:file -- apps/chat-api/src/publish/tests/application-publish-preparation.service.spec.ts apps/chat-api/src/publish/tests/org-unit-copy.service.spec.ts apps/chat-api/src/publish/tests/publish.service.spec.ts apps/chat-api/src/publish/tests/dependencies/org-unit-copy-contract.spec.ts apps/chat-api/src/publish/tests/dependencies/core-publication-contract.spec.ts`.
- [x] 4.7 Commit: `refactor(chat-api): share one application publication scope between publish and org-unit copy`.

## 5. Slice 5 — `copyApplication` as ordered stages

- [x] 5.1 In `apps/chat-api/src/publish/org-unit-copy.service.ts`, extract these stages from design D6, keeping the call order:
  - `planCopy(scope)` (the plan and `refusesFolderReference`);
  - `resolveCopyWriteAccess(...)` (`resourceExists`, then `findMissingWriteNamespaces`, returning `mayWriteFiles`);
  - `copyPlannedDependencies(plan, transfer, headers)` (keeping the conflict-then-exists reuse).
- [x] 5.2 Keep the `try`/`catch`/`finally` (invalidate copied dependencies, `deleteCopy`) in `copyApplication`. Make sure `copyApplication` is at most 60 lines.
- [x] 5.3 Verification: run the standard checks with `npm run test:file -- apps/chat-api/src/publish/tests/org-unit-copy.service.spec.ts apps/chat-api/src/publish/tests/org-unit-copy.controller.spec.ts apps/chat-api/src/publish/tests/dependencies/org-unit-copy-contract.spec.ts`. Confirm that the diff of every spec file is empty.
- [x] 5.4 Commit: `refactor(chat-api): split org-unit application copy into stages`.

## 6. Close-out

- [x] 6.1 Check the acceptance criteria in `proposal.md`: line counts of `publish`, `unpublish` and `copyApplication`, the longest method in `publish.service.ts`, and no positional `publish`/`unpublish`/`plan`/`prepare`/`stage` calls left. Record the before and after line counts in the PR description.
- [x] 6.2 Run `npm run openapi:check` (no diff) and `npm exec nx build chat-api`.
- [x] 6.3 Run `npm run validate:specs` and `openspec validate split-publish-service`.
- [x] 6.4 Run the five-axis review (`code-review-and-quality` skill) on the branch diff.
- [ ] 6.5 Run `npm run verify:full` once.
- [x] 6.6 Follow-up, out of scope: open a refactoring-plan item to extract the publication read side (`getPublishHistory`, `getBucketPublications`, the `list*Publications` helpers, `findPublishedTargetUrl`, `fetchPublication`) into its own provider (design D8). Note in B16 that `publish.service.spec.ts` now has stage-aligned seams.
