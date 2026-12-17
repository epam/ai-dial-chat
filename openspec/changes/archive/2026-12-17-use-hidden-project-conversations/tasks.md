## 1. Hidden-folder backend slice

Strategy: risk-first vertical slices. Complete and verify backend storage/identity, then frontend/library navigation, then generated contracts and documentation. No migration or old-folder fallback. Follow existing path-scoped instructions; use resolved Nx targets for tests/lint. Exact-file commands below use the repository's Nx-backed test wrapper.

- [x] 1.1 Change `PROJECT_CONVERSATIONS_FOLDER` in `apps/chat-api/src/projects/utils/project-conversation-id.util.ts` and update its comments, preserving safe-segment validation and flat-folder parsing; verify hidden locators round-trip and former locators are rejected.

  Verification: `npm run test:file -- apps/chat-api/src/projects/tests/project-conversation-id.util.spec.ts`.

- [x] 1.2 Update backend project-chat fixtures and assertions in `apps/chat-api/src/projects/tests/project-conversations-list.service.spec.ts` and `apps/chat-api/src/conversations/persistence/tests/project-conversation.store.spec.ts`; add explicit hidden-folder listing, read/write/delete paths and no old-folder lookup assertions. Keep top-level conversation APIs unchanged.

  Verification: run `npm run test:file -- apps/chat-api/src/projects/tests/project-conversations-list.service.spec.ts` and `npm run test:file -- apps/chat-api/src/conversations/persistence/tests/project-conversation.store.spec.ts`.

- [x] 1.3 Align hidden-folder archive classification and save preservation in `apps/chat-api/src/projects/snapshot/projects-snapshot.service.ts` and `apps/chat-api/src/projects/update/projects-update.service.ts`; add mixed-folder, nested-folder, content-version and byte-preservation cases to their existing specs. Preserve former-folder files as generic other content, without migrating or deleting them.

  Verification: run `npm run test:file -- apps/chat-api/src/projects/tests/projects-snapshot.service.spec.ts` and `npm run test:file -- apps/chat-api/src/projects/tests/projects-update.service.spec.ts`.

- [x] 1.4 Update integration fixtures for create/get/save/rename/delete, generation/stop/attach and viewed-state handling in `apps/chat-api/src/projects/tests/project-conversations.controller.spec.ts`, `apps/chat-api/src/projects/tests/project-conversations.integration.spec.ts` and `apps/chat-api/src/conversations/tests/project-completions.integration.spec.ts`; prove hidden paths work through unchanged BFF routes and former completion paths fail validation.

  Verification: run `npm run test:file -- apps/chat-api/src/projects/tests/project-conversations.controller.spec.ts`, `npm run test:file -- apps/chat-api/src/projects/tests/project-conversations.integration.spec.ts` and `npm run test:file -- apps/chat-api/src/conversations/tests/project-completions.integration.spec.ts`.

- [x] 1.5 Update remaining backend project-locator fixtures in persistence, regular-route validation and read-state tests without touching regular resource paths; verify the completed backend slice once.

  Verification: run `npm run test:file -- apps/chat-api/src/conversations/persistence/tests/conversation-persistence.service.spec.ts`, `npm run test:file -- apps/chat-api/src/conversations/tests/not-project-conversation-locator.validator.spec.ts`, `npm run test:file -- apps/chat-api/src/scheduled-task-unread/tests/conversation-read-state.service.spec.ts`, then `npm run verify:changed`. Check hidden-folder viewed keys, preserved unrelated state and no former-key aliasing.

## 2. Frontend and reusable-adapter slice

Depends on slice 1. No component layout, strings, loading surface or dependency changes are required. Preserve existing skeleton and accessibility behavior.

- [x] 2.1 Use the shared `PROJECT_CONVERSATIONS_SEGMENT` from `libs/chat-hooks/src/project/project-conversation.ts` in `libs/chat-hooks/src/project/projects-api-client.ts` and app route helpers through the utils entry point; update locator documentation, `libs/chat-hooks/src/project/use-project-conversations.ts` comments and project adapter/data-source fixtures. Verify hidden IDs split correctly, former IDs are rejected, and configured requests still use existing generated operations. Preserve the non-null `ConversationListSync`, viewed-writer enqueue/drop callbacks, `shouldMarkOpenChatViewed: true` and the five-second synthetic polling stream.

  Verification: run `npm run test:file -- libs/chat-hooks/src/project/tests/projects-api-client.spec.ts` and `npm run test:file -- libs/chat-hooks/src/project/tests/project-conversation-data-source.spec.ts`; assert polling/abort, hidden-ID viewed enqueue, ignored viewed-write failure and queued-mark drop behavior. Check the library diff introduces no host-owned routes, client setup, auth/env/i18n or storage integration; retain only the existing narrow generated-operation exception and extensionless imports.

