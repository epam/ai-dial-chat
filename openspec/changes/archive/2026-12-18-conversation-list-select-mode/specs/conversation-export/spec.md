## ADDED Requirements

### Requirement: Export selected conversations as a single JSON file

`useConversationExport` (`libs/chat-hooks/src/conversation/useConversationExport/useConversationExport.ts`) SHALL return `exportSelected: (conversations: Array<{ id: string; title: string }>) => Promise<void>`. It enqueues one job and starts it at once. `useConversationTransfer` (`apps/chat/src/hooks/conversation-panel/useConversationTransfer.ts`) SHALL return it unchanged for `useConversationBulkActions` (see `conversation-bulk-actions`).

The job SHALL:

1. Be added with the subject `{ kind: ConversationTransferSubjectKind.Selected, count }`. `ConversationTransferSubjectKind` (`libs/chat-shared/src/models/conversation-transfer.ts`) gains `Selected = 'selected'`, and `ConversationTransferSubject` gains that member with `count: number`.
2. Use `ConversationTransferKind.ExportSelected` (`'exportSelected'`, new in `libs/chat-hooks/src/conversation/conversation-transfer/progress.ts`) for its progress, with the same phase weights as `ExportAll`.
3. Take the given refs as they are: no listing, and no own-conversation filter, because each selected row's menu already offers Export. Fetch each conversation's content sequentially with the same 429 retry as the other modes, and report determinate progress per conversation.
4. **Skip failed conversations and keep going.** A conversation whose fetch fails for any per-conversation reason SHALL be skipped and the job SHALL continue with the rest. Per-conversation reasons are: 404, 403, 5xx, a network error, and a 429 that is still failing after the retries. The skipped conversation's title is recorded, and no per-conversation toast is raised during the run, so 30 failures never stack 30 toasts. Only these SHALL stop the whole job:
   - **401** (classified by `classifyTransferError`): every later request would fail too. The job settles `Failed` with `Unauthorized` and no toast, and the global unauthorized handler takes over.
   - **User cancellation**: the job settles `Canceled`, with no toast.
   - **Building the file fails** (allocation or `RangeError`): `Failed` with `FileTooLarge`, or `Unknown` for any other error.
   - **Every conversation was skipped**: nothing to download. The job settles `Failed` with `NotFound` when every skip was a 404, otherwise `Unknown`.
5. Strip every attachment reference (`stripConversationAttachments`), build one JSON v5 envelope (`buildExportEnvelope`, `folders: []`) from the conversations that were fetched, serialize it and download it with `triggerBlobDownload` under the name fixed at enqueue time (`ExportFileNameKind.SelectedConversations`).
6. Settle as `Success` when nothing was skipped. When at least one conversation was exported and at least one skipped, settle with `warnJob(jobId, ConversationTransferWarningCode.ConversationSkipped, skippedTitles)`. `ConversationTransferWarningCode` (`libs/chat-shared/src/models/conversation-transfer.ts`) gains `ConversationSkipped = 'conversationSkipped'`. The file is still delivered, and the queue row shows the warning icon with the skipped names in its tooltip.

The fetch → strip → envelope → download steps SHALL be shared with export-all through one private helper in the same file, so the two modes cannot drift. The helper takes a failure policy, a string enum with `SkipFailed` and `AbortOnError`:
- `exportSelected` passes `SkipFailed`.
- Export-all passes `AbortOnError` and keeps its listing and own-conversation filter in front of the helper. Its behaviour (skip on 404 with a per-title toast, abort on any other error) is unchanged by this change.

Toasts, raised by the app's existing `handleExportSuccess` / `handleExportWarning` / `handleExportError`:

- **Success**, including the partial case: `Success` toast titled `ConversationExportI18nKeys.SuccessTitle`, message `t(ConversationExportI18nKeys.SuccessSelected, { count })` ("{{count}} conversation exported." / "{{count}} conversations exported."), where `count` is the number actually exported. The success event SHALL carry `count` so the app can tell this mode apart from single and all.
- **Partial**: one `Warning` toast in addition, `t(ConversationExportI18nKeys.WarningConversationsSkipped, { names, count: skippedTitles.length })` ("{{names}} could not be exported and was skipped." / "… and were skipped.", `_one` / `_other`), with `names` from `formatTransferNameList(skippedTitles, t)`. `handleExportWarning` and the export queue's `getWarningMessage` in `apps/chat/src/hooks/conversation-panel/useConversationTransfer.ts` SHALL choose their message by warning code: `AttachmentSkipped` keeps today's message, `ConversationSkipped` uses this one.
- **Nothing exported**: `Error` toast titled `FailedTitle`, message `t(ConversationExportI18nKeys.FailedAll)` ("Conversations were not exported. Please try again."), the existing generic copy. `getExportFailureToastKey` already picks it for any error event without a title, so no new key or mapping is needed. No toast for `Unauthorized` or cancellation.

Bulk export with attachments is out of scope.

#### Scenario: Exactly the selected conversations are exported

- **GIVEN** the user selected 3 conversations, one of them shared with them
- **WHEN** they activate Export in select mode
- **THEN** one queue job named `<YYYY-MM-DD>_ai_dial_chat_selected_conversations.json` runs, and the downloaded envelope's `history` holds those 3 conversations, attachment references stripped

