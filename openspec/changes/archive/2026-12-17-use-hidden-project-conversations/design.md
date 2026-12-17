## Context

See proposal.md for the clean-switch decision and scope. The backend's project folder constant supplies Core listing, locator construction, archive classification and re-upload paths. Frontend route helpers and the reusable project-request adapter use one shared terminal-folder constant.

The existing project file SDK already takes a relative file path, so no new Core endpoint is needed. BFF endpoints are named for the business resource, not the storage folder.

## Goals / Non-Goals

**Goals:** Change the folder convention consistently across storage, identifiers, navigation and atomic saves, preserving all other project-chat behavior.

**Non-Goals:** No migration, fallback, alias, data cleanup, new frontend state, API route version or UI redesign.

## Decisions

### 1. One hidden-folder convention, no compatibility mode

Set `PROJECT_CONVERSATIONS_FOLDER` to `.conversations` in `apps/chat-api/src/projects/utils/project-conversation-id.util.ts`. Retain existing locator validation and the flat-folder rule. All existing consumers continue using this constant: listing, Core reads/writes, deletes, snapshot classification and rebuilding project archives.

The backend parser rejects the former terminal folder. A dotted folder is a convention, not an access-control mechanism; existing Core permissions remain authoritative. Project chats using `conversations/` already shipped in 1.3.x and 1.4.x behind `PROJECTS_ENABLED`. A dual-folder mode would preserve those chats in the UI, but the user explicitly selected the breaking clean switch instead. The rollout must disclose that old chats remain in Core but are no longer listed, counted or accessible through project-chat operations and old links.

### 2. Change locators, not business endpoint names

Conversation IDs and stored bodies use `projects/{bucket}/{projectPath}/.conversations/{name}`. Completion, stop and attach bodies use the same path without `projects/`; generation keys and viewed-state keys follow those IDs naturally. The `x-project-id` header still carries only the project id.

Keep all BFF routes under `/api/v1/projects/:id/conversations`, and keep their existing operation IDs, DTO fields, permissions, status mapping and pagination behavior. Regenerate OpenAPI descriptions/examples from backend sources; never hand-edit `libs/chat-api-client`.

The upstream metadata list changes to `/v2/metadata/projects/{bucket}/{projectPath}/files/.conversations/`, and file reads/writes use `.conversations/{name}` with the existing project-file SDK operations.

### 3. Keep frontend and reusable adapters aligned

Update `apps/chat/src/constants/routes.ts` and its tests to recognise the terminal `.conversations` segment. Keep the route base `/projects/chat/:bucket/*` and segment-wise URL encoding. Earlier project-path segments must remain unchanged, even when named `conversations` or `.conversations`. Update the corresponding route comment in `apps/chat/src/types/routes.ts`.

`PROJECT_CONVERSATIONS_SEGMENT` in `libs/chat-hooks/src/project/project-conversation.ts`, exported through `@epam/ai-dial-chat-hooks/utils`, is the single frontend folder segment used by both the app's route helpers and `splitProjectConversationId` in `libs/chat-hooks/src/project/projects-api-client.ts`. Keep this dependency-free constant separate from request code so the app's existing utils import does not bring project clients into its route module. A regression test passes one ID through the library splitter, route builder and route parser. No new package dependency or host-owned route knowledge enters the library.

The library keeps its existing narrow generated-client-operation role. Hosts still own client construction, routes, stream base path, CSRF, i18n and viewed-mark callbacks through `apps/chat/src/hooks/projects/project-conversation-data-source.ts`. No host integration moves into the library.

Preserve the current data-source contract: `listSync` is a non-null `ConversationListSync`, with no-op sidebar callbacks and the host-owned viewed writer's enqueue/drop operations, plus `shouldMarkOpenChatViewed: true`. Project-file watch streams continue emitting synthetic updates every five seconds until aborted; no native Core subscription is introduced. The folder switch changes IDs, not polling, viewed-state scheduling or callback failure handling.

### 4. Preserve snapshot and save guarantees

Direct hidden-folder files belong to `conversationEntries`; nested hidden-folder paths remain other content. Hidden chats remain excluded from `contentVersion` and are retained unchanged at their original paths during an edit.

Former `conversations/` entries cease being project conversations and follow generic other-content preservation. Do not delete, relocate or reinterpret those files. Tests must cover an archive with both folders so the clean-switch behavior is explicit.

### 5. Verification and documentation are part of the switch

Use existing locator, list, store, snapshot, update, route and configured-client tests. Add positive hidden-folder assertions and negative former-folder assertions rather than only rewriting fixtures.

Update the project sections of `docs/architecture.md`, affected app/library READMEs, and current spec examples that describe project storage. Do not replace top-level conversation resources, BFF `/conversations` routes, arbitrary project-path segments or historical archived artifacts.

Carry every affected requirement through a delta, including project read-state keys, persistence-routing examples, unread-list response IDs, project rename/re-key examples and project-chat route-matcher examples. Synchronization must not depend on unrecorded edits to main requirements. Existing main-spec Purpose text is updated alongside code where it still names the former project-chat locator.

No rendering/loading flow is added or changed; existing skeletons, announcements, responsive/RTL behavior, labels and callback memoization remain untouched. No new i18n key or loading-skeleton task is needed.

Follow `apps/chat-api/AGENTS.md` for backend verification and `.claude/rules/libs.md` for library boundaries. Query resolved Nx targets before running them.

## Risks / Trade-offs

- Existing chats from released 1.3.x and 1.4.x deployments with `PROJECTS_ENABLED` on, and their old links, become inaccessible as project chats → explicitly approved compatibility break, disclosed in rollout documentation; no destructive cleanup.
- A partial rename breaks parsing, streaming or atomic saves → coordinated backend, route and adapter fixtures with integration tests.
- A blanket text replacement changes BFF routes or arbitrary folder names → classify each occurrence and add tests preserving earlier project-path segments.
- Dot-prefixed paths might be omitted by a Core deployment's archive/list policy → verify the SDK path and archive behavior in tests; before relying on deployment behavior, perform a manual development smoke test against that Core instance. No live upstream calls are made by unit tests.
- Reverting code does not migrate newly created hidden-folder chats → code rollback alone does not restore access to both folders.

## Migration Plan

No migration is performed. Deploy the matching BFF and frontend/library changes together. New chats use `.conversations/`; old files remain stored but unsupported as project chats, including chats created by released versions. Stored IDs and viewed-state keys are not rewritten. Rollback restores the old code convention without moving or deleting either folder.
