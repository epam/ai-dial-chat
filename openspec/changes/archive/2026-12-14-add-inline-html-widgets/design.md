# Design: inline HTML widgets

## Context

See proposal.md for the motivation. The pieces this design builds on:

- **HTML in the canvas.** `HtmlContent`
  (`libs/attachment-canvas/src/components/HtmlContent/HtmlContent.tsx`) renders
  HTML in an iframe with `sandbox="allow-scripts"` (no `allow-same-origin`).
  Content with a DIAL URL loads directly from `GET /api/v1/files/download`,
  which `applyHtmlPreviewHeaders`
  (`apps/chat-api/src/common/utils/html-preview-headers.ts`) serves with
  `createHtmlPreviewCspHeader` (`apps/chat-api/src/config/csp.ts`). Content
  without a URL goes through the bootstrap page `HTML_PREVIEW_FRAME_DOCUMENT`
  (`apps/chat-api/src/files/html-preview-frame.ts`), which receives the HTML by
  `postMessage` (`HTML_PREVIEW_FRAME_RENDER_MESSAGE`) and `document.write`s it,
  keeping the bootstrap's response CSP.
- **HTML text.** `resolveHtmlCanvasContent` and the text resolvers in
  `libs/chat-hooks/src/files/attachment-canvas.ts` fetch attachment text
  through the BFF with an LRU cache and a 1 MiB gate (`HTML_SRCDOC_SIZE_LIMIT`).
- **Inline frames.** `McpAppInlinePreview`
  (`libs/mcp-apps/src/components/McpAppInlinePreview/McpAppInlinePreview.tsx`)
  and `InlineGroupedVisualizer`
  (`libs/attachment-canvas/src/components/InlineGroupedVisualizer/InlineGroupedVisualizer.tsx`)
  each draw the same chrome: rounded bordered card, header with optional title
  and a ghost-icon toolbar, an "opened in canvas" placeholder, an error state
  and a `LiveRegion`. `libs/mcp-apps` depends on `libs/attachment-canvas`, not
  the other way round.
- **Message slots.** `ConversationMessageItem`
  (`apps/chat/src/components/ConversationView/ConversationMessageItem.tsx`)
  renders `MessageVisualizerSlot` and `MessageMcpAppPreview` in the assistant
  bubble's `afterContent`, and `useGroupedVisualizer`
  (`apps/chat/src/hooks/conversation/useGroupedVisualizer.ts`) already removes
  claimed attachments from the tray.
- **Flags.** Registry entries in
  `apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`,
  env classes in `apps/chat-api/src/config/env/`, and `useFeatureFlag` in
  `apps/chat/src/context/AppConfigContext.tsx`. `features.visualizerSendMessages`
  is the closest model: boolean, client-visible, default `false`,
  `localOnlyKey(LocalOnlyReason.SecurityPolicy)`.
- **Core.** DIAL Core stores and serves files with their stored content type and
  no sandbox headers (`DownloadFileController`), so the chat never frames a Core
  URL directly; everything goes through the BFF. Core is not changed.

## Goals / Non-Goals

**Goals:**

- One isolation model for HTML in the inline widget and in the canvas.
- One frame component for MCP, visualizer and HTML inline previews.
- Logic in libs, `apps/chat` limited to wiring (flag, `t()`, URLs, canvas,
  download).

**Non-Goals:**

- A widget-to-chat bridge, a CDN allowlist, process isolation, lazy mounting by
  viewport (see proposal.md, Non-goals).

## Decisions

### D1. Marker: a MIME parameter, `text/html;profile=dial-inline`

An attachment is an inline widget when its MIME base type is `text/html` and its
`profile` parameter is `dial-inline` (parameter names and values compared
case-insensitively, whitespace ignored). Any other parameters are ignored.

- *Why:* no DIAL API or Core change; MCP Apps use the same form
  (`text/html;profile=mcp-app`); a client that ignores parameters still sees
  HTML.
- *Alternative:* a new attachment field. Cleaner as a typed signal, but a DIAL
  API change. Rejected.
