# conversation-input-attachments Specification

## Purpose

Specifies how the conversation input library handles file attachments: uploading via a host callback, attachment card image previews, voice recording props, and tray click forwarding.
## Requirements
### Requirement: Input uploads attachments immediately through a host callback

`Input`, `ConversationInput`, and `EditMessageInput` SHALL accept an optional `onUploadAttachment?: (attachment: Attachment) => Promise<UploadedAttachmentResult>` prop (`UploadedAttachmentResult` from `@epam/ai-dial-chat-shared`: `{ url, name }`).

When `onUploadAttachment` is provided, the input SHALL call it immediately after each attachment is added from file picker, drag-and-drop, or clipboard paste. The input SHALL keep upload integration host-agnostic: it receives only the uploaded URL and stored name from the callback and must not know REST paths, buckets, auth/session state, generated API clients, or upload path rules.

The input SHALL store the returned `url` on the matching `Attachment.url` and the returned `name` (the name actually stored, which may differ from the original) on `Attachment.name`.

#### Scenario: Attachment enters loading state on add

- **WHEN** an attachment is added and `onUploadAttachment` is provided
- **THEN** the attachment card enters `status: RequestStatus.Loading`
- **THEN** the send action is unavailable while the upload is pending

#### Scenario: Attachment stores URL after successful upload

- **WHEN** `onUploadAttachment` resolves with a URL
- **THEN** the matching attachment transitions to `status: RequestStatus.Idle`
- **THEN** the matching attachment stores that URL and the returned stored name
- **THEN** the send action becomes available when all attachments are idle

#### Scenario: Attachment enters error state after failed upload

- **WHEN** `onUploadAttachment` rejects
- **THEN** the matching attachment transitions to `status: RequestStatus.Error`
- **THEN** the tray remains visible with retry and remove actions
- **THEN** the send action is unavailable while the failed attachment remains

#### Scenario: Retry reuploads the failed attachment

- **WHEN** the user activates retry on an error attachment
- **THEN** the input calls `onUploadAttachment` again for the same attachment
- **THEN** successful retry stores the returned URL and transitions the card back to idle

#### Scenario: Tray clears after successful send

- **WHEN** the user sends a message with uploaded attachments and `onSend` resolves successfully
- **THEN** the `AttachmentTray` is no longer rendered and the attachment list is empty

#### Scenario: Tray retained on send error

- **WHEN** `onSend` rejects
- **THEN** the original attachment list remains visible

---

### Requirement: AttachmentCard lazy-loads image previews

`AttachmentCard` (`libs/attachment-input/src/components/AttachmentCard/AttachmentCard.tsx`, which delegates image tiles to `Attachments/Image.tsx`) SHALL render image attachments through a lazy-loaded `<img>` element when `attachment.isPreviewBlocked` is not true, `attachment.type === AttachmentType.Image`, the attachment is not in `RequestStatus.Error`, and either `attachment.previewUrl` or `attachment.url` is present.

A blocked card SHALL display its localized blocked label without a loading hook, image element, raw fallback, click or download action. A supplied remove button remains available independently. For other cards the image source SHALL prefer `attachment.previewUrl` and fall back to `attachment.url`. The `<img>` SHALL use native lazy-loading (`loading="lazy"`) and asynchronous decoding (`decoding="async"`).

For a permitted pending thumbnail, `AttachmentCard` SHALL use the existing rectangular kit skeleton, theme styling and timing from `openspec/specs/loading-skeletons/spec.md`. The app SHALL supply `attachments.imageLoadingLabel` through the label contract. The card or group SHALL announce loading once. An error SHALL settle to the existing failed-preview placeholder. A policy refusal SHALL skip loading entirely.

The image load tracking SHALL be isolated in a reusable hook (`useLazyImageLoad`, `libs/attachment-input/src/hooks/useLazyImageLoad.ts`) owned by `libs/attachment-input` and SHALL not introduce host/application knowledge such as REST paths, generated clients, auth/session state, or file-storage URL rules.

#### Scenario: Refusal overrides any source
- **WHEN** a card receives `isPreviewBlocked: true`, even with a stale preview URL and a non-empty raw URL
- **THEN** it renders the blocked label with no image, skeleton, interactive preview or download control

#### Scenario: Image card uses lazy browser loading

- **WHEN** `AttachmentCard` renders a permitted image attachment with `previewUrl`
- **THEN** the rendered `<img>` uses `src={attachment.previewUrl}`
- **AND** the rendered `<img>` has `loading="lazy"` and `decoding="async"`

#### Scenario: Image card falls back to remote URL

- **WHEN** `AttachmentCard` renders an image attachment without a blocked marker, with no `previewUrl` and a non-empty `url`
- **THEN** the card renders an image thumbnail using `url` as the image source

#### Scenario: Skeleton is shown until image load completes

- **WHEN** a permitted image thumbnail is still loading after the show delay
- **THEN** the card shows a rectangular active `Skeleton`
- **WHEN** the image emits a successful load event
- **THEN** the skeleton is removed and the image is shown

#### Scenario: Failed image load keeps placeholder visible

- **WHEN** an image attachment thumbnail emits an error event
- **THEN** the card shows the settled error placeholder without an active skeleton or broken-image gap

### Requirement: Voice recording prop on ConversationInput

`ConversationInputProps` (and the inner `InputProps`) SHALL accept an optional `isAudioMessageSupported?: boolean` prop. This prop is host-injected — the lib MUST NOT compute it internally or know about DIAL Core semantics. When absent or `false`, the mic button is hidden and — unless the host separately sets `isVoiceRecordingSupported` (which defaults to `isAudioMessageSupported` and enables the add-menu "Record voice" item) — the voice bar is never rendered.

