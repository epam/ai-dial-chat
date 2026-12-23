## MODIFIED Requirements

### Requirement: Reference-only attachments render as a citation-style chip row on the assistant message

`apps/chat/src/components/ConversationView/ConversationMessageItem.tsx` SHALL, for assistant messages:
- Compute `referenceGroups` with `getReferenceAttachmentGroups` on reference-only attachments after excluding image sources refused by the current policy. Recompute on changes to the attachments or policy. This processing lives in `apps/chat/src/hooks/conversation/useMessageAttachments.ts`.
- Exclude reference-only dtos (per `isReferenceOnlyAttachment`) from the array passed to `attachmentDtosToDisplayAttachments` before it reaches the `AttachmentTray`.
- When `referenceGroups.length > 0`, render one `CitationDropdown` per group in a wrapping flex row, prepended to the existing `afterContent` slot (ahead of stage/error content), passing:
  - `group` — the `AnnotationGroup`.
  - `onOpenInBrowser` — a handler that extracts `annotation.body.source.attachment` and calls `openAnnotationAttachment`.
  - no `onPreview` (Preview is not applicable to these chunks — see `citation-card` capability).
- Reuse the same `useCitationCard()` instance and `CitationCardProvider` already established for inline citations in this component — no second provider is created.

**i18n**: none new — reuses existing `CitationsI18nKeys`.
**RTL**: the chip row uses a logical flex-wrap layout (`flex flex-wrap gap-2`); no directional-only styling.
**Accessibility**: each chip inherits `CitationMarker`'s existing `aria-label` (`citations.marker.ariaLabel`) and the popup's existing `role="dialog"`/`aria-modal`.
**Feature flag**: none.

#### Scenario: Reference-only attachment no longer appears in the plain tray

- **WHEN** an assistant message's `custom_content.attachments` contains one entry with `reference_url` and no `url`
- **THEN** no `AttachmentCard` for that entry is rendered inside the `AttachmentTray`

#### Scenario: Reference chip opens the citation popup

- **WHEN** the user clicks the rendered chip for a reference group
- **THEN** the `CitationCard` popup opens showing the group's title/quote and a single "Open in browser" button (no "Preview" button)

#### Scenario: Message with only file attachments renders no reference row

- **WHEN** an assistant message's `custom_content.attachments` are all `url`-bearing (no `reference_url`-only entries)
- **THEN** `referenceGroups` is empty and no chip row is rendered

#### Scenario: An image reference loses approval
- **WHEN** a reference-only image loses permission while a separate article remains in the same message
- **THEN** the chip for the refused image disappears and the article remains available
- **AND** neither image preview nor browser fallback occurs for the refused image
