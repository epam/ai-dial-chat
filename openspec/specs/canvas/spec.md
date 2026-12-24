# canvas Specification

## Purpose

The canvas side panel: its chrome, open and auto-close behavior, layout, and the content-type routing that picks a viewer.

## Capability: canvas

### Overview

The `AttachmentCanvas` side panel opens to the right of the main conversation area when a user activates an attachment. It renders file content in a resizable, closeable panel that stays alongside the conversation. Content type is resolved from the `DisplayAttachment` and passed to the panel as a typed payload.

Ownership note used throughout this document: the dispatch hook and every renderer live in `libs/attachment-canvas`; the content resolvers live in `libs/chat-hooks` and are host-agnostic — the genuinely app-specific parts (DIAL URL construction, auth) are injected into them as an `AttachmentCanvasUrlResolvers` object. `apps/chat/src/hooks/attachment/useAttachmentCanvasResolvers.ts` is the only app-side piece: it returns `{ resolvers, options }`, where `resolvers` is a `UseOpenAttachmentCanvasResolvers` object (`resolveImageContent`, `resolveTextContent`, `resolveMarkdownContent`, `resolveCodeContent`, `resolveHtmlContent`, `resolvePdfContent`, `resolveOoxmlContent`, `resolveJsonContent`, `resolveVisualizerContent`, `resolveReferencePdfContent`, `resolveContentUrl`, `hasTextSource`) binding each `@epam/ai-dial-chat-hooks` resolver to the app's `attachmentCanvasUrlResolvers`, and `options` is `{ customVisualizers, themeId, onBeforeOpen }`; callers pass both to `useOpenAttachmentCanvas(resolvers, options)`. Where this document names a `resolveXCanvasContent` resolver, its real signature therefore takes that URL-resolvers argument in addition to the attachment.

---

### Panel chrome

#### Open triggers

| Surface | Where in the codebase | Behavior |
|---|---|---|
| `MessageBubble` (user message) | `ConversationView.tsx` → `handleMessageAttachmentClick` | Open canvas |
| `MessageBubble` (assistant message) | `ConversationView.tsx` → `handleMessageAttachmentClick` | Open canvas |
| `CollapsedGroup` stage attachments | `ConversationMessageItem.tsx` via `onAttachmentClick` | Open canvas |
| `ConversationInput` tray (new message) | `ConversationRoute.tsx` → `handleAttachmentClick` | Open canvas |
| `EditMessageInput` tray | `ConversationView.tsx` → `handleInputAttachmentClick` | Open canvas |
| `ConversationSourcesPanel` (attachment card) | `ConversationSourcesPanel.tsx` → `handleAttachmentClick` | Open canvas if previewable (closes source panel), fall back to anchor-download if `openAttachmentCanvas` returns `false` |
| `ConversationSourcesPanel` (source link) | `ConversationSourcesPanel.tsx` → `handleSourceClick` | Builds a `DisplayAttachment` from `QuotationSource` (`url`, `title`, `contentType`); opens canvas if previewable (closes source panel); falls back to `window.open` for web URLs or anchor-download for DIAL file IDs when `openAttachmentCanvas` returns `false` |

#### Open behavior

