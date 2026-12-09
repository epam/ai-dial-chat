# Proposal

## Why

A user who may approve publications still gets only a request when they press Unpublish ([#10177](https://github.com/epam/ai-dial-chat/issues/10177)). The request then waits in the Admin Panel for that same user to approve it. Unpublish has been a request for everyone since it was added ([#7014](https://github.com/epam/ai-dial-chat/issues/7014)), and [#9180](https://github.com/epam/ai-dial-chat/issues/9180) gave administrators the Unpublish action but left approval in the Admin Panel. Nothing in `apps/chat-api` ever approves a publication.

## Problem

- `PublishService.unpublish` and `ConversationPublishService.unpublish` call `createPublication` with a `DELETE` resource and return. DIAL Core keeps that publication `PENDING` until someone calls `approvePublication` (`apps/chat-api/src/publish/publish.service.ts`, `apps/chat-api/src/conversations/conversation-publish.service.ts`).
- `canUnpublish` lets an administrator *request* removal of any copy, but no code path lets them *complete* it (`PublishService.canUnpublish`).
- An org-unit user with `read` and `write` on `publications` can approve any request into their unit (DIAL Core `OrgUnitApprovals.mayDecide`). The chat already uses this right for direct publish into a unit (`canApprovePublicationsAt` in `libs/chat-shared/src/utils/org-unit.ts`, `canPublishDirectlyAt` in `libs/chat-hooks/src/org-units/useOrgUnits/useOrgUnits.ts`), but not for unpublish.
- Every surface tells the approver that the request is waiting for an administrator: the confirmation copy (`catalog.details.unpublish.confirmMessage`, `conversationUnpublish.confirmMessage`, `projects.unpublish.confirmMessage`) and the success notification (`EntityOperation.UnpublishRequested`).

## Solution

When the caller may approve publications into the folder, chat-api files the `DELETE` publication as today and then approves it in the same call. Anyone else gets today's request.

1. **Who.** The caller may approve when they are an administrator by the rule `/auth/me` uses (`AdminRoleService.isAdmin`). While `features.orgUnitsEnabled` is on for them, they may also approve when DIAL Core reports full admin access (`OrgUnitsService`, `adminAccess === 'FULL'`), or when the org unit that owns the folder grants `read` and `write` on `publications`. That is the same right and the same flag #9952 uses for direct publish. The backend gets a mirror of `canApprovePublicationsAt` next to its existing `canWriteAt` mirror (`apps/chat-api/src/org-units/org-unit-rights.util.ts`). The client applies the same rule to choose the copy, and loads org-unit rights when the confirmation opens, as the Save and Publish panels do.
2. **How.** After `createPublication` succeeds, chat-api calls `approvePublication({ url })` with the new publication's url. DIAL Core stays the authority: if approval fails (for example 403, when the chat's `adminRoles` and Core's admin setting disagree), the error is logged and the request stays `PENDING`. This is exactly today's result, so the fix never makes things worse.
3. **Result.** Both unpublish responses get an `outcome` field: `removed` or `requested`. `removed` means Core approved the publication (by this call, or already in its answer), or an approver's request got no body back and a successful read shows the published copy no longer exists. Every other case is `requested`, including a failed read. On `removed`, chat-api also clears the caller's list cache for that type, as share management does after a visibility change.
4. **UI.** For a caller who may approve in every folder the item is published in, the confirmation drops the "submitted for admin approval" sentence. After success, the notification follows `outcome`. A removed copy also leaves the view: the catalog details panel closes and the type's list is refetched; the conversation list is refreshed; the project page leaves the deleted public copy, as it does after Delete.
5. **Approvers unpublish any copy in their unit.** A unit approver who is not a chat administrator can publish directly into their unit folder (#9952), but a direct write records no publication, so `canUnpublish` could not find "their" copy and offered no Unpublish. `PublishService.canUnpublish` therefore gets one more check: an approver of the folder (`UnpublishApprovalService.canApprove`, the same rule as point 1) may unpublish **any** public copy in that folder, not only one they published. **Note:** this is deliberately wider than "own". DIAL Core already gives these callers the right (creating a `DELETE` needs read on the target; approving it needs the unit's approval right), and "own" cannot be verified for a direct write. Narrowing it later is one condition in `canUnpublish`.

## What Changes

- chat-api: an approval step shared by catalog, project and conversation unpublish, gated by `features.orgUnitsEnabled` for its org-unit half; the backend `canApprovePublicationsAt` mirror; `outcome` on `UnpublishResultDto` and `UnpublishConversationResultDto` (additive, OpenAPI regenerated); list-cache clearing on `removed`. Conversation unpublish starts passing the session user to its service.
- libs/catalog: `onUnpublish` may resolve with an `UnpublishOutcome`, and `removed` closes the details panel; resolving with nothing keeps today's behaviour. A new `isUnpublishDirect` callback and three labels choose the copy.
- libs/chat-hooks: a pure `canUnpublishDirectly` rule, and `canApprovePublicationsAt` on `useOrgUnits`.
- apps/chat: a `useUnpublishDirectCheck` hook that loads rights when the confirmation opens and chooses the copy; `useUnpublishConfirmationLabels` gains a direct key set; the three unpublish handlers act on `outcome`.
- i18n: new keys `catalog.details.unpublish.confirmMessageDirect`, `catalog.details.unpublish.selectFolderMessageDirect`, `publish.unpublishConfirmMessageDirect`, `publish.unpublishSelectFolderMessageDirect` (shared by conversations and projects), `publish.unpublishingStatus`, `publish.unpublishedTitle`, `publish.unpublishedMessage`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `catalog-unpublish-api`: an approver's unpublish is approved in the same call; the response reports `outcome`; "Unpublish is a request, not a completed removal" holds only for `requested`.
- `conversation-unpublish-api`: the same approval step and `outcome` for conversations.
- `catalog-unpublish-flow`: direct confirmation copy, the `removed` notification, closing the panel and refetching the list.
- `conversation-unpublish-flow`: direct confirmation copy, the `removed` notification, and refreshing the conversation list.
- `project-unpublish-flow`: direct confirmation copy, the `removed` notification, and leaving the removed public copy.

## Non-goals

- **Dependencies published with an application.** An application's first-level private dependencies are published into `.{name__version}.deps/` next to it ([#9905](https://github.com/epam/ai-dial-chat/issues/9905), `getPublishedDependencyTargetUrl` in `apps/chat-api/src/publish/publish-target.util.ts`). Unpublish removes the application and its files (`buildPublishedFolderDeleteResources`) but leaves those dependencies, for requests and direct unpublish alike. Removing them is a possible separate follow-up PR that would add one `DELETE` per resource found under that folder, as the file removal does. It would also stop a republish of the same version from reusing a stale dependency copy.
- **Items written directly into an org unit** ([#9952](https://github.com/epam/ai-dial-chat/issues/9952), Save panel). They have no publication record, so "own" cannot be checked for them. They get Unpublish through the approver rule (see Solution, point 5): chat administrators, Core administrators while `features.orgUnitsEnabled` is on, and unit approvers. Delete still removes the source item.
- **Direct publish for administrators outside org units.** Publish keeps filing a request; only unpublish changes.
- **The Admin Panel**, the approval UI, and any DIAL Core change.
- **Favourites** that point at a removed public copy are left as they are.
- **Who sees Unpublish, beyond approvers.** Everyone else keeps "chat administrator, owner of the resource, or the copy's publisher". A user who is none of these and approves nowhere sees no Unpublish.
- **Other users' list caches.** They keep listing a removed copy until their cache TTL expires, as after a revoked share.
- **Catalog type to resource type map.** A single exported catalog-type → `DialResourceType` map shared with `OrgUnitCopyService.copyTypes` is a possible follow-up refactor; `COPY_RESOURCE_TYPE` partly overlaps it.

## Acceptance criteria

- An administrator (a provider `adminRoles` role in the chat, and full admin access in DIAL Core) unpublishes an application, a toolset, a prompt, a skill, a model and a project, and also a conversation they published. Each published copy disappears without any action in the Admin Panel, and the notification says it was unpublished. This holds with `features.orgUnitsEnabled` both on and off.
- With the chat setting `features.orgUnitsEnabled` on, a user whose org-unit role grants `read` and `write` on `publications` unpublishes an item they published, through a publication, into a folder of that unit. The item is removed in the same way. In a folder of another unit, or with `features.orgUnitsEnabled` off, they get a request and the request copy.
- **Approvers in their unit.** With `features.orgUnitsEnabled` on, a non-admin user with `read` and `write` on `publications` in unit U:
  1. publishes a toolset directly into a folder of U (Save panel / Publish, direct write) and opens the toolset's public copy in the Catalog: **Unpublish** is offered;
  2. confirms: the dialog does not say "submitted for admin approval", the copy disappears and the notification says "Unpublished";
  3. opens a public copy that **another user** published into a folder of U: **Unpublish** is offered there too, and works the same way;
  4. opens a public copy in a folder of **another unit**, or any copy with `features.orgUnitsEnabled` off: no Unpublish, unless they published that copy.
- A publisher with no approval rights still gets "Unpublish requested" and a `PENDING` publication in the Admin Panel, exactly as today.
- When the chat counts the caller as an administrator but DIAL Core refuses the approval, the request stays pending, the notification says "Unpublish requested", and the chat-api log has a warning without a token.
- For an approver, the confirmation does not say "The request is submitted for admin approval". For everyone else it still does.
- After a direct unpublish: the catalog details panel closes and the item leaves the list; the conversation leaves the Organization section; the project page goes to the projects list.

## Alternatives considered

| Option | Verdict |
| --- | --- |
| Keep the request for everyone and change only the copy | Rejected: the issue expects the approver to unpublish without a request. |
| Delete the public copy directly, without a publication | Rejected: no `DELETE` publication is recorded, so the live `ADD` keeps the copy "published" and Unpublish stays on a deleted copy (`publication.util.ts`, the bug `16c003d2f` fixed). Rules and files stay too. |
| **File the `DELETE` publication and approve it in the same call** | **Chosen.** The history stays correct, Core removes rules and files itself, and a failed approval falls back to today's request. #9952 rejected this shape for *publish* only because a direct copy was available there; unpublish has no direct path that keeps the history. |
| Let the client choose "direct" and send a flag | Rejected: the server must not trust the client's view of rights. The client decides only the copy; the server decides whether to approve. |

## Rollback / compatibility

`outcome` is a new response field. Older clients ignore it, and a client that gets no `outcome` treats the result as `requested`. Reverting the backend restores today's behaviour: every unpublish becomes a request. Nothing is persisted and nothing is migrated.

## Closest existing models

- `publish-directly-into-org-unit` (archived change, #9952): the same "the caller could approve it themselves" right, and the same idea of changing the panel copy before submit.
- `buildPublishedFileDeleteResources` in `PublishService` (#9905): a best-effort step around the unpublish request that logs a failure and never fails the unpublish.
- `OrgUnitsService.isDialAdmin` and `findMissingWriteNamespaces` (`apps/chat-api/src/org-units/org-units.service.ts`): reading Core's rights on the server.
- `PublishRulesGate` (`apps/chat-api/src/publish/publish-rules.gate.ts`): evaluating `features.orgUnitsEnabled` for the caller on the server.
- `useFolderGuards` (`libs/chat-hooks/src/org-units/useFolderGuards/useFolderGuards.ts`): loading and refreshing org-unit rights when a panel opens.
- Share management (`apps/chat-api/src/share/management/share-management.service.ts`): clearing the caller's list caches after a visibility change.

## Impact

- `apps/chat-api/src/publish/`, `apps/chat-api/src/conversations/`, `apps/chat-api/src/org-units/`, `apps/chat-api/src/models/models.service.ts`; OpenAPI and `libs/chat-api-client`.
- `libs/catalog`: the `onUnpublish` result type, `isUnpublishDirect` and three labels. The lib still knows nothing about rights, flags or endpoints.
- `libs/chat-hooks`: `canUnpublishDirectly`, `useOrgUnits().canApprovePublicationsAt`, and the JSDoc of `unpublishCatalogEntity` in `create-publish-api.ts`.
- `apps/chat`:
  - hooks: `apps/chat/src/hooks/useCatalogPublishing/`, `apps/chat/src/hooks/conversation-panel/useConversationSharingDialogs.ts`, `apps/chat/src/hooks/projects/useProjectUnpublish.ts`, `apps/chat/src/hooks/publish/useUnpublishConfirmationLabels.ts` and the new `useUnpublishDirectCheck`;
  - views: `apps/chat/src/components/CatalogView/CatalogView.tsx`, `apps/chat/src/components/ConversationPanel/ConversationPanelOverlays.tsx`, `apps/chat/src/pages/ProjectViewPage/ProjectViewPage.tsx`;
  - locales and i18n key modules.
- No new feature flag. The org-unit half follows the existing `features.orgUnitsEnabled`; the rest follows the existing publish/unpublish gating.
