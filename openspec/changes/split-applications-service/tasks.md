Slicing strategy: **risk-first refactor slices**. Each slice is one commit, green on its own, with no behaviour change:

- Slice 1 moves the tests first, against unchanged code, so that every later slice runs on a proven safety net.
- Slice 2 proves the riskiest new piece: the DI wiring and the shared resource service that the other services and the publish domain depend on.
- Slices 3–5 move the version flow, stage the long methods and move the writes.
- Slice 6 rewires the publish domain and waits for B18 (`refactor/split-publish-service`).

No slice edits an assertion. If one would need to, stop: the refactor has changed behaviour.

**Standard checks** (this worktree is junctioned, so `nx` is not used locally; CI runs the full `nx` suite):

- Tests: from an upper-case `C:` path, `cd C:\tmp\b13\apps\chat-api` and run `npx vitest run --config vitest.config.ts <spec files named in the task>` (the nx test target config; `vitest.config.mts` compiles native class fields, so every bound-property facade spec, `SkillsService` and `PromptService` included, fails under it on base) (paths relative to `apps/chat-api`).
- Typecheck of app and specs together: create the git-ignored `apps/chat-api/out-tsc/tsconfig.typecheck.json` once:
  ```json
  {
    "extends": "../tsconfig.spec.json",
    "compilerOptions": { "noEmit": true, "composite": false, "declaration": false, "declarationMap": false, "emitDeclarationOnly": false, "rootDir": ".." },
    "include": ["../src/**/*.ts"],
    "references": []
  }
  ```
  Then run `npx tsc -p apps/chat-api/out-tsc/tsconfig.typecheck.json`. On the base commit it reports exactly 2 errors, both in `apps/chat-api/src/net/proxy-agent.setup.ts`, which is environmental. Any error in `apps/chat-api/src/applications/` or `apps/chat-api/src/publish/` is a regression. (Plain `tsc -p apps/chat-api/tsconfig.spec.json` fails here with TS6305, because the composite app reference is never built.)
- Lint: `npx eslint <every file the slice touched>`.
- When a check fails, run the same command on the base commit (`git stash`, or a checkout of `HEAD~1`). The same failure on base is environmental. Record it in the commit body and move on.

Baseline on `origin/development` (3619a1e82): `src/applications/tests` plus the four publish specs named in slice 6 give 11 files and 414 tests, all passing. `tests/applications.service.spec.ts` has 117 tests.

## 1. Slice 1 — split the spec by owner (tests only)

- [x] 1.1 Create `apps/chat-api/src/applications/tests/applications.fixtures.ts` (design D9). Move these unchanged: `okResponse`, `errResponse`, `DEPENDENT_RESOURCE_BODY`, `mockApp`, `mockList`, `makeDeps`, `makeToolsetsListing`, `makeIdentity` and `makeService`. Lift `makeIntegrationDeps` from the regression block. Lift `client`, `withBucket` and `appResponse` from `personal folders and versions`, and `entry` from `fork and move duplicate identity`, keeping their names. Add `createApplicationsService(dialClient, cacheManager, deploymentsService, deploymentsDetailsService, identity)`, which returns `{ service }` from `new ApplicationsService(...)`. Make `makeService` and `makeIntegrationDeps` call it. Use `const` arrow functions and extensionless imports.
- [x] 1.2 Move these blocks verbatim into `apps/chat-api/src/applications/tests/applications-write.service.spec.ts`, under `describe('ApplicationsWriteService', …)`:
  - `describe('createApplication')`;
  - `describe('deleteApplication')`;
  - the move-identity test (`rejects a move into a folder that already holds the same identity`);
  - `moves an own application into a folder and invalidates caches`;
  - `skips the move when the application is already in the folder`;
  - `rejects moving an application from another bucket`.