- *Consequence:* this is the first DIAL attachment type with parameters, and
  chat code compares MIME strings exactly (`getAttachmentTypeFromMime`,
  `findVisualizerForMime`, `MIME_TYPE_RESOLVERS`). A single helper,
  `parseMimeType(value) => { baseType, params }` in
  `libs/chat-shared/src/utils/mime-type.ts`, is used wherever a MIME type is
  compared, and `isInlineHtmlWidgetMime(type)` sits next to it. The download
  keeps the attachment's stored content type; the file name gets `.html` when
  the title has no extension.

### D2. Isolation: the existing opaque-origin preview, unchanged CSP

The widget HTML runs in an iframe with `sandbox="allow-scripts"` and no
`allow-same-origin`, so its origin is opaque (`"null"`): it cannot read the
chat's cookies, storage or DOM, and its requests carry no chat credentials. The
iframe loads the BFF bootstrap page, whose response carries
`createHtmlPreviewCspHeader` unchanged: inline scripts and styles only,
`connect-src`, `form-action`, `frame-src`, `worker-src` and `base-uri` set to
`'none'`, images, styles, fonts and media allowed from `https:`.

- *Why the same CSP as the canvas:* "Open in canvas" shows the same HTML; a
  stricter inline policy (for example `img-src` without `https:`) would make
  images vanish inline and appear in the canvas. The policy is already reviewed
  and documented in `apps/chat-api/README.md`.
- *Accepted risk of `img-src https:`:* a widget can request an image from any
  host, which tells that host the widget was opened and the viewer's IP. It can
  send nothing it did not already contain: it has no chat data. Same as the
  canvas today.
- *No sanitizing:* the HTML is rendered as the agent produced it. A sanitizer
  would break scripted widgets and would not add a boundary that the opaque
  origin does not already give.
- *No popups or top navigation:* the sandbox omits `allow-popups`,
  `allow-top-navigation*`, `allow-forms` and `allow-modals`.

### D3. Always render through the bootstrap page

Unlike the canvas, the inline widget never sets the iframe `src` to the
download URL. It fetches the HTML text through the host's text resolver (the
same LRU cache and 1 MiB gate as `resolveHtmlCanvasContent`) and hands it to
the bootstrap page.

- *Why:* the bootstrap is the only document we control inside the opaque
  origin, so it is the only place that can measure the content height (D4).
- *Fallback:* text over 1 MiB, or an attachment with no text source, is not
  rendered inline; the attachment stays a tile (D7).

### D4. Height: content height, clamped to 100px .. `50dvh`

The render message gains an optional `reportSize: true`. When it is set, the
bootstrap appends a small measuring script after the written HTML. The script
observes the document with `ResizeObserver` and posts
`{ type: 'dial-html-preview:size', height }` to its parent, throttled to one
message per animation frame. The type is a shared constant in
`libs/attachment-canvas/src/constants/html-preview.ts`, kept in sync with the
bootstrap as `HTML_PREVIEW_FRAME_RENDER_MESSAGE` already is.

The widget accepts a size message only when `event.source` is its own iframe's
`contentWindow` and `height` is a finite positive number, and sets the frame
height to `clamp(height, 100px, 50dvh)`. Above the limit the iframe keeps its
own scrolling.

- *Why measure in the bootstrap, not trust the content:* the widget's own
  scripts run in the same document and can post a fake height; the clamp makes
  that harmless (no larger than `50dvh`, no smaller than 100px).
