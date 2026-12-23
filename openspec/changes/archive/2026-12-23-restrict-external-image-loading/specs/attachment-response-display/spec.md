## MODIFIED Requirements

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
