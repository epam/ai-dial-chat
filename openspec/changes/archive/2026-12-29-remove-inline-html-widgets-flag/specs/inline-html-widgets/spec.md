# Spec Delta

## MODIFIED Requirements

### Requirement: Inline widgets render in the finished assistant message

The chat SHALL render each inline-widget attachment of an
assistant message inside that message's bubble, below the message text and
after the MCP App inline preview, one widget per attachment in attachment
order. A widget SHALL NOT be rendered while the message is still streaming; the
attachment SHALL appear as a widget once the message finishes.

The same applies to a message loaded from history and to a shared or published
conversation the user opens.

State ownership: `useInlineHtmlWidgets`
(`apps/chat/src/hooks/conversation/useInlineHtmlWidgets.ts`) decides which
attachments render as widgets; the lib function `partitionInlineHtmlWidgets`
(`libs/chat-hooks`) splits a message's display attachments and has no knowledge
of message state.

#### Scenario: Widget appears after the message finishes

- **WHEN** an assistant message with a `dial-inline` attachment is streaming
- **THEN** no widget is shown for it while streaming
- **AND** the widget appears when the message finishes

#### Scenario: Several widgets keep their order

- **WHEN** a finished message has two `dial-inline` attachments, A then B
- **THEN** widget A is shown above widget B

#### Scenario: History renders widgets

- **WHEN** the user opens a conversation whose earlier assistant message carries a `dial-inline` attachment
- **THEN** that message shows the widget

### Requirement: MCP App, visualizer and HTML inline previews share one frame

`@epam/ai-dial-chat-shared` SHALL export an `InlinePreviewFrame` component
that draws the inline frame (card, header with optional title and actions, body
with content, opened-in-canvas and error states, live region), taking all
strings through a `*Labels` prop with English defaults, colors through a
`*Colors` prop and typography through `*ClassName` props with kit defaults.
`McpAppInlinePreview` (`libs/mcp-apps`), `InlineGroupedVisualizer` and the new
`HtmlInlinePreview` (`libs/attachment-canvas`) SHALL render through it. The MCP
App and visualizer previews SHALL keep their public props, public `dial-*`
class names, CSS variables, appearance and behavior.

Libraries SHALL receive host knowledge only through props: `HtmlInlinePreview`
takes the bootstrap URL, a `loadHtml` resolver and `onOpenInCanvas` /
`onDownload` / `onUnavailable` callbacks, and never builds an `/api` path. The object and function props the app passes to these memoized
components SHALL be memoized.

#### Scenario: Existing previews unchanged

- **WHEN** an MCP App inline preview and a visualizer inline preview render after this change
- **THEN** the roles, accessible names, class names and existing tests of their controls and regions are unchanged
- **AND** the only additions are the frame's own empty, visually hidden status region and layout utilities that do not alter the rendered result

#### Scenario: Lib stays host-agnostic

- **WHEN** the `libs/attachment-canvas` and `libs/chat-hooks` sources are searched for `/api/`
- **THEN** neither the inline widget code nor `partitionInlineHtmlWidgets` contains it

### Requirement: Agent authors have a documented contract

The repository SHALL document, for agent authors, how to return an inline HTML
widget: the attachment `type` `text/html;profile=dial-inline`, `url` (a DIAL
file) or `data` (base-64 encoded text), the 1 MiB limit (1,048,576 characters after decoding), the isolation rules (no network,
inline scripts and styles only, `https:` images, styles and fonts allowed), the
height limits (including that viewport units such as `100vh`, and `height: 100%`
on the root, make the widget follow the frame instead of its content, so authors
should avoid them).
It lives in `docs/inline-html-widgets.md`, linked from `docs/README.md` and
`docs/architecture.md`.

#### Scenario: Contract is findable

- **WHEN** an agent author reads `docs/inline-html-widgets.md`
- **THEN** it describes the `dial-inline` profile and the limits as listed above
- **AND** it names no environment variable or feature flag

## REMOVED Requirements

### Requirement: Inline HTML widgets are behind an off-by-default feature flag

**Reason**: Inline HTML widgets are always available. The team removed the `INLINE_HTML_WIDGETS_ENABLED` variable and the `features.inlineHtmlWidgets` registry key; the isolation in "Widget HTML runs isolated from the chat" is the only protection, and an operator has no switch.

**Migration**: Delete `INLINE_HTML_WIDGETS_ENABLED` from the environment configuration; it no longer has any effect. A `text/html;profile=dial-inline` attachment of an assistant message now renders inline everywhere.