- [x] 2.2 Change project-chat parsing/building in `apps/chat/src/constants/routes.ts` and the route comment in `apps/chat/src/types/routes.ts`. Add positive hidden-route, rejected former-route, spaces/encoding and earlier-folder-name cases in `apps/chat/src/constants/tests/routes.spec.ts`; leave BFF and top-level conversation routes intact.

  Verification: `npm run test:file -- apps/chat/src/constants/tests/routes.spec.ts`.

- [x] 2.3 Update hidden-folder conversation fixtures in `apps/chat/src/pages/ProjectChatPage/tests/ProjectChatPage.spec.tsx` and existing project-view/pinned-project/create-chat tests. Verify opening, reloading, first-message navigation and viewed marks still work without changing page rendering or loading behavior.

  Verification: run `npm run test:file -- apps/chat/src/pages/ProjectChatPage/tests/ProjectChatPage.spec.tsx`, `npm run test:file -- libs/chat-hooks/src/project/tests/create-project-chat.spec.ts` and `npm run test:file -- libs/chat-hooks/src/project/tests/use-pinned-project-chats.spec.ts`; run other changed exact-file specs discovered in this slice.

- [x] 2.4 Verify the complete frontend/library slice once, including regular conversations remaining unaffected.

  Verification: `npm run verify:changed`; inspect the diff for accidental changes to BFF route literals, arbitrary project paths or top-level conversation resources.

## 3. Generated contract, documentation and final integration

Depends on slices 1 and 2.

Verification notes: OpenAPI generation passed with its placeholder environment supplied before module import (the default generator currently sets those values after importing `AppModule`). No `.env` or generator code was changed. OpenAPI contract fingerprinting confirmed all 167 paths and DTO structures are unchanged. All six changed main specs and this change pass strict validation. The global `openspec validate --specs` scan reports one existing `user-menu` requirement without a scenario; that unrelated spec is unchanged. Documentation and spec-reference validation pass.

- [x] 3.1 Update folder descriptions and ID examples in `apps/chat-api/src/projects/conversations/project-conversations.controller.ts`, `apps/chat-api/src/projects/conversations/dto/project-conversation-list-response.dto.ts` and relevant project/persistence JSDoc; retain methods, DTO fields, status codes and endpoint names.

  Verification: `npm run test:file -- apps/chat-api/src/projects/tests/project-conversations.controller.spec.ts`; inspect generated descriptions after task 3.2.

- [x] 3.2 Run `npm run openapi` and `npm run openapi:check`; verify hidden-folder descriptions/examples appear with unchanged route paths, operation IDs and strong DTO types in `libs/chat-api-client/openapi.json` and generated sources. Do not hand-edit generated files.

  Verification: both commands succeed and the generated diff contains no route or DTO-shape changes.

- [x] 3.3 Build and lint `chat-api-client` through the package-manager-prefixed resolved Nx targets; verify the regenerated contract compiles.

  Verification: consult `nx-workspace` for resolved project targets and `nx-run-tasks` for execution; the client's build and lint targets succeed.

- [x] 3.4 Verify the configured API singleton in `apps/chat/src/server-api/api-client.ts` and wrappers in `apps/chat/src/server-api/project-conversations.api.ts` remain correct with unchanged operation names; do not introduce raw request helpers or unnecessary wiring changes.

  Verification: `npm run test:file -- libs/chat-hooks/src/project/tests/projects-api-client.spec.ts` and application type checking in task 3.6.

- [x] 3.5 Update `docs/architecture.md`, `docs/projects-reuse.md`, relevant project sections of `apps/chat-api/README.md`, `apps/chat/README.md`, `libs/chat-hooks/README.md` and `libs/conversation-panel/README.md`. Synchronize all seven delta capabilities: `project-conversations-api`, `project-detail-api`, `project-conversation-read-state`, `navigation-routing`, `project-conversations-ui`, `reusable-project-controllers` and `project-view-ui`. Update existing main-spec Purpose text that still names the former project-chat locator, and verify persistence, unread-list, viewed-state and rename/re-key examples use hidden-folder IDs. Preserve business endpoints, top-level resources, intentional invalid/legacy examples and historical archived changes.

  Verification: `npm run validate:docs`, `npm run validate:specs` and `openspec validate use-hidden-project-conversations --strict` succeed; review remaining old-folder mentions for intentional compatibility exclusions or unrelated paths.

