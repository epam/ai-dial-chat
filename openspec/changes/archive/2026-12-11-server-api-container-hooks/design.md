## Context

The audit was run on `development` at `2147ffdd4`. Non-test modules that import from `apps/chat/src/server-api`:

| Layer | Modules | Notes |
| --- | --- | --- |
| `components/` and `pages/` | 32 | `CatalogView.tsx` is handled by #10270; the other 31 are in scope |
| `context/` | 13 | Providers: the application edge, left as is |
| `hooks/` | 41 | Already the intended layer |

The app already has two patterns this change reuses:

- **App-edge wrapper of a lib hook.** It has the same name as the `@epam/ai-dial-chat-hooks` hook (imported under an alias) and binds the app's `server-api` function or client. Examples: `apps/chat/src/hooks/publish/usePublishFolders.ts` (binds `listPublicFiles`) and `apps/chat/src/hooks/toolsets/useToolsetLogin.ts`.
- **Container or controller hook.** It owns a load or mutation sequence for one screen. Examples: `apps/chat/src/hooks/scheduled-tasks/useScheduledTaskRuns.ts`, and, from #10270, `useCatalogEditController`.

Page specs mock the network edge with `vi.mock('…/server-api/<module>')`. A mock replaces the module for every importer, so moving a call from a view into a hook leaves those specs valid as characterization tests.

## Goals / Non-Goals

**Goals:**

- No runtime-value import of `server-api` in `apps/chat/src/components/**` or `apps/chat/src/pages/**`, enforced by lint.
- Every moved call keeps its order, arguments, error handling, loading flags and notifications.
- Each slice is one reviewable commit that leaves the app green.

**Non-Goals:**

- Contexts, `server-api` signatures, `chat-hooks` and any other lib.
- Splitting large views beyond the moved code.
- `CatalogView.tsx`.

## Decisions

### D1. Two hook shapes

1. **Binding hook.** Use it when the view only passes a `server-api` function or configured client into a `chat-hooks` hook. The app hook has the lib hook's name, takes the lib hook's parameters without the client and returns the lib result unchanged. JSDoc reads "App-edge wrapper around the lib's `<name>`: supplies …", following `usePublishFolders`.
2. **Controller hook.** Use it when the view itself awaits `server-api` calls in effects or handlers. Effect-driven loads become `use<Screen>Data` or `use<Screen>Loader`, and handler-driven mutations become `use<Screen>Actions`. When an existing app hook already owns the neighbouring logic, it is extended instead (for example `useScheduledTaskSubmit` gains the create and update bindings).
   - A controller hook returns the same state and handlers the view had (`isLoading`, `error`, the entity, `handleX`), so the JSX does not change.
   - Notifications and `t()` stay where they were. If a handler shows a translated notification, the view passes `onSuccess`/`onError` callbacks or labels, which keeps the hook free of view copy.
   - **Refinement found during apply:** when a handler is mostly UI around one request (an optimistic update, a stale guard, an announcement and a notification that share state with other handlers), the controller returns that request bound to the screen's ids instead, and the view keeps the orchestration. `useScheduledTaskDetailActions` returns `setTaskActive`/`deleteTask` for the detail page this way. A loader moves into the hook together with the state it writes; a page-owned side effect of a load is passed in as `onLoadStart`/`onLoaded`, which the hook reads when it fires.

### D2. Target map

Slice 1: binding hooks and small views.

| View | `server-api` use | Target |
| --- | --- | --- |
| `SharePopoverContainer`, `ShareConversationPopoverContainer` | `useShareLink(shareApi, …)` | `hooks/sharing/useShareLink.ts` (new folder) |
| `SharedInvitation` | `useAcceptShareInvitation({ acceptInvitation, … })` | `hooks/sharing/useAcceptShareInvitation.ts` |
| `NewConversationComposer` | `useAttachmentUpload({ filesApi, … })` | `hooks/conversation/useAttachmentUpload.ts` |
| `UsageLimitBanner` | `useUsageLimitBanner({ getDeploymentUsage, getAccountUsage, … })` | `hooks/usage/useUsageLimitBanner.ts` (new folder) |
| `UsageLimitsControl` | `useDeploymentUsageLimits(deploymentId, USAGE_LIMITS_API)` | `hooks/usage/useDeploymentUsageLimits.ts` |
| `UsageTab` | `useUsageData(getUserUsage, …)` | `hooks/usage/useUsageData.ts` |
| `ApplicationCredentials` | `useApplicationCredentials({ externalServicesClient, offlineCredentialsClient })` and `useApplicationCredentialActions({ signOutExternalService })` | `hooks/externalServices/useApplicationCredentials.ts` and `useApplicationCredentialActions.ts` |
| `SkillDetailsPanelContainer` | `useSkillDetailsPanelData({ api: { downloadSkillFile, listSkillFiles, getSkillMetadata }, … })` | `hooks/skills/useSkillDetailsPanelData.ts` (module-scope, stable `api`) |
| `useDialFileManagerHostOptions.ts` (a hook under `components/`) | `dialFilesApiAdapter` | Moved to `hooks/files/useDialFileManagerHostOptions.ts` |
| `Login` | `getProviders()` in an effect | `hooks/auth/useLoginProviders.ts` |
| `SigninInterruptDialog` | `useSigninInterrupt({ getToolset, getExternalService, … })` | `hooks/toolsets/useSigninInterrupt.ts` (a binding: the reads were only passed to the lib hook) |

