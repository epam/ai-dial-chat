# attachment-response-display Specification

## Purpose

How user-sent and assistant-generated attachments are mapped to display models and rendered in message bubbles, without leaking the DIAL API shape into UI components.

## Requirements

---

### Requirement: Attachment types do not leak DIAL API shape into UI components

`libs/chat-shared/src/models/chat.ts` SHALL define:
- `MessageAttachment` interface with `title: string` and optional `index?: number`, `type?: string` (absent in some streamed runtime payloads), `data?: string`, `url?: string`, `reference_type?: string`, `reference_url?: string`
- `DisplayAttachment` interface with `id: string`, `name: string`, `contentType: string`, `type: AttachmentType`, `status: RequestStatus`, and optional `errorReason?: AttachmentErrorReason`, `previewUrl?: string`, `isPreviewBlocked?: boolean`, `playUrl?: string`, `url?: string`, `referenceUrl?: string`, `referenceContentType?: string`, `data?: string`
- `Attachment` interface extending `DisplayAttachment` with `file: File` for browser-selected files that can be encoded and sent
- `Message` interface with optional `custom_content?: MessageCustomContent`, where `MessageCustomContent` carries optional `attachments?: MessageAttachment[]`

`libs/chat-shared/src/types/attachment.ts` SHALL define `AttachmentType` with at minimum: `File`, `Image`, `Audio`, `Prompt`, `Pasted`.

#### Scenario: MessageAttachment with data field

- **WHEN** a `MessageAttachment` object is constructed with `type`, `title`, and `data`
- **THEN** it satisfies the `MessageAttachment` interface without TypeScript errors

#### Scenario: Message with no attachments

- **WHEN** a `Message` is constructed without `custom_content`
- **THEN** `message.custom_content` is `undefined` and the type is satisfied

### Requirement: API attachment DTO maps to display model in the app

`libs/chat-hooks/src/files/attachment-dto-to-display.ts` SHALL export `attachmentDtoToDisplayAttachment(dto: MessageAttachment, resolvers: AttachmentDisplayResolvers): DisplayAttachment`, a thin wrapper over the pure `chat-shared` mapper (see the `attachment-display-mapping` capability), that:
- Sets `id` to the first identifying value the DTO carries: `url ?? data ?? title`
- Sets `name` to `dto.title`
- Sets `contentType` to `dto.type`, except for a reference-only DTO, where it is inferred as described in the `attachment-display-mapping` capability
- Does not create or require a browser `File` object for display-only response attachments
- Sets `type` via `getAttachmentTypeFromMime(dto.type)`: `AttachmentType.Image` when `dto.type` starts with `image/`, `AttachmentType.Audio` when it starts with `audio/`, otherwise `AttachmentType.File` — except that a DTO carrying both `url` and `reference_url` with no `reference_type` maps to `AttachmentType.Link`
- Sets `status` to `RequestStatus.Idle`
- Preserves `dto.url` as `url` and `dto.reference_url` as `referenceUrl` when present, and keeps inline `dto.data` as `data` for non-image, non-audio attachments
- Keeps the reference MIME type in `referenceContentType` as described in the `attachment-display-mapping` capability
- Sets `previewUrl` for image attachments from the injected `resolvers.resolvePreviewUrl` when `dto.url` is present, honoring a refusal with `isPreviewBlocked: true` and no preview, retaining raw fallback only for legacy absent or undefined results, or to a `data:${type};base64,${data}` URL when only inline image `data` is present
- Sets `playUrl` for audio attachments from the injected `resolvers.resolvePlayUrl` when `dto.url` is present, falling back to `dto.url` itself, or to a `data:` URL built from inline audio `data`

The URL resolution is injected rather than imported — `apps/chat` supplies a policy-aware resolver for image previews and `resolveAttachmentDownloadUrl` for audio playback — so the mapper stays host-agnostic.

#### Scenario: Image attachment with data gets previewUrl

- **WHEN** `attachmentDtoToDisplayAttachment` is called with a `MessageAttachment` of type `image/png` with non-empty `data` and no `url`
- **THEN** the returned `DisplayAttachment` has `type: AttachmentType.Image` and a `previewUrl` starting with `data:image/png;base64,`

#### Scenario: Image attachment with URL keeps URL and resolves preview