The mic button starts a dictation recording: when the host supplies `onTranscribeAudio`, the recognized text is inserted into the draft; otherwise, and always for "Record voice", the captured audio is added as an audio attachment to the message input tray (same as any locally-picked file). Transcription is host-owned through `onTranscribeAudio`; the lib calls no backend itself.

#### Scenario: isAudioMessageSupported absent — no mic button

- **WHEN** `ConversationInput` is rendered without `isAudioMessageSupported` (or with it `false`)
- **THEN** no mic button is rendered and no voice bar is ever shown

#### Scenario: isAudioMessageSupported true — mic button present

- **WHEN** `isAudioMessageSupported` is `true`
- **THEN** the mic button is rendered in the action bar

---

### Requirement: `AttachmentTray` forwards a click callback to each `AttachmentCard`

`libs/attachment-input/src/models/attachment-tray.ts` (`AttachmentTrayProps`) SHALL declare an optional `onAttachmentClick?: (id: string) => void` prop and optional `labels.clickLabel?: string` and `labels.expandLabel?: string` (on `AttachmentTrayLabels`):

- `onAttachmentClick` — Called when the user clicks or keyboard-activates a card. Receives the attachment `id`; callers that need the full `DisplayAttachment` look it up from their own attachment list by `id`.
- `labels.clickLabel` — Forwarded to each `AttachmentCard` as `labels.clickLabel`. When omitted, the card's own default applies (`'Open attachment'` for image tiles, `'Download attachment'` for file, link and pasted-text tiles).
- `labels.expandLabel` — Forwarded to each `AttachmentCard` as `labels.expandLabel`, naming a pasted-text card that `onExpand` makes interactive. When omitted, the card's default `'Expand pasted text'` applies.

`AttachmentTray.tsx` SHALL, for each rendered `AttachmentCard`:
- Pass `onAttachmentClick` directly as the `onClick` prop (both share the `(id: string) => void` signature, so no wrapper function is needed).
- Pass `clickLabel` and `expandLabel` inside the card's `labels` object, together with `removeLabel`, `retryLabel` and `uploadingLabel` (may be `undefined`; card's own default covers that case).
- Continue passing `onRemove`, `onRetry`, and `onExpand` as today — the click props are purely additive.

When `onAttachmentClick` is not provided, no `onClick` is passed to cards, and every card without an applicable `onExpand` renders as a plain, non-focusable element (see `attachment-card-click`).

`Input`, `ConversationInput` and `EditMessageInput` (in `libs/conversation-input`) SHALL each accept an optional `expandLabel?: string` prop and forward it to their `AttachmentTray` as `labels.expandLabel`, alongside `removeLabel`, `retryLabel` and `uploadingLabel`; when it is omitted the card default `'Expand pasted text'` applies. `apps/chat` SHALL pass `t(AttachmentsI18nKeys.ExpandPastedText)` (`attachments.expandPastedText`) to every composer it renders — the new-conversation composer, the active-conversation composer and the edit-message composer — so pasted tiles never announce the untranslated English default.

The same three components SHALL each accept an optional `clickLabel?: string` prop and forward it to their `AttachmentTray` as `labels.clickLabel`, naming every non-pasted card that `onAttachmentClick` makes interactive (a pasted-text card keeps `expandLabel`, because `onExpand` takes precedence). When it is omitted the card default applies (`'Open attachment'` on image tiles, `'Download attachment'` on file and link tiles). Because every `apps/chat` composer's `onAttachmentClick` opens the attachment in the canvas, `apps/chat` SHALL pass `t(ButtonsI18nKeys.OpenInCanvas)` as `clickLabel` to the new-conversation and active-conversation composers, and to the edit-message composer the same `attachmentClickLabel` `ConversationMessageItem` gives its message tiles (`t(ButtonsI18nKeys.OpenInCanvas)` when a host click handler opens the canvas, `t(AttachmentsI18nKeys.Download)` when the tile falls back to downloading) — so a composer tile is never announced as the English `'Download attachment'` while activating it opens the canvas.

#### Scenario: Tray cards are inert without `onAttachmentClick`

- **WHEN** `AttachmentTray` is rendered without `onAttachmentClick`
- **THEN** each rendered `AttachmentCard` has no `onClick` prop and is not keyboard-accessible as a button

#### Scenario: Tray cards receive click handler when `onAttachmentClick` is provided

- **WHEN** `AttachmentTray` is rendered with `onAttachmentClick` and an attachment list
- **THEN** each `AttachmentCard` receives an `onClick` prop
- **AND** activating any card invokes `onAttachmentClick` with the corresponding attachment `id`

#### Scenario: `clickLabel` is forwarded to each card

- **WHEN** `AttachmentTray` is rendered with `onAttachmentClick` and `labels={{ clickLabel: "Download file" }}`
- **THEN** each `AttachmentCard` receives `labels.clickLabel="Download file"`

#### Scenario: `expandLabel` names expandable pasted cards

- **WHEN** `AttachmentTray` is rendered with `onExpand`, a pasted-text attachment, and `labels={{ expandLabel: "Show pasted text" }}`
- **THEN** that card is a button named `"Show pasted text"`, and `Enter`/`Space` on it invoke `onExpand`

#### Scenario: The composer forwards a translated `expandLabel` to pasted cards

