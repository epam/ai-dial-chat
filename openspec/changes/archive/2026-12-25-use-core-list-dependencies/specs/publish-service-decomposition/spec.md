## MODIFIED Requirements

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

### Requirement: Application publication scope is shared by publish and org-unit copy

`ApplicationPublishPreparationService.prepare`, `plan` and `stage` (`apps/chat-api/src/publish/application-publish-preparation.service.ts`) SHALL each take one `ApplicationPublicationScope` object as their first argument instead of the positional caller and target fields. Its fields SHALL be `userSub`, `accessToken`, `bucket`, `entityId`, `folderPath` and `targetResourceName`. `plan` SHALL take only the scope and SHALL always read the dependencies strictly, for both callers: a failed listing is thrown, never read as "no dependencies". `stage` SHALL keep `plan` and the optional `iconUrl` as separate arguments. The interface SHALL live in `apps/chat-api/src/publish/publish-request.ts`. `PublishService` SHALL build the scope from its `PublishRequest` and the resolved target. `OrgUnitCopyService.copyApplication` (`apps/chat-api/src/publish/org-unit-copy.service.ts`) SHALL build it from its own source, folder and target name. Dependency resolution SHALL stay in `plan`, which both callers already use. Neither caller SHALL resolve dependencies itself.

`OrgUnitCopyService.copyApplication` SHALL run as named stages: the plan with the folder-reference refusal, the icon, the existence and namespace checks, the staging copy, the dependency copies, and the transfer to the target. The order of Core calls and the rollback and invalidation behaviour SHALL stay as they are. `copyApplication` SHALL be at most 60 lines.

#### Scenario: Publish and copy build the same scope

- **WHEN** the same own application is published to `Team` and copied into the org unit `Team` with the same version
- **THEN** `ApplicationPublishPreparationService.plan` receives scopes whose `entityId`, `folderPath` and `targetResourceName` are equal, and both reads are strict

#### Scenario: Org-unit copy call order is unchanged

- **WHEN** an application with one missing toolset dependency and an own icon is copied into an org unit
- **THEN** the steps happen in the same order as before the split: the dependency read, the icon read, the target existence check, the namespace write check, the icon copy, the staging write, the dependency copy, the transfer to the target and the staging delete
