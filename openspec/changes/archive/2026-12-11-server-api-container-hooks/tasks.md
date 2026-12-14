## 1. Baseline and lint ratchet

- [x] 1.1 Record the baseline on `development`. This covers the full `apps/chat` test names (3 shards, run from `C:`), typecheck errors, and lint for `apps/chat`. Save them in the session scratchpad.
- [x] 1.2 Add the `@typescript-eslint/no-restricted-imports` block for `apps/chat/src/{components,pages}/**` to `eslint.config.mjs` (design D4).
  - It uses `allowTypeImports: true` and ignores specs and `tests/`.
  - All 32 current offenders start in `ignores`, and `CatalogView.tsx` gets a comment pointing to #10270.
- [x] 1.3 Add the three cases to `tools/module-boundaries.spec.mjs`: a value import rejected under `pages/`, a type import accepted under `components/`, and a value import accepted under `hooks/`. Then run the spec.

## 2. Slice 1: binding hooks and small views

- [x] 2.1 Add `hooks/sharing/useShareLink.ts` (binds `shareApi`) and `hooks/sharing/useAcceptShareInvitation.ts` (binds `acceptInvitation`). Switch `SharePopoverContainer`, `ShareConversationPopoverContainer` and `SharedInvitation` to them.
- [x] 2.2 Add `hooks/conversation/useAttachmentUpload.ts` (binds `filesApi`) and switch `NewConversationComposer` to it.
- [x] 2.3 Add `hooks/usage/useUsageLimitBanner.ts`, `useDeploymentUsageLimits.ts` and `useUsageData.ts`, which bind `getDeploymentUsage` and `getUserUsage`. Switch `UsageLimitBanner`, `UsageLimitsControl` (dropping `USAGE_LIMITS_API`) and `UsageTab` to them.
- [x] 2.4 Add `hooks/externalServices/useApplicationCredentials.ts` and `useApplicationCredentialActions.ts`, which bind the two clients and `signOutExternalService`. Switch `ApplicationCredentials` to them.
- [x] 2.5 Add `hooks/skills/useSkillDetailsPanelData.ts`, which binds a module-scope (stable) skill details API, and switch `SkillDetailsPanelContainer` to it. Done as a binding of the lib hook rather than a separate `useSkillDetailsApi`, per design D1.
- [x] 2.6 Move `components/DialFileManagerShell/useDialFileManagerHostOptions.ts` to `hooks/files/` (it has no spec of its own), then update its importers.
- [x] 2.7 Add `hooks/auth/useLoginProviders.ts` for the `getProviders` effect, keeping the cancelled flag and error state. Switch `Login` to it.
- [x] 2.8 Add `hooks/toolsets/useSigninInterrupt.ts`, which binds `getToolset`/`getExternalService`, and switch `SigninInterruptDialog` to it. The dialog only passed the reads to the lib hook, so this is a binding, not a controller.
- [x] 2.9 Write hook specs: one pass-through spec per binding folder, and load, failure and unmount cases for `useLoginProviders`.
- [x] 2.10 Remove this slice's files from the lint `ignores`.
- [x] 2.11 Verify that the affected page specs are unchanged and green, then run tsc and lint. Commit the slice. (The move of `useDialFileManagerHostOptions` also updates its path in the main specs `chat-hooks-domain-utilities`, `file-manager-delete-ui` and `org-units-folder-visibility`.)

## 3. Slice 2: publish, scheduled tasks and OAuth callback

- [x] 3.1 Add `hooks/publish/usePublishProjectController.ts`. It takes history, dependencies, the target guard, rules and publish, and absorbs `CatalogPublishEntityType` (design D3). Switch `PublishProjectPanelContainer` to it. The folder-rules read is shared as `hooks/publish/publish-folder-rules.ts`.
- [x] 3.2 Add `hooks/publish/usePublishConversationController.ts` and switch `PublishConversationPanelContainer` to it.
- [x] 3.3 Add `hooks/resource-save/useResourceSavePublishing.ts` (the stable publish client and the application-values dependency listing) and switch `ResourceSavePanelContainer` to it. The merge with `development` adds `hooks/resource-save/useResourceSavePersonalFolders.ts` for the File Manager folder listing that #10281 put in the container.
- [x] 3.4 Add `hooks/scheduled-tasks/useScheduledTaskDetail.ts` (load), `useScheduledTaskDetailActions.ts` (pause/resume and delete requests bound to the schedule, design D1 refinement) and the `useStartScheduledTask.ts` binding. Switch `ScheduledTaskDetailPage` to them; the effect-order change is justified in design D6.
- [x] 3.5 Add `hooks/scheduled-tasks/useScheduledTaskSaveRequest.ts` for `createScheduledTask`/`updateScheduledTask` (`useScheduledTaskSubmit` is unchanged; it already takes `save`). Load the edited task through `useScheduledTaskDetail`, then switch `ScheduledTaskCreatePage` and `ScheduledTaskEditPage`.
- [x] 3.6 Add `hooks/toolsets/useOAuthCallbackCompletion.ts`, a binding that owns the code exchange over the three sign-in calls, and switch `ToolsetAuthCallback` to it.
- [x] 3.7 Write hook specs for every new controller: load success, load failure and each action.
- [x] 3.8 Remove this slice's files from `ignores`, then verify the page specs, tsc and lint. Commit the slice.