- **WHEN** `Input` (or `EditMessageInput`) is rendered with `expandLabel="Развернуть текст"` and the user pastes text longer than `pasteTextThreshold`
- **THEN** the resulting pasted-text card is a button named `"Развернуть текст"`, not `"Expand pasted text"`

#### Scenario: The composer forwards a translated `clickLabel` to clickable tiles

- **WHEN** `Input` (or `EditMessageInput`) is rendered with a non-pasted file attachment, `onAttachmentClick`, and `clickLabel="Открыть в холсте"`
- **THEN** that file card is a button named `"Открыть в холсте"`, not `"Download attachment"`
- **AND** a pasted-text card in the same composer is still named by `expandLabel`

#### Scenario: Existing remove and retry callbacks are unaffected

- **WHEN** `AttachmentTray` is rendered with both `onRemove` and `onAttachmentClick`
- **THEN** clicking the remove button calls `onRemove` and does NOT invoke `onAttachmentClick`

### Requirement: EditMessageInput accepts externally-supplied pending drop files

`EditMessageInput` SHALL accept two new optional props:
- `pendingDropFiles?: File[]` — files supplied from outside (e.g., page-level drag-and-drop)
- `onDropFilesConsumed?: () => void` — signals that the files have been consumed by the input

When `pendingDropFiles` changes to a non-empty array, `EditMessageInput` SHALL copy those files into its internal `pendingDropFiles` state (replacing it; the internal queue is cleared as soon as the inner `Input` consumes it) and call `onDropFilesConsumed`.

#### Scenario: External pending files appear in edit input

- **WHEN** `EditMessageInput` receives a non-empty `pendingDropFiles` prop
- **THEN** those files are added to the attachment tray in the edit input

#### Scenario: onDropFilesConsumed is called after consuming external files

- **WHEN** `EditMessageInput` processes the externally-supplied files
- **THEN** it calls the `onDropFilesConsumed` callback to allow the parent to clear its state

---

### Requirement: EditMessageInput accepts externally-supplied pending attachments

`EditMessageInput` SHALL accept two new optional props, mirroring the same-named props already on `ConversationInputProps`:
- `pendingAttachments?: Attachment[]` — already-uploaded attachments supplied by the host (e.g. selected from the DIAL file manager), awaiting insertion into the edit tray
- `onPendingAttachmentsConsumed?: () => void` — signals that the host may clear its pending queue

`EditMessageInput` SHALL forward both props unchanged to its inner `Input`, which already inserts `pendingAttachments` into the tray without invoking `onUploadAttachment` for them (see the `useAttachments` pending-attachments effect).

`EditMessageInput` SHALL also accept `onDialFileSystemClick?: () => void` and `dialFileSystemLabel?: string`, with the same contract as `ConversationInputProps`: when `onDialFileSystemClick` is absent, the "DIAL file system" menu item is not rendered.

#### Scenario: External pending attachments appear in edit input

- **WHEN** `EditMessageInput` receives a non-empty `pendingAttachments` prop
- **THEN** those attachments are added to the attachment tray in the edit input
- **THEN** `onUploadAttachment` is NOT called for them

#### Scenario: onPendingAttachmentsConsumed is called after consuming external attachments

- **WHEN** `EditMessageInput` processes the externally-supplied `pendingAttachments`
- **THEN** it calls the `onPendingAttachmentsConsumed` callback to allow the parent to clear its state

#### Scenario: DIAL file system menu item absent without a handler

- **GIVEN** `onDialFileSystemClick` is not passed to `EditMessageInput`
- **WHEN** the user opens the edit-mode attach (+) menu
- **THEN** only "Attach file" appears; "DIAL file system" is absent

---

### Requirement: EditMessageInput forwards attachment card clicks to the host

`EditMessageInputProps` SHALL accept an optional `onAttachmentClick?: (attachment: DisplayAttachment) => void` prop. When provided, this callback is forwarded to the inner `Input` as `onAttachmentClick`.

For unblocked cards, `Input` resolves the clicked card's `id` against both `prefixAttachments` (pre-existing kept attachments) and the newly-added `attachments` list, then calls the callback with the matching `DisplayAttachment`. When `onAttachmentClick` is absent, attachment cards in the edit tray are not rendered as interactive.

#### Scenario: Clicking a pre-existing attachment card invokes the callback

- **WHEN** `EditMessageInput` is rendered with `onAttachmentClick` and the user clicks a card for a permitted pre-existing attachment
- **THEN** `onAttachmentClick` is called with the matching `DisplayAttachment`

#### Scenario: Clicking a newly-added attachment card invokes the callback

- **WHEN** `EditMessageInput` is rendered with `onAttachmentClick` and the user clicks a card for a newly-added attachment
- **THEN** `onAttachmentClick` is called with the matching `Attachment` (which extends `DisplayAttachment`)

#### Scenario: Cards are inert without onAttachmentClick

- **WHEN** `EditMessageInput` is rendered without `onAttachmentClick`
- **THEN** the card roots have no keyboard or pointer activation and separate remove buttons stay usable

#### Scenario: Existing preview loses permission
- **WHEN** the image policy changes while the editor is mounted
- **THEN** the editor updates the kept card from the current host data before rendering a preview
- **AND** a blocked card never invokes the preview callback and still allows removal

### Requirement: DisplayAttachment carries an optional error reason

`DisplayAttachment` in `libs/chat-shared/src/models/chat.ts` SHALL gain an optional field `errorReason?: AttachmentErrorReason`.

`AttachmentErrorReason` SHALL be defined as a string enum in `libs/chat-shared/src/types/attachment.ts` (alongside `AttachmentType`):

