# Spec: duplicate-conversation

## Purpose

Define the backend, generated-client, state-management, and UI behavior for duplicating a conversation into the authenticated user's bucket with a fresh stable identifier.

## Requirements

### Requirement: Backend duplicate endpoint
The system SHALL expose `POST /api/v1/conversations/duplicate?path=<sourcePath>` that copies the source conversation into the authenticated user's own bucket. The endpoint is protected by `SessionGuard`, accepts no request body, and returns HTTP 201 with:

```json
{
  "newPath": "conversations/user-bucket/gpt-4o__My%20chat"
}
```

The returned `newPath` is the encoded full DIAL Core resource path and SHALL be treated as an opaque conversation identifier by callers.

The duplicated conversation SHALL keep the source conversation's stored display name, sanitised via `prepareEntityName` and cut to `getConversationTitleMaxBytes(deploymentKey)` UTF-8 bytes so that the file name, UUID included, fits `DIAL_STORED_FILE_NAME_MAX_BYTES` (see the `auto-index-duplicate-names` capability, Requirement: Conversation file names fit DIAL Core's file-system limit), without adding a numeric title suffix. Its destination storage path SHALL be the clean path, and SHALL gain a fresh `generateUUID()` segment only when a resource already exists there:

```
{deploymentKey}__{displayName}            // clean path is free
{deploymentKey}__{displayName}__{uuid}    // clean path is taken
```