- **WHEN** `attachmentDtoToDisplayAttachment` is called with a `MessageAttachment` of image type and an approved non-empty `url` and no `reference_url`
- **THEN** the returned `DisplayAttachment` has `type: AttachmentType.Image`
- **AND** the original `url` is preserved on `DisplayAttachment.url`
- **AND** `previewUrl` contains the resolved display/download URL for the image thumbnail

#### Scenario: Rejected image retains its metadata
- **WHEN** an image URL fails the chat policy
- **THEN** its display model keeps the original URL and identifier, sets `isPreviewBlocked` and omits `previewUrl`
- **AND** reloading the same DTO evaluates the current policy again

#### Scenario: Audio attachment gets type Audio and playUrl

- **WHEN** `attachmentDtoToDisplayAttachment` is called with a `MessageAttachment` of type `audio/mpeg` with a downloadable DIAL `files/` URL and no `reference_url`
- **THEN** the returned `DisplayAttachment` has `type: AttachmentType.Audio`
- **AND** the original `url` is preserved on `DisplayAttachment.url`
- **AND** `playUrl` is set to a `/api/v1/files/download?...` URL derived from `url`

#### Scenario: Audio attachment with data field gets playUrl as data-URI

- **WHEN** `attachmentDtoToDisplayAttachment` is called with a `MessageAttachment` of type `audio/mpeg` and a non-empty `data` (no `url`)
- **THEN** the returned `DisplayAttachment` has `type: AttachmentType.Audio`
- **AND** `playUrl` starts with `data:audio/mpeg;base64,`

#### Scenario: Non-image, non-audio file gets no previewUrl or playUrl

- **WHEN** called with a `MessageAttachment` of type `application/pdf`
- **THEN** the returned `DisplayAttachment` has `type: AttachmentType.File`, `previewUrl` is `undefined`, and `playUrl` is `undefined`

#### Scenario: Response attachment has no local file

- **WHEN** `attachmentDtoToDisplayAttachment` is called with any `MessageAttachment`
- **THEN** the returned `DisplayAttachment` does not include a `file` property

### Requirement: `UserMessageBubble` renders user-sent attachments above text

`libs/conversation-messages/src/components/MessageBubble/UserMessageBubble.tsx` SHALL accept an optional `attachments?: DisplayAttachment[]` display prop. When non-empty, it SHALL render an `AttachmentGroup` above the message text. The group SHALL be read-only: no remove button, and no retry button unless the optional `onAttachmentRetry` prop is supplied (`apps/chat` does not supply it). API attachment DTOs SHALL be mapped to `DisplayAttachment[]` before reaching this component.

The group SHALL be end-aligned (cards packed to the trailing edge via a logical `ms-auto` / `items-end` column) and capped at `max-w-[640px]`, so it wraps to further rows instead of scrolling horizontally.

#### Scenario: User bubble with attachments shows tray above text

- **WHEN** `UserMessageBubble` is rendered with two attachments and a text body
- **THEN** the `AttachmentGroup` appears before the text content in the DOM

#### Scenario: User bubble without attachments shows no group

- **WHEN** `attachments` is `undefined` or empty
- **THEN** no `AttachmentGroup` is rendered

#### Scenario: User bubble attachments are read-only

- **WHEN** the group is rendered in a user bubble
- **THEN** no remove (×) or retry (↺) buttons are shown

#### Scenario: User bubble attachments are end-aligned

- **WHEN** the text bubble is wider than the attachment cards
- **THEN** the attachment cards are packed against the trailing edge

#### Scenario: User bubble attachments wrap instead of scrolling

- **WHEN** a user message has more attachments than fit the capped width
- **THEN** the group wraps to a further row rather than scrolling horizontally

---

### Requirement: `AssistantMessageBubble` renders assistant-generated attachments below text

`libs/conversation-messages/src/components/MessageBubble/AssistantMessageBubble.tsx` SHALL accept the same optional `attachments?: DisplayAttachment[]` display prop. When non-empty, it SHALL render an `AttachmentGroup` below the message text. The group SHALL be read-only (no `onRemove`; `onRetry` is only wired from the optional `onAttachmentRetry` prop, which `apps/chat` does not supply).

The component SHALL also accept an optional `onAttachmentClick?: (attachment: DisplayAttachment) => void` callback prop. When provided, clicking an actionable `AttachmentCard` in the tray SHALL call this callback. This callback is the shared entry point for both the tray's direct click and the citation popup's "Preview" button — the app passes the same handler to both.