```ts
export enum AttachmentErrorReason {
  /** Upload failed because the device was offline. */
  Network = 'network',
  /** File MIME type is not in the deployment's inputAttachmentTypes list. */
  UnsupportedType = 'unsupported-type',
  /** File size exceeds the configured maximum attachment size. */
  FileTooLarge = 'file-too-large',
}
```

`errorReason` is only set when `status === RequestStatus.Error`. It is `undefined` for all other statuses and for generic (non-categorised) errors.

Existing consumers of `DisplayAttachment` are unaffected — the field is optional.

#### Scenario: Error with known reason carries errorReason

- **WHEN** an attachment upload fails because the device is offline
- **THEN** `attachment.errorReason === AttachmentErrorReason.Network`
- **AND** `attachment.status === RequestStatus.Error`

#### Scenario: Error with unknown reason leaves errorReason undefined

- **WHEN** an attachment upload fails while the device is online
- **THEN** `attachment.errorReason` is `undefined`
- **AND** `attachment.status === RequestStatus.Error`

#### Scenario: Non-error attachment has no errorReason

- **WHEN** `attachment.status === RequestStatus.Idle`
- **THEN** `attachment.errorReason` is `undefined`

---

### Requirement: Input accepts a validateAttachment callback for pre-upload validation

`ConversationInputProps` (and the inner `InputProps`) in `libs/conversation-input` SHALL accept a new optional prop:

```ts
validateAttachment?: (attachment: Attachment) => AttachmentErrorReason | undefined
```

When provided, the input SHALL invoke `validateAttachment(attachment)` after each attachment is added (from file picker, drag-and-drop, or clipboard), before calling `onUploadAttachment`.

- If `validateAttachment` returns an `AttachmentErrorReason`, the attachment SHALL be placed immediately into `{ status: RequestStatus.Error, errorReason: reason }` and `onUploadAttachment` SHALL NOT be called.
- If `validateAttachment` returns `undefined`, the normal upload flow proceeds.

When `validateAttachment` is not provided, existing behaviour is unchanged.

#### Scenario: Invalid attachment bypasses upload and enters error state

- **WHEN** `validateAttachment` returns `AttachmentErrorReason.UnsupportedType` for a given attachment
- **THEN** the attachment card enters error state with `errorReason: AttachmentErrorReason.UnsupportedType`
- **AND** `onUploadAttachment` is NOT called for that attachment

#### Scenario: Valid attachment proceeds through normal upload flow

- **WHEN** `validateAttachment` returns `undefined` for a given attachment
- **THEN** `onUploadAttachment` is called as usual

#### Scenario: Missing validateAttachment prop preserves existing behaviour

- **WHEN** `ConversationInput` is rendered without `validateAttachment`
- **THEN** all attachments proceed directly to `onUploadAttachment` as before

---

### Requirement: Input suppresses text-to-attachment paste conversion when a text attachment would be rejected

`ConversationInputProps`, `InputProps`, and `EditMessageInputProps` SHALL accept optional `isAttachmentsEnabled?: boolean` and `isTextAttachmentsAllowed?: boolean` props. When absent each defaults to `true` (no change in behaviour).

The `useClipboardPaste` handler (`libs/attachment-input/src/hooks/useClipboardPaste.ts`) SHALL convert long pasted plain text into a `text/plain` attachment (`AttachmentType.Pasted`) only when both `isAttachmentsEnabled` and `isTextAttachmentsAllowed` are `true`; `Input` enforces this by passing an `Infinity` threshold to the hook otherwise. When either is `false`, the text SHALL be inserted inline into the textarea as if no threshold existed. Image clipboard items (pasted screenshots) are unaffected by either flag — they still convert to `AttachmentType.Image` attachments and proceed through the normal `validateAttachment` path.

The host app is responsible for resolving both props from the selected deployment:
- When no deployment is selected, both props are omitted (undefined → `true`), allowing conversion.
- When a deployment is selected, the host passes `isAttachmentsEnabled={isAttachmentsAllowed}` where `isAttachmentsAllowed` is derived from `selectedDeployment.inputAttachmentTypes` being non-empty, and `isTextAttachmentsAllowed={isMimeTypeAllowed('text/plain', inputAttachmentTypes)}` (`isAttachmentsAllowed` and `fileAccept` come from `useAttachmentValidation` in `@epam/ai-dial-chat-hooks`) — `true` when the list accepts `text/plain` (an explicit `text/plain` entry, the `text/*` wildcard, or a global `*` / `*/*` entry), `false` when the model accepts only other kinds of attachments (e.g. images only).

`selectedDeployment` here is the BFF's `DeploymentItemDto`, so the field is
`inputAttachmentTypes`. In a raw DIAL Core payload the same field is
`input_attachment_types` — see the note in `attachment-unsupported-type-error`.

This prevents two erroneous banners: the "Attachments not supported" notification when a user pasted a long prompt while a model with no attachment support was selected, and the "File extension not supported" notification when a model that accepts only non-text attachments (e.g. images only) auto-converted a long paste into a `text/plain` attachment that the model's own validation rejects.

#### Scenario: Long pasted text on a model without attachment support stays inline

- **WHEN** `isAttachmentsEnabled` is `false`
- **AND** the user pastes plain text longer than `pasteTextThreshold` characters
- **THEN** the text is inserted into the textarea normally
- **AND** no attachment card is created
- **AND** no "Attachments not supported" notification appears

#### Scenario: Long pasted text on a model that accepts only non-text attachments stays inline

