# Proposal: inline HTML widgets

## Why

An agent that already has its data can answer with a ready HTML page (a report,
a chart, a filled template from one of its skills), but today that page reaches
the user only as an attachment tile that has to be clicked and opened in the
canvas (issue #9984). MCP Apps give an inline UI, but they need an MCP server
that runs, holds logic and serves resources. Rendering a static or
self-contained HTML answer inline gives most of that experience at the cost of
one generated file.

## Problem

- An assistant attachment has no way to say "show me in the message". The DIAL
  attachment (`MessageAttachment` in `libs/chat-shared/src/models/chat.ts`)
  carries `type`, `title`, `data`, `url` and reference fields only.
- The chat already renders HTML safely, but only in the canvas
  (`libs/attachment-canvas/src/components/HtmlContent/HtmlContent.tsx`), and it
  recognises HTML by file extension only (`isHtmlPreviewable` in
  `libs/attachment-canvas/src/utils/content.ts`). A `text/html` attachment whose
  title has no `.html` falls through to the Unsupported panel.
- The inline frame the user knows from MCP Apps exists twice already:
  `McpAppInlinePreview` (`libs/mcp-apps`) and `InlineGroupedVisualizer`
  (`libs/attachment-canvas`), whose header comment says it copies the MCP one.
  A third copy for HTML would make the drift worse.

## Solution

- **Contract for agents.** An assistant attachment whose `type` is
  `text/html;profile=dial-inline` is an inline HTML widget. The MIME parameter
  follows the MCP Apps precedent (`text/html;profile=mcp-app`), needs no change
  to the DIAL API or DIAL Core, and an older client still sees a plain HTML
  attachment.
- **Inline rendering.** When the feature is on, the chat renders each such
  attachment of a finished assistant message inside the message, in the same
  frame as an MCP App inline preview: optional title (the attachment title),
  "Open in canvas" (the MCP maximize action) and "Download". The attachment's
  tile is not shown in the attachment tray while the widget renders it; the
  tile comes back when the widget is not rendered at all (flag off, or HTML
  larger than the existing 1 MiB inline limit).
- **Isolation, not sanitizing.** The HTML runs unchanged in the existing
  HTML-preview isolation: a sandboxed iframe with an opaque origin, served
  through the BFF bootstrap page (`GET /api/v1/files/html-preview-frame`) with
  the existing HTML-preview CSP (`createHtmlPreviewCspHeader` in
  `apps/chat-api/src/config/csp.ts`): no network calls, no forms, no nested
  frames, no access to the chat's cookies, storage, DOM or API. The same HTML
  opened in the canvas behaves the same way.
- **Height.** The frame follows its content's height, between 100px and
  `60dvh`, and scrolls inside above that. The bootstrap page measures the
  content; the chat accepts the size only from its own frame and always clamps
  it.
- **Feature flag.** `features.inlineHtmlWidgets`, env
  `INLINE_HTML_WIDGETS_ENABLED`, default `false`, local-only for security policy
  (as `features.visualizerSendMessages`).
- **One frame for three surfaces.** The frame chrome moves into a shared
  `InlinePreviewFrame` in `@epam/ai-dial-attachment-canvas`, and both
  `McpAppInlinePreview` and `InlineGroupedVisualizer` switch to it with no
  visible change, before the HTML widget is built on it.
- **MIME parameters handled once.** A shared helper in
  `@epam/ai-dial-chat-shared` splits a MIME string into its base type and
  parameters, so existing exact comparisons keep working for a type with
  parameters, and `text/html` routes to the HTML viewer without needing an
  extension.
- **Loading skeleton.** The widget body fetches the HTML text from the BFF
  (`/api/v1/files/download`); while it loads, the body shows a kit skeleton.

### Alternatives considered

| Option | Verdict |
| --- | --- |
| A new attachment field (e.g. `display: "inline"`) | Rejected: changes the DIAL API contract, which needs DIAL Core; the MIME parameter carries the same signal with a precedent. |
| Sanitize the HTML (DOMPurify) and render it in the page | Rejected: removes scripts, so charts and tabs stop working, and a sanitizer bypass becomes an XSS on the chat origin. Isolation is what Claude, ChatGPT and the MCP Apps spec rely on. |
| Render through the MCP App sandbox (`apps/mcp-app-sandbox`, own origin) | Rejected for now: needs that deployment for a feature that has no network needs, and its CSP is deliberately open. Kept as the path if the shared-process risk in design.md becomes a problem. |
| Render on the chat origin with `srcdoc` and `allow-same-origin` | Rejected: the pattern behind the published Open WebUI and LibreChat account takeovers. |
| Preview fenced ```` ```html ```` blocks of plain models | Out of scope (see Non-goals). |

## Non-goals

- No bridge from the widget to the chat: no `sendPrompt`, no tool calls, no
  model context updates.
- No preview of ```` ```html ```` code blocks in plain model answers.
- No download button for MCP Apps.
- No external script CDNs and no network access for widgets.
- No change to DIAL Core or the DIAL API schema.
- No separate sandbox origin for widgets (see design.md, Risks).
- No viewport-based lazy mounting; widgets mount like MCP inline previews do.

## Capabilities

### New Capabilities

- `inline-html-widgets`: the `dial-inline` marker, the feature flag, when and
  how an inline HTML widget renders in an assistant message, its isolation,
  height limits, actions, loading and error states.

### Modified Capabilities

- `attachment-response-display`: attachments rendered as inline HTML widgets are
  excluded from the plain attachment tray, as visualizer-claimed attachments
  are.
- `attachment-canvas-html-viewer`: an attachment whose MIME base type is
  `text/html` routes to the HTML viewer even when neither its name nor its URL
  has an `.html`/`.htm` extension.

## Impact

- **Libs.** `libs/chat-shared` (MIME helper, inline-widget predicate),
  `libs/attachment-canvas` (`InlinePreviewFrame`, `HtmlInlinePreview`,
  auto-height, routing fix), `libs/mcp-apps` (`McpAppInlinePreview` on the
  shared frame), `libs/chat-hooks` (picking inline widgets out of a message's
  attachments). Libs get the HTML text through a resolver callback and the
  actions through callbacks; the BFF URL, the flag, i18n and canvas opening stay
  in `apps/chat`. The shared-frame refactor touches two existing libs: it is
  scope added on purpose and lands as its own slice with no visible change.
- **App.** `apps/chat` gets a thin `MessageHtmlInlinePreview` in
  `ConversationMessageItem`, following `MessageMcpAppPreview`
  (`apps/chat/src/components/ConversationView/message/MessageMcpAppPreview.tsx`).
- **BFF.** `apps/chat-api`: the flag (registry entry, env), and the
  `html-preview-frame` bootstrap learns to report its content height. No new
  endpoint, no OpenAPI change.
- **i18n.** New strings: the widget's load error, its actions-group name, and
  its iframe title fallback. "Download", "Loading" and "Opened in canvas" reuse
  existing keys.
- **Docs.** `docs/mcp-apps.md` (shared frame), `apps/chat-api/README.md` (env
  var, bootstrap), `docs/architecture.md` (new cross-lib component), lib READMEs,
  and a new `docs/inline-html-widgets.md` with the contract for agent authors.

## Rollback and compatibility

Not breaking. With the flag off (the default) the chat behaves as today, apart
from two invisible changes: the shared frame under MCP and visualizer previews,
and `text/html` attachments without an extension opening in the HTML viewer
instead of the Unsupported panel. Rollback is turning the flag off; reverting
the change removes the code without data migration, because nothing is stored.

## Acceptance criteria

- With `INLINE_HTML_WIDGETS_ENABLED` unset, an attachment with type
  `text/html;profile=dial-inline` shows as a tile, exactly as a `text/html` one
  does today.
- With `INLINE_HTML_WIDGETS_ENABLED=true`, after the assistant message finishes,
  each such attachment shows inline in a frame like the MCP App preview, with
  its title when it has one, "Open in canvas" and "Download", and its tile is
  not shown.
- Script in the widget runs, but it cannot read the chat's cookies or storage,
  call `fetch`/XHR, submit a form, open a popup or navigate the chat page.
- A widget whose content is 300px tall shows at 300px; one whose content is
  5000px tall shows at `60dvh` and scrolls inside; "Open in canvas" shows it in
  full.
- While the HTML text loads, the frame body shows a skeleton announced as
  loading; a failed load shows an error in the frame body, and "Open in canvas"
  and "Download" stay available.
- A `text/html` attachment titled `report` (no extension) opens in the HTML
  viewer, not the Unsupported panel.
- MCP App and visualizer inline previews look and behave exactly as before.