Audio attachments (`type === AttachmentType.Audio`) SHALL be filtered out while the message is streaming (`isStreaming === true`), because a half-written audio attachment is not playable. Once streaming ends they appear as ordinary file tiles — the card renders no inline `<audio>` element (see the `attachment-input-lib` capability); playback is reached through the card's click action.

#### Scenario: Assistant bubble with attachments shows tray below text

- **WHEN** `AssistantMessageBubble` is rendered with two attachments and a text body
- **THEN** the `AttachmentGroup` appears after the text content in the DOM

#### Scenario: Assistant bubble without attachments shows no group

- **WHEN** `attachments` is `undefined` or empty
- **THEN** no `AttachmentGroup` is rendered

#### Scenario: Audio attachment hidden during streaming

- **WHEN** `AssistantMessageBubble` is rendered with an audio attachment and `isStreaming` is `true`
- **THEN** the audio attachment card is not rendered

#### Scenario: Audio attachment shown after streaming ends

- **WHEN** `isStreaming` transitions to `false` for a message that has an audio attachment
- **THEN** the audio attachment renders as a standard file tile, with no `<audio>` element in the DOM

#### Scenario: Citation popup "Preview" triggers the same attachment handler

- **WHEN** the user clicks "Preview" in the citation popup for a permitted cited attachment
- **THEN** `onAttachmentClick` is called with the `DisplayAttachment` derived from the annotation's `body.source.attachment`
- **AND** the same visual preview behavior is produced as when clicking the attachment card directly

#### Scenario: Blocked image has no preview action
- **WHEN** a blocked attachment appears in the tray or a citation
- **THEN** neither surface offers an image preview or dispatches the blocked image to an open handler

### Requirement: Reference-only attachments are excluded from the plain attachment tray

`apps/chat/src/components/ConversationView/ConversationMessageItem.tsx` SHALL exclude any `MessageAttachment` for which `isReferenceOnlyAttachment` (see `attachment-reference-links` capability) is `true` — i.e. `url == null && reference_url != null` — from the array passed to `attachmentDtosToDisplayAttachments` before it reaches `AssistantMessageBubble`'s `AttachmentGroup`.

Attachments that carry a `url` (with or without a `reference_url`) SHALL continue to be included in the tray unchanged.

#### Scenario: Reference-only attachment does not render a tray tile

- **WHEN** an assistant message's `custom_content.attachments` contains an entry with `reference_url` set and no `url`
- **THEN** the `DisplayAttachment[]` passed to `AttachmentGroup` does not include an entry for it

#### Scenario: File attachment with a url still renders a tray tile

- **WHEN** an assistant message's `custom_content.attachments` contains an entry with `url` set (with or without `reference_url`)
- **THEN** the `DisplayAttachment[]` passed to `AttachmentGroup` includes an entry for it, unchanged from current behavior

---

### Requirement: `Conversation` page passes attachments to message bubbles

`apps/chat/src/components/ConversationView/ConversationMessageItem.tsx` (rendered per message by `ConversationView`) SHALL map each message's API attachment DTOs to `DisplayAttachment[]` with `attachmentDtosToDisplayAttachments(..., attachmentDisplayResolvers)` (resolvers from `apps/chat/src/utils/attachment-display-resolvers.ts`) before passing them as the `attachments` prop to `MessageBubble`, which renders `UserMessageBubble` or `AssistantMessageBubble` by role. The normal (non-editing) render passes the filtered list described by the two exclusion requirements in this spec (`nonReferenceDisplayAttachments`, minus any visualizer-claimed attachments) for both roles; only the edit-mode `Suspense` fallback bubble and the message editor's `initialAttachments` receive the unfiltered `allDisplayAttachments`.

#### Scenario: Persisted user message with attachments renders cards

- **WHEN** the conversation history contains a user `Message` with `custom_content.attachments`
- **THEN** the `UserMessageBubble` for that message renders one `AttachmentCard` per attachment
- **AND** image attachment cards use the lazy image preview behavior defined by `conversation-input-attachments`

#### Scenario: Persisted assistant message with attachments renders cards

- **WHEN** the conversation history contains an assistant `Message` with `custom_content.attachments`
- **THEN** the `AssistantMessageBubble` for that message renders one `AttachmentCard` per attachment
- **AND** image attachment cards use the lazy image preview behavior defined by `conversation-input-attachments`