- **WHEN** `isAttachmentsEnabled` is `true` and `isTextAttachmentsAllowed` is `false` (e.g. `inputAttachmentTypes: ['image/png']`)
- **AND** the user pastes plain text longer than `pasteTextThreshold` characters
- **THEN** the text is inserted into the textarea normally
- **AND** no attachment card is created
- **AND** no "File extension not supported" notification appears

#### Scenario: Long pasted text on a model that accepts text attachments is converted normally

- **WHEN** `isAttachmentsEnabled` and `isTextAttachmentsAllowed` are both `true` (the default, or an explicit `text/plain` / `text/*` / all-types entry in `inputAttachmentTypes`)
- **AND** the user pastes plain text longer than `pasteTextThreshold` characters
- **THEN** the text is converted to a `text/plain` attachment and shown as an attachment card
- **AND** the textarea receives no text (paste is intercepted)

#### Scenario: Pasted image is unaffected by the suppression flags

- **WHEN** either `isAttachmentsEnabled` or `isTextAttachmentsAllowed` is `false`
- **AND** the user pastes an image from the clipboard (no plain text in the clipboard)
- **THEN** the image is still converted to an `AttachmentType.Image` attachment
- **AND** the normal `validateAttachment` path runs for the image attachment

#### Scenario: No deployment selected — conversion is not suppressed

- **WHEN** `isAttachmentsEnabled` and `isTextAttachmentsAllowed` are both `undefined` (no deployment selected)
- **AND** the user pastes plain text longer than `pasteTextThreshold` characters
- **THEN** the text is converted to a `text/plain` attachment (default behaviour)

---

### Requirement: Pasted-text attachments get a content-independent `.txt` file name

When `useClipboardPaste` (`libs/attachment-input/src/hooks/useClipboardPaste.ts`) converts long pasted plain text into an `AttachmentType.Pasted` attachment, it SHALL name both the `Attachment` and its backing `File` `<pastedTextName> <YYYY-MM-DD HH-mm-ss>.txt`, where `pastedTextName` comes from `UseClipboardPasteLabels.pastedTextName` (default `'Pasted text'`). The name SHALL NOT be derived from the pasted content, so JSON, code, or any text containing characters a DIAL Core file path forbids cannot corrupt it, and the `.txt` extension lets the attachment canvas select a text previewer. The attachment card SHALL show the name without its extension.

#### Scenario: Pasted JSON produces a readable name

- **WHEN** the user pastes JSON longer than `pasteTextThreshold` characters
- **THEN** the attachment name matches `Pasted text <timestamp>.txt` and contains no characters from the pasted content
- **AND** the `File` carries the same name and the type `text/plain`

#### Scenario: Pasted-text attachment opens in the canvas preview

- **WHEN** a pasted-text attachment has been uploaded and the user opens it from the sent message
- **THEN** the attachment canvas renders its text instead of "Preview is not supported for this file"

#### Scenario: Pasted-text card omits the extension

- **WHEN** a pasted-text attachment is shown in the composer tray
- **THEN** the card label is `Pasted text <timestamp>` without `.txt`

#### Scenario: Localised prefix

- **WHEN** `labels.pastedTextName` is `'Вставленный'`
- **THEN** the attachment name is `Вставленный <timestamp>.txt`

---

### Requirement: Message length validation

The `Input` component SHALL refuse to send a message whose text length is ≥
`maxMessageLength` (default `50000`), regardless of whether attachments are supported, and
SHALL call `onMessageTooLong(length, maxMessageLength)` instead. The textarea retains its
content so the user can shorten it. `maxMessageLength` is the cap on message text and is a
separate rule from `pasteTextThreshold`, which only decides when pasted text becomes an
attachment.

When the paste-to-attachment conversion is disabled (`isAttachmentsEnabled` or
`isTextAttachmentsAllowed` is `false`) and the user pastes plain text whose length is ≥
`maxMessageLength`, the `Input` component SHALL additionally call
`onMessageTooLong(length, maxMessageLength)` at paste time. The pasted text is still
inserted inline — the component does NOT call `preventDefault`. The host app is responsible
for surfacing the error to the user (e.g. via a notification).

The paste-time warning is deliberately limited to configurations where the paste cannot
become an attachment. When the conversion is enabled, an over-threshold paste becomes an
attachment and leaves the inline text untouched, and an under-threshold paste is at most
`pasteTextThreshold` characters and so cannot reach the cap on its own. Text already in the
textarea plus a below-threshold paste can exceed the cap; that case is caught by the
send-time gate, not at paste time.

This applies to every surface that embeds `Input`:

- `ConversationInput` (used in `ConversationView` and `NewConversationComposer`)
- `EditMessageInput` (used in `ConversationMessageItem`)

#### Scenario: Send blocked when message reaches the cap and attachments are disabled

- **GIVEN** `isAttachmentsEnabled` is `false` and the textarea contains text of length ≥ `maxMessageLength`
- **WHEN** the user clicks the send button or presses the send key
- **THEN** `onMessageTooLong(length, maxMessageLength)` is called and the message is NOT sent
- **AND** the textarea retains its current content

#### Scenario: Send blocked when message reaches the cap and attachments are enabled

- **GIVEN** `isAttachmentsEnabled` is `true` and the user has typed text of length ≥ `maxMessageLength`
- **WHEN** the user clicks the send button or presses the send key
- **THEN** `onMessageTooLong(length, maxMessageLength)` is called and the message is NOT sent
- **AND** the textarea retains its current content

#### Scenario: Send allowed below the cap