1. User activates an attachment card.
2. `useOpenAttachmentCanvas` (`libs/attachment-canvas/src/hooks/useOpenAttachmentCanvas/useOpenAttachmentCanvas.ts`) resolves content from the `DisplayAttachment` (fetching file bytes if needed).
3. Hook calls `openCanvas(content, fileName, attachmentId)` from `useAttachmentCanvas()`. For message attachments, `attachmentId` is a message-scoped composite key (`` `${messageIndex}:${attachment.id}` ``, built by `ConversationView.tsx`) rather than the raw `DisplayAttachment.id` — `id` alone is derived from content and can recur across different messages. Other callers (edit-message tray, `ConversationSourcesPanel`) omit the override and get the raw `attachment.id` default.
4. `AttachmentCanvasContext` updates `isOpen = true`, `content`, `fileName`, and `attachmentId`. The context treats `attachmentId` as an opaque key — it has no knowledge of the composite-key format.
5. `AttachmentCanvasContainer` (rendered in `app.tsx` on a conversation route when `isAttachmentsManagerEnabled`, and on the file manager route `/files` regardless of that feature) re-renders the panel open.
6. `ConversationView.tsx` reads `attachmentId` back from `useAttachmentCanvas()` and passes it to each `ConversationMessageItem` as `selectedAttachmentKey`. Each `ConversationMessageItem` strips its own `` `${index}:` `` prefix (or renders `undefined` if the key doesn't match its own message index) before forwarding a message-scoped `selectedAttachmentId` through `MessageBubble` → `AttachmentGroup`, so only the tile that actually opened the canvas renders selected, even if another message has an attachment with the same content-derived `id` (see `attachment-input-lib` spec, "AttachmentCard, AttachmentGroup, and MessageBubble support a selected-tile visual state").

#### Auto-close

The canvas closes when the URL `pathname` changes (conversation switch, catalog navigation, new chat). Implemented via a `useEffect` keyed on `pathname` in `apps/chat/src/hooks/conversation-panel/useConversationPanelRouteState.ts` (called from `app.tsx` with `onCloseCanvas: closeCanvas`), which calls `onCloseCanvas()` on every `pathname` change.

#### Layout

- **Position**: right edge of the conversation layout, or of the file manager page when the user chooses Preview there (`apps/chat/src/app/app.tsx`). Always on the physical right regardless of text direction — a viewer panel is not a directional element.
- **Header**: file name (truncated) on the start side; action buttons + close icon button on the end side.
- **Download button**: shown only when `onDownload` is provided **and** `isDownloadable(content)` is `true`. `isDownloadable` returns `false` for `content.type === Unsupported` when `url` is `null`, `true` when `url` is present; and always `false` for `content.type === Error` with `errorType === Forbidden` (see "Error rendering" below).
- **Close button**: calls `onClose` (`closeCanvas`).
- **Resizability**: enabled on desktop, disabled on mobile (`isMobile` prop from `useIsMobile()`).
- **Width defaults**: ~50% of the room the navigation sidebar leaves on desktop (the maximum panel width plus the minimum content area), full viewport on mobile. 600 px min. The canvas persists no width of its own between sessions, but when it replaces the open sources panel on tablet or desktop it opens at the width the user resized that panel to (see "A canvas that replaces the sources panel keeps the width the user gave the panel"). On the file manager page (`/files`) the app passes `minWidth` 400 px and opens the panel at about 33% of the viewport, kept between 400 and 640 px and under the maximum panel width (`resolveCanvasWidth` in `apps/chat/src/utils/canvas-width.ts`; the bounds are in `apps/chat/src/constants/layout.ts`). `AttachmentCanvasContainer` forwards an optional `minWidth` to `AttachmentCanvas` for this.
- **Resize constraint shared with sidebar**: both `AttachmentCanvas` and `ConversationSourcesPanel` derive their `maxWidth` from the shared `usePanelMaxWidth(minContentAreaWidth)` hook exported from `@epam/ai-dial-chat-hooks`, reactive to window resize. The app passes `MIN_CONTENT_AREA_WIDTH` (400 px, from `apps/chat/src/constants/layout.ts`) so the chat area always retains that much space; for the canvas, `app.tsx` adds the desktop navigation sidebar's current width (`getNavigationSidebarWidth` in `apps/chat/src/utils/canvas-width.ts`: 336 px expanded, 72 px collapsed, none on mobile), so the canvas re-targets its width when the user toggles the sidebar. The reserved width is a host decision and is therefore a parameter, not a constant baked into the hook. The sidebar has its own `minWidth` of 312 px; the canvas has a separate `minWidth` of 600 px, which the `/files` route lowers to 400 px.
- **Both panels**: `ConversationSourcesPanel` and `AttachmentCanvas` are mutually exclusive — opening either one closes the other. The primary path is synchronous: `useOpenAttachmentCanvas` calls the host-supplied `onBeforeOpen?.()` option before `openCanvasLoading`/`openCanvas` for `Image`, `File`, `Pasted` and `Prompt` attachments (never for `Audio`), before any async content resolution, so panels disappear on click rather than after the file fetch completes. The app's `onBeforeOpen` (from `useAttachmentCanvasResolvers`) is `closeSourcesPanel()`. `SourcesSidebarToggle` calls `closeCanvas()` synchronously before `handleOpen()` for the reverse direction. A `useEffect` in `useConversationPanelRouteState` that watches `isCanvasOpen` closes the sources panel for the few call sites that call `openCanvas` directly (citation preview, collapsed stage attachments).
- **Navigation sidebar**: The canvas SHALL NOT collapse the navigation sidebar (`isPanelOpen`, managed by `ConversationPanelContext`), and expanding the sidebar SHALL NOT close the canvas — only the user's toggle changes the sidebar (see `navigation-sidebar`). Both stay open side by side; the canvas's width bound leaves the sidebar its room.

#### i18n

Canvas-specific strings are in `AttachmentCanvasI18nKeys` (`apps/chat/src/constants/translation-keys.ts`). The panel-chrome and body labels `app.tsx` passes to `AttachmentCanvasContainer` include:

| Key | en.json value |
|---|---|
| `AriaLabel` | `"Attachment preview"` |
| `CloseLabel` | `"Close attachment preview"` |
| `DownloadLabel` | `"Download attachment"` |
| `UnsupportedLabel` | `"Preview is not supported for this file"` |
| `LoadErrorLabel` | `"Failed to load file"` |
| `ForbiddenErrorLabel` | `"You don't have permission to access this file"` |
| `HtmlFrameBlocked` | `"This page cannot be displayed in preview"` |
| `HtmlOpenInNewTab` | `"Open in new tab"` |
| `HtmlViewSource` | `"View source"` |
| `HtmlViewRendered` | `"View rendered"` |
| `PdfThumbnailsLabel` / `PdfShowThumbnailsLabel` / `PdfHideThumbnailsLabel` / `PdfPageNumberLabel` | `"Thumbnails"` / `"Show thumbnails"` / `"Hide thumbnails"` / `"Page number"` |
| `PdfContentLoadingLabel` / `PdfContentErrorLabel` | `"Loading the PDF viewer…"` / `"Failed to load the PDF viewer"` |
| `CodeContentLoadingLabel` / `CodeContentErrorLabel` | `"Loading syntax highlighting…"` / `"Failed to load syntax highlighting"` |
| `XlsxFormulaLabel` | `"Formula"` |
| `OoxmlHighlightsLabel` / `OoxmlHighlightNavigatedLabel` | `"Cited locations"` / `"Scrolled to the cited location"` |

Copy, table and retry labels come from the shared `ButtonsI18nKeys` instead: `CopyText`, `CopyAsMarkdown`, `CopyAsJson` and `Copied` for the copy buttons, `Copy`/`Copied`/`DownloadAsCsv` for the standalone table, `Retry` for the PDF and code retry buttons, and `Reload` for the MCP App reload button.

Lib-level string props use English defaults and are overridden by the app via `AttachmentCanvasContainer`.

#### Accessibility

- `SidebarPanel` renders with `role="complementary"` and `aria-label` from the `ariaLabel` prop.
- `inert` is set on the panel (`inert={!isOpen}`) when closed, which removes it from the accessibility tree and keyboard focus without the `aria-hidden` focus-trap risk.
- Close, download, and copy buttons carry `aria-label` strings passed as props.
- Keyboard: all header buttons are reachable via Tab.

#### RTL

- The panel is physically right-anchored. No logical-property flip is needed for the chrome.
- Header content (file name and action buttons) uses `start`/`end` layout — no physical direction classes.

#### Feature flag

The canvas is not gated by `ENABLED_FEATURES`, but `app.tsx` renders `AttachmentCanvasContainer` on conversation routes only when `isAttachmentsManagerEnabled`, where `isAttachmentsManagerEnabled = useUiFeature(OverlayFeature.AttachmentsManager)`, and on the file manager route `/files` regardless of that feature.

---

### Content type routing

`useOpenAttachmentCanvas` maps a `DisplayAttachment` to a content payload. The top-level `switch` on `attachment.type` handles `Image`, `Audio`, `File`, `Pasted`, and `Prompt` before any extension/MIME routing runs:

- **`Image`** — `resolveImageCanvasContent` (synchronous); calls `onBeforeOpen?.()` before `openCanvas` (only when content resolved).
- **`Audio`** — uses `attachment.playUrl ?? attachment.url`; if neither is present returns `false`. Calls `openCanvas` directly with `{ type: AttachmentContentType.Audio, url, mimeType: attachment.contentType || undefined }`. Does not close other panels (audio canvas is additive).
- **`File`** — calls `onBeforeOpen?.()` and `openCanvasLoading(attachment.name, canvasAttachmentId)` synchronously, then delegates to `openFileCanvas` (async). If `openFileCanvas` returns `false` the loading state is cleared by calling `closeCanvas()` (only while this request still owns the canvas).
- **`Pasted` / `Prompt`** — same synchronous close+loading pattern, then `resolveTextCanvasContent`.

For `AttachmentType.File` attachments, `openFileCanvas` (`libs/attachment-canvas/src/hooks/useOpenAttachmentCanvas/useOpenAttachmentCanvas.ts`) first checks whether the attachment is reference-only (`attachment.url == null && attachment.referenceUrl != null` — a RAG/search-grounding chunk). When true, it calls `referenceAttachmentToPdfCanvasContent({ type: attachment.contentType, url: attachment.referenceUrl, title: attachment.name })`; if that returns a non-`null` `PdfCanvasContent` (the `referenceUrl` targets a `.pdf`, optionally with a `#page=N` fragment), the canvas opens with it immediately and no further routing runs. If it returns `null`, routing falls through unchanged — this applies uniformly to `CollapsedGroup` stage attachments and the plain attachment tray, so a reference-only PDF-page chunk (e.g. `reference_url: 'files/{bucket}/report.pdf#page=81'`) opens the actual referenced PDF at the referenced page instead of rendering its own `data`/`contentType` as Markdown or plain text. Otherwise, it checks for a missing `contentType` with inline data (see "No-type inline-data fallback" below), then runs MIME-type routing (for stage attachments that carry a `contentType` but no file extension), then extension-based routing (lowercased):

MIME types in this table are compared by base type, case-insensitively: parameters such as `;charset=utf-8` or `;profile=dial-inline` are ignored (`parseMimeType` in `libs/chat-shared/src/utils/mime-type.ts`). A `text/html` attachment routes to the HTML viewer even when neither its name nor its URL has an `.html`/`.htm` extension (see `attachment-canvas-html-viewer`).

| MIME type / Extension(s) | Resolver | Content type returned |
|---|---|---|
| Reference-only, PDF-page-detectable `referenceUrl` | `referenceAttachmentToPdfCanvasContent` | `PdfCanvasContent` (scrolled to the referenced page when present) |
| No `contentType` (empty string) **and** `attachment.data != null` | `resolveTextCanvasContent` | `PlainTextCanvasContent` |
| `text/markdown` MIME | `resolveMarkdownCanvasContent` | `MarkdownCanvasContent` |
| `application/json` MIME | `resolveJsonCanvasContent` | `JsonCanvasContent` or `PlainTextCanvasContent` |
| `application/pdf` MIME | `resolvePdfCanvasContent` | `PdfCanvasContent` |
| DOCX/XLSX/PPTX/CSV MIME (`getOoxmlFileType('', contentType)`) | `resolveOoxmlCanvasContent` | `OoxmlCanvasContent` |
| `docx`, `xlsx`, `pptx`, `csv` extension (`getOoxmlFileType(fileName)`) | `resolveOoxmlCanvasContent` | `OoxmlCanvasContent` |
| `md`, `markdown` extension | `resolveMarkdownCanvasContent` | `MarkdownCanvasContent` |
| `json` extension | `resolveJsonCanvasContent` | `JsonCanvasContent` or `PlainTextCanvasContent` (parse failure) |
| `pdf` extension | `resolvePdfCanvasContent` | `PdfCanvasContent` |
| `html`, `htm` extension | `resolveHtmlCanvasContent` | `HtmlCanvasContent` |
| Other text-previewable (see `TEXT_EXTENSIONS`, excluding `html`/`htm`) | `resolveCodeCanvasContent` | `CodeCanvasContent` |
| Everything else | `createUnsupportedCanvasContent` | `UnsupportedCanvasContent` |

`openFileCanvas` has no `image/*` branch: image attachments are typed `AttachmentType.Image` upstream (for example `attachment-dto-to-display.ts` maps an `image/*` type to `AttachmentType.Image`) and are handled by the top-level `Image` case above.

Extension checks for `md`/`markdown` and `json` run *before* the generic `isTextPreviewable` branch. The `html`/`htm` branch runs before the generic `isTextPreviewable` branch. The `isTextPreviewable` branch routes to `resolveCodeCanvasContent` (returning `CodeCanvasContent`) rather than `resolveTextCanvasContent`.

Each document-renderer check sits immediately ahead of the switch keyed on the same signal — the MIME one before the `contentType` switch, the extension one before the `ext` switch — and both return `true` even when their resolver yields nothing, opening `Unsupported` content instead, because the format *was* recognised (see the `attachment-canvas-ooxml-viewer` capability).

---

### Visualizer content type

The requirements below extend the canvas with a `Visualizer` content type routed to a registry-driven iframe renderer (see the `custom-visualizers` capability for the registry, the postMessage protocol, and the connector classes).

---

### Error rendering

The canvas distinguishes two failure states, both represented by `ErrorCanvasContent { type: AttachmentContentType.Error; errorType: AttachmentErrorType; url?: string }` (`AttachmentErrorType` is `LoadFailed | Forbidden`):

| `errorType` | Cause | Body message (`AttachmentCanvasProps`) | Download button |
|---|---|---|---|
| `LoadFailed` | Fetch threw (network error) or returned a non-`403` non-OK status | `loadErrorLabel`, default `"Failed to load file"` | Shown when `url` is present (retry via re-download is still possible) |
| `Forbidden` | Fetch returned HTTP `403` | `forbiddenErrorLabel`, default `"You don't have permission to access this file"` | **Always hidden** — `isDownloadable` returns `false` for `Forbidden` regardless of `url` |

Both messages render centered in the body, the same layout slot as the `Unsupported` message. Under a `LoadFailed` message the body shows a Retry `GhostButton` (`loadErrorRetryLabel`, default `'Retry'`) when `onRetry` is given: `openCanvas` takes an optional `onRetry`, the context exposes it as `retryCanvas` until the canvas closes or starts loading again, `useOpenAttachmentCanvas` passes one for every file it opens, and `AttachmentCanvasContainer` forwards `retryCanvas` as `AttachmentCanvas`'s `onRetry`. `isDownloadable(content)` (`libs/attachment-canvas/src/utils/download.ts`) drives the download button's visibility for all content types, including `Error` and `Unsupported`:

```ts
case AttachmentContentType.Unsupported:
  return content.url != null;
case AttachmentContentType.Error:
  return content.errorType !== AttachmentErrorType.Forbidden && content.url != null;
```

`Unsupported` (file loaded fine but previewing is not implemented) shows the download button when a `url` is available so the user can still retrieve the file. `Error` (the fetch itself failed) shows the download button only when `url` is present and the failure was not `Forbidden` — a `403` means the user cannot access the file at all, so offering a download would fail identically.

#### Where errors are produced

The shared resolvers in `libs/chat-hooks/src/files/attachment-canvas.ts` (`resolveAttachmentText`, `resolveAttachmentBlobUrl` — see "Shared content resolution helpers" below) classify a failed fetch by HTTP status and return an `ErrorCanvasContent` instead of `undefined`. Every `resolveXCanvasContent` function propagates that `ErrorCanvasContent` unchanged instead of wrapping it in its own content type. `useOpenAttachmentCanvas` treats a resolver's `ErrorCanvasContent` result the same as any other non-`null` content — it opens the canvas with it directly. `undefined`/`null` (no data source at all) still means "not previewable" and routes to `Unsupported` or `false`, unchanged.

**Images are excluded from this path.** `resolveImageCanvasContent` is synchronous and never fetches, so it cannot return `ErrorCanvasContent`. Image load failures (network error, 403, CORS) surface as an inline error state in the `ImageContent` renderer via `<img onError>` (see "Image rendering" above).

`libs/attachment-canvas/src/utils/content.ts` exports `createLoadErrorCanvasContent(url?)` and `createForbiddenCanvasContent(url?)` helpers, mirroring `createUnsupportedCanvasContent(url?)`.

#### No-type inline-data fallback

Some attachments (e.g. an LLM-revised image prompt saved back onto the conversation) carry inline `data` but no `type`/`contentType` at all — `messageAttachmentToDisplayAttachment` then produces `contentType: ''` with no file extension in `name` to fall back on. Without a special case, such an attachment would fail every MIME/extension check, fail `isTextPreviewable(attachment.name)` (no extension), and incorrectly render as `UnsupportedCanvasContent` even though its `data` is plain, previewable text.

`openFileCanvas` special-cases this: when `attachment.contentType.toLowerCase()` is the empty string **and** `attachment.data != null`, it resolves content via `resolveTextCanvasContent(attachment)` immediately and returns `true` if non-`null`, before running the MIME-type `switch`. When `contentType` is empty but `attachment.data` is also absent (e.g. only a `url`), this fallback is skipped and routing falls through to the normal extension/`isTextPreviewable` path as before.

#### Content renderers

| `AttachmentContentType` | Payload field | Renderer |
|---|---|---|
| `Image` | `url: string` | `<img>` centered, `max-h-full max-w-full object-contain` |
| `Audio` | `url: string; mimeType?: string` | Native `<audio controls>` with optional `<source type>` child; centered, `w-full max-w-sm` |
| `PlainText` | `text: string` | `<pre>` with `whitespace-pre-wrap break-words` |
| `Markdown` | `text: string` | `MarkdownRenderer` from `@epam/ai-dial-chat-shared`, neutral defaults |
| `MarkdownTable` | `text: string` (a single table serialized back to Markdown) | `MarkdownRenderer` filling the panel, with the table's own copy / download-as-CSV actions. Opened directly with `openCanvas` by a message table's "open in canvas" action (`ConversationMessageItem.tsx`, title `ChatI18nKeys.MarkdownTableTitle`), never through attachment routing |
| `Json` | `value: unknown` | `react-json-view-lite` `JsonView`, container has `dir="ltr"` |
| `Pdf` | `url: string; highlights?: InputHighlightData[]; selectedHighlightId?: string` | `PdfContent` (collapsible thumbnails section/panel + `DocumentPreview` from `@epam/ai-dial-react-pdf-highlighter`) |
| `Code` | `text: string; language?: string` | `CodeContent` (`react-syntax-highlighter` `Prism` inside `dir="ltr"`) |
| `Html` | `srcdoc?: string; url?: string` | `HtmlContent` (sandboxed `<iframe>`) |
| `Ooxml` | `url: string; format: OoxmlFileType` | `OoxmlContent` (`@silurus/ooxml`, one dynamic import per format) |
| `Visualizer` | see the Visualizer requirements below | `VisualizerCanvasRenderer` (registry-driven iframe) |
| `McpApp` | see the MCP app capability | `McpAppCanvasRenderer` |
| `Unsupported` | — | Centered "Preview not supported" message |
| `Error` | `errorType: AttachmentErrorType; url?: string` | Centered error message, text depends on `errorType` (see "Error rendering" below) |

---

### Markdown rendering

#### Trigger

`useOpenAttachmentCanvas` routes to `resolveMarkdownCanvasContent` when `contentType === 'text/markdown'` (MIME, checked first) or when the lowercased file extension is `md` or `markdown`.

#### Content resolution

`resolveMarkdownCanvasContent` in `libs/chat-hooks/src/files/attachment-canvas.ts` delegates to the shared `resolveAttachmentText` helper (see "Shared content resolution helpers" below) and wraps a non-`undefined` result as `{ type: AttachmentContentType.Markdown, text }`. Returns `null` when `resolveAttachmentText` resolves to `undefined`.

Precedence (via `resolveAttachmentText`): inline base64 `attachment.data` (decoded to UTF-8 text) → fetched text from `resolveDialUrl(attachment)` → local `attachment.file.text()`.

#### Rendering

- `MarkdownRenderer` is rendered with neutral defaults: no `classNames` overrides, no custom `markdownComponents`, `isStreaming={false}`.
- The body wrapper (`h-full overflow-auto p-4`) provides scrolling; long documents scroll vertically.
- Code blocks use the app's current theme (`codeBlockTheme` prop on `AttachmentCanvasContainer` → forwarded to `MarkdownRenderer`).
- `MarkdownRenderer` uses logical Tailwind classes (`ps/pe`, `ms/me`, `border-s/e`) internally; no extra RTL handling needed at the canvas layer.

#### Copy as Markdown button

- An `IconMarkdown` button is shown to the **left** of the download button in `rightActions` when `content.type === Markdown`.
- After a successful click the icon switches to `IconCheck` for 2 s, then reverts. The toggle state is managed inside `AttachmentCanvas` (same pattern as `MessageActions`).
- The copy action is delegated via `onCopyMarkdown?: () => void`; `AttachmentCanvasContainer` provides it by calling `copyToClipboard(content.text)` when `content.type === Markdown`.

---

### JSON rendering

#### Trigger

`useOpenAttachmentCanvas` routes to `resolveJsonCanvasContent` when `contentType === 'application/json'` (MIME, checked first) or when the lowercased file extension is exactly `json`. `.jsonl` and `.ndjson` are not routed here; they fall through to `resolveTextCanvasContent`.

#### Content resolution

`resolveJsonCanvasContent` in `libs/chat-hooks/src/files/attachment-canvas.ts`:

1. Resolve `text` via the shared `resolveAttachmentText` helper (inline base64 `attachment.data` decoded to UTF-8 text → fetched text from `resolveDialUrl(attachment)` → local `attachment.file.text()`). If `undefined`, return `null`.
2. Attempt `JSON.parse(text)`.
   - On success: return `{ type: AttachmentContentType.Json, value: parsed }`.
   - On `SyntaxError`: return `{ type: AttachmentContentType.PlainText, text }` — graceful degradation.

#### Rendering

- `react-json-view-lite` `JsonView` rendered inside `<div dir="ltr">` — the tree uses physical (left-anchored) CSS; `dir="ltr"` is correct in both LTR and RTL app modes.
- The tree is collapsible/expandable at any depth.
- Body scrolls vertically if content exceeds panel height.
- Theming: CSS variables in `AttachmentCanvas.module.scss` map `react-json-view-lite` tokens to the app's light/dark color scheme.
- Download button is shown (same as PlainText and Markdown).

---

### Stage attachment `data` field

DIAL Core extracts text from referenced documents (e.g. PDFs) server-side and stores it in `data` on stage attachments when saving the conversation. The SSE stream does **not** include `data` on stage attachment chunks.

To make server-computed `data` available in React state during a session, `useConversationStream` (`libs/chat-hooks/src/conversation/useConversationStream/useConversationStream.ts`) calls `reloadConversation()` from `onComplete`. The client does not save the conversation itself; `reloadConversation` fetches the server-persisted copy with `transport.getConversation(...)` and, when it is still current, sets it as the displayed conversation (`setConversation(refreshed)` and `conversationRef.current = refreshed`).

The reload is skipped or discarded when it is no longer current: `isReloadCurrent()` (component still mounted, generation not superseded by a newer submit, buffered generation unchanged) is checked before and after the round trip, and `isPathDisplayed(conversationPath)` skips it when the user is viewing another conversation. If the refreshed conversation still has a pending background generation, the hook resumes that generation instead of settling.

`DisplayAttachment.data?: string` carries this inline content through `toDisplayAttachment` to the canvas resolvers. Per the DTO contract (`MessageAttachment.data`, `libs/chat-shared/src/models/chat.ts`), `data` is documented as base64-encoded — but in practice some backends put already-decoded plain text in this field for text-based content types (e.g. OCR'd markdown containing non-Latin1 characters, which is not valid base64). The canvas resolvers therefore never assume `data` is valid base64: they attempt to base64-decode it and fall back to using it as-is (raw text, or raw bytes for binary content) when decoding fails (see "Shared content resolution helpers" below).

---

### Shared content resolution helpers

`libs/chat-hooks/src/files/attachment-canvas.ts` defines two internal helpers used by every content resolver to avoid duplicating base64-handling and fetch-error-classification logic per content type. Both take the injected `resolvers` alongside the attachment, so the DIAL URL they fetch from is supplied by the host rather than constructed here. Both are `async` and can resolve to an `ErrorCanvasContent` (see "Error rendering" above) instead of their success value when a DIAL fetch fails.

- **`resolveAttachmentBlobUrl(attachment): Promise<string | ErrorCanvasContent | undefined>`** — resolves a displayable URL for an attachment's binary content, in this precedence order:
  1. Local `attachment.file` (locally-picked, not-yet-uploaded) → `URL.createObjectURL(attachment.file)`.
  2. `resolveDialUrl(attachment)` — an already-uploaded DIAL `files/` URL. The URL is fetched via the module-level `fetchDialBlob` helper (LRU-cached — see "LRU fetch cache" below): on success the `Blob` is turned into an object URL (`URL.createObjectURL`); on a non-OK response or a thrown network error, an `ErrorCanvasContent` is returned instead (see "Where errors are produced" above) — `errorType: Forbidden` for HTTP `403`, `errorType: LoadFailed` otherwise.
  3. `attachment.previewUrl` — a `data:` URL when the source was inline base64 (see `message-attachment-to-display.ts`).
  4. Inline `attachment.data`, passed to `base64ToBlobUrl(data, attachment.contentType)`, which builds a `Blob` (`type: attachment.contentType`) from the decoded bytes and returns an object URL via `URL.createObjectURL`.
  5. Otherwise `undefined`.
  Used by `resolvePdfCanvasContent` only. Images skip this helper entirely (see "Image rendering" above). Fetching the DIAL URL eagerly (rather than handing the raw URL to the PDF viewer) lets the canvas detect a `403` before rendering — the resulting `blob:` object URL is then consumed by `DocumentPreview` from the in-memory blob store, so this does not add a second network round-trip.
- **`resolveAttachmentText(attachment): Promise<string | ErrorCanvasContent | undefined>`** — resolves an attachment's textual content, in this precedence order:
  1. Inline `attachment.data`, passed to `base64ToText(data)`.
  2. `resolveDialUrl(attachment)` fetched via the module-level `fetchDialText` helper (LRU-cached — see "LRU fetch cache" below); returns the response text on success, or an `ErrorCanvasContent` on a non-OK response or thrown network error (same classification as above).
  3. Local `attachment.file.text()`.
  4. Otherwise `undefined`.
  Used by `resolveTextCanvasContent`, `resolveMarkdownCanvasContent`, and `resolveJsonCanvasContent`.

Every `resolveXCanvasContent` wrapper checks its helper's result: an `ErrorCanvasContent` is returned as-is (unwrapped further), `undefined` becomes `null` (no source — "not previewable"), and any other value is wrapped in that resolver's own content type as before.

#### LRU fetch cache

That same module maintains two module-level LRU caches (from the `lru-cache` package, v10+) keyed by DIAL download URL:

- **`blobCache`** — `LRUCache<string, CachedAttachmentEntry<Blob>>`, max 10 entries, filled by `fetchDialBlob`. Used by `resolvePdfCanvasContent` via `resolveAttachmentBlobUrl`. Each canvas open creates a fresh `URL.createObjectURL(blob)` from the cached `Blob`.
- **`textCache`** — `LRUCache<string, CachedAttachmentEntry<string>>`, max 50 entries, filled by `fetchDialText`. Used by `resolveMarkdownCanvasContent`, `resolveJsonCanvasContent`, and `resolveTextCanvasContent` via `resolveAttachmentText`.

Each entry is `{ etag, promise }`: the content-fetch `Promise` itself (so concurrent opens of the same URL share one in-flight fetch) plus the ETag it was validated against. Every lookup first calls `fetchCurrentEtag`, which fetches the file's metadata from `resolvers.resolveDialFileMetadataUrl(fileId)` and reads its `etag`; a cached body is served only on an exact ETag match, otherwise the entry is replaced by a fresh fetch. When no ETag can be determined (no metadata URL, failed or non-2xx metadata call, or no `etag` field), the cache is bypassed entirely — no read and no write — and the content is fetched directly. So a reopen of a cached URL costs one metadata request but no content download. A rejected content fetch is removed from the cache immediately, allowing the next open to retry the network.

`clearAttachmentCache()` (exported from `@epam/ai-dial-chat-hooks`) clears both caches. It is called in a `pathname` `useEffect` in `apps/chat/src/app/app.tsx` on every navigation (conversation switch, catalog, new chat), bounding cached data to the current conversation session.

Images do **not** use these caches — `resolveImageCanvasContent` is synchronous and returns the BFF URL directly (see "Image rendering" above). The browser's own HTTP cache deduplicates the `<img src>` request made by the canvas with the identical `<img>` element already rendered in the conversation view.

---

Both helpers build on a shared primitive, **`tryBase64ToBytes(base64): Uint8Array | undefined`**, which calls `atob` and returns the decoded bytes, or `undefined` if `atob` throws (e.g. `InvalidCharacterError` for a string containing characters outside the Latin1 range — a sign that `data` was not actually base64-encoded).

- `base64ToBlobUrl(data, mimeType)`: uses `tryBase64ToBytes(data)` when it succeeds; otherwise falls back to `new TextEncoder().encode(data)` (treats `data` as already-raw content) before building the `Blob`. Either way it never throws.
- `base64ToText(base64)`: uses `tryBase64ToBytes(base64)` decoded via `TextDecoder` when it succeeds; otherwise returns `base64` unchanged (it was already plain text). Either way it never throws.

This graceful fallback is required because some backends put already-decoded plain text in `data` for text-based content (see "Stage attachment `data` field" above) — attempting a strict base64 decode on that text previously crashed the canvas open flow with an uncaught `InvalidCharacterError`.

---

### Image rendering

#### Trigger

`useOpenAttachmentCanvas` routes to `resolveImageCanvasContent` when `attachment.type === AttachmentType.Image`.

#### Content resolution

`resolveImageCanvasContent` in `libs/chat-hooks/src/files/attachment-canvas.ts` is **synchronous** (`ImageCanvasContent | null`) and never issues a `fetch`. Resolution priority:

1. Local `attachment.file` **with bytes** → `URL.createObjectURL(file)` — a locally-picked file, or an uploaded-but-unsent composer attachment whose eager upload already assigned the DIAL `url` while keeping the local copy; the in-memory bytes win, so the preview needs no network.
2. `resolveDialUrl(attachment)` → the BFF download URL is passed to `<img src>` directly; consulted whenever the local `File` is 0-byte (the file-manager placeholder, whose real content is the DIAL url) or absent. The browser's HTTP cache deduplicates it with the `<img>` already rendered in the conversation view. Load failures are detected via `<img onError>` in the renderer (see "Rendering" below).
3. A 0-byte local `attachment.file` → `URL.createObjectURL(file)` — a genuine empty local file with no `url`; the browser's own decode failure routes through the same `onError` path.
4. `attachment.previewUrl` — typically a `data:image/...;base64,...` URL synthesized by `message-attachment-to-display.ts` for stage attachments that carry inline base64 content and no `url`.
5. Inline `attachment.data` decoded via `base64ToBlobUrl(data, contentType)`.
6. `null` if no source is available ("not previewable").

Because images skip `fetch()`, `resolveImageCanvasContent` never returns `ErrorCanvasContent`. Load failures surface as an inline error state in the renderer instead (see "Rendering" below).

#### Rendering

Images are rendered by the `ImageContent` sub-component, defined inside `libs/attachment-canvas/src/components/AttachmentCanvasBody/AttachmentCanvasBody.tsx` — the component that owns the content-type switch, which `AttachmentCanvas` renders inside the panel chrome. It renders `<img src={url} alt={fileName} className="max-h-full max-w-full object-contain" onError>` centered in the canvas body. When `onError` fires (network failure, HTTP 4xx/5xx, CORS), the component switches to a centered `<IconAlertTriangle>` + `loadErrorLabel` message — the same visual slot used by `UnsupportedCanvasContent`. The error state resets automatically when `url` changes (a `useEffect` keyed on `url` calls `setHasError(false)`).

---

### PDF rendering

#### Trigger

`useOpenAttachmentCanvas` routes to `resolvePdfCanvasContent` when `contentType === 'application/pdf'` (MIME, checked first) or when the lowercased file extension is `pdf`. PDF routing runs before the generic `isTextPreviewable` branch.

#### Content resolution

`resolvePdfCanvasContent` in `libs/chat-hooks/src/files/attachment-canvas.ts` is `async` and resolves `url` via the shared `resolveAttachmentBlobUrl` helper (see "Shared content resolution helpers" below). A resolved `ErrorCanvasContent` is returned as-is; a resolved string is wrapped as `{ type: AttachmentContentType.Pdf, url }`. When `resolveAttachmentBlobUrl` returns `undefined` (no local file, DIAL URL, preview URL, or inline data), `attachment.url` is set, is not a DIAL `files/` id, and is a fetchable absolute URL (`isFetchableExternalUrl`: `http:`, `https:`, or `blob:` scheme — a relative or opaque string, e.g. a bare citation/reference id, fails this check and is rejected rather than handed to the viewer as an unfetchable `url`), that raw external URL is used directly as `{ type: AttachmentContentType.Pdf, url: attachment.url }` instead of failing — the same fallback `annotationToPdfCanvasContent`/`referenceAttachmentToPdfCanvasContent` use for a citation whose source is an external PDF, since the PDF canvas viewer fetches and renders the URL itself. Otherwise `undefined` returns `null`.

Precedence (via `resolveAttachmentBlobUrl`): local `attachment.file` **with bytes** (`URL.createObjectURL` — a locally-picked file, or an uploaded-but-unsent composer attachment whose eager upload already assigned the DIAL `url` while keeping the local copy) → `resolveDialUrl(attachment)` fetched via `fetchDialBlob` (LRU-cached; a non-OK response or network error yields `ErrorCanvasContent` instead; consulted whenever the local `File` is 0-byte — the file-manager placeholder, whose real content is the DIAL url — or absent) → a 0-byte local `attachment.file` (`URL.createObjectURL`) → `attachment.previewUrl` → inline base64 `attachment.data` decoded into a `Blob` (`type: attachment.contentType`) and turned into an object URL via `URL.createObjectURL` → (PDF only) the raw `attachment.url` when it is a non-DIAL, fetchable (`http:`/`https:`/`blob:`) external URL.

This covers stage attachments (e.g. from the DIAL Annotation API) that carry the PDF as inline base64 `data` with no `url` — `DocumentPreview` receives a `blob:` object URL and loads it the same way it would a remote URL. A DIAL-hosted PDF is fetched once at resolution time (to classify load/permission failures before rendering); `DocumentPreview`'s own `loadFileCb` then resolves that `blob:` URL from the in-memory blob store, so this does not add a second network round-trip.

Citation-preview PDFs (see "Citation preview" below) build their `PdfCanvasContent.url` directly from the annotation's source `attachment.url` without going through `resolveAttachmentBlobUrl` — a load failure for that path surfaces only inside `DocumentPreview` itself, not as `ErrorCanvasContent`. This is a known gap, not covered by this section.

#### Rendering

The `PdfContent` component (`libs/attachment-canvas/src/components/PdfContent/PdfContent.tsx`) wraps `DocumentPreview` and adds a single collapsible thumbnails column beside the viewer — the same FAB toggle + column on both desktop and mobile — closed by default.

**Layout** — root is `relative flex h-full overflow-hidden`:
- Once `totalPages > 0`, a `FabButton` (`@epam/ai-dial-ui-kit`) is absolutely positioned at `start-3 top-3` inside the relative root (a "bubble" pinned to the top-start corner, on every breakpoint) and toggles `isThumbnailsOpen` (default `false`) through its `onClick`; while open, a `w-36 shrink-0` column (with a `pt-16` top inset that keeps the FAB above the page field) is rendered as a flex sibling before the viewer pane. The FAB icon swaps `IconMenu2` (burger, collapsed) ↔ `IconX` (expanded) — no visible title text — and its `aria-label`/`aria-expanded` reflect open/closed state via `labels.showThumbnailsLabel` / `labels.hideThumbnailsLabel` (defaults `'Show thumbnails'` / `'Hide thumbnails'`); `aria-controls` points at the thumbnails region's `id` while expanded, omitted while collapsed since the region is unmounted then, not merely hidden. Opening the panel narrows the viewer pane: the page shifts aside and is never covered by the thumbnails.
- **Viewer pane** (`min-w-0 flex-1 overflow-hidden`) — contains `DocumentPreview`, taking the width left over by the thumbnails column when it is open.

**Panel internal layout** — the thumbnails column is a `flex h-full flex-col` column with two children, not a single scrollable div, so the page navigator stays pinned above the scrolling thumbnail list:
1. A `shrink-0` header row holding the page-number `Input` (see "Page navigator" below).
2. The scrollable thumbnails region itself: `role="region"`, `id` from `useId()`, `aria-label={labels.thumbnailsLabel}`, classed `min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-1 [scrollbar-gutter:stable]`. `PdfContent` owns this scroll container directly — `panelRef` points at this exact element and all scroll/resize tracking reads `panelRef.current` — no other ancestor scrolls it. `w-36` (144px) comfortably fits the library's fixed `120px`-wide `PageThumbnail` tile without horizontal overflow; `[scrollbar-gutter:stable]` reserves the native scrollbar's width up front so the left/right padding stays visually even whether or not the scrollbar is actually rendered.

**Page navigator** — an `Input` (`@epam/ai-dial-ui-kit`, `size={ElementSize.Small}`) pinned at the top of the panel, above the scrollable thumbnail list:
- `value` is `pageInputValue` (local string state, kept separate from `selectedPage` so the field can be freely edited/cleared before a valid page number is committed), `postfix` is `` `/ ${totalPages}` `` (static, non-editable total).
- Typing updates `pageInputValue` only. Committing — `Enter` (`onKeyDown`) or blur (`onBlur`) — calls `commitPageInput`, which parses the value; if it is an integer within `[1, totalPages]` it calls `handleSelectPage` (same path a thumbnail click uses — updates `selectedPage` and calls `viewerApiRef.current?.navigateToPage`), otherwise it resets the field back to the current `selectedPage`.
- A `useEffect` keyed on `[selectedPage]` re-syncs `pageInputValue` whenever `selectedPage` changes from elsewhere (thumbnail click, citation navigation), so the field always reflects the current page when not being actively edited.
- `aria-label` comes from `labels.pageNumberLabel` (default `'Page number'`).

**Thumbnail list is virtualized** — only the rows within the visible window (plus overscan) are ever mounted, with `<div>` spacers above/below to preserve correct scrollbar height:
- `startIndex`/`endIndex` are derived synchronously each render from `scrollTop`, `itemHeight`, and `panelHeight` — `startIndex = max(0, floor(scrollTop / itemHeight) - THUMBNAIL_OVERSCAN)`, and the visible row count is `ceil(panelHeight / itemHeight) + THUMBNAIL_OVERSCAN * 2`. No `IntersectionObserver` is used — an earlier `IntersectionObserver`-based design fought with the vendor library's own internal batch-fetch effect (any array-reference change to `thumbnailPageNumbers`, including a mid-batch shrink/reorder, made the vendor abort and restart its whole batch loop), which broke thumbnail loading for pages after the first batch.
- `itemHeight` is measured once from the first rendered row (`measureItemHeight`, via `getBoundingClientRect`) and `panelHeight` is tracked continuously via a `ResizeObserver` on `panelRef` while the panel is open. Both fall back to constants (`THUMBNAIL_ITEM_HEIGHT_FALLBACK = 172` px, `THUMBNAIL_PANEL_HEIGHT_FALLBACK = 400` px) until measured, so the first open isn't blank before measurement lands.
- Scrolling the panel (`onScroll` on the region div) updates `scrollTop` through a `requestAnimationFrame`-throttled handler (latest value captured in a ref, committed to state at most once per frame) to avoid over-rendering during a fast scroll.

**Thumbnail requesting — eager first batch, then monotonic load-on-scroll:**
- As soon as `totalPages` resolves (document loaded), an effect requests the first `THUMBNAIL_EAGER_BATCH_SIZE` (15 — matching the vendor's own internal batch size) pages, regardless of whether the panel is open, so they're ready by the time the user opens it.
- While the panel is open, a second effect extends `requestedThumbnailPages` to cover the current visible window (`startIndex + 1` … `endIndex + 1`), debounced by `THUMBNAIL_SCROLL_REQUEST_DEBOUNCE_MS` (150 ms) so a fast scroll settles before firing.
- `requestedThumbnailPages` only ever grows — pages already present are never removed, and the array reference only changes when the merged `Set` actually gains a new page number — because the vendor's `thumbnailPageNumbers` effect restarts its whole batch loop on every reference change; a monotonic, debounced list keeps that restart rare and never destructive to in-flight batches.
- `thumbnails` state (`Map<number, string>`) and `requestedThumbnailPages` persist across open/close toggles — reopening the panel does not re-request or re-render already-loaded thumbnails.
- A third effect, independent of `isThumbnailsOpen`, keeps a window of pages around the current `selectedPage` requested — debounced the same way — so a reader scrolling the document past the eager batch, with the panel still closed, still arrives at an already-loaded (or in-flight) thumbnail once they open it, instead of the panel briefly showing blank rows while the panel-scroll effect above catches up with the resulting jump.

**`selectedPage` state** — tracks which thumbnail is highlighted (selected) and drives the page-navigator input:
- Initialised via a lazy `useState` initializer: `selectedPageNumber` when present, otherwise finds the `InputHighlightData` entry whose `id` matches `selectedHighlightId` and returns its first `BBox.page`; falls back to `1` when neither is present.
- A `useEffect` keyed on `[selectedPageNumber, selectedHighlightId, highlights]` updates `selectedPage` when either prop changes on the already-mounted component (new citation, or an explicit page target), preferring `selectedPageNumber` when both are present.
- `PdfContent` is keyed by `content.url` in `AttachmentCanvas` — the component stays mounted across same-PDF citation changes, so there is no blink or document reload.
- `DocumentPreview`'s `onCurrentPageChange` (see the props table below) also updates `selectedPage` — so scrolling the document itself, not only explicit navigation, keeps the page-navigator input and the highlighted thumbnail in sync with whatever page is actually on screen.
- Clicking a thumbnail calls `handleSelectPage`, which sets `selectedPage` directly and calls `viewerApiRef.current?.navigateToPage(pageNum)`.
- A `scrollToSelectedPage` callback, keyed on `[selectedPage, totalPages, itemHeight]`, computes `top` as `(selectedPage - 1) * itemHeight - clientHeight / 2 + itemHeight / 2` — purely from page index and measured row height, not by looking up the target row's DOM node (under virtualization the target row may not be mounted at all, and `Element.scrollIntoView()` is unusable here since it scrolls every scrollable ancestor, not only the panel). It sets `scrollTop` React state and the panel's real `scrollTop` DOM property directly and synchronously (not `scrollTo({ behavior: 'smooth' })`), so both the virtualized window and the visible scrollbar land on the target page reliably rather than depending on an animation completing and its `onScroll` round-trip. It runs from two places: a `setPanelRef` callback ref (fires the moment the panel's DOM node mounts — necessary because the panel is unmounted while closed, so that node is recreated on every reopen, and on a reopen no dependency of a plain effect necessarily changes) and a `useEffect` keyed on the callback's own identity (covers `selectedPage`/`itemHeight` changing while the panel is already open).

**Initial scroll position** — when the document has neither a `selectedHighlightId` nor a `selectedPageNumber` (opened without a citation/page target), an effect keyed on `[isViewerReady, selectedHighlightId, selectedPageNumber]` calls `viewerApiRef.current?.navigateToPage(1)` once `onViewerReady` has fired, deferred by one `requestAnimationFrame` so it runs after the viewer's own initial layout pass (page container sizing, virtual scrolling setup) instead of racing it. When either prop is set, this is skipped — `selectedPageNumber` is forwarded straight to `DocumentPreview`, and a `selectedHighlightId` with no explicit page relies on the vendor's own `goToHighlight` behavior (centering the highlight in the viewport).

`DocumentPreview` props:

| Prop | Value |
|---|---|
| `fileUrl` | `content.url` — resolved URL or object URL |
| `loadFileCb` | `loadPdf` prop (optional); falls back to `fetchBlobFromUrl` from `libs/attachment-canvas/src/utils/download.ts` (fetches the URL, throws on non-OK status, returns `Blob`) |
| `highlights` | `content.highlights ?? []` — highlight regions; empty when no citation context |
| `selectedHighlightId` | `content.selectedHighlightId` — viewer scrolls to this highlight on load |
| `showOccurrences` | `false` — occurrence counter suppressed |
| `thumbnailPageNumbers` | pending (eagerly-requested or scroll-requested, not-yet-loaded) page numbers — drives thumbnail generation inside the library |
| `onTotalPagesChange` | sets `totalPages` state, which controls thumbnails-affordance visibility and drives the eager batch |
| `onThumbnailsLoaded` | merges newly loaded thumbnail URLs into `thumbnails` state (`Map<number, string>`) |
| `onViewerReady` | stores the `PdfViewerApi` reference used for programmatic page navigation |
| `onCurrentPageChange` | updates `selectedPage` with the 1-based page the vendor reports as most visible in the viewport, including changes driven purely by the reader scrolling the document |

`PdfContent`'s optional `labels` prop (`PdfContentLabels`: `thumbnailsLabel`, `showThumbnailsLabel`, `hideThumbnailsLabel`, `pageNumberLabel`) is threaded from `AttachmentCanvasLabels` (`pdfThumbnailsLabel`, `pdfShowThumbnailsLabel`, `pdfHideThumbnailsLabel`, `pdfPageNumberLabel`) through `AttachmentCanvasBodyLabels` — the app supplies these via `AttachmentCanvasI18nKeys.PdfThumbnailsLabel` / `PdfShowThumbnailsLabel` / `PdfHideThumbnailsLabel` / `PdfPageNumberLabel`, all with English defaults when omitted.

No `title` prop is passed — toolbar title is hidden.

Body wrapper class: `h-full overflow-hidden` — no padding; the viewer manages its own scrolling.

The `loadPdf` prop is optional on `PdfContent`, `AttachmentCanvas`, and `AttachmentCanvasContainer`. The default (`fetchBlobFromUrl`) works for cookie-based DIAL auth. The app layer can supply a custom `loadPdf` callback if it needs to add auth headers.

#### Download

PDF is downloadable. `isDownloadable` returns `true` for `PdfCanvasContent`. `downloadAttachmentContent` uses `content.url` as the anchor `href` directly (same pattern as `ImageCanvasContent`).

---

### Citation preview

When a user clicks "Preview" in a `CitationDropdown`, `useCitationMarkdownComponents`'s `onPreview` (bound to `handleCitationPreview` in `apps/chat/src/components/ConversationView/ConversationMessageItem.tsx`) opens the canvas with the full source file: PDF sources through `annotationToPdfCanvasContent`, then Office sources through `annotationToOoxmlCanvasContent` (both tried by `resolveAnnotationCanvasContent` from `@epam/ai-dial-chat-hooks`), then the generic fallback below.

#### PDF sources (highlights)

When `annotation.body.source.attachment.type === 'application/pdf'`:

1. Find the `AnnotationGroup` that owns the clicked annotation (by `sourceUrl`).
2. `annotationsToPdfHighlights(group.annotations)` — maps every annotation whose `body.selector` contains one or more recognised PDF selectors (`pdf_bbox`, or `pdf_region` in either coordinate form) to an `InputHighlightData`. Each annotation becomes one highlight whose `bboxes` list collects all its recognised selectors, converting a `pdf_region` to edges as `x1 = left`, `y1 = top`, `x2 = left + width`, `y2 = top + height`. The highlight `id` comes from `annotationHighlightIds(group.annotations)`, which starts from each annotation's own identity (`annotation.index` when the wire supplied one, otherwise its `cit` id plus a digest of its selectors) rather than its position in the group, disambiguating only an id an earlier entry already holds.
3. `selectedHighlightId` is computed for the clicked annotation with the same helper, so the viewer scrolls to it on load — and so selecting another citation of the same document, even on the same page, changes the id and re-navigates.
4. `fileName` is derived from the annotation's `attachment`: `attachment.title` is used when present; otherwise the last path segment of `attachment.url` is URL-decoded with `decodeURIComponent` (so `%20` → space, etc.).
5. `openCanvas` is called directly with `PdfCanvasContent { type: Pdf, url, highlights, selectedHighlightId }` and the resolved `fileName`.
6. Annotations whose `body.selector` carries no recognised PDF selector produce no highlight and are silently skipped.

#### Other sources

When neither the PDF nor the Office mapper returns content, `annotationToDisplayAttachment` converts the annotation's `AttachmentResource` to a `DisplayAttachment` and passes it to the message item's `handleAttachmentClick` — the generic canvas open path when the host supplied an attachment-click handler, otherwise a download.

#### Selector type

`AnnotationBody.selector` may be a single `AnnotationSelector` or an array. Entries with `type === 'pdf_bbox'` or `type === 'pdf_region'` are mapped; all other selector types are ignored. The recognised shapes:

```ts
interface PdfBBoxSelector {
  type: 'pdf_bbox';
  page: number;   // 1-based
  x1: number; y1: number; x2: number; y2: number;
}

/* pdf_region — origin/size pair form */
{ type: 'pdf_region', page: number, bbox: { lt: [left: number, top: number], wh: [width: number, height: number] } }

/* pdf_region — legacy named-coordinate form */
{ type: 'pdf_region', page: number, bbox: { left: number, top: number, width: number, height: number } }
```

---

## Requirements

### Requirement: The canvas panel opens beside the conversation and closes on navigation

Activating an attachment SHALL open `AttachmentCanvas` at the right edge of the conversation layout, keyed by the `attachmentId` the caller supplies. Choosing Preview on the file manager page (`/files`) SHALL open it the same way, at the right edge of that page, beside the file grid. Activating a context file card on the New project, edit and view pages (`/projects/new`, `/projects/edit/...`, `/projects/view/...`) SHALL open it on the inline-end side of that page too, beside the form or the project content, at the conversation route's default and resizable width; the container is mounted on those routes without depending on the attachments-manager overlay feature (see the `project-context-file-preview` capability). The panel SHALL close whenever the URL `pathname` changes, and SHALL be mutually exclusive with both `ConversationSourcesPanel` and the conversation history panel — opening any one of the three closes the other two, synchronously, before any content is fetched. For the canvas this runs through the host's `onBeforeOpen` option of `useOpenAttachmentCanvas`, which is called for image, file, pasted and prompt attachments but not for audio; the pathname auto-close, the `togglePanel` canvas close and the `isCanvasOpen` safety net live in `useConversationPanelRouteState`.

#### Scenario: Activating an attachment opens the panel

- **WHEN** the user activates an attachment card from a message bubble, an input tray, or the sources panel
- **THEN** `openCanvas` is called with the resolved content, file name, and attachment key, and the panel renders open at the right edge

#### Scenario: Only the tile that opened the canvas reads as selected

- **GIVEN** two messages hold attachments with the same content-derived `id`
- **WHEN** one of them opens the canvas
- **THEN** only that message's tile renders selected, because the key carries the message index and each message strips its own prefix

#### Scenario: Navigating away closes the panel

- **WHEN** the `pathname` changes for a conversation switch, catalog navigation, or new chat
- **THEN** `closeCanvas()` runs and the panel is closed

#### Scenario: The panels never overlap

- **WHEN** the user opens the canvas while the sources panel or the history panel is open
- **THEN** the other panel closes immediately on click, before content resolution completes
- **AND** opening either of those panels afterwards closes the canvas

#### Scenario: The chat area keeps a minimum width

- **WHEN** the user drags the canvas resize handle on desktop on a conversation route
- **THEN** the width is clamped between 600 px and `usePanelMaxWidth()`, leaving at least 400 px of chat area
- **AND** on mobile the panel fills the viewport and is not resizable

#### Scenario: The panel on the file manager page opens at a third of the viewport

- **WHEN** the user chooses Preview on `/files` on desktop
- **THEN** the panel opens at about 33% of the viewport width, never narrower than 400 px and never wider than 640 px or `usePanelMaxWidth()`
- **AND** the user can resize it, down to 400 px

#### Scenario: Preview from the file manager opens the panel

- **WHEN** the user chooses Preview on a file row on `/files`
- **THEN** `openCanvas` is called with the resolved content and file name, and the panel renders open at the right edge beside the grid

#### Scenario: A project page opens the panel at the conversation width

- **WHEN** the user activates a context file card on `/projects/view/{bucket}/{path}` on desktop
- **THEN** the panel opens on the inline-end side at the width a conversation route opens it, the page content shrinks beside it, and the user can resize it within the same bounds

#### Scenario: Leaving a project page closes the panel

- **GIVEN** a context file is open on a project page
- **WHEN** the `pathname` changes
- **THEN** `closeCanvas()` runs and the panel is closed

#### Scenario: A project page's mobile header has no sources toggle

- **WHEN** the panel is open on a project page on a mobile viewport
- **THEN** it fills the viewport and its header offers no sources-panel toggle

### Requirement: The canvas is an accessible panel

`SidebarPanel` SHALL render with `role="complementary"` and the `ariaLabel` prop as its accessible name, SHALL be `inert` while closed, and SHALL expose every header control by keyboard with an `aria-label` supplied as a prop. App-level strings SHALL come from i18n — canvas-specific ones from `AttachmentCanvasI18nKeys`, copy/retry/reload labels from `ButtonsI18nKeys` — with the lib carrying English defaults. The capability SHALL NOT be gated behind `ENABLED_FEATURES`; the app renders the canvas on conversation routes only when the `OverlayFeature.AttachmentsManager` UI feature is enabled, and on the file manager route (`/files`) regardless of that feature.

#### Scenario: The panel is a named landmark

- **WHEN** the canvas is open
- **THEN** it exposes `role="complementary"` named by `ariaLabel`, and its close, download, and copy buttons are reachable by Tab with their own labels

#### Scenario: A closed panel is hidden from assistive tech

- **WHEN** the canvas is closed
- **THEN** the panel's `role="complementary"` element carries `inert`, so neither it nor its controls are focusable or exposed to assistive tech

#### Scenario: The canvas follows the AttachmentsManager UI feature

- **WHEN** `OverlayFeature.AttachmentsManager` is disabled and the current route is a conversation route
- **THEN** `AttachmentCanvasContainer` is not rendered

#### Scenario: The canvas is not rendered on other routes

- **WHEN** the current route is neither a conversation route nor `/files`
- **THEN** `AttachmentCanvasContainer` is not rendered

#### Scenario: The file manager route renders the canvas without the AttachmentsManager feature

- **WHEN** the current route is `/files` and `OverlayFeature.AttachmentsManager` is disabled
- **THEN** `AttachmentCanvasContainer` is rendered, so Preview from the file manager can open the panel

### Requirement: Content type routing resolves a typed payload before rendering

`useOpenAttachmentCanvas` SHALL resolve a `DisplayAttachment` into a typed content payload before anything is rendered, switching first on `attachment.type` and then, for files, running the reference-only PDF check, the custom-visualizer lookup, the no-type inline-data fallback, Office MIME detection, MIME routing, Office extension detection, and extension routing in that order. Extension checks for `md`/`markdown`, `json`, `pdf`, and `html`/`htm` SHALL run before the generic `isTextPreviewable` branch, which routes to `resolveCodeCanvasContent`. Anything unmatched SHALL become `UnsupportedCanvasContent`.

#### Scenario: html extension routes to Html

- **WHEN** `openFileCanvas` is called with an attachment whose name ends in `.html`
- **THEN** `resolveHtmlCanvasContent` is called
- **AND** the canvas opens with `HtmlCanvasContent`

#### Scenario: ts extension routes to Code

- **WHEN** `openFileCanvas` is called with an attachment whose name ends in `.ts`
- **THEN** `resolveCodeCanvasContent` is called with `language: 'typescript'`
- **AND** the canvas opens with `CodeCanvasContent`

#### Scenario: A reference-only PDF chunk opens the referenced page

- **GIVEN** an attachment with no `url` and a `referenceUrl` such as `files/{bucket}/report.pdf#page=81`
- **WHEN** `openFileCanvas` runs
- **THEN** `referenceAttachmentToPdfCanvasContent` returns a `PdfCanvasContent` scrolled to page 81, and no further routing runs

#### Scenario: Inline data with no content type renders as text

- **GIVEN** an attachment whose `contentType` is the empty string and whose `data` is present
- **WHEN** `openFileCanvas` runs
- **THEN** `resolveTextCanvasContent` produces the content and the attachment does not fall through to `Unsupported`

### Requirement: Each content type has a dedicated renderer

`AttachmentCanvasBody` — the component `AttachmentCanvas` renders inside the panel chrome — SHALL dispatch on `AttachmentContentType` to the renderer listed in the "Content renderers" table, and SHALL render `Json`, `Code`, and `Html` bodies inside a `dir="ltr"` container so code and tree layout stay left-to-right in an RTL app.

#### Scenario: Code content type uses CodeContent renderer

- **WHEN** `AttachmentCanvas` renders a `CodeCanvasContent`
- **THEN** a `CodeContent` component is mounted in the panel body

#### Scenario: Html content type uses HtmlContent renderer

- **WHEN** `AttachmentCanvas` renders an `HtmlCanvasContent`
- **THEN** an `HtmlContent` component is mounted in the panel body

### Requirement: Load failures are distinguished from unsupported previews

A failed fetch SHALL resolve to `ErrorCanvasContent` carrying `errorType: Forbidden` for HTTP `403` and `errorType: LoadFailed` otherwise, and every `resolveXCanvasContent` SHALL propagate it unchanged rather than wrapping it. `isDownloadable(content)` SHALL return `false` for a `Forbidden` error regardless of `url`, `true` for a `LoadFailed` error or an `Unsupported` payload when `url` is present, and `false` for both `VisualizerCanvasContent` and `McpAppCanvasContent` — neither is a file the user could retrieve.

#### Scenario: A forbidden file offers no download

- **WHEN** the fetch for an attachment returns HTTP `403`
- **THEN** the body shows `forbiddenErrorLabel` and the header renders no download button, even though a `url` is known

#### Scenario: A failed load stays retryable

- **WHEN** the fetch fails with a network error or a non-`403` status and a `url` is known
- **THEN** the body shows `loadErrorLabel` and the download button is still offered

#### Scenario: A failed file load offers Retry

- **GIVEN** `useOpenAttachmentCanvas` opened a file whose load failed with `errorType: LoadFailed`
- **WHEN** the user activates the Retry button under `loadErrorLabel` (`labels.loadErrorRetryLabel`, default `'Retry'`; the app passes `buttons.retry`)
- **THEN** the hook opens the same attachment again as a new request (the provider's request starter), so a late answer to the failed request cannot replace it; a `Forbidden` error never shows Retry

#### Scenario: Image failures surface in the renderer, not as error content

- **WHEN** an image fails to load
- **THEN** `resolveImageCanvasContent` still returns `ImageCanvasContent` and `ImageContent`'s `onError` swaps in the inline error message

### Requirement: Attachment content resolvers prefer a resolvable DIAL download URL over a 0-byte local File

Every attachment-canvas content resolver in `@epam/ai-dial-chat-hooks` that can resolve content from either a local `attachment.file` or a DIAL file id — `resolveImageCanvasContent`, `resolveAttachmentBlobUrl` (and the resolvers built on it, including `resolvePdfCanvasContent` and `resolveOoxmlCanvasContent`), `resolveAttachmentText` (and the resolvers built on it, including text/Markdown/code/JSON and `resolveVisualizerCanvasContent`), and `hasAttachmentTextSource` — SHALL apply this source precedence: a local `attachment.file` **with bytes** resolves first; when the local `File` is 0-byte or absent, the host-injected DIAL download URL (`resolvers.resolveDialUrl(attachment)`, i.e. a `files/{bucket}/{path}` id in `attachment.url` or `attachment.referenceUrl`) resolves before the 0-byte local `File`. The remaining fallback order (`attachment.previewUrl`, then inline base64 `attachment.data`, then any type-specific external-URL tail) SHALL be unchanged.

`resolveImageCanvasContent` SHALL check `attachment.isPreviewBlocked` before this precedence: when it is `true` the resolver returns `null` without reading `attachment.file`, the DIAL URL, `attachment.previewUrl` or `attachment.data`. The host's image resolver (`useAttachmentCanvasResolvers` in `apps/chat`) SHALL also return `null` when the URL the precedence produced fails the message image policy, so a stale or alternate field never reaches the canvas.

Rationale: a file-manager-selected attachment carries a 0-byte placeholder `File` (synthesized by `dialFileToAttachment` to satisfy the required `Attachment.file` field) while its real content sits behind the DIAL url; local-`File`-first precedence hands the renderer an object URL over that empty placeholder (issue #8761). Conversely, the composer's eager-upload flow assigns the DIAL url before send while keeping the real local `File`, so a `File` with bytes must keep winning to preserve the instant, offline-capable in-memory preview.

#### Scenario: File-manager image previews from its DIAL content

- **GIVEN** an image attachment shaped like a file-manager selection: `attachment.file` is a 0-byte `File` typed `image/png` and `attachment.url` is `files/{bucket}/path/image.png`
- **WHEN** `resolveImageCanvasContent` is called
- **THEN** it returns `ImageCanvasContent` whose `url` is the resolved DIAL download URL, not an object URL over `attachment.file`

#### Scenario: File-manager PDF content is fetched from the DIAL download URL

- **GIVEN** an attachment whose `attachment.file` is a 0-byte placeholder `File` and whose `attachment.url` is a `files/{bucket}/{path}` id
- **WHEN** `resolvePdfCanvasContent` (via `resolveAttachmentBlobUrl`) is called
- **THEN** content is fetched from the resolved DIAL download URL (through the existing blob cache and error classification), not from `attachment.file`

#### Scenario: An uploaded-but-unsent attachment previews from its local File without network

- **GIVEN** an attachment whose `attachment.file` holds the real bytes and whose `attachment.url` is the DIAL id assigned by the composer's eager upload
- **WHEN** `resolveImageCanvasContent` or `resolvePdfCanvasContent` (via `resolveAttachmentBlobUrl`) is called
- **THEN** the content resolves from the local `File` (an object URL), and no DIAL download or metadata fetch is issued

#### Scenario: A genuine local file still resolves locally, including zero-byte text

- **GIVEN** an attachment with a local `attachment.file` and no `files/` id in `url` or `referenceUrl`
- **WHEN** any content resolver or `hasAttachmentTextSource` is called
- **THEN** behavior is unchanged from local resolution: blob/text content comes from `attachment.file`, and a zero-byte text `File` resolves to empty text rather than "no source"

#### Scenario: hasAttachmentTextSource reports a DIAL-hosted attachment as a text source

- **GIVEN** an attachment whose `attachment.url` is a `files/{bucket}/{path}` id (with or without a placeholder `File`)
- **WHEN** `hasAttachmentTextSource` is called
- **THEN** it returns `true`, so a fetched-and-rejected HTML payload is classified as "fetched and rejected" rather than "nothing to fetch"


#### Scenario: A blocked image attachment resolves to nothing

- **GIVEN** a blocked image returned by the mapper without source fields
- **WHEN** `resolveImageCanvasContent` is called
- **THEN** it returns `null` without creating a URL

#### Scenario: The host refuses an image URL the policy rejects

- **GIVEN** an image attachment not marked blocked whose only source is an external `previewUrl` the message image policy refuses
- **WHEN** the app's `resolveImageContent` is called
- **THEN** it returns `null`, so the canvas opens no image

### Requirement: `AttachmentContentType.Visualizer` variant

`libs/attachment-canvas/src/types/attachment-canvas.ts` SHALL add a new enum member `AttachmentContentType.Visualizer`.

`libs/attachment-canvas/src/models/attachment-canvas.ts` SHALL add a new member to the `AttachmentCanvasContent` discriminated union:

```ts
interface VisualizerCanvasContent {
  type: AttachmentContentType.Visualizer;
  url: string;                              // iframe src, from the registry entry's `url`
  mimeType: string;                         // the attachment's own MIME (NOT the entry's raw
                                            // `contentType`, which may be a comma-separated list)
  data: unknown;                            // opaque attachment payload consumed by the visualizer
  layout: CustomVisualizerDataLayout;       // themeId, width, height, mobileHeight
  visualizerName: string;                   // postMessage type prefix — MUST be the registry
                                            // entry's `title`; the iframe app is constructed
                                            // with the identical string or nothing is received
  requestTimeout?: number;                  // from the registry entry; bounds send(), default
                                            // 10000ms. Does NOT bound the handshake.
}
```

`isDownloadable(content)` SHALL return `false` for a `VisualizerCanvasContent` value.

**RTL impact:** none directly; canvas panel chrome already handles direction.

**i18n impact:** none; visualizer chrome carries no lib-side user-visible strings.

#### Scenario: Visualizer content is not downloadable

- **WHEN** the canvas is opened with a `VisualizerCanvasContent` and `onDownload` is provided
- **THEN** the download button in the canvas header is not rendered

#### Scenario: Panel opens with visualizer content

- **WHEN** `openCanvas` is called with a `VisualizerCanvasContent` and `fileName`
- **THEN** `AttachmentCanvasContext.content` equals the passed content
- **AND** `AttachmentCanvasContainer` re-renders with the panel open and the visualizer renderer inside

### Requirement: `VisualizerCanvasRenderer` component

`libs/attachment-canvas/src/components/VisualizerCanvasRenderer/VisualizerCanvasRenderer.tsx` SHALL render an iframe host and drive the visualizer handshake and data delivery through the workspace package `@epam/ai-dial-visualizer-connector` (`libs/visualizer-connector`). It imports `VisualizerConnector`, `VisualizerConnectorRequests` and `VisualizerConnectorEvents` from that package. Behaviour:

- On mount, it creates a `VisualizerConnector` bound to the container element and passes `domain: content.url`, `visualizerName: content.visualizerName` and `requestTimeout: content.requestTimeout`. It SHALL NOT pass `hostDomain`.
- It awaits `.ready()` and then dispatches exactly one request, chosen by the content variant it was given:
  - `AttachmentContentType.Visualizer` → `.send(VisualizerConnectorRequests.SendVisualizeData, { mimeType: content.mimeType, visualizerData: { layout: content.layout, ...content.data } })` (wire value `SEND_VISUALIZE_DATA`).
  - `AttachmentContentType.GroupedVisualizer` → `.send(VisualizerConnectorRequests.SendGroupedVisualizeData, { attachments: content.attachments, layout: content.layout })` (wire value `SEND_GROUPED_VISUALIZE_DATA`).
- It sets the `title` attribute of the iframe that the connector created:
  - to the optional `frameTitle` prop when one is given;
  - otherwise to `content.visualizerName` with surrounding whitespace removed;
  - to nothing when that name is empty.

  An unnamed iframe is announced as an anonymous frame. The title is applied in its own effect, so renaming the frame never tears down the connector or refetches.
- On unmount, it calls `connector.destroy()` exactly once for that instance.
- It shows a loading state while `.ready()` is pending. `.ready()` never times out (see the `custom-visualizers` capability), so a visualizer that never completes the handshake leaves the body in the loading state indefinitely. This is intended.
- It shows an error state when the dispatched `send()` rejects on its own timeout, or when `.ready()` rejects because of `destroy()`.
- It SHALL keep the connector instance stable across parent re-renders that do not change `url`, `visualizerName` or `requestTimeout`, so those re-renders do not tear down the iframe. This applies to both variants: appending attachments to a grouped payload during streaming changes the content object's identity but MUST NOT remount the iframe.

The component MUST NOT read from any app-level context (auth, theme, i18n, feature flags). Everything the visualizer needs arrives through the canvas content object.

#### Scenario: the iframe carries an accessible name

- **WHEN** the renderer mounts with `visualizerName: 'my-viz'` and no `frameTitle`
- **THEN** the iframe's `title` attribute is `'my-viz'`
- **AND** an explicit `frameTitle` takes precedence over it
- **AND** a `visualizerName` that is only whitespace leaves the iframe untitled

#### Scenario: connector is destroyed on unmount

- **WHEN** the `VisualizerCanvasRenderer` unmounts
- **THEN** `VisualizerConnector.destroy()` is called
- **AND** the iframe element is removed from the DOM

#### Scenario: connector is constructed without hostDomain

- **WHEN** the renderer mounts
- **THEN** the `VisualizerConnector` options contain `domain`, `visualizerName` and `requestTimeout`
- **AND** they do not contain `hostDomain`

#### Scenario: SEND_VISUALIZE_DATA is dispatched after READY_TO_INTERACT

- **WHEN** the renderer was given a `VisualizerCanvasContent` and the iframe posts `${visualizerName}/READY_TO_INTERACT`
- **THEN** the renderer calls `connector.send(VisualizerConnectorRequests.SendVisualizeData, …)` exactly once, with wire value `SEND_VISUALIZE_DATA`
- **AND** the payload's `layout` equals `content.layout`

#### Scenario: SEND_GROUPED_VISUALIZE_DATA is dispatched for grouped content

- **WHEN** the renderer was given a `GroupedVisualizerCanvasContent` and the iframe posts `${visualizerName}/READY_TO_INTERACT`
- **THEN** the renderer calls `connector.send(VisualizerConnectorRequests.SendGroupedVisualizeData, …)` exactly once, with wire value `SEND_GROUPED_VISUALIZE_DATA`
- **AND** the payload is `{ attachments, layout }` taken from the content
- **AND** no `SEND_VISUALIZE_DATA` request is sent

#### Scenario: send failure surfaces error state

- **WHEN** the dispatched `send()` promise rejects because no `/RESPONSE` arrived within `requestTimeout`
- **THEN** the renderer shows an error state
- **AND** the canvas can still be closed with the header's close button

#### Scenario: incomplete handshake stays in the loading state

- **WHEN** the iframe mounts but never posts `READY_TO_INTERACT`
- **THEN** the renderer keeps showing the loading state and does not show an error
- **AND** the canvas can still be closed with the header's close button

### Requirement: `AttachmentCanvas` switch handles Visualizer variant

`libs/attachment-canvas/src/components/AttachmentCanvasBody/AttachmentCanvasBody.tsx` — which owns the switch over `AttachmentContentType` — SHALL carry a `case AttachmentContentType.Visualizer` branch that renders `<VisualizerCanvasRenderer content={content} />` inside the panel body.

The panel chrome (header, close button, resize handle, keyboard/ARIA behaviour) SHALL be identical to the chrome used for other content types.

**Feature flag:** none. The variant is reachable only when the app builds a `VisualizerCanvasContent` from a populated registry.

#### Scenario: rendering switch dispatches to the visualizer branch

- **WHEN** `AttachmentCanvas` is rendered with a `VisualizerCanvasContent`
- **THEN** the panel body contains a mounted `VisualizerCanvasRenderer`
- **AND** the panel header renders the `fileName` as usual

### Requirement: `useOpenAttachmentCanvas` dispatches to the visualizer branch before content-type handling

The canvas hook's internal `openFileCanvas` SHALL check the attachment's `contentType` against the injected `CustomVisualizer[]` registry (a case-insensitive `findVisualizerForMime` lookup) **before** its `switch (contentType)` block rather than as a case inside it — so the lookup also pre-empts the no-type inline-data fallback and the Office MIME check, not merely the `MIMEType.PDF`, `MIMEType.Markdown`, and `MIMEType.JSON` cases. Only the reference-only PDF check runs ahead of it.

The registry reaches the hook as the `customVisualizers` option; the app supplies it from `useCustomVisualizers()`.

When a match is found:

- The hook delegates to its injected `resolveVisualizerContent(attachment, visualizerEntry, themeId)` resolver rather than fetching the payload itself.
- On success, that resolver builds a `VisualizerCanvasContent`: `url` from the registry entry, `mimeType` from the attachment's own `contentType`, `data` from the fetched payload, `layout` with `width`/`height`/`mobileHeight` from the registry entry plus the `themeId` the host passed to the hook, `visualizerName` from the registry entry's `title`, and `requestTimeout` from the registry entry. The hook opens the canvas with it and returns `true`.
- When the resolver yields `null` (payload fetch failed), the hook falls through to the remaining routing and ultimately to `Unsupported` — unchanged behaviour.

When the registry is empty or no entry matches, `openFileCanvas` behaves exactly as it did before this addition.

`useAttachmentAction` (`libs/chat-hooks`) is NOT modified by this addition. It only runs as a fallback when `openAttachmentCanvas` returns `false` (see "Open triggers" above), and a matched visualizer MIME always causes `openAttachmentCanvas` to return `true` — so `useAttachmentAction` would never observe a visualizer-eligible attachment.

**Feature flag:** none. The `CUSTOM_VISUALIZERS` env is the effective gate.

**RTL impact:** none. Canvas chrome already handles direction.

**i18n impact:** none new. Existing labels are reused.

#### Scenario: MIME matches a visualizer registry entry from a message bubble click

- **WHEN** `handleMessageAttachmentClick` (`ConversationView.tsx`) is invoked for an attachment whose `contentType` matches a `customVisualizers` entry
- **THEN** `openAttachmentCanvas` resolves a `VisualizerCanvasContent` and calls `openCanvas` with it
- **AND** the panel opens with the visualizer renderer, not the PDF/Markdown/JSON/Unsupported branch

#### Scenario: MIME matches but payload fetch fails — falls back to existing handling

- **WHEN** the registry contains a matching entry but fetching the attachment payload rejects
- **THEN** `openFileCanvas` falls through to the existing `contentType`/extension switch for that attachment

#### Scenario: Registry is empty — behaviour unchanged

- **WHEN** the `customVisualizers` registry is `[]`
- **THEN** `openFileCanvas` behaves exactly as it did before this addition

#### Scenario: MIME does not match any registry entry

- **WHEN** the registry contains only `contentType: 'application/x-my-viz'` and the attachment's `contentType` is `'application/pdf'`
- **THEN** the visualizer branch does not fire; the existing `MIMEType.PDF` case handles the attachment

### Requirement: `downloadAttachmentContent` guarantees a file extension on every download

`downloadAttachmentContent(content, fileName?)` in `libs/attachment-canvas/src/utils/download.ts` SHALL call `ensureDownloadFilename(fileName ?? 'attachment', contentUrl, contentMimeType)` before passing the name to any download trigger (`triggerBlobDownload` or `triggerAnchorDownload`). `contentUrl` and `contentMimeType` are extracted from `content` by the private `getContentUrlAndMimeType` helper according to the following dispatch:

| Content type | URL supplied to `ensureDownloadFilename` | MIME type supplied |
|---|---|---|
| `Image` | `content.url` | — |
| `Audio` | `content.url` | `content.mimeType` |
| `Pdf` | `content.url` | `MIMEType.PDF` (`'application/pdf'`) |
| `Ooxml` | `content.url` | MIME type for `content.format` (`docx`/`xlsx`/`pptx`) |
| `Html` | `content.url` | `MIMEType.HTML` (`'text/html'`) |
| `Unsupported`, `Error` | `content.url` | — |
| `PlainText`, `Code` | — | `MIMEType.Plain` (`'text/plain'`) |
| `Markdown`, `MarkdownTable` | — | `MIMEType.Markdown` (`'text/markdown'`) |
| `Json` | — | `MIMEType.JSON` (`'application/json'`) |
| `Visualizer`, `GroupedVisualizer`, `McpApp` | — | — (these are not downloadable) |

`MarkdownTable` gets a Markdown MIME here, but `isDownloadable` returns `false` for it, so the generic download button is hidden; a standalone table downloads through its own inline CSV action. `Html` is downloadable only when `content.url != null`.

`ensureDownloadFilename` derives the extension with three-priority logic: (1) when the supplied name already contains a `.`, it is returned unchanged; (2) when a URL is available, its last path segment's extension is appended to the name; (3) when a MIME type is available and present in `MIME_TYPE_EXT_MAP` (from `libs/chat-shared/src/constants/mime-types.ts`), that extension is appended; (4) when none of the above applies, the name is returned unchanged and the download proceeds without an extension.

#### Scenario: Name already has an extension

- **GIVEN** `fileName` is `'report.docx'`
- **WHEN** `downloadAttachmentContent` is called for an `OoxmlCanvasContent`
- **THEN** the downloaded file is named `'report.docx'` — unchanged, because the name already carries an extension

#### Scenario: URL path segment provides the extension

- **GIVEN** `fileName` is `'Q3 Financial Summary'` (a citation title with no extension) and `content.url` is `'files/bucket/uploads/report.pdf'`
- **WHEN** `downloadAttachmentContent` is called for a `PdfCanvasContent`
- **THEN** the downloaded file is named `'Q3 Financial Summary.pdf'` — the extension is taken from the URL's last path segment

#### Scenario: MIME type fallback provides the extension for a blob download

- **GIVEN** `fileName` is `'notes'` and the content type is `PlainText`
- **WHEN** `downloadAttachmentContent` is called
- **THEN** the downloaded file is named `'notes.txt'` — the extension comes from `MIME_TYPE_EXT_MAP['text/plain']`

#### Scenario: MIME type fallback provides the extension for JSON, Markdown, and HTML

- **GIVEN** `fileName` is `'data'` and the content type is `Json`
- **WHEN** `downloadAttachmentContent` is called
- **THEN** the downloaded file is named `'data.json'`
- **AND** the same logic applies for `Markdown` → `'.md'` and `Html` (anchor download) → `'.html'`

#### Scenario: No extension can be derived

- **GIVEN** `fileName` is `'attachment'`, the content has no URL, and the MIME type is absent or not present in `MIME_TYPE_EXT_MAP`
- **WHEN** `downloadAttachmentContent` is called
- **THEN** the downloaded file is named `'attachment'` — no extension is appended and the download still completes

### Requirement: PDF worker preparation is awaited, shared, and retryable

`PdfContent` SHALL NOT mount its underlying `DocumentPreview` viewer until the host-supplied `configurePdfWorker` callback's returned promise (when the prop is supplied) has resolved. Concurrent PDF opens that trigger preparation while it is already in flight SHALL share the same pending preparation rather than invoking `configurePdfWorker` again. A successful preparation SHALL be memoized so later PDF opens do not re-invoke `configurePdfWorker`. A rejected preparation SHALL clear its retryable state so a later attempt invokes `configurePdfWorker` again instead of the rejection being cached permanently. When `configurePdfWorker` is omitted, `DocumentPreview` mounts immediately, preserving the existing CDN-hosted worker fallback.

#### Scenario: Viewer waits for preparation to resolve

- **WHEN** a PDF attachment is opened and `configurePdfWorker` is supplied
- **THEN** `DocumentPreview` does not mount until the callback's returned promise resolves

#### Scenario: Concurrent opens share one in-flight preparation

- **WHEN** a second PDF attachment is opened while an earlier preparation triggered by `configurePdfWorker` is still pending
- **THEN** `configurePdfWorker` is not invoked a second time, and both opens proceed once the single pending preparation resolves

#### Scenario: A later PDF open reuses a successful preparation

- **WHEN** a PDF attachment is opened after `configurePdfWorker` has already resolved successfully in the same session
- **THEN** `configurePdfWorker` is not invoked again and the viewer mounts immediately

#### Scenario: A failed preparation can be retried

- **WHEN** `configurePdfWorker`'s returned promise rejects, and the user retries (or opens another PDF) afterward
- **THEN** `configurePdfWorker` is invoked again rather than the earlier rejection being reused

#### Scenario: Omitted adapter skips the preparation gate

- **WHEN** `configurePdfWorker` is not supplied
- **THEN** `DocumentPreview` mounts immediately using the existing CDN-hosted worker fallback, unchanged from current behavior

### Requirement: One PDF selector reader serves both highlight geometry and page navigation

`libs/quotations/src/utils/annotation.ts` SHALL expose a single internal reader that converts one `AnnotationSelector` to the highlighter's `{ page, x1, y1, x2, y2 }` box shape, or `undefined` when the selector is not a recognised PDF selector or fails validation. Both `annotationsToPdfHighlights` and `getAnnotationPdfPage` SHALL derive their geometry-backed result from that one reader, so every selector that produces a highlight also produces the same page number.

Page navigation SHALL additionally accept a **page-only** PDF selector: a `pdf_bbox` or `pdf_region` selector whose `page` is an integer `>= 1` but whose geometry is absent or fails validation (e.g. `{ type: 'pdf_region', page: 2 }`). Such a selector yields a page but never a highlight. A second internal page reader SHALL validate only `type` and `page` for this fallback, so a page number is never taken from a non-PDF selector type.

The reader SHALL recognise three input shapes:

```ts
/* 1. pdf_bbox — absolute edges (existing) */
{ type: 'pdf_bbox', page: 1, x1: 58.752, y1: 383.328, x2: 550.8, y2: 412.632 }

/* 2. pdf_region — origin/size pair form */
{ type: 'pdf_region', page: 1, bbox: { lt: [58.752, 383.328], wh: [492.048, 29.304] } }

/* 3. pdf_region — legacy named-coordinate form */
{ type: 'pdf_region', page: 1, bbox: { left: 58.752, top: 383.328, width: 492.048, height: 29.304 } }
```

A `pdf_region` bbox SHALL convert to edges as `x1 = left`, `y1 = top`, `x2 = left + width`, `y2 = top + height`, where `left`/`top` come from `lt[0]`/`lt[1]` and `width`/`height` from `wh[0]`/`wh[1]` in the origin/size form. All three shapes above describe the same region and SHALL therefore produce the identical box.

When both coordinate forms are present on the same `bbox`, the reader SHALL prefer `lt`/`wh` and ignore the named fields, so a producer emitting both is read one way deterministically.

Validation SHALL be per selector and non-throwing: the reader SHALL reject a selector whose `page` is absent, non-integer, or `< 1`, and one whose four resulting coordinates are not all finite numbers. A zero-area box SHALL remain valid (it still carries a page). Rejecting one selector SHALL NOT discard the other selectors in the same array and SHALL NOT throw for `null`, a primitive, a missing `bbox`, a non-object `bbox`, a short or non-numeric `lt`/`wh` array, or an unrecognised `type`.

`annotationsToPdfHighlights` SHALL keep its current contract with the wider set of selector shapes: `body.selector` may be a single selector or an array; one annotation still yields at most one `InputHighlightData` whose `bboxes` collects every box the reader accepted from that annotation, in selector order; the highlight `id` is derived by the shared annotation-identity helper described in the "Citation highlight ids identify the annotation, not its position in the clicked group" requirement (no longer the input position); `CITATION_HIGHLIGHT_STYLE` is unchanged; and an annotation contributing no accepted box still produces no highlight.

`getAnnotationPdfPage` SHALL return the `page` of the first selector the box reader accepts, so the page matches the selected highlight whenever geometry exists. When the box reader accepts none, it SHALL return the `page` of the first page-only `pdf_bbox`/`pdf_region` selector, and `undefined` when neither exists.

The original annotations SHALL NOT be mutated and the persisted message format SHALL NOT change — conversion happens only where PDF preview data is built, so a message saved with `pdf_region` selectors is reloaded and re-read the same way.

**i18n**: none — no new user-visible strings.
**RTL**: none — no new UI; the change is pure coordinate reading.
**Feature flag**: none — the new shapes are accepted unconditionally.
**Memoisation**: none beyond existing behavior; the reader is a pure function called from the existing mappers.
**Accessibility**: unchanged — highlight selection, keyboard navigation, and the viewer's own affordances are untouched.

#### Scenario: The three supplied coordinate forms produce the same highlight

- **WHEN** three annotations carry, respectively, `{ type: 'pdf_bbox', page: 1, x1: 58.752, y1: 383.328, x2: 550.8, y2: 412.632 }`, `{ type: 'pdf_region', page: 1, bbox: { lt: [58.752, 383.328], wh: [492.048, 29.304] } }`, and `{ type: 'pdf_region', page: 1, bbox: { left: 58.752, top: 383.328, width: 492.048, height: 29.304 } }`
- **THEN** `annotationsToPdfHighlights` returns one highlight per annotation, each with a single bbox equal to `{ page: 1, x1: 58.752, y1: 383.328, x2: 550.8, y2: 412.632 }`, and `getAnnotationPdfPage` returns `1` for all three

#### Scenario: A scalar pdf_region selector produces a highlight and a page

- **WHEN** an annotation's `body.selector` is a single `pdf_region` object with `page: 4` and a valid `lt`/`wh` bbox
- **THEN** `annotationsToPdfHighlights` returns one highlight with one bbox on page 4 and `getAnnotationPdfPage` returns `4`

#### Scenario: A mixed selector array collects every box on one highlight

- **WHEN** one annotation's `body.selector` array holds a `pdf_bbox` entry on page 2, a `pdf_region` `lt`/`wh` entry on page 5, and a `text_character_range` entry
- **THEN** the annotation yields exactly one highlight whose `bboxes` are the page-2 and page-5 boxes in that order, the `text_character_range` entry is ignored, and `getAnnotationPdfPage` returns `2`

#### Scenario: A malformed region does not discard its valid siblings

- **WHEN** a selector array holds `{ type: 'pdf_region', page: 1, bbox: { lt: [1], wh: [2, 3] } }`, `{ type: 'pdf_region', page: 0, bbox: { left: 0, top: 0, width: 1, height: 1 } }`, `null`, and then a valid `pdf_region` entry on page 6
- **THEN** no error is thrown, the first three entries are skipped, the highlight carries only the page-6 box, and `getAnnotationPdfPage` returns `6`

#### Scenario: A region with a non-finite coordinate produces no highlight

- **WHEN** a `pdf_region` selector's `wh` contains `NaN`, or its `bbox` is absent or not an object
- **THEN** the box reader rejects that selector and it contributes no bbox
- **AND** its `page`, when a valid integer `>= 1`, is still used by `getAnnotationPdfPage` as the page-only fallback

#### Scenario: A page-only pdf_region selector navigates without a highlight

- **WHEN** an annotation's `body.selector` is `[{ type: 'pdf_region', page: 2 }]`
- **THEN** `annotationsToPdfHighlights` produces no highlight for it and `getAnnotationPdfPage` returns `2`

#### Scenario: Geometry wins over an earlier page-only selector

- **WHEN** a selector array holds `{ type: 'pdf_region', page: 2 }` followed by a valid `pdf_region` `lt`/`wh` entry on page 5
- **THEN** `getAnnotationPdfPage` returns `5`, the page of the highlighted region

#### Scenario: A page-only fallback still rejects invalid pages and non-PDF types

- **WHEN** the only selectors are page-only PDF selectors with `page` `0`, `1.5`, or the string `'2'`, or a non-PDF selector such as `docx_text_range` carrying `page: 2`
- **THEN** `getAnnotationPdfPage` returns `undefined`

#### Scenario: A zero-size region still navigates

- **WHEN** a `pdf_region` selector on page 5 has `wh: [0, 0]`
- **THEN** the box `{ page: 5, x1, y1, x2: x1, y2: y1 }` is produced and `getAnnotationPdfPage` returns `5`, matching the existing all-zero `pdf_bbox` behavior

#### Scenario: A quote-only citation gets no fabricated highlight

- **WHEN** an annotation has a `body.quote` and a PDF source attachment but no `body.selector`
- **THEN** `annotationsToPdfHighlights` produces no highlight for it, `getAnnotationPdfPage` returns `undefined`, and the PDF opens unhighlighted at the viewer's default page

#### Scenario: Both coordinate forms on one bbox resolve deterministically

- **WHEN** a `pdf_region` bbox carries `lt`/`wh` and `left`/`top`/`width`/`height` with conflicting values
- **THEN** the reader uses `lt`/`wh` and ignores the named fields

#### Scenario: Existing pdf_bbox annotations keep their geometry and page

- **WHEN** every selector on a message is `pdf_bbox`, including entries with all-zero coordinates, a missing page, or a non-integer page
- **THEN** the highlight geometry, styling, and selected page are identical to the behavior before this change, and the highlight ids are whatever the annotation-identity helper produces — equal to `annotation.index` when the wire supplied one

### Requirement: PDF citation preview navigates to the annotation's referenced page independent of highlight geometry

When opening a PDF citation or a reference-only PDF-page chip in the attachment canvas, the panel SHALL navigate to the page specified by the triggering annotation's/reference's page number, whether or not that page's bounding box is renderable as a visible highlight.

`PdfCanvasContent` (`libs/attachment-canvas/src/models/attachment-canvas.ts`) SHALL include an optional `page?: number` field — a 1-based page to navigate to on initial load, independent of `highlights`/`selectedHighlightId`.

`annotationToPdfCanvasContent` (`libs/chat-hooks/src/files/attachment-canvas.ts`) SHALL set `page` from the clicked annotation's own `body.selector` (single object or array), using `getAnnotationPdfPage`: the page of the first entry the PDF selector box reader accepts — a `pdf_bbox` or a `pdf_region` selector with an integer `page >= 1` and finite geometry — or, when none has valid geometry, the page of the first page-only `pdf_bbox`/`pdf_region` selector with an integer `page >= 1`, skipping malformed entries and invalid pages; otherwise `page` is `undefined`. This selection SHALL use the exact annotation the caller passes in (the annotation the user clicked/selected within a grouped citation), never the group's `primaryAnnotation`, and SHALL NOT derive the page from `body.title` or any other display text.

`referenceAttachmentToPdfCanvasContent` (`libs/chat-hooks/src/files/attachment-canvas.ts`) SHALL likewise set `page` to the parsed page fragment when a reference-only PDF URL carries one (e.g. `files/{bucket}/report.pdf#page=81`).

`PdfContent` (`libs/attachment-canvas/src/components/PdfContent/PdfContent.tsx`) SHALL accept a `selectedPageNumber?: number` prop, forward it directly to the vendor `DocumentPreview`'s own `selectedPageNumber` prop, and prefer it over the highlight-bbox lookup when initialising and syncing its internal `selectedPage` state (which also drives the thumbnails panel's scroll position). `AttachmentCanvasBody` SHALL pass `content.page` as this prop when rendering `PdfCanvasContent`.

The mapper SHALL find the group by exact annotation membership, not source URL alone, and include highlights only from that group's annotations for the selected PDF. When no generated highlight matches the clicked annotation but `page` is set, it SHALL append an invisible page-anchor highlight — a zero-area box at the top of that page (`x1 = y1 = x2 = y2 = 0`), transparent, `opacity: 0`, the same shape `referenceAttachmentToPdfCanvasContent` uses — with an id distinct from every generated highlight, and select it. Selecting a highlight routes the vendor viewer through highlight navigation, which runs after its initial auto-zoom; a bare `selectedPageNumber` is applied before that zoom and reset to page 1 by it. It SHALL omit a selected highlight ID only when no generated highlight matches and `page` is `undefined`. Highlight generation SHALL ignore malformed selectors, invalid pages, and non-finite coordinates, while retaining valid zero-area boxes. Download behavior and non-PDF routing SHALL remain unchanged.

The wrapper SHALL NOT schedule its default-page-1 fallback when an explicit page or selected highlight is present. This prevents wrapper-originated resets; asynchronous vendor auto-zoom resets remain a diagnostic investigation, not a verified fix in this change.

**i18n**: none — no new user-visible strings.
**RTL**: none — no new UI; page navigation is an internal viewer scroll operation.
**Feature flag**: none.

#### Scenario: Citation with page 1 opens page 1

- **WHEN** the user clicks Preview for a PDF citation whose annotation has a `pdf_bbox` selector with `page: 1`
- **THEN** the canvas opens with `PdfCanvasContent.page === 1` and the viewer navigates to page 1

#### Scenario: Citation with page 3 opens page 3

- **WHEN** the user clicks Preview for a PDF citation whose annotation has a `pdf_bbox` selector with `page: 3`
- **THEN** the canvas opens with `PdfCanvasContent.page === 3` and the viewer navigates to page 3

#### Scenario: Citation with a pdf_region selector opens its page and highlights its region

- **WHEN** the user clicks Preview for a PDF citation whose annotation has `{ type: 'pdf_region', page: 1, bbox: { lt: [58.752, 383.328], wh: [492.048, 29.304] } }`
- **THEN** the canvas opens with `PdfCanvasContent.page === 1`, `highlights` carrying the converted box `{ page: 1, x1: 58.752, y1: 383.328, x2: 550.8, y2: 412.632 }`, and `selectedHighlightId` set to that annotation's highlight, so the viewer scrolls to the cited location

#### Scenario: A previously saved pdf_region message previews correctly on reload

- **GIVEN** a persisted assistant message whose `custom_content.annotations` carry `pdf_region` body selectors with their coordinates present
- **WHEN** the conversation is reloaded and the user clicks one of its citations
- **THEN** the preview highlights and page are the same as they would be for the equivalent `pdf_bbox` selectors, with no change to the stored message

#### Scenario: Navigation succeeds with an all-zero bounding box

- **WHEN** the clicked annotation's `pdf_bbox` selector has `x1: 0, y1: 0, x2: 0, y2: 0` and `page: 5`
- **THEN** `PdfCanvasContent.page` is `5` and the viewer navigates to page 5, even though no visible highlight rectangle is rendered for that annotation

#### Scenario: Valid non-zero bounding boxes still render as highlights

- **WHEN** the clicked annotation's `pdf_bbox` selector has non-zero coordinates
- **THEN** `PdfCanvasContent.highlights`/`selectedHighlightId` are populated exactly as before, and the highlight renders at its bounding box in addition to the viewer navigating to `page`

#### Scenario: Two citations for the same PDF at different pages open their respective pages

- **WHEN** the user previews one citation with `page: 2` and then, in the same canvas session, a second citation for the same source PDF with `page: 9`
- **THEN** each preview's `PdfCanvasContent.page` matches its own annotation's page, and the viewer navigates to page 2 then page 9 respectively

#### Scenario: A grouped citation opens the page of the currently selected annotation, not the group's primary annotation

- **WHEN** a citation group contains annotations for pages 2 and 7 of the same PDF, the group's `primaryAnnotation` is the page-2 entry, and the user has switched the popup to the page-7 annotation before clicking Preview
- **THEN** `annotationToPdfCanvasContent` is called with the page-7 annotation and returns `PdfCanvasContent.page === 7`

#### Scenario: A page-only citation opens its page without a highlight

- **WHEN** the user clicks Preview for a PDF citation whose annotation has `body.selector: [{ type: 'pdf_region', page: 2 }]` and no `bbox`
- **THEN** the canvas opens with `PdfCanvasContent.page === 2` and `highlights` holding only an invisible zero-area page-anchor box on page 2, which is the `selectedHighlightId`, and the viewer navigates to page 2 with no visible highlight

#### Scenario: A malformed region keeps its page

- **WHEN** the clicked annotation has a single `pdf_region` selector with `page: 3` and a malformed `bbox` (`lt: [1]`)
- **THEN** `PdfCanvasContent.page === 3`, and `highlights` holds only the selected invisible page-anchor box on page 3

#### Scenario: A page-only annotation keeps its group's other highlights

- **WHEN** the clicked page-only annotation (page 4) shares a citation group and PDF with an annotation that has valid geometry on page 1
- **THEN** `highlights` carries the sibling's page-1 highlight followed by the page-4 anchor, and `selectedHighlightId` is the anchor's id

#### Scenario: Missing or invalid page data falls back to the existing default

- **WHEN** the clicked annotation has no `body.selector`, no recognised PDF selector, or every such selector's `page` is missing, non-integer, or less than 1
- **THEN** `getAnnotationPdfPage` returns `undefined`, `PdfCanvasContent.page` is `undefined`, and the canvas falls back to the existing default behavior (page 1) without throwing

#### Scenario: Reference-only PDF-page reference also navigates independent of highlight geometry

- **WHEN** a reference-only attachment's `reference_url` is `files/{bucket}/report.pdf#page=81`
- **THEN** `referenceAttachmentToPdfCanvasContent` returns `PdfCanvasContent.page === 81` in addition to its existing zero-area invisible highlight, and the viewer navigates to page 81

#### Scenario: Non-PDF citations and plain PDF previews are unaffected

- **WHEN** an annotation's source attachment is not `application/pdf`, or a PDF is opened directly (not through a citation) with no page data
- **THEN** `PdfCanvasContent.page` is not set by this requirement's logic, and the existing preview/open behavior for that content type is unchanged

#### Scenario: Malformed entries precede a valid page

- **WHEN** body selectors contain null, a non-positive page, and then a valid `pdf_bbox` with page 7
- **THEN** page 7 is selected without throwing

#### Scenario: Separate markers share a PDF and a group includes another PDF

- **WHEN** a selected annotation belongs to the second cit group, both groups cite the same PDF, and its group also cites a different PDF
- **THEN** preview highlights come only from the selected group's matching PDF annotations, and the selected highlight exists when valid geometry is available

#### Scenario: Explicit page without a highlight survives wrapper readiness

- **WHEN** the viewer reports readiness for page 3 with no selected highlight
- **THEN** the wrapper does not schedule or invoke its page-1 fallback

### Requirement: Office citation preview navigates to and highlights the annotation's cited location

When opening a citation whose source attachment is a DOCX, XLSX, or PPTX file, the attachment canvas SHALL open that document, navigate to the cited location, and mark the clicked annotation's highlight selected — mirroring the PDF requirement above that navigation happens whether or not the cited region is renderable as a visible highlight.

`apps/chat/src/components/ConversationView/ConversationMessageItem.tsx` SHALL extend `handleCitationPreview` with one additional branch, ordered so existing behaviour is unchanged:

1. `annotationToPdfCanvasContent` — unchanged, still first.
2. **New**: `annotationToOoxmlCanvasContent`, attempted only when the PDF mapper returned `null`. When it returns non-`null`, the canvas opens with that content and the same `fileName` derivation the PDF branch already uses (`attachment.title`, falling back to the decoded last URL segment).
3. `annotationToDisplayAttachment` + `handleAttachmentClick` — unchanged, still the final fallback, now reached only when neither mapper resolves.

Steps 1 and 2, with the `fileName` derivation, are `resolveAnnotationCanvasContent` in `libs/chat-hooks/src/files/attachment-canvas.ts`; `handleCitationPreview` opens its result or falls through to step 3.

The clicked annotation SHALL be the one whose highlight is selected, never the group's `primaryAnnotation` — the same rule the PDF path already follows when a grouped citation's popup has been switched to another annotation.

The annotation list passed to the Office mapper SHALL be the message's resolved annotation list, not a single `AnnotationGroup`, so annotations citing the same document from behind other `cit` markers are included. Same-source identity SHALL be the source attachment URL, never the display title.

`handleCitationPreview` SHALL remain wrapped in `useCallback`, and its dependency list SHALL be updated to include whatever the new branch reads.

Download behaviour, the citation popup's close-on-Preview behaviour, PDF citation preview, ordinary Office preview opened outside a citation, and CSV preview SHALL all remain unchanged.

A citation whose Office source has no resolvable selector at all (a legacy annotation, or one a backend once stripped) SHALL still open the document with no highlight, rather than falling through to the plain-attachment path — the Office mapper returns non-`null` content whenever the format resolves and a URL resolves, independent of whether any selector produced a highlight.

**i18n**: no new strings at this call site; the two new accessibility strings are declared by the `office-annotation-highlighting` capability and supplied to `AttachmentCanvas` alongside the existing `attachmentCanvas.*` labels.
**RTL**: none at this call site — no new UI; navigation is an internal viewer scroll operation.
**Feature flag**: none. The OOXML viewer is not gated behind `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES`, and this change follows that precedent.
**Memoisation**: `useCallback` on the handler, `useMemo` on any derived annotation list, matching the existing `citationGroups` memoisation.
**Telemetry**: none.

#### Scenario: A DOCX citation opens with a selected highlight

- **WHEN** the user clicks Preview on a citation whose source is a `.docx` file with a valid DOCX range selector
- **THEN** the canvas opens the document, scrolls to the cited page, and that annotation's highlight is rendered selected

#### Scenario: A PPTX citation opens on the cited slide

- **WHEN** the user clicks Preview on a citation with a PPTX range selector for slide 4
- **THEN** the canvas opens the deck and scrolls to slide 4

#### Scenario: An XLSX citation opens on the cited sheet and cell

- **WHEN** the user clicks Preview on a citation with an `excel_rc_range` selector for sheet `'Q3'`, row 14, column 3
- **THEN** the canvas opens the workbook, switches to `'Q3'`, scrolls that cell into view, and highlights it

#### Scenario: A grouped Office citation previews the selected annotation, not the primary one

- **WHEN** a citation group holds annotations for pages 2 and 9 of one DOCX, the primary is the page-2 entry, and the user has switched the popup to the page-9 annotation before clicking Preview
- **THEN** the mapper receives the page-9 annotation and the canvas navigates to page 9 with that highlight selected

#### Scenario: An Office citation with no resolvable selector still opens the document

- **WHEN** the citation's source is a `.pptx` file whose selector is malformed, or absent entirely
- **THEN** the canvas opens the deck with no highlight, and the plain-attachment fallback is not used

#### Scenario: PDF citations are unaffected

- **WHEN** the user clicks Preview on a PDF citation
- **THEN** `annotationToPdfCanvasContent` resolves it exactly as before and the Office mapper is never consulted

#### Scenario: A CSV citation falls through to the existing path

- **WHEN** the citation's source is a `.csv` file
- **THEN** both mappers return `null` and the existing `annotationToDisplayAttachment` fallback handles it as it does today

### Requirement: PDF and code content surfaces provide accessible loading, error, and retry states

The `PdfContent` and `CodeContent` dynamic-import and runtime-preparation paths SHALL each provide a loading state announced through a polite live region that is mounted before its text — for a PDF, the canvas body's skeleton described in "The canvas body draws one kit skeleton while its content loads"; for code, `LazyContentBoundary`'s always-mounted region beside the plain-text fallback — and a local failure state, distinct from the unrelated `AttachmentContentType.Error` content-fetch failure state, whose message is announced through that same polite region (for a PDF, the canvas body's region; see "The canvas body draws one kit skeleton while its content loads"). The drawn failure message is `aria-hidden`, so the region is its only announcement; neither path uses `role="alert"`. A failure SHALL NOT strand a permanent loading indicator and SHALL NOT propagate to replace the entire canvas or application shell. The failure state SHALL offer a keyboard-accessible, labeled retry control with an approximately 44×44 CSS-pixel touch target on mobile that re-attempts the failed dynamic import or runtime preparation — including re-issuing the underlying module fetch rather than reusing an already-rejected import.

#### Scenario: PDF dynamic import failure shows a retryable error

- **WHEN** the dynamic import backing the PDF preview feature rejects
- **THEN** the canvas body's status region announces `pdfContentErrorLabel` as the import fails, and the canvas shows that message with a labeled retry control once the skeleton leaves, instead of an indefinite spinner or an uncaught error reaching an ancestor error boundary

#### Scenario: Code syntax-highlighting failure shows a retryable error

- **WHEN** the dynamic import backing syntax highlighting rejects for a non-plaintext language
- **THEN** the code panel shows a message, announced through `LazyContentBoundary`'s status region, with a labeled retry control, without discarding the already-available plain-text content

#### Scenario: Retry re-attempts the failed import

- **WHEN** the user activates the retry control after a dynamic-import or preparation failure
- **THEN** a new import/preparation attempt is issued, and a subsequent success renders the real PDF or syntax-highlighted content

#### Scenario: Loading state is announced without stealing focus

- **WHEN** the PDF or syntax-highlighting dynamic import is pending
- **THEN** an accessible polite status announcement reflects the pending state without moving keyboard focus

---

### Requirement: The canvas body draws one kit skeleton while its content loads

`AttachmentCanvasBody` (`libs/attachment-canvas/src/components/AttachmentCanvasBody/AttachmentCanvasBody.tsx`) SHALL follow the `loading-skeletons` capability while `isLoading` is `true`, for every content type: it SHALL draw one kit `SkeletonShimmer` (`CanvasLoadingSkeleton`) timed by `useSkeletonTiming(…, { crossfade: true })`, never a spinner, in the shape `loadingContentType` names — a PDF page (`PdfLoadingSkeleton`, bar widths from `SKELETON_BAR_WIDTHS`) for `AttachmentContentType.Pdf`, a block filling the body for `Image`, `Visualizer` and `GroupedVisualizer`, and lines of text for any other or an unknown type. `getLoadingContentType` SHALL report `Pdf` for PDFs and `Visualizer` for a custom-visualizer MIME type. The skeleton and the content SHALL share one padding-free `relative` slot, so the content crossfades in under the leaving skeleton.

For a PDF, one skeleton and one timing SHALL span the content request, the viewer's dynamic import and the host's `configurePdfWorker` step: the viewer is mounted, hidden, under the skeleton, `LazyContentBoundary` is told the status is external (`hasExternalStatus`: it draws nothing while the import is pending, renders no live region and reports an import failure through `onError`), and `PdfContent` reports its runtime preparation through `onPendingChange` and a failed one through `onPreparationError`, announcing nothing itself, so the shimmer does not restart between stages and a failure shows its retry state. The viewer library's own document loader, drawn after these stages, is outside this skeleton.

The body SHALL announce `labels.pdfContentLoadingLabel` (default `'Loading PDF'`) for a PDF and `labels.loadingLabel` (default `'Loading preview'`) otherwise, through a visually hidden kit `LiveRegion` mounted with the body, outside the wrapper that hides a pending viewer, and set only while the skeleton is drawn (`showSkeleton`). The skeleton SHALL keep the shape, and so the label, it was drawn with until it is gone (`showPlaceholder` is false): its shape follows `loadingContentType` while a request runs and is computed afresh only when no skeleton is shown, so the minimum display time, the PDF viewer's stages and the crossfade after a request do not reshape it or announce a second label when `content` names another type (an image after a request of unknown type, or the error a failed PDF request became). A failed PDF viewer import or `configurePdfWorker` step SHALL be announced as it fails, with `labels.pdfContentErrorLabel` (default `'Failed to load content'`), through the same region, which keeps that text while the failure stands and clears it when a retry starts; no region inside the hidden wrapper SHALL carry it, so the failure is announced once and not read again when the retry state shows. `apps/chat` SHALL fill `loadingLabel` with `t(AttachmentCanvasI18nKeys.PreviewLoadingLabel)` in the canvas panel and in skill file previews, and `pdfContentLoadingLabel` with `t(AttachmentCanvasI18nKeys.PdfContentLoadingLabel)`.

#### Scenario: A fast load draws no skeleton

- **WHEN** the content, and for a PDF its viewer, is ready within `SKELETON_DELAY_MS`
- **THEN** no skeleton is drawn and nothing is announced

#### Scenario: A PDF keeps one skeleton across its loading stages

- **GIVEN** the PDF skeleton has been drawn while the content request runs
- **WHEN** the content arrives and the viewer's import and runtime preparation follow
- **THEN** the same skeleton stays, announced once, until the viewer is ready and `SKELETON_MIN_DURATION_MS` has passed, and the viewer then crossfades in

#### Scenario: A non-PDF load shows a skeleton, not a spinner

- **WHEN** the canvas loads text content of an unknown type
- **THEN** it draws text-line placeholders, announces `loadingLabel` once they are drawn, and shows no spinner

#### Scenario: A held skeleton keeps its shape and label

- **GIVEN** the PDF skeleton has been drawn and announced `pdfContentLoadingLabel` while the content request runs
- **WHEN** the request fails, so `content` becomes a load error while the skeleton is held for `SKELETON_MIN_DURATION_MS` and its crossfade
- **THEN** the same PDF skeleton stays until it is gone, and the region never switches to `loadingLabel`

#### Scenario: A failed PDF viewer is announced from the body's region

- **GIVEN** the PDF skeleton is drawn while the viewer is mounted, hidden, under it
- **WHEN** the viewer's import or the host's `configurePdfWorker` step fails
- **THEN** the body's region, mounted before the failure and outside the hidden wrapper, announces `pdfContentErrorLabel` at once, and once the skeleton leaves the retry state shows with no second status region carrying the message

### Requirement: Citation highlight ids identify the annotation, not its position in the clicked group

`libs/quotations/src/utils/annotation.ts` SHALL derive every citation highlight id from the annotation's own identity, so that two different citations of the same document never collapse onto one id. `annotationsToPdfHighlights` and both canvas mappers SHALL mint a list's ids through `annotationHighlightIds(list)`, which starts from each entry's `annotationHighlightId(annotation, position)` base id, so the id a highlight carries and the id computed for the clicked annotation are identical by construction. A base id that an earlier entry of the same list already holds SHALL be disambiguated there (see the `office-annotation-highlighting` capability's highlight-id uniqueness requirement); an unambiguous base id SHALL be used unchanged.

The base id SHALL be resolved in this order:

1. `String(annotation.index)` when the wire supplied an `index` — short and stable, though a payload may repeat an `index`, which `annotationHighlightIds` disambiguates.
2. Otherwise an identity-derived id built from the annotation's `target.selector.id` when its selector is `html_tag` (the `cit` id) **and** a digest of the annotation's `body.selector` entries (single object or array), covering the PDF shapes (`pdf_bbox`, `pdf_region`) and the Office shapes (`docx_text_range`, `pptx_text_range`, `excel_rc_range`, `docx_text_anchor`, `pptx_text_anchor`). Two annotations differing in either part SHALL receive different ids; two annotations agreeing in both describe the same cited region and MAY share one.
3. Otherwise `String(fallbackIndex)` — the annotation's position in the input list, as today.

The id SHALL be an opaque, deterministic string: derived only from the annotation's own fields, stable across re-renders of the same message, never persisted, and never sent over the wire. Callers SHALL NOT parse it or infer a page, an order, or an index from it.

Highlight **scope** is unchanged by this requirement: `annotationToPdfCanvasContent` still passes only the clicked citation group's same-document annotations, and `annotationToOoxmlCanvasContent` still gathers same-source annotations across the message.

**State ownership**: none — pure functions in `libs/quotations`; the canvas's open state stays with `useOpenAttachmentCanvas` / the canvas context.
**Adapter contract**: none — no host or external knowledge enters `libs/quotations`.
**i18n**: none — no user-visible strings.
**RTL**: none — no UI surface; ids are opaque strings.
**Feature flag**: none — the new formula applies unconditionally.
**Memoisation**: none beyond existing behavior; the helper is pure and called from the existing mappers, which stay `useCallback`-wrapped at their `apps/chat` call site.
**Accessibility**: unchanged.
**Telemetry**: none.

#### Scenario: Two `cit` citations of the same PDF page get different ids

- **WHEN** a message carries two `html_tag` citations with distinct `cit` ids, both citing `files/bucket/report.pdf` with a `pdf_bbox` selector on page 4 — one near the top of the page, one near the bottom — and neither annotation carries an `index`
- **THEN** `annotationToPdfCanvasContent` returns a different `selectedHighlightId` for each of them

#### Scenario: The clicked annotation's id is present in the highlights it ships with

- **WHEN** any citation is previewed and its annotation yields at least one accepted box
- **THEN** `selectedHighlightId` equals the `id` of one of the returned `highlights`, and is `undefined` when the clicked annotation yielded no highlight

#### Scenario: A wire-supplied index still wins

- **WHEN** an annotation carries `index: 7`
- **THEN** its highlight id is `'7'`, both from `annotationsToPdfHighlights` and from `annotationHighlightId`

#### Scenario: Two Office ranges under one `cit` id stay distinct

- **WHEN** two annotations share one `cit` id, cite the same DOCX, and carry different `docx_text_range` selectors, and neither carries an `index`
- **THEN** `annotationToOoxmlCanvasContent` returns two highlights with different ids, and `selectedHighlightId` names the clicked one

#### Scenario: The id is a stable function of the annotation

- **WHEN** the same annotation object is mapped twice within one message
- **THEN** both calls produce the same id, and no id is derived from anything outside that annotation's own fields

### Requirement: Selecting another citation on the same PDF page re-navigates the preview

Selecting a different citation of the same PDF while the canvas is already open SHALL bring the newly selected citation into view, including when both citations sit on the **same** page. Because `PdfContent` drives the viewer declaratively — the vendor re-issues `goToHighlight` only when `selectedHighlightId` changes and `setPage` only when `page` changes — the content the canvas is opened with SHALL differ from the previous content in `selectedHighlightId` whenever the reader selected a different citation. A same-page selection SHALL NOT rely on `page` changing.

Re-opening the **same** citation SHALL remain a no-op for navigation: an unchanged `selectedHighlightId` with an unchanged `page` is the existing "nothing to navigate to" case, consistent with the OOXML path's one-shot-per-selection rule.

**i18n**: none.
**RTL**: none — vertical scrolling of the preview is direction-agnostic.
**Feature flag**: none.
**Accessibility**: unchanged — the viewer's own focus and keyboard behavior are untouched.

#### Scenario: Switching between a top-of-page and a bottom-of-page citation scrolls

- **WHEN** the reader previews a citation at the top of page 4 of a PDF whose page is taller than the preview viewport, and then previews a second citation at the bottom of that same page
- **THEN** the canvas receives content whose `selectedHighlightId` differs from the first, so the viewer navigates to the second citation's bounding box instead of leaving the viewport where it was

#### Scenario: Cross-page navigation keeps working

- **WHEN** the reader switches between two citations on different pages of one PDF
- **THEN** both `page` and `selectedHighlightId` differ and the viewer navigates to the newly selected citation

#### Scenario: Re-previewing the same citation does not re-navigate

- **WHEN** the reader previews the citation that is already selected in the open canvas
- **THEN** `selectedHighlightId` and `page` are unchanged and the preview stays where the reader left it

### Requirement: `AttachmentContentType.GroupedVisualizer` variant

`libs/attachment-canvas` SHALL add a `GroupedVisualizer` member to
`AttachmentContentType` and a `GroupedVisualizerCanvasContent` variant to the canvas
content union:

```ts
interface GroupedVisualizerCanvasContent {
  /** Discriminates the content type to select the correct renderer. */
  type: AttachmentContentType.GroupedVisualizer;
  /** Iframe `src`, resolved from the matching registry entry's `url`. */
  url: string;
  /** One item per claimed attachment, in the message's attachment order. */
  attachments: AttachmentItem[];
  /** Presentation layout hints (`themeId`, `width`, `height`, `mobileHeight`). */
  layout: CustomVisualizerDataLayout;
  /** postMessage protocol namespace — MUST equal the registry entry's `title`. */
  visualizerName: string;
  /** Milliseconds to wait for a `send()` request's response before rejecting. Does NOT bound the handshake. */
  requestTimeout?: number;
}
```

The variant carries no `mimeType` and no single `data` field — per-attachment MIME types
and payloads live inside `attachments`.

The content object SHALL be built once by the app and shared by both mount points: the
inline surface in the message and the canvas panel. Opening the canvas from the inline
surface SHALL pass the existing object rather than rebuilding it.

**Feature flag:** none. The variant is reachable only when the app builds it from a
populated `APPLICATION_VISUALIZERS` registry.

#### Scenario: Grouped content is distinguishable from single-attachment content

- **WHEN** the app builds content for an application visualizer
- **THEN** `content.type` is `AttachmentContentType.GroupedVisualizer`
- **AND** `content.attachments` is a non-empty array

---

### Requirement: `AttachmentCanvas` switch handles the GroupedVisualizer variant

`AttachmentCanvasBody` SHALL carry a `case AttachmentContentType.GroupedVisualizer`
branch — in
`libs/attachment-canvas/src/components/AttachmentCanvasBody/AttachmentCanvasBody.tsx`,
which owns the switch over `AttachmentContentType` — that renders
`<VisualizerCanvasRenderer content={content} />` inside the panel body.

The panel chrome (header, close button, resize handle, keyboard/ARIA behaviour) SHALL be
identical to the chrome used for other content types.

#### Scenario: Rendering switch dispatches to the grouped visualizer branch

- **WHEN** `AttachmentCanvas` is rendered with a `GroupedVisualizerCanvasContent`
- **THEN** the panel body contains a mounted `VisualizerCanvasRenderer`
- **AND** the panel chrome behaves as it does for every other content type

### Requirement: `AttachmentContentType.McpApp` content type in the canvas routing table

The canvas's content-renderer table SHALL carry an `McpApp` row rendered by `McpAppCanvasRenderer`, whose payload and behaviour are defined in the `mcp-app-canvas` capability. The payload's `html` is fetched by `useOpenMcpAppCanvas` before the canvas opens, and its `sandboxUrl` points at the isolated-origin `mcp-app-sandbox-proxy` app; the canvas itself fetches or resolves neither. Unlike every other row in the table, this content type is never reached through `useOpenAttachmentCanvas`/`openFileCanvas`'s attachment routing. It is reached only through `useOpenMcpAppCanvas`, when the user activates the expand-to-canvas button (or the reload button while expanded) on a matched message's inline MCP App preview. The canvas never opens an MCP App automatically (see the `mcp-app-trigger` capability).

#### Scenario: McpApp is not reachable through the attachment routing table

- **WHEN** `openFileCanvas` runs its MIME/extension routing for any `DisplayAttachment`
- **THEN** it never produces an `McpAppCanvasContent` — that content type is only constructed by `useOpenMcpAppCanvas`

#### Scenario: Opening an MCP app closes other panels the same way every other trigger does

- **WHEN** `useOpenMcpAppCanvas` opens the canvas with an `McpAppCanvasContent`
- **THEN** the conversation sources panel and conversation history panel are closed first, per the existing mutual-exclusivity behavior shared by every canvas open trigger

### Requirement: The latest attachment click owns the canvas

An attachment preview SHALL write to the canvas only while it is the latest preview requested from any caller (conversation messages, the input tray, the sources panel, the file manager), including a preview that opens synchronously such as an image, and its requester is still mounted. A preview that a later one supersedes, or that finishes after its requester is gone, SHALL write nothing to the canvas and SHALL NOT close it. Where a click's "could not preview" fallback is a download or a new browser tab, a superseded click SHALL NOT run that fallback and SHALL NOT close the sources sidebar. Underlying content loading is not required to be cancelled.

#### Scenario: Only the last of several quick attachment clicks opens

- **WHEN** the user clicks a large attachment in a message and, before it has loaded, clicks a second attachment
- **THEN** the canvas shows the second attachment, even if the first finishes loading later

#### Scenario: A superseded sources-panel click does not download or open a tab

- **WHEN** the user clicks a source in the sources panel and, before it has loaded, clicks another attachment
- **THEN** the first click triggers no download, no new tab and does not close the sources sidebar

#### Scenario: A synchronous preview supersedes a pending one

- **WHEN** the user clicks a large PDF attachment and, before it has loaded, clicks an image attachment
- **THEN** the canvas keeps the image when the PDF finishes loading

#### Scenario: A click finishing after the page is gone opens nothing

- **WHEN** the user clicks an attachment and navigates away before it has loaded
- **THEN** the canvas is not opened when the content arrives

#### Scenario: Previews from different callers share one order

- **WHEN** the user clicks a large attachment in a message and, before it has loaded, clicks a source in the sources panel
- **THEN** only the source from the sources panel is shown
### Requirement: Tablet canvas overlays without changing conversation or page width

At 768px inclusive through less than 1280px, `AttachmentCanvasContainer` in `libs/attachment-canvas/src/components/AttachmentCanvasContainer/AttachmentCanvasContainer.tsx` SHALL support the bounded tablet-overlay contract, adopted by `apps/chat/src/app/app.tsx` for every canvas mount. Within this range this requirement supersedes the earlier Layout subsection's full-viewport mobile sizing, layout-space reservation and physical-right anchoring: the panel SHALL use logical inline-end anchoring and leave at least 32px of underlying content visible. Outside this range existing canvas behavior SHALL remain unchanged.

`AttachmentCanvasContext` SHALL continue to own canvas state. Existing content resolution, source/canvas exclusion, route close behavior, availability gates, error/loading states, download labels and host integration callbacks SHALL remain unchanged. Tablet bounds SHALL cap the existing 600px canvas and 400px file-manager minima when necessary without overwriting desktop size preference. No new state provider, flag, cache, telemetry or i18n keys are required.

#### Scenario: Canvas mounts share tablet behavior
- **WHEN** a conversation attachment, project preview, file-manager preview or MCP content opens a canvas at 768, 1024 or 1279px
- **THEN** the canvas overlays the content, uses bounded panel-specific width and leaves the close button accessible

#### Scenario: Sources and canvas exclusion survives
- **WHEN** the user switches between sources and a canvas preview on tablet
- **THEN** the existing mutual-exclusion behavior is retained without changing navigation or conversation-panel state

#### Scenario: Desktop restoration
- **WHEN** an open canvas returns from tablet to 1280px
- **THEN** existing desktop sizing and layout behavior resume within desktop bounds

### Requirement: A canvas that replaces the sources panel keeps the width the user gave the panel

On a tablet or desktop conversation route, when the attachment canvas opens while the conversation sources panel is open (opened from the panel, or from a message while the panel is open), the canvas SHALL open at the width the user last resized the sources panel to, clamped first to the panel's own bounds (`312 px` to `useSourcesPanelMaxWidth()`) and then to the canvas's minimum (the route's `minWidth`, `CONVERSATION_CANVAS_MIN_WIDTH` = 600 px on a conversation) and `usePanelMaxWidth()`. The width SHALL be read once, when the canvas opens, and kept until it opens again (`useSourcesPanelHandOffWidth`, `resolveCanvasHandOffWidth` in `apps/chat/src/utils/canvas-width.ts`).

The canvas SHALL open at the route default from "Width defaults" when:

- the user never resized the sources panel (no width is stored under `StorageKey.ConversationSourcesWidth`; the panel writes the key only on resize, never its default);
- the sources panel was closed when the canvas opened;
- the viewport is a phone, where both the panel and the canvas fill the viewport.

This narrows "Width defaults" only: the canvas still persists no width of its own between sessions.

The sources panel and the hand-off SHALL read the panel width from one source, `useSourcesPanelWidth` (`apps/chat/src/hooks/sources-sidebar/useSourcesPanelWidth.ts`): a stored finite number or numeric string is the width, anything else counts as not resized, and a width that storage rejects is kept in memory for the session.

#### Scenario: A resized panel hands its width to the canvas

- **GIVEN** the user resized the sources panel to 814 px on a desktop conversation
- **WHEN** they open an attachment from the panel
- **THEN** the panel closes and the canvas opens at 814 px

#### Scenario: An untouched panel leaves the canvas at its default

- **GIVEN** the user never resized the sources panel
- **WHEN** they open an attachment from the open panel
- **THEN** the canvas opens at the route default width

#### Scenario: A closed panel leaves the canvas at its default

- **GIVEN** the sources panel is closed
- **WHEN** the user opens an attachment from a message
- **THEN** the canvas opens at the route default width

#### Scenario: The hand-off survives a storage failure

- **GIVEN** storage rejects writes
- **WHEN** the user resizes the sources panel and then opens an attachment from it
- **THEN** the canvas opens at the width the user resized the panel to

### Requirement: The canvas can switch to full width on desktop

`AttachmentCanvasProvider` (`libs/attachment-canvas/src/context/AttachmentCanvasContext.tsx`) SHALL own the full-width state: `useAttachmentCanvas()` SHALL expose `isFullWidth` (initially `false`) and a stable `toggleFullWidth()` that flips it. `closeCanvas()` SHALL reset `isFullWidth` to `false`; `openCanvas` and `openCanvasLoading` SHALL leave it unchanged, so replacing the content of an open canvas keeps the mode.

`AttachmentCanvas` SHALL accept optional `isFullWidth` and `onToggleFullWidth` props and SHALL render a header toggle button when `onToggleFullWidth` is supplied, `isMobile` is `false` and `isBoundedOverlay` is `false` — including while content loads. The button SHALL be a kit `GhostIconButton`, the last of the header's content actions and directly before the close button, showing `IconArrowsMaximize` with the `fullWidthLabel` (default `"Expand to full width"`) when not full width and `IconArrowsMinimize` with the `exitFullWidthLabel` (default `"Exit full width"`) when full width; the current label SHALL be both its `aria-label` and its tooltip, it SHALL NOT carry `aria-pressed`, and its icon SHALL carry `stroke={DIAL_KIT_ICON_STROKE}`. While `isFullWidth` is `true` on desktop, the panel SHALL NOT be resizable and SHALL fill the remaining width of its flex row. Leaving full width SHALL restore the width the panel had before, including a width the user dragged. Switching in either direction SHALL NOT remount the panel's content, so an iframe does not reload and a document keeps its position.

`AttachmentCanvasContainer` SHALL forward `isFullWidth` and `toggleFullWidth` from the context only when its `isFullWidthToggleEnabled` prop is `true` (default `false`), so a host that does not opt in shows no toggle.

`apps/chat/src/app/app.tsx` SHALL opt in, fill the labels with `t(AttachmentCanvasI18nKeys.FullWidthLabel)` (`attachmentCanvas.fullWidthLabel`, "Expand to full width") and `t(AttachmentCanvasI18nKeys.ExitFullWidthLabel)` (`attachmentCanvas.exitFullWidthLabel`, "Exit full width"), and, while the canvas is rendered (mounted on a route that allows it: the file manager, a project page, or a conversation with the attachments-manager overlay feature on), open, full width and the viewport is desktop, SHALL hide `<main id="main-content">` with the `hidden` attribute (`display: none`), so the conversation, the `/files` page or the project page is neither visible, focusable nor exposed to assistive tech. The navigation sidebar SHALL stay as the user left it. The hidden content SHALL stay mounted, and a hidden conversation SHALL keep its scroll position: `useConversationScroll` ignores resize observations while its scroller has no layout. If the canvas stops being rendered while full width (for example an overlay host turns the attachments manager off), `<main>` SHALL show again.

The feature SHALL NOT be gated behind `ENABLED_FEATURES`; it follows the canvas's existing rendering rules. RTL: the panel stays physically right-anchored and the maximize/minimize icons SHALL NOT be mirrored. No server-loaded surface is added, so no loading skeleton changes.

#### Scenario: The desktop header offers full width

- **GIVEN** the viewport is desktop and the host passes `isFullWidthToggleEnabled`
- **WHEN** the canvas is open, with content or still loading
- **THEN** the header shows a button labelled "Expand to full width" before the close button, reachable by Tab

#### Scenario: Expanding fills the area beside the navigation sidebar

- **WHEN** the user activates "Expand to full width"
- **THEN** the panel fills the whole width to the inline-end of the navigation sidebar and has no resize handle
- **AND** `<main id="main-content">` is not displayed, so none of its controls is focusable
- **AND** the button now reads "Exit full width" and keeps focus

#### Scenario: Exiting restores the previous width

- **GIVEN** the user dragged the panel to 800 px and then expanded it
- **WHEN** the user activates "Exit full width"
- **THEN** the panel returns to 800 px, is resizable again, and the conversation is shown in the state it was left in

#### Scenario: Switching keeps the content mounted

- **GIVEN** the canvas shows an MCP App, an HTML page or a PDF
- **WHEN** the user expands it to full width and back
- **THEN** the panel's `role="complementary"` element and its content are the same DOM nodes throughout, so nothing reloads

#### Scenario: Closing or navigating leaves full width

- **GIVEN** the canvas is full width
- **WHEN** the user closes the canvas or the `pathname` changes
- **THEN** `closeCanvas()` resets `isFullWidth` to `false`, `<main>` is shown, and the next opening starts in the side-panel layout

#### Scenario: Opening another attachment keeps full width

- **GIVEN** the canvas is full width
- **WHEN** `openCanvasLoading` or `openCanvas` replaces its content
- **THEN** `isFullWidth` stays `true`

#### Scenario: No toggle on phones or the tablet overlay

- **WHEN** the canvas is open with `isMobile` true or `isBoundedOverlay` true
- **THEN** no full-width button is rendered and `<main>` is not hidden by the canvas, even if `isFullWidth` was set on desktop

#### Scenario: Hosts that do not opt in see no toggle

- **WHEN** `AttachmentCanvasContainer` is rendered without `isFullWidthToggleEnabled`
- **THEN** no full-width button is rendered