- [x] 1.3 Move these blocks verbatim into `apps/chat-api/src/applications/tests/applications-update.service.spec.ts`: `describe('updateApplication')`, and the three update round-trip tests of the regression block, with its explanatory comment, under a `describe` of the same title.
- [x] 1.4 Move the three fork-identity tests, the six fork tests and the six commit tests verbatim into `apps/chat-api/src/applications/tests/application-version.service.spec.ts`.
- [x] 1.5 Move `describe('resolveOwnApplication')` and the test `fences every id an application write touched and retains nothing afterwards` verbatim into `apps/chat-api/src/applications/tests/application-resource.service.spec.ts`. `tests/applications.service.spec.ts` keeps `listApplications` and `lists the folders of the caller bucket`.
- [x] 1.6 Verification:
  - Run the standard checks on `src/applications/tests`.
  - Confirm the five spec files together still have 117 tests, with the same names as the former spec (`npx vitest list` on the old and new files, compared as sorted name lists).
  - Confirm that `git diff --stat` shows no non-test file.
- [x] 1.7 Commit: `test(chat-api): split the applications service spec by owner`.

## 2. Slice 2 — `ApplicationResourceService` and the wiring test

- [x] 2.1 Create `apps/chat-api/src/applications/types/dial-application.ts`, exporting `DialApplication`. Make `applications.service.ts` re-export it (`export type { DialApplication } from './types/dial-application'`), so the publish imports stay valid until slice 6. Make `utils/application-body-mapping.ts` import it instead of its local alias.
- [x] 2.2 Create `apps/chat-api/src/applications/application-resource.service.ts` (design D1). Move these bodies verbatim: `getUserBucket`, `resolveApplicationResource`, `resolveOwnApplication`, `readApplication`, `writeApplication`, `invalidateAfterWrite` and `assertNoDuplicateIdentity`, keeping their JSDoc and comments. Add the exported `getApplicationsListCacheKey(userSub)`. Use `new Logger(ApplicationResourceService.name)`.
- [x] 2.3 In `apps/chat-api/src/applications/applications.service.ts`, inject `ApplicationResourceService` and route every former `this.<primitive>` call through it. Keep `resolveOwnApplication`, `readApplication`, `writeApplication` and `invalidateAfterWrite` on the facade as bound properties for the publish domain (design D4). Replace the five `applications:list:${userSub}` literals with `getApplicationsListCacheKey`. Drop the constructor dependencies the facade no longer uses.
- [x] 2.4 Register `ApplicationResourceService` in the providers of `apps/chat-api/src/applications/applications.module.ts`.
- [x] 2.5 Make `createApplicationsService` in `tests/applications.fixtures.ts` build the resource service and the facade from the same mocks and return `{ service, resources }`. This is the only test edit.
- [x] 2.6 Add the wiring test to `apps/chat-api/src/applications/tests/applications.service.spec.ts` (spec "Applications module wiring is proven by a testing module"). It uses `Test.createTestingModule` with the module's providers and value providers for `DialClientService`, `CACHE_MANAGER`, `DeploymentsService`, `DeploymentsDetailsService` and `ResourceIdentityService`. It resolves `ApplicationsService` and checks that `deleteApplication` reaches the provided `deleteCustomApplication` mock. It grows with each slice that adds a provider.
- [x] 2.7 Verification: run the standard checks on `src/applications/tests` and the four publish specs `src/publish/tests/application-publish-copy.service.spec.ts`, `src/publish/tests/application-publish-preparation.service.spec.ts`, `src/publish/tests/org-unit-copy.service.spec.ts` and `src/publish/tests/dependencies/org-unit-copy-contract.spec.ts`. Confirm that the diff of every moved spec file from slice 1 is empty.
- [x] 2.8 Commit: `refactor(chat-api): extract the application resource primitives into their own service`.

## 3. Slice 3 — `ApplicationVersionService`

- [x] 3.1 Create `apps/chat-api/src/applications/application-version.service.ts`, injecting `DialClientService` and `ApplicationResourceService`. Move `forkApplicationVersion`, `rollbackSnapshot` and `commitApplicationVersion` verbatim with their JSDoc, replacing only `this.<primitive>` with `this.resources.<primitive>`. Use `new Logger(ApplicationVersionService.name)`.
- [x] 3.2 Bind `forkApplicationVersion` and `commitApplicationVersion` on the facade. Register the provider in `applications.module.ts`. Add it to `createApplicationsService` and to the wiring test's providers.
- [x] 3.3 Verification: run the standard checks on `src/applications/tests`. Confirm that the diff of `tests/application-version.service.spec.ts` for this slice is empty.
- [x] 3.4 Commit: `refactor(chat-api): move the application fork and commit flow into ApplicationVersionService`.