- **GIVEN** the textarea contains text of length < `maxMessageLength`
- **WHEN** the user clicks the send button or presses the send key
- **THEN** `onMessageTooLong` is NOT called and the message is sent, whatever the value of `isAttachmentsEnabled`
- **AND** a length at or above `pasteTextThreshold` but below `maxMessageLength` does NOT block the send

#### Scenario: EditMessageInput Save & Submit blocked when message reaches the cap

- **GIVEN** the edit textarea contains text of length ≥ `maxMessageLength`
- **WHEN** the user clicks Save & Submit
- **THEN** `onMessageTooLong(length, maxMessageLength)` is called and the edit is NOT submitted, whatever the value of `isAttachmentsEnabled`

#### Scenario: Paste reaches the cap while attachments are disabled

- **GIVEN** `isAttachmentsEnabled` is `false`
- **WHEN** the user pastes text of length ≥ `maxMessageLength`
- **THEN** `onMessageTooLong(length, maxMessageLength)` is called and the text is inserted inline

#### Scenario: Paste reaches the cap while text attachments are not allowed

- **GIVEN** `isAttachmentsEnabled` is `true` and `isTextAttachmentsAllowed` is `false`
- **WHEN** the user pastes text of length ≥ `maxMessageLength`
- **THEN** `onMessageTooLong(length, maxMessageLength)` is called and the text is inserted inline

#### Scenario: Paste below the cap while attachments are disabled

- **GIVEN** `isAttachmentsEnabled` is `false`
- **WHEN** the user pastes text of length < `maxMessageLength`
- **THEN** `onMessageTooLong` is NOT called at paste time and the text is inserted inline normally
- **AND** this holds even when the pasted length is at or above `pasteTextThreshold`

#### Scenario: Paste over the attachment threshold while the conversion is enabled

- **GIVEN** the paste-to-attachment conversion is enabled (`isAttachmentsEnabled` and `isTextAttachmentsAllowed` both `true`)
- **WHEN** the user pastes text longer than `pasteTextThreshold`
- **THEN** the pasted text is converted to an attachment as usual and `onMessageTooLong` is NOT called at paste time

---

### Requirement: Rate-limited upload dispatching

When `addAttachments` is called with multiple files, the `Input` component SHALL dispatch uploads at a steady rate of `MAX_UPLOADS_PER_MINUTE` (100) starts per minute rather than firing all requests simultaneously. Uploads run concurrently — the rate limit controls when each upload **starts**, not how many are in flight at once.

The dispatcher fires one upload every `60000 / MAX_UPLOADS_PER_MINUTE` ms (600 ms). All started uploads run in parallel; the next dispatch slot opens after each interval regardless of whether prior uploads have completed.

The rate limiter is implemented via `runAtRate` from `libs/conversation-input/src/utils/concurrency.ts`. The constant `MAX_UPLOADS_PER_MINUTE` is defined in `libs/attachment-input/src/constants/upload.ts` and exported from `@epam/ai-dial-attachment-input`.

This is client-side upload pacing; the BFF does not enforce a matching request-rate limit. A `429` that does reach the client SHALL surface as `RequestStatus.Error` on the affected attachment card, consistent with other upload failures.

Attachments that fail `validateAttachment` are marked `RequestStatus.Error` synchronously before the dispatcher starts.

#### Scenario: Uploads are dispatched at a steady rate

- **WHEN** more than 100 files are added at once
- **THEN** uploads start one every 600 ms; at most 100 upload requests are started within any 60-second window

#### Scenario: Small batches are unaffected

- **WHEN** 100 or fewer files are added at once
- **THEN** all uploads start within 60 seconds with 600 ms spacing between each dispatch

#### Scenario: Uploads run concurrently

- **WHEN** multiple uploads are in flight
- **THEN** each upload proceeds independently without waiting for others to complete

#### Scenario: Invalid attachments are marked immediately

- **WHEN** a batch contains files that fail `validateAttachment` alongside valid files
- **THEN** invalid ones are immediately set to `RequestStatus.Error` and valid ones enter the rate-limited dispatch queue

#### Scenario: All uploads complete after the last dispatch

- **WHEN** the dispatcher has started all items
- **THEN** the process waits for all in-flight uploads to settle before resolving

#### Scenario: A 429 from the backend sets the attachment to error state

- **WHEN** the backend returns `429 Too Many Requests` for an upload request
- **THEN** the corresponding `AttachmentCard` transitions to `RequestStatus.Error` and the user can retry

---

### Requirement: Input enforces an optional maximum attachment count

`ConversationInputProps`, `InputProps`, and `EditMessageInputProps` SHALL accept optional host-injected count-limit props:

```ts
maximumAttachmentsAmount?: number
onAttachmentsLimitExceeded?: (count: number, limit: number) => void
```

When `maximumAttachmentsAmount` is a finite number greater than `0`, the input SHALL reject an entire newly added batch when the combined attachment count would exceed the limit. The combined count includes:
- attachments already in the input tray;
- pending attachments added from a native file picker, drag-and-drop, clipboard paste, or host-supplied `pendingAttachments`;
- for `EditMessageInput`, pre-existing kept attachments rendered through `prefixAttachments`.

When rejecting a batch, the input SHALL NOT add any attachment from that batch to the tray, SHALL NOT call `onUploadAttachment` for that batch, SHALL call `onAttachmentsLimitExceeded(count, limit)` when provided, and SHALL revoke any `previewUrl` object URLs created for rejected image attachments.