### Requirement: Attachments claimed by an application visualizer are excluded from the plain attachment tray

`apps/chat/src/components/ConversationView/ConversationMessageItem.tsx` SHALL exclude
every successfully resolved `DisplayAttachment` claimed by a matched `ApplicationVisualizer` (see the
`application-visualizers` capability) from the array passed to
`AssistantMessageBubble`'s `attachments` prop, so a claimed attachment never renders as
a tray tile alongside the inline visualizer that already displays it.

The exclusion applies **after** the existing reference-only exclusion and uses the same
`nonReferenceDisplayAttachments` value as its input, so both filters compose rather than
competing.

Attachments the visualizer does not claim SHALL continue to be included in the tray
unchanged, in their original order. A claimed attachment for which the host could not
resolve a URL (absent from `resolveGroupedVisualizerCanvasContent`'s `resolved` list)
stays in the tray. This includes images refused by the host, which retain their blocked state.

When no registry entry matches the message's effective deployment id, the array passed
to the bubble SHALL be the policy-checked non-reference list without further filtering.

#### Scenario: Claimed attachment does not render a tray tile

- **WHEN** an assistant message's effective deployment id matches a registry entry that claims and resolves one of its attachments
- **THEN** the `DisplayAttachment[]` passed to `AttachmentGroup` does not include an entry for it
- **AND** the inline grouped visualizer renders it instead

#### Scenario: Unclaimed attachments keep their tiles and order

- **WHEN** the matched entry declares `contentType` and the message also carries attachments of other types
- **THEN** those attachments appear in the tray in their original relative order

#### Scenario: No matched entry leaves the tray untouched

- **WHEN** the message's effective deployment id is absent from the registry
- **THEN** the `DisplayAttachment[]` passed to `AttachmentGroup` matches the policy-checked non-reference list

#### Scenario: Reference-only exclusion still applies

- **WHEN** a message carries a reference-only attachment and its deployment matches an entry that omits `contentType`
- **THEN** the reference-only attachment is excluded from the tray as it is today
- **AND** it is not claimed by the visualizer, because it has no resolvable `url`

#### Scenario: Refused image claimed by a visualizer
- **WHEN** the registry matches a blocked image by MIME type or claims every URL
- **THEN** the image stays in the tray as a blocked tile without being forwarded to the frame

### Requirement: Attachments rendered as inline HTML widgets are excluded from the plain attachment tray

When the `inline-html-widgets` capability renders an attachment inline, the chat
SHALL exclude that attachment from the array passed to `AssistantMessageBubble`'s
`attachments` prop, so it never shows as a tray tile next to the widget that
already displays it.

The exclusion applies after the reference-only exclusion and after the
application-visualizer exclusion, so the filters compose. Attachments that are
not inline widgets SHALL stay in the tray unchanged, in their original order.

An inline-widget attachment SHALL stay in the tray as an ordinary tile when it is
not rendered inline: the `inlineHtmlWidgets` feature is off, the message is
still streaming, or the widget reported that it cannot render the content (no
text source, or text over the 1 MiB inline limit). State ownership: the app hook
`useInlineHtmlWidgets` (`apps/chat/src/hooks/conversation/useInlineHtmlWidgets.ts`)
owns the partition and the per-attachment "unavailable" state.

#### Scenario: Inline widget does not render a tray tile

- **WHEN** the feature is on and a finished assistant message carries an attachment of type `text/html;profile=dial-inline` that renders inline
- **THEN** the attachments passed to the bubble do not include it
- **AND** the inline widget renders it instead

#### Scenario: Other attachments keep their tiles and order

- **WHEN** the same message also carries a PDF and a plain `text/html` attachment
- **THEN** both appear in the tray in their original relative order

#### Scenario: Feature off keeps the tile

- **WHEN** `INLINE_HTML_WIDGETS_ENABLED` is unset and the message carries a `text/html;profile=dial-inline` attachment
- **THEN** the attachments passed to the bubble are exactly what they are without this change, and the attachment shows as a tile

#### Scenario: Oversized widget falls back to a tile

- **WHEN** the feature is on and the widget's HTML text is larger than 1 MiB
- **THEN** no widget is shown for it and the attachment shows as a tray tile