## 4. Slice 3: entity editors

- [x] 4.1 Add `hooks/prompts/usePromptEditorLoader.ts` (`getPrompt` with its state) and `usePromptEditorRequests.ts` (`updatePrompt`, the folder lister, the Save-panel adapters over the publish client) and switch `PromptEditor` to them.
- [x] 4.2 Add `hooks/skills/useSkillEditorClients.ts` (submit client, folder lister, publish client, downloads) and switch the `SkillEditor` page to it.
- [x] 4.3 Add `hooks/toolsets/useToolsetEditorRequests.ts` (get, create, update, login, logout, folders, MCP tool names, Save-panel adapters over the publish client) and switch `ToolsetApplicationEditor` to it.
- [x] 4.4 Add `hooks/application-editor/useApplicationFolderLister.ts` and switch `ApplicationFormEditor` to it.
- [x] 4.5 Move the three definitions' load, create and update functions to `hooks/application-editor/{custom,schema,quick}-app-persistence.ts`, and have the definitions import them.
- [x] 4.6 Move `pages/ApplicationEditor/setup/application-schema-request.ts` to `hooks/application-editor/` (it has no spec of its own), then update `SchemaAppSetup` and `schemaAppDefinition`.
- [x] 4.7 Write hook specs for the new controllers and persistence modules.
- [x] 4.8 Remove this slice's files from `ignores`, then verify the page specs, tsc and lint. Commit the slice.

## 5. Slice 4: conversation routes and the app preview

- [x] 5.1 Add `hooks/conversation/useConversationHandlers.ts`, which binds `filesApi`, `rateApi` and, when the caller passes none, `conversationsApi`. Switch `Conversation` and `AppPreviewChat` to it.
- [x] 5.2 Add `hooks/application-editor/useAppDeploymentDetails.ts` (the details load) and `useAppPreviewConversationRequests.ts` (create, save, delete), import `SendCompletionDtoModeEnum` from the generated client instead of `CompletionMode` (design D3), and switch `AppPreviewChat` to them.
- [x] 5.3 Add `hooks/conversation/useConversationRouteRequests.ts` for create, rename and save, and switch `ConversationRoute` to it.
- [x] 5.4 Add `hooks/application-editor/useAppEditorIframeRequests.ts` for deployment details, toolset get/logout and `listExternalServices`, and switch `AppEditorIframe` to it.
- [x] 5.5 Write hook specs for the new controllers.
- [x] 5.6 Remove this slice's files from `ignores`; only `CatalogView.tsx` may remain. Then verify the page specs, tsc and lint. Commit the slice.

## 6. Docs and final verification

- [x] 6.1 In `docs/architecture.md`, update the layout tree comments for `components/`, `pages/` and `hooks/` and add the rule to the module-boundary rules. Add the layering bullet to `.claude/rules/apps.md`.
- [x] 6.2 Run the full `apps/chat` suite and compare test names with the 1.1 baseline: the same names plus the new hook specs. Typecheck and lint must be clean, apart from the documented environmental errors. The `apps/chat` build is left to CI, because nx does not run in the junctioned worktree. Done before the rebase onto #10250/#10272: 5445 tests, every baseline name present plus 63 new ones, tsc clean. After the rebase, lint is clean and the publish and `ApplicationEditor` specs pass; the full typecheck is left to CI, because the worktree's `@epam/*` resolve through the main checkout, which is on an older commit.
- [x] 6.3 Run `npm run validate:docs`, `npm run validate:specs`, `npx openspec validate server-api-container-hooks --strict`, and prettier on the touched markdown.
- [x] 6.4 Run the five-axis review (`code-review-and-quality`) over the branch diff. Run on PR #10280 after archiving: no correctness findings; its follow-ups (the shared schema helpers moved from `pages/` to `utils/application-editor`, the duplicate `toLocaleFields` removed, the `fetch` guard wording aligned with this rule) landed in the same PR.