When `maximumAttachmentsAmount` is `undefined`, `0`, negative, or non-finite, the input SHALL treat the count as unlimited.

The lib SHALL remain host-agnostic: it must not know DIAL Core, quick apps, deployments, REST paths, notification UI, or i18n keys. The host app owns deriving the limit from the selected deployment and rendering any user-facing notification.

#### Scenario: Selected file batch exceeds limit

- **WHEN** `maximumAttachmentsAmount` is `2`
- **AND** the user selects 3 files in one native file-picker batch
- **THEN** no selected file is added to the tray
- **AND** `onUploadAttachment` is NOT called for any selected file
- **AND** `onAttachmentsLimitExceeded` is called with `count=3` and `limit=2`

#### Scenario: Existing tray attachments count toward limit

- **WHEN** the tray already contains 1 attachment
- **AND** `maximumAttachmentsAmount` is `2`
- **AND** the user selects 2 more files
- **THEN** the new batch is rejected
- **AND** the tray still contains only the original attachment
- **AND** `onAttachmentsLimitExceeded` is called with `count=3` and `limit=2`

#### Scenario: Edit-mode kept attachments count toward limit

- **WHEN** `EditMessageInput` is rendered with 2 kept attachments
- **AND** `maximumAttachmentsAmount` is `2`
- **AND** the user selects 1 additional file
- **THEN** the selected file is rejected
- **AND** `onAttachmentsLimitExceeded` is called with `count=3` and `limit=2`

#### Scenario: Empty maximum means unlimited

- **WHEN** `maximumAttachmentsAmount` is `undefined`
- **AND** the user selects any number of valid files
- **THEN** all selected files are accepted subject to MIME/type/upload validation
- **AND** no count-limit callback is called

---

### Requirement: Attachments already in the tray are re-validated when validateAttachment changes

`useAttachments` (`libs/conversation-input/src/hooks/useAttachments.ts`) SHALL re-run `validateAttachment` against every attachment already in the tray whenever the `validateAttachment` callback identity changes (e.g., because the host recomputed it after the user switched the selected model/deployment).

Attachments currently in `RequestStatus.Loading` are skipped by this re-validation pass — an in-flight upload is never interrupted.

- If `validateAttachment` now returns an `AttachmentErrorReason` for an attachment that was not already in that exact error state, the attachment SHALL transition to `{ status: RequestStatus.Error, errorReason: reason }`. This reuses the existing error-card rendering, retry-button suppression rules, and `hasBlockedAttachments` gating — no new UI or send-blocking mechanism is introduced.
- If `validateAttachment` now returns `undefined` for an attachment whose `errorReason` was `AttachmentErrorReason.UnsupportedType` or `AttachmentErrorReason.FileTooLarge`, the attachment SHALL transition back to `RequestStatus.Idle` with `errorReason` cleared. When that attachment has no `url` yet (it was never uploaded because it was invalid at add time), `useAttachments` SHALL call `onUploadAttachment` for it as part of the transition.
- Attachments with any other error reason (e.g. `AttachmentErrorReason.Network`) or with no error are left untouched by this pass beyond the unsupported-type/file-too-large checks above.
- When `validateAttachment` is not provided (`undefined`), no re-validation pass runs.

This closes the gap where a file attached while compatible with the selected model, followed by switching to a model that no longer supports that file's type, previously left the attachment silently valid until send failed.

#### Scenario: Switching to an incompatible model flags an already-attached file

- **WHEN** a PDF attachment is idle and uploaded under a model that allows PDFs
- **AND** the user switches to a model whose `inputAttachmentTypes` no longer include `application/pdf`
- **THEN** the attachment card transitions to `status: RequestStatus.Error` with `errorReason: AttachmentErrorReason.UnsupportedType`
- **AND** the send action becomes unavailable
- **AND** the retry button is not rendered on that card

#### Scenario: Switching back to a compatible model clears the error and uploads if needed

- **WHEN** an attachment is in `status: RequestStatus.Error` with `errorReason: AttachmentErrorReason.UnsupportedType` and no `url`
- **AND** the user switches to a model whose `inputAttachmentTypes` include that attachment's MIME type
- **THEN** the attachment transitions to `status: RequestStatus.Idle` with `errorReason` cleared
- **AND** `onUploadAttachment` is called for that attachment

#### Scenario: In-flight uploads are not disturbed by a model switch

- **WHEN** an attachment is in `status: RequestStatus.Loading`
- **AND** the selected model changes while the upload is still pending
- **THEN** the re-validation pass leaves that attachment's status untouched

#### Scenario: Unrelated error reasons are not cleared by re-validation

- **WHEN** an attachment is in `status: RequestStatus.Error` with `errorReason: AttachmentErrorReason.Network`
- **AND** the selected model changes to one that supports the attachment's MIME type
- **THEN** the attachment remains in `status: RequestStatus.Error` with `errorReason: AttachmentErrorReason.Network`

---

### Requirement: Full attachment tray bleeds to the inline-end edge without moving the controls

The `Input` wrapper SHALL keep `p-4` (16 px on all sides) whatever the attachment count, so the action row — model selector, microphone and Send button — stays in place as attachments are added. When 7 or more new attachments are present, the `AttachmentTray` alone SHALL extend into the wrapper's inline-end padding (`-me-4`; the tray has no explicit width, so it stretches into the margin) so its cards scroll to the edge.

#### Scenario: Controls stay in place with 7 or more attachments

- **WHEN** 7 or more new attachments are present
- **THEN** the input wrapper still uses `p-4`
- **AND** the attachment tray carries `-me-4` and spans the wrapper's inline-end padding