- [x] 3.6 Complete final integration verification and the five-axis quality review with `code-review-and-quality`, focused on storage/identity, boundary isolation, unchanged rendering and documentation accuracy.

  Verification: run `npm run verify:full` exactly once after all slices; record any failures or environmental limitations, and ensure there is no unrequested migration, cleanup, fallback or unrelated change.

Result: the single full-workspace run passed type checking, lint and formatting. Its test phase passed 89 of 90 Nx targets; the only failure was a timeout in the unchanged `libs/chat-hooks/src/org-units/useOrgUnits/tests/useOrgUnits.spec.ts` test "follows the units a refresh brings". That complete file passed an isolated Nx rerun without code changes. Both changed-slice gates and the focused project/backend/frontend tests passed. Subsequent PR review identified the documentation and test gaps corrected below; the global OpenSpec scan's existing `user-menu` missing-scenario error is recorded above.

## 4. PR review corrections

- [x] 4.1 Correct the validator's stripped hidden-folder fixture, share the frontend folder constant through the utils and matching legacy root exports, and add a regression test connecting the library splitter and app route helpers.

  Verification: focused Nx test targets for `not-project-conversation-locator.validator.spec.ts`, `routes.spec.ts` and `projects-api-client.spec.ts`, plus lint and type checking of the touched projects.

  Result: all three exact-file Nx targets passed. The single `NX_DAEMON=false NX_LOAD_DOT_ENV_FILES=false VITEST_MAX_WORKERS=2 npm run verify:full` run passed full-workspace type checking, lint and formatting. Its test phase passed 89 of 90 Nx targets. `chat-hooks:test` reported one root/scoped-export parity failure and a worker-startup timeout in the unchanged catalog mapper test. The root barrel was corrected to export the same constant as `/utils`; the exact-file Nx targets for `libs/chat-hooks/src/entry-points/tests/entry-points.spec.ts` and `libs/chat-hooks/src/catalog/tests/map-prompt-to-catalog-item.spec.ts` then both passed. A follow-up Nx typecheck/lint run for `@epam/chat` and `@epam/ai-dial-chat-hooks` passed all 36 tasks. The complete full-workspace test gate was not rerun after those focused corrections; do not describe the original gate as fully green.

- [x] 4.2 Restore the complete routes table, update the pinned-project example and publish-panel requirement/delta, and disclose the intentional compatibility break for released 1.3.x and 1.4.x project chats.

  Verification: `npm run validate:docs`, `npm run validate:specs`, strict validation of the seven delta capabilities and formatting of touched files.

  Result: documentation validation passed; spec-reference validation passed with zero errors and 205 advisory warnings. All seven affected main capabilities passed strict OpenSpec validation, and strict validation of the archived delta files passed with no issues, including scenario-loss checks against the current main specs. The `project-view-ui` delta records the changed publish-panel requirement, and the app and reusable-project documentation describe the released-data break without claiming the feature was unreleased. A separate proposal-level validation still fails the pre-existing "Consider splitting changes with more than 10 deltas" size limit: the original six delta files already contained 20 requirements. Splitting the coordinated storage switch is outside these review corrections; this failure is not a delta-content or scenario-conformance failure.

- [x] 4.3 Verify hidden folders against the configured Core: create a uniquely named temporary project and chat, list it, save the project and reload the chat. Record the Core version and observed result; delete only the temporary test project after verification.

  Verification: an authenticated live Core smoke check. Mocked SDK tests and CI do not establish a deployed Core's dot-folder listing/archive behavior.

  Result: an authenticated SDK smoke check passed on the configured Core `0.52.0-SNAPSHOT` on 2026-12-17 at 15:06 UTC. It created a UUID-named temporary project and `.conversations` chat, listed the hidden folder, verified the ZIP included the chat, conditionally saved the complete project with its archive ETag, and reloaded both the chat and archive. The edited manifest was saved, and the chat bytes and stored ID were unchanged. Cleanup verified the temporary project's ownership marker, deleted only that project using its current ETag, and confirmed a subsequent archive read returned 404. This proves the configured Core's storage behavior, not a browser or generation end-to-end test or every Core deployment.

Review of these corrections: the shared folder constant is dependency-free, so the utils entry does not pull in project request code or host integration. Route/splitter parity has a cross-layer regression test; the stripped locator fixture now tests the actual completion-body shape. No rendering, permissions, REST/DTO shape, library manifest, loading, RTL or responsive behavior changes. The theming and i18n branch scanners returned no findings; the affected Nx build passed. The seven affected capabilities and the relevant requirements of the ten highest-ranked correction-impact candidates were checked without a new conformance violation; the remaining advisory candidates were not exhaustively reviewed. The proposal-size limit above remains a separate pre-existing validation failure. No review replies were posted and no threads were resolved.
