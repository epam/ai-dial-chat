# Spec Delta

## ADDED Requirements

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