Slice 2: publish, scheduled tasks, OAuth callback.

| View | `server-api` use | Target |
| --- | --- | --- |
| `PublishProjectPanelContainer` | history, dependencies, rules, `publishCatalogEntity`, `publishApiClient` | `hooks/publish/usePublishProjectController.ts` |
| `PublishConversationPanelContainer` | dependencies, rules, `publishConversation` | `hooks/publish/usePublishConversationController.ts` |
| `ResourceSavePanelContainer` | rules, `publishCatalogEntity`, `publishApiClient`, application-values dependencies, `listFileFolders` (added by #10281 while this change was open) | `hooks/resource-save/useResourceSavePublishing.ts` (stable publish client and `loadDependencies`); `hooks/resource-save/useResourceSavePersonalFolders.ts` (the File Manager folders merged into Personal) |
| `ScheduledTaskDetailPage` | get, get-run, pause, resume, start, delete | `hooks/scheduled-tasks/useScheduledTaskDetail.ts` (load), `useScheduledTaskDetailActions.ts` (bound requests) and `useStartScheduledTask.ts` (binding) |
| `ScheduledTaskEditPage`, `ScheduledTaskCreatePage` | get, update, create | `hooks/scheduled-tasks/useScheduledTaskSaveRequest.ts` (`useCreateScheduledTaskRequest`, `useUpdateScheduledTaskRequest`) passed to the unchanged `useScheduledTaskSubmit`; the edit page loads through `useScheduledTaskDetail` with its form hydration in `onLoaded` |
| `ToolsetAuthCallback` | `signInExternalService`, `signInOfflineCredentials`, `loginToolset` via `createOAuthCallbackExchange` | `hooks/toolsets/useOAuthCallbackCompletion.ts` (binding that owns the exchange) |

Slice 3: entity editors.

| View | `server-api` use | Target |
| --- | --- | --- |
| `PromptEditor` | `getPrompt`, `updatePrompt`, `promptsApi`, `publishApiClient` | `hooks/prompts/usePromptEditorLoader.ts` (load with its state, called where the load effect was, so effect order is unchanged) and `usePromptEditorRequests.ts` (stable folder lister, Save-panel adapter builders, in-place update) |
| `SkillEditor` page | submit client, `skillsApi` folder lister, `publishApiClient`, downloads | `hooks/skills/useSkillEditorClients.ts` (load, submit and publish clients and the folder lister) |
| `ToolsetApplicationEditor` | get, create, update, login, logout, folders, `mcpAppsApiClient`, `publishApiClient` | `hooks/toolsets/useToolsetEditorRequests.ts` (a stable object of bound requests and adapter builders; the page keeps its load effect and persist orchestration, design D1 refinement) |
| `ApplicationFormEditor` | `listApplicationFolders` prop | `hooks/application-editor/useApplicationFolderLister.ts` |
| `customAppDefinition`, `schemaAppDefinition`, `quickAppDefinition` | load, create, update functions | `hooks/application-editor/{custom,schema,quick}-app-persistence.ts` (plain async modules, like `hooks/projects/projects-client.ts`); definitions import them. The schema and quick modules reuse the pure `getSchemaId`/`toLocaleFields` from `pages/ApplicationEditor/definitions/schemaDefinitionHelpers.ts` |
| `application-schema-request.ts` | `getApplicationSchema` | Moved to `hooks/application-editor/application-schema-request.ts` |

Slice 4: preview chat and conversation routes.

| View | `server-api` use | Target |
| --- | --- | --- |
| `Conversation` | `filesApi`, `rateApi` into `useConversationHandlers` | `hooks/conversation/useConversationHandlers.ts` binding (also closes the F12 follow-up) |
| `AppPreviewChat` | details, create, delete and save conversation, configured clients, `CompletionMode` | The same binding, plus `hooks/application-editor/useAppDeploymentDetails.ts` (the direct details load with its state) and `useAppPreviewConversationRequests.ts` (stable create/save/delete) |
| `ConversationRoute` | create, rename, save conversation | `hooks/conversation/useConversationRouteRequests.ts` (stable create/rename/save; a request object per view, so each page spec's `server-api` mock factory still covers every export its view's hooks read) |
| `AppEditorIframe` | deployment details, toolset get/logout, `listExternalServices` | `hooks/application-editor/useAppEditorIframeRequests.ts` (stable bound requests) |

Names are a starting point. If an existing app hook turns out to own the neighbouring logic, the slice extends it and records that in `tasks.md`.

### D3. Enums that live in `server-api`

`CompletionMode` (`chat-stream.api`) and `CatalogPublishEntityType` (`publish.api`) are runtime enums. They move with the calls that use them. If a view still needs one to render, the controller hook takes a semantic flag instead, such as `continueLastUser()`; the enum is not re-exported.

Found during apply: `CompletionMode` is only `server-api`'s alias of the generated client's `SendCompletionDtoModeEnum`, and `AppPreviewChat` passes it to `startStream`. The view imports `SendCompletionDtoModeEnum` from `@epam/ai-dial-chat-api-client` directly, as other views already import generated enums (`ScheduledTaskRunDtoStatusEnum`). `CatalogPublishEntityType` moved into `usePublishProjectController` with its calls.

### D4. Lint ratchet

The rule is a separate flat-config block in `eslint.config.mjs`:

- **Files:** `apps/chat/src/{components,pages}/**/*.{ts,tsx}`, with `basePath: workspaceRoot` like the neighbouring blocks.
- **Rule:** `@typescript-eslint/no-restricted-imports` with `patterns: [{ group: ['**/server-api', '**/server-api/*'], allowTypeImports: true, message }]`. A distinct rule name avoids overwriting the core `no-restricted-imports` options that earlier blocks set.
- **`ignores`:** specs, `tests/`, and the remaining files.

Slice 1 lands the block with all 31 files minus its own, and every later slice deletes its entries. `CatalogView.tsx` stays listed with a comment until #10270 merges. Whichever PR merges second removes it.

`tools/module-boundaries.spec.mjs` gains three cases, linting in-memory sources at chosen paths:

- a value import is rejected under `pages/`;
- `import type` is accepted under `components/`;
- a value import is accepted under `hooks/`.

### D5. Tests

- Page specs stay as they are, and their `server-api` mocks keep working (see Context).
- Each new controller hook gets a spec under its folder's `tests/`, covering load success, load failure and each action.
- Binding hooks get one spec per folder that asserts the bound function is passed through.
- Hook specs run with the working directory on `C:` (upper case), so `vi.mock` applies once.
- Acceptance compares full `apps/chat` test names with the baseline, plus the new tests.

### D6. Hook call order

Moving a `useState`/`useEffect` group into a hook keeps its relative order within the view. Where a slice has to reorder hooks, `tasks.md` says why that is safe (independent state, no shared refs).

A loader hook is called where the loaded entity's `useState` was, because earlier hooks read the entity (`useScheduledTaskSkillPreview(task?.skillUrls)`). Its load effect therefore registers before effects that used to precede it. This is safe for the scheduled-task pages: the load effect writes only the loader's state and the page state it is handed through callbacks, and the effects it now precedes (run history, start polling, the start-feedback ref reset, the skill-error reset) read none of it in the same commit. The `useState` calls whose setters the callbacks use move above the loader, so the React Compiler sees them declared before use.

## Risks / Trade-offs

- **The PR is large** (31 files). Mitigation: one commit per slice, each green on its own, and the slices can be split into separate PRs if review asks.
- **Wrapper indirection for one-line bindings.** It is accepted because it gives one place per domain where the app chooses its client, matching `usePublishFolders`.
- **Conflicts with open PRs.**
  - #10270 touches `CatalogView` only.
  - #10268 adds an `eslint.config.mjs` block banning bare `fetch` in `apps/chat/src` and edits `tools/module-boundaries.spec.mjs`. The blocks are independent, so a rebase is mechanical.
- **Stale-closure regressions when moving effects.** Mitigation: keep dependency arrays verbatim, and rely on the page specs that run the effects.
- **The contexts stay exempt**, so the rule is "views", not "everything but hooks". This is stated in the spec and in `docs/architecture.md` so it is not read as a gap.