#### Scenario: Tray stays inside the padding with fewer than 7 attachments

- **WHEN** 6 or fewer new attachments are present
- **THEN** the attachment tray does not extend into the wrapper's padding

---

### Requirement: Retry button is suppressed for non-retryable error reasons

`AttachmentCard` SHALL NOT render the retry button when `attachment.errorReason` is `AttachmentErrorReason.UnsupportedType` or `AttachmentErrorReason.FileTooLarge`, even if an `onRetry` prop is provided.

For all other error states (no `errorReason`, or `errorReason === AttachmentErrorReason.Network`) the retry button continues to render when `onRetry` is present.

#### Scenario: Retry hidden for unsupported-type error

- **WHEN** `AttachmentCard` renders with `status: RequestStatus.Error` and `errorReason: AttachmentErrorReason.UnsupportedType`
- **THEN** the retry button is not rendered
- **AND** the remove button is still rendered

#### Scenario: Retry shown for network error

- **WHEN** `AttachmentCard` renders with `status: RequestStatus.Error` and `errorReason: AttachmentErrorReason.Network` and `onRetry` is provided
- **THEN** the retry button is rendered

#### Scenario: Retry shown for generic error (no reason)

- **WHEN** `AttachmentCard` renders with `status: RequestStatus.Error` and `errorReason` is `undefined` and `onRetry` is provided
- **THEN** the retry button is rendered

---

### Requirement: Native file picker restricts selectable types via an accept hint

`Input`, `ConversationInput`, and `EditMessageInput` in `libs/conversation-input` SHALL accept an optional `fileAccept?: string` prop.

When provided, the component SHALL apply the value verbatim as the `accept` attribute on its native `<input type="file">` element (the device file picker opened by the "Attach file" action). When absent or empty, no `accept` attribute is applied and the native picker offers every file type.

The lib SHALL treat `fileAccept` as an opaque, host-resolved string. It MUST NOT compute the value from deployment data, MIME lists, or DIAL Core semantics — the host app resolves the selected deployment's supported types (via `mimeTypesToFileAccept` over `inputAttachmentTypes`) and passes the finished `accept` string in.

Because the browser `accept` attribute is only a selection hint (the user can still switch the OS dialog to "All files"), this requirement is complementary to and does NOT replace the `validateAttachment` post-pick validation, which continues to gate every added file.

#### Scenario: accept attribute is applied to the native picker

- **WHEN** `ConversationInput` is rendered with `fileAccept="image/*,application/pdf"`
- **THEN** the hidden `<input type="file">` used by the "Attach file" action has `accept="image/*,application/pdf"`

#### Scenario: no accept attribute when prop is absent

- **WHEN** `ConversationInput` is rendered without `fileAccept`
- **THEN** the hidden `<input type="file">` has no `accept` attribute and every file type remains selectable

#### Scenario: edit-message picker honours the accept hint

- **WHEN** `EditMessageInput` is rendered with `fileAccept="image/*"`
- **THEN** its native `<input type="file">` has `accept="image/*"`

#### Scenario: post-pick validation still runs for forced selections

- **WHEN** `fileAccept` is provided and the user overrides the OS dialog to pick an unsupported file
- **THEN** `validateAttachment` is still invoked for that file and rejects it as before

### Requirement: Input defaults to the stacked two-row layout

By default (`actionRowLayout` omitted or `ActionRowLayout.Stacked`) the `Input` component SHALL render the textarea on its own full-width row above the action bar (`+` button, tools chips when present, model selector, send/stop, mic). Message length, visual line count, tool list and attachment count SHALL NOT change the layout. The only single-row layout is the host opt-in `actionRowLayout={ActionRowLayout.Inline}` (add button, textarea and footer actions on one `flex-nowrap` line, tool chips on their own row above), which applies from the desktop breakpoint up unless `isInlineActionRowAllowedBelowDesktop` is `true`; no app host in this repo passes it today.

The input wrapper SHALL NOT declare a minimum height; its height SHALL follow its content.

Consequently `Input` SHALL NOT reorder or re-wrap its children per breakpoint. DOM order SHALL be the visual order — textarea container, `+` button, tools chips, trailing actions — with no `order-*` or `desktop:flex-nowrap` overrides (the inline layout instead renders the add cluster before the textarea in DOM order).

#### Scenario: Empty input renders two rows

- **WHEN** `Input` is rendered with the default `actionRowLayout`, an empty message, no attachments, and no tools
- **THEN** the textarea occupies its own row above the row holding the `+` button and model selector
- **AND** the same layout is rendered at a mobile viewport and at a desktop viewport

#### Scenario: Layout does not change as the message grows

- **WHEN** the user types text that wraps onto a second visual line, or inserts an explicit newline
- **THEN** the layout is unchanged — the textarea was already on its own row and stays there
- **AND** the action controls do not move

#### Scenario: Attachments do not change the layout

- **WHEN** one or more files are attached
- **THEN** the `AttachmentTray` is rendered above the textarea row
- **AND** the textarea remains on its own row above the action bar

#### Scenario: Tools chips render on their own row

- **WHEN** the deployment exposes tools and at least one chip is visible
- **THEN** the chips render in a row between the textarea row and the trailing action controls
- **AND** the trailing action controls stay at the end of the action row

#### Scenario: Textarea renders when the action bar is hidden

- **WHEN** `Input` is rendered with `hideActionBar` and an empty message
- **THEN** the textarea is rendered inside the bordered box
- **AND** the action bar row is not rendered