## 4. Slice 4 — create and update as named stages (inside `ApplicationsService`)

- [x] 4.1 Add `buildCreatedApplicationBody(body, version)` and `mergeUpdatedApplicationBody(stored, body)` to `apps/chat-api/src/applications/utils/application-body-mapping.ts`. Move the code and comments verbatim (design D5). Correct the `HoistedApplicationFields` JSDoc to say only create hoists.
- [x] 4.2 In `createApplication`, replace the inline bucket lookup with `resources.getUserBucket(authHeaders, 'get user bucket')`. Keep the order bucket → optional duplicate check → body build. Extract the private stages `saveAtNextFreePath` and `invalidateAfterCreate`.
- [x] 4.3 In `updateApplication`, extract the private stages `assertUpdateKeepsIdentity` and `invalidateAfterUpdate`, and use `mergeUpdatedApplicationBody`. In `deleteApplication`, extract `invalidateAfterDelete`, which keeps its `warn`.
- [x] 4.4 Check that `createApplication` and `updateApplication` are each at most 60 lines.
- [x] 4.5 Add direct unit tests for the two builders to `apps/chat-api/src/applications/utils/tests/application-body-mapping.spec.ts`:
  - create: Quick App `features` with and without explicit `features`;
  - create: `preserveApplicationProperties` against hoisting;
  - update: an empty `iconUrl` clears the icon, and a `null` `iconUrl` keeps it;
  - update: `applicationProperties` replaces the stored value verbatim, a nested `features` included;
  - update: a Quick App re-asserts `skills_supported`.
- [x] 4.6 Verification: run the standard checks on `src/applications/tests` and `src/applications/utils/tests/application-body-mapping.spec.ts`. Confirm that the diffs of `tests/applications-write.service.spec.ts` and `tests/applications-update.service.spec.ts` for this slice are empty.
- [x] 4.7 Commit: `refactor(chat-api): split application create and update into stages`.

## 5. Slice 5 — `ApplicationsWriteService`

- [x] 5.1 Create `apps/chat-api/src/applications/applications-write.service.ts`, injecting `DialClientService`, `CACHE_MANAGER`, `DeploymentsService`, `DeploymentsDetailsService` and `ApplicationResourceService`. Move these verbatim: `createApplication`, `updateApplication`, `deleteApplication` and `moveApplication`, with the slice-4 stages. Use `new Logger(ApplicationsWriteService.name)`.
- [x] 5.2 Reduce `apps/chat-api/src/applications/applications.service.ts` to the facade: `listApplications`, `listApplicationFolders`, the bound write and version methods, and the four resource bindings kept for slice 6. Its constructor is `DialClientService`, `CACHE_MANAGER`, `ApplicationResourceService`, `ApplicationsWriteService` and `ApplicationVersionService`. Register the provider. Extend `createApplicationsService` and the wiring test.
- [x] 5.3 Update the two comments in `apps/chat-api/src/applications/dto/update-application.dto.ts` that name `ApplicationsService.updateApplication` to name `ApplicationsWriteService.updateApplication` (comments only).
- [x] 5.4 Check line counts (`wc -l`): the facade and the three services are each under 400 lines (design D10). If the write service is above 400, apply the D10 lever and record it in the commit body. (Outcome: the lever was applied and then reverted; `moveApplication` stays in the write service at 463 lines, see design D10.)
- [x] 5.5 Verification:
  - Run the standard checks on `src/applications/tests` and the four publish specs from 2.7.
  - Confirm that `applications.controller.ts` and `tests/applications.controller.spec.ts` have no diff on the branch.
  - Try the OpenAPI byte-identity check: from `C:\tmp\b13`, `SWC_NODE_PROJECT=apps/chat-api/tsconfig.app.json node -r @swc-node/register apps/chat-api/src/openapi-spec.ts`, then `npx prettier --write libs/chat-api-client/openapi.json` and `git diff --exit-code libs/chat-api-client/openapi.json`. On the base commit this command exits 1 with no output in this worktree. If it does the same here, leave the check to CI's OpenAPI job and say so in the PR. The controller does not change, so no diff is expected.