`duplicateConversation` SHALL perform exactly one destination path-existence check, a lookup of that single candidate path (never a listing of the caller's conversations). A trailing UUID from the source path SHALL NOT be reused. The full rule, and why it differs from `createConversation`, lives in the `auto-index-duplicate-names` capability (Requirement: `duplicateConversation` path gains a fresh UUID segment only on collision). Existing legacy source paths without a UUID remain valid inputs.

Generated-client impact:
- OpenAPI operationId: `duplicateConversation`
- SDK method: `ConversationsApi.duplicateConversation({ path })`
- Query DTO: `ConversationPathDto`
- Response DTO: `DuplicateConversationResponseDto` (`{ newPath: string }`)
- Frontend callers use the normal generated method through `apps/chat/src/server-api/conversations.api.ts`

Error codes:
- `400 Bad Request` — `path` is missing, empty, or invalid
- `401 Unauthorized` — the caller has no valid session
- `403 Forbidden` — the caller cannot read the source conversation, or the body carries `code: conversationDuplicateModelHidden` (`ConversationErrorCode.DuplicateModelHidden`, response DTO `DuplicateConversationErrorDto`) because the conversation's current model is operator-hidden (see below)
- `404 Not Found` — the source conversation does not exist
- `502 Bad Gateway` — DIAL Core rejects the read or save operation
- `503 Service Unavailable` — DIAL Core is unreachable

This behavior does not require a new API version: UUID-suffixed `newPath` values were already valid collision responses, so consumers already have to treat the returned path as opaque. Existing stored paths are not migrated.

#### Scenario: Successful duplication from shared conversation
- **WHEN** an authenticated user calls `POST /api/v1/conversations/duplicate?path=other-bucket/gpt-4o__My%20chat__<source-uuid>`
- **THEN** the system copies the conversation to the user's bucket and returns `{ newPath: "conversations/<user-bucket>/gpt-4o__My%20chat" }` with HTTP 201 when that clean path is free

#### Scenario: No UUID is appended when the unsuffixed destination path is free
- **GIVEN** no resource exists at `gpt-4o__My chat` in the user's bucket
- **WHEN** the user duplicates a conversation named `"My chat"`
- **THEN** a single destination metadata lookup of `gpt-4o__My chat` is performed
- **AND** the duplicate is stored at `gpt-4o__My chat`, with no UUID segment

#### Scenario: Repeated duplicates retain the display name and receive different ids
- **WHEN** the same conversation named `"My chat"` is duplicated twice
- **THEN** both duplicated conversations keep `name: "My chat"` without a numeric suffix
- **AND** the first `newPath` is the clean `gpt-4o__My%20chat` path (when it was free), while the second ends with a freshly generated UUID because the first duplicate now occupies the clean path
- **AND** the two `newPath` values differ

#### Scenario: Missing path parameter
- **WHEN** the request omits the `path` query parameter
- **THEN** the system returns HTTP 400

#### Scenario: Unauthenticated request
- **WHEN** the request is made without a valid session
- **THEN** the system returns HTTP 401

### Requirement: Server-API duplicate function
The frontend server-api module SHALL expose `duplicateConversation(conversationPath: string)` that delegates to `ConversationsApi.duplicateConversation({ path: conversationPath })` and returns `{ newPath: string }`. It SHALL NOT construct the REST request through `server-api/base.ts`.

#### Scenario: Successful call
- **WHEN** `duplicateConversation("other-bucket/some/chat.json")` is called
- **THEN** it resolves with `{ newPath: string }` matching the backend response

### Requirement: Conversations context exposes duplicate
`ConversationsContext` SHALL expose `duplicateConversation(id: string): Promise<string>` that performs an optimistic update, calls the server-api, and returns the new conversation ID.

The optimistic lifecycle is:
1. Before the API call, a placeholder `ConversationListItemDto` is prepended to the list. The placeholder carries a client-generated UUID as its `id`, the source conversation's `title` (or `''` when the source is not in the list; the source is looked up with `conversationIdsMatch`, so route and list id forms of one conversation match), `updatedAt: Date.now()`, and `sharedWithMe: false`, `publishedWithMe: false`, `isPinned: false`, `isReadonly: false`, `isScheduledTask: false`.
2. The source id is passed through `toConversationRequestId` (strip the `conversations/` prefix, then decode each segment exactly once) before calling the server-api. Once the API call resolves, the placeholder's `id` is replaced in-place with the returned `newPath`.
3. `silentRefreshConversations` is fired in the background to reconcile with the server without showing a loading state.
4. On API failure, the placeholder is removed and the error is re-thrown.

#### Scenario: Optimistic item appears immediately
- **WHEN** `duplicateConversation(id)` is called
- **THEN** a new entry with the source conversation's title appears at the top of the list before the API call resolves

#### Scenario: Placeholder replaced with real id on success
- **WHEN** the API call resolves with `newPath`
- **THEN** the placeholder entry's id is updated to `newPath` and the returned string is `newPath`

#### Scenario: Error propagation removes placeholder
- **WHEN** the backend returns an error
- **THEN** the placeholder is removed from the list and the error is re-thrown so callers can handle it

### Requirement: Backend refuses to duplicate a conversation whose current model is hidden
After reading the source conversation, `ConversationLifecycleService.duplicateConversation` SHALL resolve the model the conversation uses now — `assistantModelId || model.id` from the stored body, not the deployment id in the resource path — through `DeploymentsService.resolveDeploymentItem`. When that deployment has `isHidden: true` (`HIDDEN_ENTITY_TAGS`, Issue #9183) the endpoint SHALL throw `ForbiddenException` with `code: conversationDuplicateModelHidden` and SHALL NOT save a copy. A model that no longer resolves to a deployment does not block the copy. Neither does a model the caller cannot access: when the lookup fails with `ForbiddenException` (DIAL Core answers 403 for a deployment the caller has no access to, e.g. a conversation shared by or published from a user with access the caller lacks), the model is not treated as hidden and the copy is saved (Issues #9895, #9893). Any other lookup failure still fails the request.

The path keeps the model a conversation was created with, so a chat later switched to a hidden model is only caught here; the row dropdown below cannot see the switch.

#### Scenario: Chat switched to a hidden model is refused
- **GIVEN** a conversation stored at `{visibleModel}__{title}` whose `assistantModelId` names a hidden deployment
- **WHEN** the client calls the duplicate endpoint
- **THEN** the response is 403 with `code: conversationDuplicateModelHidden` and no copy is saved

#### Scenario: Visible current model is duplicated
- **WHEN** the conversation's current model resolves to a deployment without `isHidden`
- **THEN** the copy is saved as usual

#### Scenario: Model the caller cannot access is duplicated
- **GIVEN** a shared or published conversation whose current model the caller has no access to
- **WHEN** the caller calls the duplicate endpoint
- **THEN** the model lookup's 403 does not block it and the copy is saved

### Requirement: Duplicate action in conversation row dropdown
The conversation row three-dot dropdown in `ConversationPanelView` SHALL include a Duplicate item (`key: 'duplicate'`, `IconCopy` icon, label `t(ButtonsI18nKeys.Duplicate)` → `buttons.duplicate`) for all conversations regardless of source — both the read-only action list and the owned-conversation action list include it — except a conversation whose model is operator-hidden. For the open conversation (the row matching the panel's active conversation) that deployment is the one selected in the model picker now (`useDeployments().selectedItemId`), so a chat switched onto or off a hidden model is judged by its current model. Every other row resolves it from its resource path via `findDeploymentForConversationId` (which tries every suffix of the path-derived id, so a conversation stored inside a folder is matched too). Either way the matching deployment in `useDeployments().items` has `isHidden: true` (`HIDDEN_ENTITY_TAGS`, Issue #9183). Such a row omits Duplicate from both lists, so the hidden model cannot spread to new conversations. On success it shows the `EntityOperation.Duplicated` conversation success notification; on failure it shows an error notification with the response trace ID and `ConversationPanelI18nKeys.DuplicateUnavailableModel` when the response `code` is `conversationDuplicateModelHidden`, otherwise `ConversationPanelI18nKeys.DuplicateError`. A row that is not open resolves the model from the path, so one whose chat was switched to a hidden model still offers Duplicate; the server refuses that copy.

#### Scenario: Duplicate action appears in menu
- **WHEN** the user opens the three-dot menu for any conversation row
- **THEN** a Duplicate menu item is present with the correct icon and translated label

#### Scenario: Duplicate action is omitted for a hidden-model conversation
- **WHEN** the user opens the three-dot menu for a row whose model deployment has `isHidden: true`
- **THEN** no Duplicate menu item is present

#### Scenario: Duplicate action is omitted for a hidden-model conversation stored in a folder
- **WHEN** the user opens the three-dot menu for a row whose id is `conversations/{bucket}/{folder}/{deploymentId}__{title}` and the `{deploymentId}` deployment has `isHidden: true`
- **THEN** no Duplicate menu item is present

#### Scenario: The open conversation is judged by the model selected in it now
- **GIVEN** the open conversation is stored at `{visibleModel}__{title}` and its model picker has a hidden deployment selected
- **WHEN** the user opens its three-dot menu
- **THEN** no Duplicate menu item is present, and switching the picker to a visible model brings it back

#### Scenario: Duplicate action triggers duplication and navigation
- **WHEN** the user clicks Duplicate in the row dropdown
- **THEN** the app calls `duplicateConversation` and navigates to `getConversationRoute(newPath)`

### Requirement: Filter tab behavior after duplicating a read-only conversation
After duplicating a read-only conversation the conversation panel filter tab MUST follow these rules (applied in `apps/chat/src/app/app.tsx` `handleDuplicateReadonly`, invoked by the in-conversation button and by the panel dropdown only when the duplicated row is the currently active conversation):
- If the active filter is **Organization** or **Shared with me** — switch to **My chats**, because the duplicated conversation does not appear under those filters.
- If the active filter is **All** or **My chats** — leave the filter unchanged, because the duplicated conversation is already visible under those filters.

#### Scenario: Duplicating from the Organization or Shared filter switches to My chats
- **GIVEN** the conversation panel is showing the Organization or Shared with me filter tab
- **WHEN** the user duplicates a read-only conversation (from the panel dropdown or the in-conversation button)
- **THEN** the panel switches to the My chats filter after navigating to the new conversation

#### Scenario: Duplicating from the All filter keeps the filter unchanged
- **GIVEN** the conversation panel is showing the All filter tab
- **WHEN** the user duplicates a read-only conversation
- **THEN** the panel remains on the All filter

#### Scenario: Duplicating from the My chats filter keeps the filter unchanged
- **GIVEN** the conversation panel is showing the My chats filter tab
- **WHEN** the user duplicates a read-only conversation
- **THEN** the panel remains on the My chats filter

### Requirement: Duplicate appears at the top of the conversation list
The duplicated conversation SHALL appear as the first (topmost) item in the My chats group in the sidebar immediately when the duplicate action is triggered — before the API call resolves — regardless of the original conversation's position or the timestamp DIAL Core assigns to the copied resource. This is achieved by prepending the optimistic placeholder described in the "Conversations context exposes duplicate" requirement.

#### Scenario: Duplicate is at the top immediately on action trigger
- **WHEN** the user triggers the duplicate action
- **THEN** the new conversation is visible at the top of the My chats group in the sidebar without waiting for the API response

#### Scenario: Order of other conversations is preserved
- **WHEN** the user duplicates a conversation
- **THEN** all other conversations retain their existing relative order in the list

### Requirement: Duplicated conversation preserves chat settings from the source
When a conversation is duplicated the chat settings (temperature, response format, system prompt) SHALL be copied from the source conversation so that the duplicate opens with the same configuration as the original.

#### Scenario: Temperature is preserved after duplication
- **GIVEN** the source conversation has a specific `temperature` value
- **WHEN** the user duplicates the conversation
- **THEN** the duplicated conversation's chat settings show the same temperature

#### Scenario: Response format is preserved after duplication
- **GIVEN** the source conversation has a `responseFormat` value
- **WHEN** the user duplicates the conversation
- **THEN** the duplicated conversation's chat settings show the same response format

#### Scenario: System prompt is preserved after duplication
- **GIVEN** the source conversation has a `prompt` (system prompt) value
- **WHEN** the user duplicates the conversation
- **THEN** the duplicated conversation's chat settings show the same system prompt

### Requirement: Read-only conversation view shows centered duplicate action button
When a conversation is read-only (source bucket differs from user bucket), the `ConversationView` SHALL render a centered `NeutralButton` in place of the `ConversationInput` composer, preceded by an `ErrorMessageNotification` when a `duplicateError` is set. The button SHALL display an `IconCopy` icon and the translated text "Duplicate the conversation to be able to edit it".

When the conversation's model (`assistantModelId || model.id`) resolves to a deployment with `isHidden: true`, `Conversation.tsx` SHALL pass `isDuplicateUnavailable` to `ConversationView`, which then renders the `conversationPanel.duplicateUnavailableModel` translation key as text instead of the button. `handleDuplicateConversation` SHALL also refuse to duplicate in that state (Issue #9183), and when the server refuses with `code: conversationDuplicateModelHidden` it shows the same `conversationPanel.duplicateUnavailableModel` text as its inline error.

#### Scenario: Centered button rendered for read-only conversation
- **WHEN** `isReadOnly` is `true`
- **THEN** the centered duplicate button is shown and the conversation composer is not

#### Scenario: Hidden-model read-only conversation explains instead of offering the button
- **WHEN** `isReadOnly` and `isDuplicateUnavailable` are both `true`
- **THEN** no duplicate button is rendered and the unavailable-model explanation is shown

#### Scenario: Button invokes onDuplicateConversation
- **WHEN** the user clicks the centered duplicate button
- **THEN** `onDuplicateConversation` is called

### Requirement: i18n keys for duplicate feature
The duplicate feature SHALL use these i18n keys:
- `buttons.duplicate` (`ButtonsI18nKeys.Duplicate`): short action label used in the dropdown ("Duplicate")
- `conversationPanel.duplicateReadOnlyDescription` (`ConversationPanelI18nKeys.DuplicateReadOnlyDescription`): full sentence used in the centered button ("Duplicate the conversation to be able to edit it")
- `conversationPanel.duplicateError` (`ConversationPanelI18nKeys.DuplicateError`): error notification text ("Failed to duplicate the conversation. Please try again.")
- `conversationPanel.duplicateUnavailableModel` (`ConversationPanelI18nKeys.DuplicateUnavailableModel`): read-only view text shown when the conversation's model is hidden, and the error text when the server refuses a duplicate with `conversationDuplicateModelHidden`

All keys SHALL be present in every locale file (today only `apps/chat/src/i18n/locales/en.json`) and referenced through the typed enums in `apps/chat/src/constants/translation-keys.ts`.

#### Scenario: Keys present in English locale
- **WHEN** `en.json` is loaded
- **THEN** `buttons.duplicate`, `conversationPanel.duplicateReadOnlyDescription`, and `conversationPanel.duplicateError` are defined

#### Scenario: Typed enum values exist
- **WHEN** a component imports `ButtonsI18nKeys` and `ConversationPanelI18nKeys`
- **THEN** `ButtonsI18nKeys.Duplicate`, `ConversationPanelI18nKeys.DuplicateReadOnlyDescription`, and `ConversationPanelI18nKeys.DuplicateError` resolve to the correct key strings

### Requirement: Duplicating a scheduled-task run produces an ordinary conversation

`POST /api/v1/conversations/duplicate` SHALL NOT place the copy under the reserved DIAL Scheduler namespace. When the source path's folder segments begin with a `.scheduler` segment that is followed by at least one more segment (the schedule id), the endpoint SHALL drop those two leading segments from the destination folder path. The remaining folder segments, if any, SHALL be preserved unchanged (for example `applications/{bucket}/{application}` for a run of a custom application). The condition SHALL depend only on those path segments, not on whether the source filename parses as a scheduled run.

The destination-path existence check, the destination path, the saved conversation `id` and the saved conversation `folderId` SHALL all be derived from the destination folder path after the drop, so the saved body is consistent with where it is stored. The response `newPath` is that destination path, as before.

The rule applies identically to a run in the caller's own bucket and to a run shared from another bucket. The source conversation SHALL NOT be modified, moved or deleted. The existing collision rule is unchanged: when a resource already exists at the destination path, a fresh `__{uuid}` segment is appended to the filename, and because the destination is no longer under `.scheduler` such a suffix cannot make the copy look like a scheduled run.

The copy therefore is not reported as a scheduled-task conversation by `GET /api/v1/conversations/list` (`isScheduledTask: false`, no `scheduleId`, no `runId`), is not grouped with the task's runs, and the conversation panel shows no task icon or task banner for it. No request or response shape changes, so the OpenAPI document and the generated client are unaffected.

Copies created before this requirement keep their existing paths; they cannot be told apart from real runs and are not migrated.

#### Scenario: Copy of an own run lands at the bucket root

- **GIVEN** the caller owns the run `conversations/u/.scheduler/sched_abc/gpt-4o__Morning%20briefing__c7aeee4c-c01f-41f2-b0db-b8a1a39943f5` and no resource exists at `gpt-4o__Morning briefing`
- **WHEN** the caller duplicates it
- **THEN** the copy is stored at `conversations/u/gpt-4o__Morning%20briefing`
- **AND** its saved `id` is `u/gpt-4o__Morning briefing` and its `folderId` is `u`
- **AND** the source run is unchanged

#### Scenario: Copy of a run shared from another bucket lands in the caller's bucket

- **GIVEN** a run `conversations/owner/.scheduler/sched_abc/gpt-4o__Morning%20briefing__c7aeee4c-c01f-41f2-b0db-b8a1a39943f5` shared with the caller
- **WHEN** the caller duplicates it
- **THEN** the copy is stored in the caller's own bucket without any `.scheduler` segment

#### Scenario: Repeated copies never look like scheduled runs

- **GIVEN** a run has already been duplicated once so that `gpt-4o__Morning briefing` exists at the caller's bucket root
- **WHEN** the caller duplicates the same run a second time
- **THEN** the copy is stored as `gpt-4o__Morning briefing__<fresh-uuid>` at the bucket root
- **AND** the conversation list reports it with `isScheduledTask: false`

#### Scenario: Application runs keep their application folder

- **GIVEN** the run `conversations/u/.scheduler/sched_abc/applications/u/Daily%20plan__0.0.1__Todoist__bc56151e-296d-469f-80f6-61fbb3e5a98a`
- **WHEN** the caller duplicates it
- **THEN** the copy is stored under `applications/u/` in the caller's bucket, with no `.scheduler` segment
- **AND** its `folderId` is `u/applications/u`

#### Scenario: Ordinary folders are untouched

- **GIVEN** a source conversation at `folder/sub/gpt-4o__Hello`
- **WHEN** the caller duplicates it
- **THEN** the copy is stored under `folder/sub/`, as before

#### Scenario: A bare `.scheduler` folder without a schedule id segment is left alone

- **GIVEN** a source whose only folder segment is `.scheduler`
- **WHEN** the caller duplicates it
- **THEN** the folder segments are preserved as for any other folder