#### Scenario: One failing conversation does not cancel the others

- **GIVEN** 5 conversations are selected, one returns 500 and another 404
- **WHEN** the export runs
- **THEN** the downloaded file holds the other 3 conversations
- **AND** the job settles `Warning`, its row tooltip names the 2 skipped conversations, a toast reads "3 conversations exported." and one warning toast names the 2 skipped ones
- **AND** no per-conversation error toast was shown during the run

#### Scenario: Nothing could be exported

- **GIVEN** every selected conversation fails with a non-401 error
- **WHEN** the export runs
- **THEN** no file is downloaded, the job settles `Failed`, and one error toast reads "Conversations were not exported. Please try again."

#### Scenario: Session loss stops the job

- **GIVEN** the second of 5 fetches returns 401
- **WHEN** the export runs
- **THEN** the job stops, settles `Failed` with `Unauthorized`, downloads nothing and raises no toast

#### Scenario: Success toast counts

- **WHEN** an export of 2 selected conversations completes
- **THEN** a toast titled "Export successful" reads "2 conversations exported."

#### Scenario: Unit coverage

- **WHEN** `libs/chat-hooks/src/conversation/useConversationExport/tests/useConversationExport.spec.ts` runs
- **THEN** it covers `exportSelected` for:
  - full success;
  - partial success (mixed 404 and 5xx → `Warning` with names);
  - all failed → `Failed`, with `NotFound` versus `Unknown`;
  - 401 stopping the job without a toast;
  - cancellation;
  - the file name;
- **AND** the export-all cases still pass unchanged

## MODIFIED Requirements

### Requirement: Exported files use a deterministic name built from a fixed template

The system SHALL name downloaded files from a fixed template combined with the current date `YYYY-MM-DD` (zero-padded month and day, mirroring `development`'s `getCurrentDate`) and an app-name part — never from user-supplied text. The name is built by `buildExportFileName(kind, appName, date = new Date())` in `libs/chat-hooks/src/conversation/conversation-transfer/export-conversation.ts`. The app-name part is the lib constant `EXPORT_APP_NAME = 'ai_dial'` (matching `development`'s fallback), which `useConversationExport` passes itself. The host does not supply it, because this branch has no app display-name config. The names SHALL be:

- Single conversation, without attachments: `<YYYY-MM-DD>_<appName>_chat_conversation.json`
- Single conversation, with attachments: `<YYYY-MM-DD>_<appName>_chat_with_attachments.dial`
- All conversations: `<YYYY-MM-DD>_<appName>_chat_conversations_history.json`
- Selected conversations (select mode): `<YYYY-MM-DD>_<appName>_chat_selected_conversations.json`, from the new `ExportFileNameKind.SelectedConversations = 'chat_selected_conversations'` in `libs/chat-hooks/src/conversation/conversation-transfer/types.ts`

#### Scenario: File name is composed from date, app name, and fixed suffix

- **GIVEN** the current date is 2026-07-10 and the app-name part is `ai_dial`
- **WHEN** a single conversation is exported without attachments
- **THEN** the downloaded file is named `2026-07-10_ai_dial_chat_conversation.json`

#### Scenario: Selected export has its own fixed name

- **GIVEN** the current date is 2026-07-10
- **WHEN** selected conversations are exported
- **THEN** the downloaded file is named `2026-07-10_ai_dial_chat_selected_conversations.json`

#### Scenario: No user input reaches the file name

- **GIVEN** a conversation whose title contains characters like `/`, `..`, or spaces
- **WHEN** it is exported
- **THEN** the file name is unaffected by the title and follows the fixed template


### Requirement: Export availability and gating

Conversation export SHALL NOT be hidden behind an `ENABLED_FEATURES` / `ENABLED_FEATURES_ROLES` flag. It SHALL be hidden only when the overlay UI feature `OverlayFeature.HideConversationExport` (`'hide-conversation-export'`, `libs/chat-overlay/src/protocol/overlay-protocol.ts`) is set. `ConversationPanelView` then omits the per-conversation "Export" item, passes no `onExportAll` to `ConversationPanelMenu`, which omits the header item, and `useConversationBulkActions` leaves the Export action out of the select-mode actions. Import, Select and the select-mode Delete action stay available. It SHALL introduce no new backend endpoint, no OpenAPI contract change, and no new authorization rule — it consumes existing conversation-list, conversation-content, and file-download endpoints under the caller's existing session and permissions.

#### Scenario: Export requires no feature flag

- **WHEN** a signed-in user with default configuration opens the conversation context menu or panel header menu
- **THEN** the Export entry points are present without any feature flag being enabled

#### Scenario: The overlay can hide export

- **GIVEN** the chat runs in an overlay whose UI features include `OverlayFeature.HideConversationExport`
- **WHEN** the user opens a conversation's context menu or the panel header menu
- **THEN** neither the "Export" item nor the export-all item is present, and the import item still is

#### Scenario: No new backend surface is added

- **WHEN** the change is implemented
- **THEN** no new controller, route, or OpenAPI operation is introduced and the export uses only pre-existing endpoints

#### Scenario: The overlay hides bulk export too

- **GIVEN** the chat runs in an overlay whose UI features include `OverlayFeature.HideConversationExport`
- **WHEN** the user turns on select mode
- **THEN** the action bar offers Delete only, and no Export action is present
