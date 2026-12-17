## Why

Project chats currently live in the visible `conversations/` folder. Use `.conversations/` instead so the project's internal chat files have the requested hidden-folder convention. The application is not in production, and the user explicitly approved a clean switch without migration or backward compatibility.

## What Changes

- **BREAKING:** store and list project chats only under `.conversations/`; project conversation IDs become `projects/{bucket}/{projectPath}/.conversations/{name}`.
- Update backend locator parsing, persistence, snapshot classification and atomic project saves together with frontend route helpers and reusable project-request adapters.
- Preserve BFF routes under `/api/v1/projects/:id/conversations`, their operation IDs, DTO fields, permissions and existing UI/loading behavior.
- Update current documentation, generated OpenAPI descriptions/examples, and tests. Do not rewrite archived OpenSpec changes.

### Problem

The folder name is shared by the list and persistence paths, archive classification and conversation identifiers. Changing only the listing would make newly created chats, navigation and saves disagree.

### Solution

Make `.conversations/` the sole project-chat folder throughout the existing flow. Follow `PROJECT_CONVERSATIONS_FOLDER` and its locator helpers in `apps/chat-api/src/projects/utils/project-conversation-id.util.ts:9`, the Core listing in `apps/chat-api/src/projects/conversations/project-conversations-list.service.ts:268`, and `splitProjectConversationId` in `libs/chat-hooks/src/project/projects-api-client.ts:241`.

### Non-goals

- No migration, dual reads/writes, redirects, fallback to `conversations/`, or deletion of existing Core data.
- No change to top-level conversation resources, BFF endpoint names, project context/artifact folders, access rules or layout.
- No new dependency, provider, feature flag, user-visible string or loading surface.

### Acceptance criteria

- Create, list, read, save, rename, delete, generate, stop, attach and viewed-state handling consistently use hidden-folder conversation IDs and Core file paths.
- Project chat links open and reload using `.conversations/`; legacy project-chat IDs are not accepted as current project conversations.
- Project snapshots classify direct `.conversations/` children as conversations, exclude them from `contentVersion`, and preserve their bytes during project edits.
- Legacy `conversations/` files are neither listed nor migrated; generic archive preservation does not delete them.
- BFF paths and generated operation/DTO names remain unchanged, and relevant tests, OpenAPI and docs checks pass.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `project-conversations-api`: hidden-folder storage, locator parsing, Core listing and completion paths.
- `project-detail-api`: hidden-folder counts, snapshot classification, save preservation and conditional deletion.
- `project-conversation-read-state`: hidden-folder IDs in per-reader state keys, without changing state storage, version values or unread semantics.
- `navigation-routing`: project-chat route helpers use hidden-folder IDs.
- `project-conversations-ui`: project data-source and navigation examples use hidden-folder IDs while UI behavior stays unchanged.
- `reusable-project-controllers`: project-request adapters and data sources recognise hidden-folder conversation IDs.

## Impact

Backend project/conversation services, `apps/chat/src/constants/routes.ts`, `apps/chat/src/types/routes.ts`, and headless project helpers in `libs/chat-hooks` are in scope. No UI component or library manifest change is required. `chat-hooks` retains its existing narrow generated-client-operation exception: hosts still supply configured clients, route builders, CSRF accessors and callbacks; no host-owned integration moves into a library.

Core uses the existing project-file endpoints, with `.conversations/` in the file path. Swagger descriptions/examples change, so the OpenAPI client must be regenerated rather than hand-edited. No new API version or frontend API singleton is introduced: BFF routes and DTO structures are unchanged, and application/library callers move together under the explicitly approved pre-production compatibility break.

Alternatives considered: keep `conversations/` (does not meet the request); dual-folder compatibility or migration (unneeded and explicitly excluded by the user). The clean switch is the smallest coordinated change.

Rollback restores the old code convention but does not move hidden-folder data back. Existing development chats may be inaccessible after either switch; no production rollout or data migration is included. i18n, RTL, accessibility and responsive rendering are unchanged.
