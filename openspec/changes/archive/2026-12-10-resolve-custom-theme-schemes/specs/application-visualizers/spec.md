## MODIFIED Requirements

### Requirement: `SEND_GROUPED_VISUALIZE_DATA` payload shape

The grouped request payload SHALL match the `GroupedAttachmentsData` type published by
`@epam/ai-dial-shared`:

```ts
interface GroupedAttachmentsData {
  attachments: AttachmentItem[];
  layout: CustomVisualizerDataLayout;
}

interface AttachmentItem {
  url: string;
  mimeType: string;
  visualizerData: CustomVisualizerData;
}
```

Each claimed attachment SHALL contribute one `AttachmentItem` whose `url` is an
**absolute** URL and whose `mimeType` is the attachment's own `contentType`.
`AttachmentItem` order SHALL follow the attachments' order on the message.

The URL MUST be absolute, not host-relative: the payload is posted into a
cross-origin iframe, where a relative path resolves against the visualizer's own
origin. Producing one is host knowledge, so the payload builder receives a
`resolveAbsoluteUrl(attachment)` callback rather than constructing URLs itself; the
app composes it from its existing DIAL-file resolver plus the page origin, and passes
an already-absolute external URL through unchanged.

A claimed attachment the callback returns `undefined` for SHALL NOT appear in the
payload, and the host SHALL return it to the ordinary attachment tray — an attachment
that is in neither the payload nor the tray would vanish from the message. The builder
therefore reports which claimed attachments it used, and the host derives the tray
list from the full attachment list minus those. When the callback resolves none of
them, no inline surface renders and every attachment stays a tile.

The top-level `layout` SHALL carry `width`, `height`, and `mobileHeight` from the
registry entry plus the active `themeId` and its resolved `colorScheme`. As with `SEND_VISUALIZE_DATA`,
`CustomVisualizerDataLayout` MUST NOT carry `accessToken`, `providerId`, or
`logInHint`.

The grouped request SHALL be sent exactly once per mounted frame, after
`READY_TO_INTERACT` resolves. It SHALL NOT be re-sent when attachments are appended
during streaming.

#### Scenario: One item per claimed attachment, in order

- **WHEN** the host sends `SEND_GROUPED_VISUALIZE_DATA` for a message with three claimed attachments
- **THEN** `payload.attachments` has three items in the message's attachment order
- **AND** each item's `mimeType` equals its attachment's own `contentType`

#### Scenario: URLs are absolute

- **WHEN** a claimed attachment's stored URL is a DIAL-relative resource path
- **THEN** the `AttachmentItem.url` sent to the iframe is absolute, carrying the page's own scheme and host rather than a host-relative path

#### Scenario: A claimed attachment with no resolvable URL returns to the tray

- **WHEN** an entry claims two attachments and the host can resolve an absolute URL for only one of them
- **THEN** the payload carries just the resolved attachment
- **AND** the unresolved one renders as an ordinary attachment tile
- **AND** the inline surface still renders

#### Scenario: No claimed attachment resolves

- **WHEN** the host can resolve an absolute URL for none of the claimed attachments
- **THEN** no inline surface renders
- **AND** every attachment renders as an ordinary tile

#### Scenario: Layout carries theme and sizing, never identity

- **WHEN** the host sends `SEND_GROUPED_VISUALIZE_DATA`
- **THEN** `payload.layout.themeId` equals the current theme id from the host's theme context
- **AND** `payload.layout.colorScheme` equals the resolved scheme from the host's theme context
- **AND** `payload.layout` contains no `accessToken`, `providerId`, or `logInHint` field

#### Scenario: Streaming does not re-send

- **WHEN** further attachments are appended to the message while the response streams
- **THEN** the mounted frame is not torn down
- **AND** no second `SEND_GROUPED_VISUALIZE_DATA` is sent
