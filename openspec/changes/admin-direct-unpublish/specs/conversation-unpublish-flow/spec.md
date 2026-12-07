# Spec Delta

## ADDED Requirements

### Requirement: Conversation approvers see direct unpublish copy

`ConversationPanelOverlays` (`apps/chat/src/components/ConversationPanel/ConversationPanelOverlays.tsx`) SHALL pass `UnpublishConfirmationDialog` the direct labels when the caller may approve in every folder the dialog lists. It decides this through `useUnpublishDialogLabels` (`apps/chat/src/hooks/publish/useUnpublishDialogLabels.ts`), which calls `useUnpublishDirectCheck({ isActive: <the unpublish dialog is open>, shouldRefreshOnOpen: true })` with the dialog's current folders and passes the shared direct keys to `useUnpublishConfirmationLabels` (see `catalog-unpublish-flow`, "Approvers see direct unpublish copy", for the rule, the `orgUnitsEnabled` gate and the rights loading). Otherwise it passes today's labels. `useUnpublishConfirmationLabels` (`apps/chat/src/hooks/publish/useUnpublishConfirmationLabels.ts`) SHALL take an optional direct key set and an `isDirect` flag and return the matching labels. The choice is made in the app; `libs/publish-panel` receives only the resolved labels.

The direct copy and status are shared with the project flow and live in `PublishI18nKeys` (`en.json`, `publish.*`), because their wording is identical; the status is `publish.unpublishingStatus`:

| Key | English |
| --- | --- |
| `publish.unpublishConfirmMessageDirect` | Unpublish "{{name}}" from "{{folder}}"? It is removed for everyone right away. |
| `publish.unpublishSelectFolderMessageDirect` | Choose which folder to unpublish "{{name}}" from. |

The labels object stays `useMemo`-ised in `useUnpublishConfirmationLabels`, and the chosen set changes only when the folders, `isAdmin` or the org-unit rights change. Direction and accessibility are unchanged: the same dialog, the same polite status region.

#### Scenario: Administrator sees the direct copy
- **GIVEN** `isAdmin` is `true`
- **WHEN** the conversation unpublish popup opens for one folder
- **THEN** the message does not mention admin approval and the in-flight status reads "Unpublishing…"

#### Scenario: A non-approver keeps the request copy
- **GIVEN** the caller is not an administrator and approves no publications
- **WHEN** the popup opens
- **THEN** the message ends with "The request is submitted for admin approval."

## MODIFIED Requirements

### Requirement: Conversation unpublish calls the BFF endpoint and reports a pending request

Confirming SHALL call the `unpublishConversation` wrapper in `apps/chat/src/server-api/conversation-publish.api.ts` with the bucket-relative conversation path — derived with the same `getConversationPath(normalizeConversationId(contextId))` call the publish action already uses, not the `conversations/{bucket}/...` resource path the share action uses — and the selected folder joined with `/`.

On success with `outcome: "requested"`, or with no `outcome`, it SHALL close the popup and raise exactly one notification via `notifyOperationSuccess(NotifiableEntity.Conversation, EntityOperation.UnpublishRequested, { name, folder })`, whose copy states the request is awaiting admin approval.

On success with `outcome: "removed"` it SHALL close the popup, raise exactly one success notification with `t(PublishI18nKeys.UnpublishedTitle)` and `t(PublishI18nKeys.UnpublishedMessage, { name, folder })`, and call `ConversationsContext.refreshConversations()` once, so the removed copy leaves the Organization section.

For `requested` it SHALL NOT call `ConversationsContext.refreshConversations()`. Nothing about the caller's own conversation list changed — the published copy under `conversations/public/...` survives until an admin approves the removal — for the same reason publish success does not refresh the list. The caller's own conversation is never removed by either outcome.

On failure the popup SHALL close and `usePublishErrorNotification` SHALL raise the error notification, reusing the shared publish error copy, trace-id handling, and offline case.

#### Scenario: Confirming issues the request with the publish-shaped path
- **WHEN** the user confirms unpublish for a conversation
- **THEN** `unpublishConversation` is called with the bucket-relative path (no `conversations/` prefix) and the selected folder

#### Scenario: Success reports a pending request and leaves the list alone
- **WHEN** the request resolves with `outcome: "requested"`
- **THEN** one success notification with pending-approval wording is raised and `refreshConversations()` is not called

#### Scenario: Failure reuses the shared publish error notification
- **WHEN** the request rejects
- **THEN** `usePublishErrorNotification` raises the error notification and no success notification is raised

#### Scenario: A removal refreshes the list
- **WHEN** the request resolves with `outcome: "removed"`
- **THEN** one "Unpublished" notification is raised, no "unpublish requested" notification is raised, and `refreshConversations()` is called once