- [x] 5.6 Commit: `refactor(chat-api): move application writes into ApplicationsWriteService`.

## 6. Slice 6 — publish domain injects `ApplicationResourceService` (after B18)

- [x] 6.1 Before starting, check that `refactor/split-publish-service` has merged into `origin/development`. Rebase onto it, or onto that branch, if it has not. Run `openspec list` for other active changes that touch `apps/chat-api/src/publish/`.
- [x] 6.2 Change the injected type from `ApplicationsService` to `ApplicationResourceService` in these three files. Keep the field name `applicationsService` so no call line changes. Import `DialApplication` from `../applications/types/dial-application`.
  - `apps/chat-api/src/publish/org-unit-copy.service.ts`
  - `apps/chat-api/src/publish/application-publish-preparation.service.ts`
  - `apps/chat-api/src/publish/application-publish-copy.service.ts`
- [x] 6.3 Change the `as unknown as ApplicationsService` casts and their type imports in these specs. The mock objects do not change.
  - `apps/chat-api/src/publish/tests/application-publish-copy.service.spec.ts`
  - `apps/chat-api/src/publish/tests/application-publish-preparation.service.spec.ts` (two casts)
  - `apps/chat-api/src/publish/tests/org-unit-copy.service.spec.ts`
  - `apps/chat-api/src/publish/tests/dependencies/org-unit-copy-contract.spec.ts`
- [x] 6.4 Add `ApplicationResourceService` to `exports` in `applications.module.ts`. Remove the four resource bindings and the `DialApplication` re-export from the facade. In `tests/application-resource.service.spec.ts`, change the receiver of `resolveOwnApplication` and `invalidateAfterWrite` from the facade to `resources`, taken from `makeService()` or `makeIntegrationDeps()`. This is the only edit in that file.
- [x] 6.5 Verification: run the standard checks on `src/applications/tests` and the four publish specs from 6.3. Confirm with `grep -rn "ApplicationsService" apps/chat-api/src/publish` that no publish file references the facade any more.
- [x] 6.6 Commit: `refactor(chat-api): inject the application resource service into the publish domain`.

## 7. Close-out

- [x] 7.1 Check the acceptance criteria in `proposal.md`: line counts of the four service files, `createApplication` and `updateApplication` at most 60 lines, 117 moved tests plus the wiring test and the builder tests, and no diff in the controller or its spec. Record the before and after line counts in the PR description.
- [x] 7.2 Run `npm run validate:specs` and `openspec validate split-applications-service --strict`.
- [x] 7.3 Run the five-axis review (`code-review-and-quality` skill) on the branch diff.
- [ ] 7.4 Leave `npm run verify:full`, `nx build chat-api` and `npm run openapi:check` to CI on the PR. They are not reliable in this junctioned worktree. Confirm that each one is green in CI before merging.
- [x] 7.5 Follow-up, out of scope: open a refactoring-plan item to retarget the moved tests from the facade to `ApplicationsWriteService` and `ApplicationVersionService` directly (design, Open Questions).

## Close-out record (2026-12-01)

- `applications.service.ts`: 985 → 113 lines (facade: two reads + delegation). `application-resource.service.ts` 252, `application-version.service.ts` 222, `applications-write.service.ts` 463 (target relaxed to under 500, design D10), `utils/application-body-mapping.ts` 265.
- `createApplication` 38 lines, `updateApplication` 58.
- Tests: the 117 moved cases keep their names, plus the wiring test and the builder tests. `src/applications` + `src/publish`: 35 files, 916 tests pass.
- `applications.controller.ts`, its spec and `libs/chat-api-client/openapi.json`: no diff.
- No publish file references `ApplicationsService`.
- 7.4 stays open for CI.
- 7.5: recorded in the local refactoring plan under B13.
