## MODIFIED Requirements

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