- *Why these limits:* `60vh` is the cap of the markdown code block
  (`libs/chat-shared/src/components/MarkdownRenderer/CodeBlock/CodeBlock.tsx`),
  the closest "long content inside a message" precedent, and the skill editor
  uses a `50dvh` mobile height; this widget takes a tighter `50dvh` (the product
  owner's choice) so a long report does not push the conversation out of view,
  and `dvh` handles mobile browser chrome; 100px is the MCP inline preview's
  minimum body height. One relative rule fits desktop and mobile.
- *No size yet:* until the first accepted size message, and for good if none
  arrives, the frame body is at the 100px minimum and the content scrolls inside.
  The measuring script is appended after the agent's HTML, so markup that
  swallows it (an unclosed `<script>`, `<style>`, `<textarea>` or `<!--`) leaves
  the widget at the minimum height.
- *The listener:* one `message` listener per widget, removed on unmount, that
  ignores everything not from its own frame. The host page gets no other new
  listener. A host `message` listener that trusts any sender is how a
  sandboxed preview escapes into the host page, so the `event.source` check is
  tested.
- *Alternative:* fixed height like the visualizer registry (400px). Rejected:
  wastes space for small widgets and cuts long ones without a hint.

### D5. One frame: `InlinePreviewFrame` in `@epam/ai-dial-chat-shared`

`InlinePreviewFrame` draws the chrome only: root card (border, radius,
background, `isBorderless`), header with an optional title and a toolbar of
caller-supplied actions, a body that shows either the caller's content, an
"opened in canvas" placeholder or an error message, and an always-mounted
`LiveRegion` for status text. It takes `*Colors` (`--ipf-*` variables),
`*ClassName` typography props with kit defaults, and labels as props. It does
not know MCP, visualizers or HTML.

- `InlineGroupedVisualizer` and `McpAppInlinePreview` are rebuilt on it in a
  first slice with no visible change. Their public props, `dial-*` class names
  and CSS variables stay as they are and are mapped onto the frame's; their
  existing tests must pass unchanged.
- `libs/chat-shared` is the home because both `libs/attachment-canvas` and
  `libs/mcp-apps` already depend on it and it already holds shared UI
  building blocks. The frame is exported from the package root; it has no heavy
  imports (kit, one icon, react).
- *Why not `libs/attachment-canvas` (the first plan):* `McpAppInlinePreview`
  lazy-imports `@epam/ai-dial-attachment-canvas/mcp-app-renderer`, and Nx treats
  the root and that subpath as one project, so a static value import of the
  frame from the same package fails `@nx/enforce-module-boundaries` ("static
  imports of lazy-loaded libraries are forbidden"). Found while implementing
  slice 2.
- *Alternatives:* a new lib for the frame (rejected: one component does not
  justify a package); passing the renderer loader into `McpAppInlinePreview`
  from the host (rejected: changes its public props).

### D6. `HtmlInlinePreview` in `@epam/ai-dial-attachment-canvas`

`HtmlInlinePreview` = `InlinePreviewFrame` + an inline-mode iframe + D4. Props:
`title?`, `loadHtml: () => Promise<string | null>` (the host's resolver), the
bootstrap URL, `onOpenInCanvas`, `onDownload`, `isOpenedInCanvas`, labels,
colors, typography, `maxHeight` (default `'50dvh'`) and `minHeight` (default
`100`). States: loading (skeleton, D9), ready, error (load failed), opened in
canvas, too large (`loadHtml` resolved `null`: calls `onUnavailable` so the host
shows the tile).

The iframe part reuses `HtmlContent`'s bootstrap handshake rather than a second
copy: the handshake (wait for load, post the render message, guard the source)
moves into a hook shared by both, `useHtmlPreviewFrame`.

### D7. Picking widgets in a message (lib), wiring (app)

`partitionInlineHtmlWidgets(attachments)` in `libs/chat-hooks` returns
`{ widgets, rest }` from a message's display attachments, ignoring reference-only
attachments and keeping the order. The app hook `useInlineHtmlWidgets`
(`apps/chat/src/hooks/conversation/useInlineHtmlWidgets.ts`) applies it only when
the flag is on and the message is not streaming (`ConversationView` reads
`useFeatureFlag('inlineHtmlWidgets')` and passes it down as a prop, so the item
and its specs need no config provider; the hook also requires the host's
canvas handler, because "Open in canvas" has no meaning without one),
keeps a widget in the tray when `HtmlInlinePreview` reports `onUnavailable`, and
passes the rest to `AssistantMessageBubble`, after the visualizer partition.
`MessageHtmlInlinePreview`
(`apps/chat/src/components/ConversationView/message/MessageHtmlInlinePreview.tsx`)
follows `MessageMcpAppPreview`: it fills labels with `t()`, passes the
bootstrap URL (`DIAL_HTML_PREVIEW_FRAME_URL`), the text resolver, the existing
download action and the existing open-in-canvas handler. Several widgets in one
message render in attachment order, one under another, after the MCP preview.

### D8. Feature flag

Registry key `features.inlineHtmlWidgets`, env `INLINE_HTML_WIDGETS_ENABLED` in
`apps/chat-api/src/config/env/client-ui.env.ts` (boolean, default `false`),
visibility `client`, `localOnlyKey(LocalOnlyReason.SecurityPolicy)`, as
`features.visualizerSendMessages`. Only `apps/chat` reads it; libs take the
result as "render or not".

### D9. Loading skeleton

One loading source per widget: the HTML text from `/api/v1/files/download`.
While it loads the frame body (at its 100px minimum) shows one kit
`SkeletonShimmer` timed by `useSkeletonTiming`, announced through the frame's
`LiveRegion` with `loadingLabel`; the header (title and actions) stays real.
The app passes `t(BasicI18nKeys.Loading)`. MCP keeps its spinner: switching it
is not part of this change.

### D10. Strings

New keys in `AttachmentCanvasI18nKeys`
(`apps/chat/src/constants/i18n-keys/attachment-canvas.ts`):
`attachmentCanvas.inlineHtmlLoadErrorLabel` ("Failed to load HTML content"),
`attachmentCanvas.inlineHtmlActionsLabel` ("HTML content actions") and
`attachmentCanvas.inlineHtmlFrameTitle` ("HTML content", the iframe title when
the attachment has none). Reused: `ButtonsI18nKeys.OpenInCanvas`,
`ButtonsI18nKeys.Download`, `BasicI18nKeys.Loading` and
`AttachmentCanvasI18nKeys.OpenedInCanvasLabel`. RTL: the frame uses logical properties already; no directional icons
are added.

## Risks / Trade-offs

- **[Identical widgets]** `DisplayAttachment.id` is derived from the attachment's
  content, so two byte-identical widgets in one message share an id: both show
  "Opened in canvas" when either is open in the canvas, and one reporting
  `onUnavailable` hides both. → Accepted; an agent has no reason to return the
  same widget twice in one message.
- **[Shared process]** An opaque-origin iframe served from the chat's own site
  may share the renderer process with the chat; an endless loop in a widget can
  freeze the tab, and inline widgets start without a click, including in shared
  conversations. → Known limitation, same mechanism as the canvas today. The
  flag is off by default. If it becomes a problem, render widgets from the MCP
  App sandbox origin (`apps/mcp-app-sandbox`), which gets its own process.
- **[Tracking pixel]** `img-src https:` lets a widget signal that it was opened.
  → Same as the canvas; the widget holds no chat data.
- **[Fake chat UI]** A widget can draw something that looks like chat controls.
  → It is confined to its bordered frame with the chat's own header; it cannot
  draw outside it, navigate the page or submit forms.
- **[Viewport units in content]** Content sized by the frame's own viewport
  (`min-height: 100vh`, `height: 100%` on the root) makes the measured height
  depend on the frame height, so the widget stays at the 100px minimum or grows
  to `50dvh` instead of following its content. The clamp keeps it bounded. →
  Not fixable on the host side; documented for agent authors in
  `docs/inline-html-widgets.md`.
- **[Size flip]** The 1 MiB gate is known only after the fetch, so an oversized
  widget shows a skeleton and then turns into a tile. → Rare, and the same
  limit the canvas applies.
- **[Many widgets]** A long conversation with many widgets runs many iframes.
  → Same as MCP previews; viewport-based mounting is a possible follow-up.
- **[Refactor regressions]** Moving two existing previews onto a shared frame
  could change them. → Its own slice, existing tests unchanged, class names and
  CSS variables preserved.

## Migration Plan

Ship with the flag off. Operators enable `INLINE_HTML_WIDGETS_ENABLED=true`.
Rollback is unsetting it. No stored data changes.

## Open Questions

None that change the specs or tasks.
