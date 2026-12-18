# @epam/ai-dial-attachment-canvas

Canvas/viewer component for rendering attachment content inline — images, audio, PDFs, DOCX/XLSX/PPTX, CSV, JSON, markdown, code, HTML, and plain text.

## Overview

`@epam/ai-dial-attachment-canvas` solves the problem of rendering heterogeneous attachment content — images, audio, PDFs with text highlighting, DOCX/XLSX/PPTX documents, CSV spreadsheets, JSON trees, markdown documents, syntax-highlighted source files, sandboxed HTML, third-party visualizers, and plain text — inside a single unified preview panel. Without this library, each consuming feature would need to independently wire up content-type detection, lazy loading, and document renderers. The library centralises all of that behind a React context, meaning any component in the tree can push new content to the canvas without drilling props through intermediate layers. Use it whenever a conversation view, side panel, or modal needs to display an attachment that the user has opened or clicked. When a MIME type is not natively supported, or a fetch fails, the library provides graceful `UnsupportedCanvasContent` / `ErrorCanvasContent` fallbacks and a download utility so users can still retrieve the file.

## Installation

```json
{
  "dependencies": {
    "@epam/ai-dial-attachment-canvas": "*"
  }
}
```

## Peer Dependencies

- `react`
- `@epam/ai-dial-chat-shared`
- `@epam/ai-dial-ui-kit`

Everything else this package needs it installs itself, as a `dependency`: the
PDF stack (`@epam/ai-dial-react-pdf-highlighter`, `@epam/pdf-highlighter-kit`,
`pdfjs-dist`), the MCP stack (`@mcp-ui/client`, `@modelcontextprotocol/sdk`,
`@modelcontextprotocol/ext-apps`, `zod`), the visualizer connector
(`@epam/ai-dial-visualizer-connector`, a sibling workspace package),
`@tabler/icons-react`, `react-json-view-lite` and
`react-syntax-highlighter`. A host rendering the
canvas names none of them, and a host that never imports this package installs
none of them either — `@epam/ai-dial-chat-hooks` declares the canvas an
optional peer, so the whole stack stays out of an install that does not use it.

Peers and dependencies alike are externalized in the build, deep JS subpaths
(e.g. `react-syntax-highlighter/dist/esm/...`) included: the built package
never bundles its own copy, and always defers to whatever version the host app
resolves. The PDF vendor CSS subpaths
(`@epam/ai-dial-react-pdf-highlighter/styles.css`,
`@epam/pdf-highlighter-kit/dist/pdf-highlight-viewer.css`) are the one
exception — they stay locally resolved so they can be built and split per
[Styling](#styling) below, rather than left as unresolvable raw imports.

Although this library does not import `pdfjs-dist` directly,
`@epam/pdf-highlighter-kit` exposes it as part of the shared PDF runtime, so it
is declared here as well — as a dependency pinning the tested `^5.4.149` line,
rather than relying on whatever a transitive resolution happens to produce.

The public MCP host-context type comes directly from ext-apps. Zod 4 is an
explicit dependency because ext-apps' public schemas require its compatible
type API; consumers do not need the workspace's MCP client override to check
canvas declarations. Other feature packages derive that context type from
`McpAppCanvasContent['hostContext']`.

The library installs `@silurus/ooxml` as a runtime dependency and leaves its
format entry points external in the published artifact. A consuming bundler
loads the DOCX, XLSX/CSV, and PPTX entry points independently on demand, so
opening one format does not eagerly load the other renderers. CSV is displayed
through the Excel-style `XlsxSheetViewer`; every field remains text, including
leading zeroes, long identifiers, dates, and values beginning with `=`.

The PDF renderer (`PdfContent`, used internally by `AttachmentCanvasBody` for
`AttachmentContentType.Pdf`) and the syntax-highlighter engine (used by
`CodeContent` for non-plaintext languages) are each loaded through a dynamic
import the first time they're actually needed, not eagerly with the rest of
the library — `pdfjs-dist`, `@epam/ai-dial-react-pdf-highlighter`, and
`react-syntax-highlighter`, including their CSS, only enter a host bundle once
a user opens a PDF or a syntax-highlighted code file. While the PDF import is
pending, `AttachmentCanvasBody` keeps drawing the PDF skeleton described
under [AttachmentCanvasBody](#attachmentcanvasbody); while the code import is
pending, `CodeContent` keeps its plain-text fallback visible and announces the
wait through a status region mounted before its text. If the import fails, a
message and a retry control are shown instead, announced through the body's
own status region for the PDF viewer and through that `CodeContent` region for
the highlighter;
activating retry genuinely re-attempts the import (recreating the underlying
`lazy()` reference), not just re-rendering the cached failure — see
`pdfContentLoadingLabel`/`pdfContentErrorLabel`/`pdfContentRetryLabel` and
`codeContentLoadingLabel`/`codeContentErrorLabel`/`codeContentRetryLabel` on
`AttachmentCanvasLabels`/`AttachmentCanvasBodyLabels`, and the `labels` prop
on `CodeContent` itself, to customize those strings. Opening a non-PDF
attachment never triggers the PDF import, and a plaintext code attachment
never triggers the syntax-highlighter import.

`AttachmentCanvasBody` loads its MCP App renderer the same way: the
`McpAppCanvasRenderer` module, and with it `@mcp-ui/client`, the MCP SDK and
their `zod` schemas, is imported the first time the canvas shows
`AttachmentContentType.McpApp`. The pending, failure and retry states reuse
`loadingLabel`, `loadErrorLabel` and `loadErrorRetryLabel`. A host that builds
from source and does not import `McpAppCanvasRenderer` itself keeps that chain
out of its initial bundle; the published `dist/index.js` still carries it,
because `McpAppCanvasRenderer` is also a public export. A host that renders the
renderer itself and loads it on demand imports it from the
`@epam/ai-dial-attachment-canvas/mcp-app-renderer` subpath (see
[McpAppCanvasRenderer](#mcpappcanvasrenderer)).

The library never configures `pdfjs-dist`'s worker itself —
`GlobalWorkerOptions.workerSrc` is a global shared by every `pdfjs-dist`
consumer in the host app, so deciding it is the host's responsibility, not
this library's. Pass `configurePdfWorker` (on `AttachmentCanvasContainer`,
`AttachmentCanvas`, or `AttachmentCanvasBody`) to supply it; it's called once,
the first time a PDF is opened, and the PDF viewer waits for it to resolve
before mounting. Two PDFs opened concurrently share that one in-flight call
rather than each triggering their own; once it resolves, later opens reuse
the same resolved result and never call it again. A rejection is not cached —
the next PDF open (or an explicit retry) invokes `configurePdfWorker` again
instead of being stuck on the first failure. When omitted,
`@epam/pdf-highlighter-kit`'s own CDN-hosted worker fallback is used instead.

### PDF page navigation

`PdfCanvasContent.page` is an optional 1-based navigation target, independent of
highlight geometry. An explicit page suppresses the wrapper's default-page-1
fallback. It does not synchronize the vendor engine's asynchronous zoom/render
operations; a later vendor scroll reset remains under investigation.

## Styling

Import the package's base stylesheet once, alongside the component tree:

```ts
import '@epam/ai-dial-attachment-canvas/styles.css';
```

`InlineGroupedVisualizer` and `HtmlInlinePreview` are drawn through `InlinePreviewFrame` from `@epam/ai-dial-chat-shared`, whose card, border, header and message colors live in that package's stylesheet, so the host must also import it (once, if it already does):

```ts
import '@epam/ai-dial-chat-shared/styles.css';
```

This base stylesheet covers every content type except the PDF preview's
vendor styling (the CSS `@epam/ai-dial-react-pdf-highlighter` and
`@epam/pdf-highlighter-kit` ship). That vendor CSS is split into its own
build output file, kept out of the base stylesheet, and loads automatically
the first time a PDF attachment opens — the built `PdfContent` chunk imports
its own stylesheet as a side effect, allowing the consuming bundler to preload
the CSS before resolving the dynamic JS import. No separate PDF CSS import is
needed from the host.

## Components

Every exported component has stories in the workspace's shared Storybook ([`apps/storybook`](../../apps/storybook/README.md)) under **Attachment Canvas**; run `npm exec nx storybook @epam/ai-dial-chat-storybook`. The stories cover each content type (text, Markdown, JSON, code, image, audio, HTML, PDF, DOCX, CSV), the loading, unsupported and error states, and the inline HTML and grouped-visualizer previews. The MCP App and grouped-visualizer stories show their pending state only: a working app needs a separately hosted sandbox origin.

### AttachmentCanvas

Renders the active attachment content based on its type, inside a resizable side panel. `isOpen`, `onClose`, `content`, and `labels` are required. When `content.type` is `McpApp` and `content.onReload` is set, the header shows a reload action (labelled by `labels.mcpAppReloadLabel`, default `'Reload'`) that lets the host re-fetch the resource and re-resolve the tool result from scratch — the lib has no cache of its own, so this is purely a signal for the app layer to bypass whatever cache it keeps. For `McpApp` content, once the mounted app completes its `ui/initialize` handshake, its declared name and version (version smaller) are prepended before `fileName` in the panel title, separated by a vertical divider (not a text character), truncated with a tooltip by the panel's own header the same way `fileName` alone already is. The divider and version text colors default to `--text-secondary` and can be overridden via `styles.colors.mcpAppDividerColor`/`mcpAppVersionColor`; the version text's font class defaults to `'dial-caption-text'` and can be overridden via `styles.typography.mcpAppVersionClassName`. When content type is `MarkdownTable`, supply the table copy/download labels in `labels` (and optionally `tableDownloadFilename`) to show the table's own copy-as-CSV/TXT/Markdown and download-as-CSV actions in an inline header above the table — the same header a Markdown table renders inline in chat. The panel's own header only ever shows its close button for this content type. For `Markdown` and `MarkdownTable` content, `labels.codeBlockCopyLabel`, `labels.codeBlockCopiedLabel` and `labels.codeBlockDownloadLabel` name the fenced code blocks' copy/download controls (defaults `'Copy code'`, `'Copied!'`, `'Download code'`), `labels.tableScrollRegionAriaLabel` names a wide table's scroll region (default `'Scrollable table'`), and `labels.mathScrollRegionAriaLabel` names a wide block formula's scroll region (default `'Scrollable formula'`). Pass `leftActions` to render host-supplied controls in the header before the title (e.g. a "back to list" button); the lib renders them as given and attaches no behavior of its own.

```tsx
import {
  AttachmentCanvas,
  AttachmentContentType,
} from '@epam/ai-dial-attachment-canvas';

<AttachmentCanvas
  isOpen={isOpen}
  onClose={handleClose}
  content={{
    type: AttachmentContentType.Image,
    url: 'https://example.com/image.png',
  }}
  fileName="image.png"
  labels={{ ariaLabel: 'Attachment preview', closeLabel: 'Close' }}
  onDownload={handleDownload}
  isMobile={isMobile}
/>;
```

#### Full width

Pass `onToggleFullWidth` to show a full-width toggle as the last header action, directly before the close button. It is a desktop control: it is hidden when `isMobile` or `isBoundedOverlay` is set, where the panel already spans its available width. The button reads `labels.fullWidthLabel` (default `'Expand to full width'`) and, while `isFullWidth` is `true`, `labels.exitFullWidthLabel` (default `'Exit full width'`); the label is both its accessible name and its tooltip. While `isFullWidth` is `true` on desktop the panel is not resizable and takes the remaining width of its flex row; turning it off brings back the width the panel had, including a dragged one. Switching never remounts the panel content, so a running app or a scroll position survives it. The panel does not hide anything beside it — the host hides its own main content while full width.

```tsx
<AttachmentCanvas
  isOpen={isOpen}
  onClose={handleClose}
  content={content}
  labels={{ ariaLabel: 'Attachment preview' }}
  isFullWidth={isFullWidth}
  onToggleFullWidth={() => setIsFullWidth((value) => !value)}
/>
```

### AttachmentCanvasBody

Content-only renderer shared by `AttachmentCanvas` — the same Markdown/JSON/code/HTML/PDF/OOXML/image/audio/visualizer/unsupported/error rendering, with no sidebar chrome (no panel, header, close/download/copy actions). Use it when a host wants to mount an attachment preview inline in its own layout instead of the resizable side panel `AttachmentCanvas`/`AttachmentCanvasContainer` render. For content type `MarkdownTable`, pass the table copy/download labels in `labels` (and optionally `tableDownloadFilename`) to show the table's own inline copy/download header, same as `AttachmentCanvas`. The code-block, table and formula labels (`codeBlockCopyLabel`, `codeBlockCopiedLabel`, `codeBlockDownloadLabel`, `tableScrollRegionAriaLabel`, `mathScrollRegionAriaLabel`) are part of `AttachmentCanvasBodyLabels` too. While `isLoading` is `true` the body draws one kit `SkeletonShimmer`, timed by `useSkeletonTiming`, in the shape `loadingContentType` names: a PDF page for `AttachmentContentType.Pdf`, a block for an image or visualizer, and lines of text for any other or an unknown type. `useOpenAttachmentCanvas` sets this context field from its routing (PDFs, including MIME-based PDFs without a `.pdf` filename, and custom visualizers). Content that arrives within the kit's show delay draws no skeleton; a drawn one stays for the kit's minimum time and the content then crossfades in. For a PDF one skeleton and one timing span the content request, the viewer's dynamic import and the host's `configurePdfWorker` step, so the shimmer does not restart between them; the viewer library's own document loader, drawn after that, is outside this skeleton. Once the skeleton is drawn the body announces `pdfContentLoadingLabel` (default `'Loading PDF'`) for a PDF and `loadingLabel` (default `'Loading preview'`) otherwise, through a status region mounted before its text. A drawn skeleton keeps the shape and label it was drawn with until it is gone, even when the content that arrived (an image after a request of unknown type, or the error a failed PDF request became) would take another. A failed PDF viewer import or `configurePdfWorker` step is announced through the same region, with `pdfContentErrorLabel` (default `'Failed to load content'`), as soon as it fails; its retry state is drawn once the skeleton leaves. `loadingLabel` also names the remaining loading spinners — the HTML source fetch and iframe load, the OOXML/CSV viewer and the MCP App handshake; `AttachmentCanvas` and `AttachmentCanvasContainer` forward both labels from `AttachmentCanvasLabels`. For content type `McpApp`, pass `onAppInfo` to be notified once the mounted app completes its `ui/initialize` handshake, with its declared name/version.

```tsx
import {
  AttachmentCanvasBody,
  AttachmentContentType,
} from '@epam/ai-dial-attachment-canvas';

<AttachmentCanvasBody
  content={canvasContent}
  isLoading={isLoading}
  loadingContentType={AttachmentContentType.Pdf}
  fileName="report.pdf"
/>;
```

### AttachmentCanvasContainer

Context-connected container that reads state from `AttachmentCanvasProvider` and renders `AttachmentCanvas` with download support wired up. Every prop is optional — `labels` fields all have English defaults. Forwards the table copy/download labels and `tableDownloadFilename` to `AttachmentCanvas` for the `MarkdownTable` content type, and the code-block and formula labels for `Markdown`/`MarkdownTable` content. `defaultWidth`, `minWidth` and `maxWidth` size the resizable desktop panel (`minWidth` defaults to 600). `leftActions` is forwarded to `AttachmentCanvas` unchanged — use it for host navigation that the full-width mobile panel would otherwise cover.

Pass `isFullWidthToggleEnabled` (default `false`) to show the desktop full-width toggle, driven by the context's `isFullWidth` and `toggleFullWidth`. Opt in only when the host hides its own main content while `isFullWidth` is `true` — the container cannot, and the panel then fills the rest of its flex row. The `fullWidthLabel` and `exitFullWidthLabel` labels are forwarded like the others.

Pass `loadPdf?: (url: string) => Promise<Blob>` to provide a host-owned PDF
loader. It is forwarded to the viewer, just as on `AttachmentCanvas` and
`AttachmentCanvasBody`. Without it, PDF loading uses the browser's default
fetch behavior. The host owns request credentials and external-service policy.

```tsx
import {
  AttachmentCanvasProvider,
  AttachmentCanvasContainer,
} from '@epam/ai-dial-attachment-canvas';

<AttachmentCanvasProvider>
  <AttachmentCanvasContainer
    leftActions={isMobile ? <OpenSourcesButton /> : undefined}
    isMobile={isMobile}
    maxWidth={1200}
    isFullWidthToggleEnabled
    configurePdfWorker={configurePdfWorker}
  />
</AttachmentCanvasProvider>;
```

### CodeContent

Content exceeding 50,000 UTF-16 code units overall or 2,000 on any line is
shown in full as plain text without loading or invoking the syntax highlighter.
The limits use the shared `isSyntaxHighlightingAllowed` guard from
`@epam/ai-dial-chat-shared` and apply to every highlighting language.

Standalone syntax-highlighted code view used by the canvas for `CodeCanvasContent`. Exported for hosts that need the same rendering outside the panel. `labels` customizes the loading/error/retry strings shown while the syntax-highlighter engine's dynamic import is pending or fails — see [Styling](#styling) above. `codeClassName` (default `'dial-code-text'`) and `errorLabelClassName` (default `'dial-body-text'`) set the code and error-message type.

```tsx
import {
  CodeContent,
  AttachmentContentType,
} from '@epam/ai-dial-attachment-canvas';

<CodeContent
  content={{
    type: AttachmentContentType.Code,
    text: source,
    language: 'typescript',
  }}
  codeBlockTheme={codeBlockTheme}
  labels={{ errorLabel: 'Could not load syntax highlighting' }}
/>;
```

### McpAppCanvasRenderer

Mounts an MCP tool's `ui://` resource via `@mcp-ui/client`'s `AppFrame` and a host-owned `AppBridge`, inside the isolated-origin sandbox proxy named by `content.sandboxUrl`, seeded with the original invocation's `content.toolInput`/`content.toolResult`. Handles its own loading/error overlay while the app initializes. `loadingLabel` (default `'Loading…'`) names the overlay's spinner for assistive tech. Exported so a host can also mount a compact preview outside the full canvas — e.g. inline under a chat message — using the same `McpAppCanvasContent` payload it builds for `AttachmentCanvas`.

Watches its own container with a `ResizeObserver` and reports the live pixel size to the mounted app via `hostContext.containerDimensions`, so a resize (the host dragging a resizable panel, a window resize) reaches a well-behaved app after mount, not just once. When `content.hostContext.displayMode` is `'fullscreen'` (the value `AttachmentCanvas`'s own usage sets), the mounted iframe is also forced to fill 100% of that container — overriding the mounted app's own reported content size, which is otherwise what drives the iframe's dimensions and is a better default for a compact inline preview.

`content.hostContext` is only a snapshot taken when the canvas opens. To keep a mounted app in step with the host's theme and locale, pass the live value as `mcpAppHostContext` to `AttachmentCanvasContainer` (also accepted by `AttachmentCanvas` and `AttachmentCanvasBody`); `McpAppCanvasRenderer` takes it as `hostContext`. When set it replaces `content.hostContext`, and each new value is pushed to the app through `setHostContext` as `ui/notifications/host-context-changed` — the bridge and the iframe are not recreated. The bridge is also seeded from it, and a change that lands before the app finishes its `ui/initialize` handshake is replayed right after. Keep its identity stable between renders, since every new object is compared with the previous one.

The bridge serves the app's `ui/open-link` and `ui/request-display-mode` requests. `content.onOpenLink` decides whether a requested URL is opened — when omitted, the renderer itself opens `http`/`https` URLs in a new browser tab (`noopener`/`noreferrer`) and rejects every other scheme. `content.onRequestDisplayMode` answers a mode request with the mode actually applied; when omitted (or when it returns `undefined`), the app is answered with the current mode from `content.hostContext.displayMode`.

Some apps request the container size they need by sending `ui/notifications/host-context-changed` upstream with `containerDimensions` (fixed `width`/`height`, or `maxWidth`/`maxHeight` clamps) instead of the standard `size-changed` notification. The renderer applies such a request to its sandbox iframe the same way `AppFrame` applies `size-changed` — a fixed size replaces the iframe's defaults, a `max*` value only clamps — so those apps are sized correctly too. This is renderer-internal (no content callback) and never shrinks the fullscreen canvas, whose 100% fill is enforced by a stylesheet rule with `!important`.

`onAppInfo`, when passed, is called once the mounted app completes its `ui/initialize` handshake, with its declared name/version (omitted if the app didn't declare one) — `AttachmentCanvas` uses it to prepend the app's name/version before the panel title, and `@epam/ai-dial-mcp-apps`'s `McpAppInlinePreview` uses it the same way for its header.

`content.hostInfo` is the host's own identity (`name`/`version`) sent back to the app during the same handshake — the app layer builds it (e.g. `{ name: 'ai-dial-chat', version: appVersion }`); when omitted, a generic `'MCP-UI Host'` identity is sent instead.

```tsx
import {
  McpAppCanvasRenderer,
  AttachmentContentType,
  type McpAppCanvasContent,
} from '@epam/ai-dial-attachment-canvas';

const content: McpAppCanvasContent = {
  type: AttachmentContentType.McpApp,
  html,
  sandboxUrl,
  toolInput,
  toolResult,
  hostContext,
  onToolCall: (name, args) => callTool(name, args),
  onRequestDisplayMode: (mode) => (mode === 'fullscreen' ? expand() : 'inline'),
};

<McpAppCanvasRenderer
  content={content}
  errorLabel="Failed to load app"
  loadingLabel="Loading…"
  onAppInfo={(appInfo) => console.log(appInfo.name, appInfo.version)}
/>;
```

The package root and the `./mcp-app-renderer` subpath export the same
component. Load it on demand from the subpath: when the host's entry already
imports the package root (for `AttachmentCanvasProvider`, say), an `import()` of
the root splits nothing off and keeps `@mcp-ui/client`, the MCP SDK and `zod`
in the eager graph. The subpath's built module imports the renderer's
stylesheet itself.

```tsx
import { lazy } from 'react';

const McpAppCanvasRenderer = lazy(async () => {
  const module =
    await import('@epam/ai-dial-attachment-canvas/mcp-app-renderer');
  return { default: module.McpAppCanvasRenderer };
});
```

## Context

### AttachmentCanvasProvider / useAttachmentCanvas

The context owns open/close state, the current content, the file name, and the id of the attachment being displayed. Object URLs created for blob-backed content are revoked automatically when the content changes or the canvas closes. The optional third argument of `openCanvasLoading` is the type of content being loaded; the context exposes it as `loadingContentType`, and passing `AttachmentContentType.Pdf` makes the canvas show a PDF skeleton instead of the generic spinner. `openCanvas` and `closeCanvas` clear it.

```tsx
import {
  useAttachmentCanvas,
  AttachmentContentType,
} from '@epam/ai-dial-attachment-canvas';

const { isOpen, isLoading, openCanvasLoading, openCanvas, closeCanvas } =
  useAttachmentCanvas();

/* Open the panel immediately, before the file has been fetched. */
openCanvasLoading('report.pdf', attachment.id, AttachmentContentType.Pdf);

/* Then push the resolved content in. */
openCanvas(
  { type: AttachmentContentType.Pdf, url: objectUrl },
  'report.pdf',
  attachment.id,
);
```

`openCanvas` takes an optional fourth argument, `onRetry`, which the context
exposes as `retryCanvas` until the canvas closes or starts loading again.
`useOpenAttachmentCanvas` passes one for every file it opens, so a file that
fails to load (`Error` content with `errorType: LoadFailed`) can be opened
again as a new request. `AttachmentCanvasContainer` forwards `retryCanvas` to
`AttachmentCanvas`'s `onRetry`, and the body then shows a Retry button
(`labels.loadErrorRetryLabel`, default `'Retry'`) under the load error. A
`Forbidden` error never offers Retry.

The context also owns the full-width mode: `isFullWidth` (initially `false`)
and a stable `toggleFullWidth()`. `closeCanvas` resets it; `openCanvas` and
`openCanvasLoading` keep it, so new content opened into a full-width canvas
stays full width. A host reads `isFullWidth` to hide its main content:

```tsx
const { isOpen, isFullWidth } = useAttachmentCanvas();

<main hidden={isOpen && isFullWidth && !isMobile}>…</main>;
```

## Hooks

### useLatestCanvasRequest

Call this hook inside `AttachmentCanvasProvider` and call its returned function
at preview-click time. It returns a `ShouldCommitCanvas` guard suitable for
`useOpenAttachmentCanvas`: the guard stays true only while the caller remains
mounted and no newer request has started under the same provider. File,
message and source previews share ordering when they share a provider;
independently embedded providers do not invalidate one another. A later
synchronous preview also invalidates earlier pending requests.

```ts
import { useLatestCanvasRequest } from '@epam/ai-dial-attachment-canvas';

const usePreviewRequest = () => useLatestCanvasRequest();
```

### useOpenAttachmentCanvas

Decides whether and how to open the attachment canvas for a given `DisplayAttachment`, dispatching on its type (`Image`/`Audio`/`File`/`Pasted`/`Prompt`) and, for `File` attachments, on MIME type, extension, and custom-visualizer registry matches. MIME types are compared by base type (`parseMimeType` from `@epam/ai-dial-chat-shared`), so `application/pdf; charset=utf-8` routes like `application/pdf`. An attachment whose base type is `text/html` opens in the HTML viewer even when its title and URL carry no `.html`/`.htm` extension — whatever its parameters, `text/html;profile=dial-inline` included — and the same check gates the `Unsupported` fallback. The hook owns all of the dispatch logic; the host supplies the content resolvers, the custom-visualizer registry, the active theme, and an optional panel-coordination callback.

```tsx
import {
  useOpenAttachmentCanvas,
  type UseOpenAttachmentCanvasResolvers,
  type UseOpenAttachmentCanvasOptions,
} from '@epam/ai-dial-attachment-canvas';

const resolvers: UseOpenAttachmentCanvasResolvers = {
  resolveImageContent,
  resolveTextContent,
  resolveMarkdownContent,
  resolveCodeContent,
  resolveHtmlContent,
  resolvePdfContent,
  resolveJsonContent,
  resolveVisualizerContent,
  resolveReferencePdfContent,
  resolveContentUrl,
};

const options: UseOpenAttachmentCanvasOptions = {
  customVisualizers,
  themeId,
  onBeforeOpen: () => {
    closeConversationPanel();
    closeSourcesSidebar();
  },
};

const { openAttachmentCanvas } = useOpenAttachmentCanvas(resolvers, options);

const opened = await openAttachmentCanvas(attachment);
if (!opened) {
  // fall back to downloading the attachment
}
```

`openAttachmentCanvas` resolves `true` when the canvas was opened and `false`
when the attachment could not be previewed. `onBeforeOpen` runs for
`Image`/`File`/`Pasted`/`Prompt` attachments, never for `Audio`.

#### Guarding a late completion (`ShouldCommitCanvas`)

A host that can have more than one open in flight — or that can stop owning the
canvas while one is running — passes a third argument, consulted immediately
before each canvas write that follows an awaited resolver:

```tsx
const generationRef = useRef(0);

const open = (attachment: DisplayAttachment, key: string) => {
  const generation = (generationRef.current += 1);
  return openAttachmentCanvas(
    attachment,
    key,
    () => generationRef.current === generation,
  );
};
```

Returning `false` discards the result: no canvas state is written, a resolved
payload's object URL is released, the open resolves `false`, and a request that
found nothing to display does not close whatever took the canvas over. The
underlying I/O is not cancelled — only its effect on shared state is. Omit the
argument and every request commits, which is the previous behavior.

Releasing the payload mirrors what the canvas does for content it did hold, and
it sets a resolver contract: a resolver must hand back an object URL the canvas
may own and revoke — a fresh `URL.createObjectURL` — never one the caller still
uses elsewhere.

### findVisualizerForMime

Pure lookup used internally by `useOpenAttachmentCanvas` to match an
attachment's MIME type against a custom-visualizer registry entry's
comma-separated `contentType` list. Only the base type is compared, in lower
case, so `application/pdf;charset=utf-8` matches an `application/pdf` entry. A `profile` that gives a type its own meaning (`dial-inline`, `mcp-app`) is the exception: the entry's part and the attachment must carry the same one, so a `text/html` entry does not match `text/html;profile=dial-inline` or `text/html;profile=mcp-app`. Exported for hosts that need the same
matching logic outside the hook (e.g. to decide whether to offer a visualizer
before the canvas opens).

```tsx
import { findVisualizerForMime } from '@epam/ai-dial-attachment-canvas';

const visualizer = findVisualizerForMime('application/pdf', customVisualizers);
```

### findVisualizerForApplication / partitionAttachmentsForApplicationVisualizer

The application-scoped counterparts, for the `APPLICATION_VISUALIZERS` registry
a host resolves from its own configuration. The first looks an entry up by a
message's effective deployment id (exact string match — deployment ids are
opaque). The second splits a message's attachments into the ones that entry
claims and the ones it does not: an entry with a `contentType` claims the MIME
types in its comma-separated list (compared as `findVisualizerForMime` does,
including the `profile` rule), one without claims every attachment that
carries a URL, and an attachment with no `url` is never claimed because the
grouped payload addresses each item by absolute URL.

```tsx
import {
  findVisualizerForApplication,
  partitionAttachmentsForApplicationVisualizer,
} from '@epam/ai-dial-attachment-canvas';

const entry = findVisualizerForApplication(
  effectiveDeploymentId,
  applicationVisualizers,
);
const { claimed, unclaimed } = entry
  ? partitionAttachmentsForApplicationVisualizer(attachments, entry)
  : { claimed: [], unclaimed: attachments };
```

`partitionAttachmentsForApplicationVisualizer` returns an
`ApplicationVisualizerPartition`. Claiming is a MIME/URL-presence decision only —
whether the host can actually resolve an absolute URL for a claimed attachment is
decided later, when the payload is built, so return anything that fails to resolve to
the unclaimed side rather than dropping it.

### groupedVisualizerCanvasKey

The canvas-selection key identifying a message's grouped visualizer, so a host can tell
whether that visualizer is the one currently open in the canvas — and, if so, render a
placeholder in place of its inline frame instead of a second live iframe.

```tsx
import { groupedVisualizerCanvasKey } from '@epam/ai-dial-attachment-canvas';

const canvasKey = groupedVisualizerCanvasKey(messageIndex);
const isOpenedInCanvas = selectedAttachmentKey === canvasKey;
```

### InlineGroupedVisualizer

Renders a message's grouped visualizer inline — a framed container with a
header carrying the entry title and an expand-to-canvas button, wrapping a
`VisualizerCanvasRenderer` at a caller-resolved height. The host builds the
`GroupedVisualizerCanvasContent`, resolves the height from the registry entry's
`height`/`mobileHeight`, and passes the same content object to the canvas when
`onExpand` fires, so expanding never rebuilds the payload.

`isBorderless` drops the frame's border, rounded corners, background, and header
divider; `isTitleHidden` omits the header title text while keeping the expand
button. Both default to `false`; the host maps them from the registry entry's
`borderless` and `withoutTitle`.

```tsx
import { InlineGroupedVisualizer } from '@epam/ai-dial-attachment-canvas';

<InlineGroupedVisualizer
  content={groupedContent}
  height={isMobile ? (entry.mobileHeight ?? 400) : (entry.height ?? 600)}
  isBorderless={entry.borderless === true}
  isTitleHidden={entry.withoutTitle === true}
  onExpand={() => openCanvas(groupedContent)}
  expandAriaLabel={t(AttachmentCanvasI18nKeys.ExpandAppLabel)}
  errorLabel={t(AttachmentCanvasI18nKeys.VisualizerLoadErrorLabel)}
/>;
```

### HtmlInlinePreview

Renders an HTML attachment inline in a message: a framed card (the shared `InlinePreviewFrame` from `@epam/ai-dial-chat-shared`) with the attachment title, **Open in canvas** and **Download** icon buttons, and a sandboxed iframe sized to its content. The component fetches nothing itself and knows no URL scheme: the host passes a text resolver, the bootstrap URL and the action callbacks.

The iframe has `sandbox="allow-scripts"` and no other token (never `allow-same-origin`), loads `bootstrapUrl` as its `src`, and receives the HTML text by `postMessage` once it loads (the handshake described under [HTML preview](#html-preview-same-origin-download-vs-srcdoc-vs-external-url)). It never loads a file URL and never uses `srcdoc`. The host must serve `bootstrapUrl` with the HTML-preview Content-Security-Policy (see `apps/chat-api/README.md`); without that policy the preview would inherit the host page's policy and its inline `<script>`/`<style>` would be refused. The iframe is rendered only once the text is ready.

`loadHtml` runs once per mount, and again when `loadKey` changes. Without `loadKey` it runs again whenever its identity changes, so memoize it; with `loadKey`, a new `loadHtml` function with the same key neither reloads the HTML nor remounts the iframe (a host that rebuilds its attachment objects on every refresh should pass the attachment's id). A result that arrives after unmount or after the resolver changed is dropped. If it resolves `null`, `onUnavailable` is called once and the component renders nothing, so the host can show the attachment another way (for example as a tile). If it rejects, the body shows `labels.loadErrorLabel`, announced through the frame's live region, and the header actions stay usable.

While the text loads, the body shows one kit `SkeletonShimmer` at `minHeight`, timed by `useSkeletonTiming`; `labels.loadingLabel` (default `'Loading'`) is announced through the frame's always-mounted live region only while the skeleton is drawn. The error is shown only after loading settles.

The body height follows the content: the bootstrap reports the document height, the component accepts it only from its own iframe's window and only as a finite positive number, and the height is kept between `minHeight` (default `100`) and `maxHeight` (default `'50dvh'`, resolved by the browser; a number is pixels). Content taller than that scrolls inside the iframe; until a size arrives, and if none ever does, the body stays at `minHeight`. While `isOpenedInCanvas` is `true` the iframe is unmounted and the body shows `labels.openedInCanvasLabel`.

| Prop                                 | Meaning                                                                                                                           |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `loadHtml`                           | `() => Promise<string \| null>` resolver of the HTML text (required)                                                              |
| `loadKey`                            | Names what `loadHtml` loads; while equal, a new `loadHtml` does not reload. Defaults to none: keyed on the identity of `loadHtml` |
| `bootstrapUrl`                       | URL of the bootstrap document, served with the preview CSP (required)                                                             |
| `onOpenInCanvas`, `onDownload`       | Action callbacks (required)                                                                                                       |
| `onUnavailable`                      | Called once when `loadHtml` resolves `null`                                                                                       |
| `title`                              | Header title; also the iframe title                                                                                               |
| `isOpenedInCanvas`                   | Replaces the iframe with the opened-in-canvas message. Defaults to `false`                                                        |
| `labels`                             | `HtmlInlinePreviewLabels`, below                                                                                                  |
| `colors`                             | `HtmlInlinePreviewColors`: the `--ipf-*` fields of `InlinePreviewFrame`                                                           |
| `titleClassName`, `messageClassName` | Typography. Default `'dial-small-semi-text'` and `'dial-body-text'`                                                               |
| `minHeight`, `maxHeight`             | Body height limits. Default `100` and `'50dvh'`                                                                                   |

| Label field           | Default                                               |
| --------------------- | ----------------------------------------------------- |
| `actionsLabel`        | `'HTML content actions'`                              |
| `openInCanvasLabel`   | `'Open in canvas'`                                    |
| `downloadLabel`       | `'Download'`                                          |
| `frameTitle`          | `'HTML content'` (iframe title when `title` is empty) |
| `loadErrorLabel`      | `'Failed to load HTML content'`                       |
| `loadingLabel`        | `'Loading'`                                           |
| `openedInCanvasLabel` | `'Opened in canvas'`                                  |

The skeleton takes its colors from the kit's tones, so there is no skeleton color prop. The component declares no public `dial-*` class.

```tsx
import { HtmlInlinePreview } from '@epam/ai-dial-attachment-canvas';

<HtmlInlinePreview
  title="Quarterly report.html"
  loadHtml={loadHtml}
  bootstrapUrl="/my-app/html-preview-frame"
  onOpenInCanvas={openInCanvas}
  onDownload={download}
  onUnavailable={showAsTile}
  isOpenedInCanvas={isOpenInCanvas}
  labels={{ loadErrorLabel: t('inlineHtmlLoadError') }}
/>;
```

### Visualizer messages (`SEND_MESSAGE`)

A visualizer iframe can ask the host to send a chat message. To do so, it posts
`${visualizerName}/SEND_MESSAGE` with payload `{ message: string }`; this is
what `ChatVisualizerConnector.sendMessage(content)` does. The lib subscribes on
every visualizer it mounts and drops anything other than an object with an own,
non-blank string `message`.

To receive valid messages, pass `onVisualizerSendMessage?: (content: string) => void` to
`AttachmentCanvasContainer`, `AttachmentCanvas`, `AttachmentCanvasBody` or
`InlineGroupedVisualizer`. It is called with the untrimmed `message` text.

- **When omitted:** messages are ignored.
- **Adding, removing or replacing the callback:** never remounts the iframe.
- **What the host decides:** whether to send the text, into which conversation,
  and whether to drop it, for example while a response is streaming. The lib
  never sends anything itself.
- **No acknowledgement** is posted back to the iframe.

```tsx
import { AttachmentCanvasContainer } from '@epam/ai-dial-attachment-canvas';

<AttachmentCanvasContainer
  onVisualizerSendMessage={
    isVisualizerSendEnabled ? (content) => sendUserMessage(content) : undefined
  }
/>;
```

## Content Types

`AttachmentContentType` is the discriminant on every content descriptor.

| Enum member                               | Content type                     | Description                                                                                                                             |
| ----------------------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `AttachmentContentType.PlainText`         | `PlainTextCanvasContent`         | Renders plain text                                                                                                                      |
| `AttachmentContentType.Image`             | `ImageCanvasContent`             | Renders an image from a URL                                                                                                             |
| `AttachmentContentType.Audio`             | `AudioCanvasContent`             | Renders an audio player                                                                                                                 |
| `AttachmentContentType.Markdown`          | `MarkdownCanvasContent`          | Renders markdown text                                                                                                                   |
| `AttachmentContentType.MarkdownTable`     | `MarkdownTableCanvasContent`     | Renders a Markdown table opened standalone (e.g. via a table's "open in canvas" action), with its own inline copy/download header       |
| `AttachmentContentType.Json`              | `JsonCanvasContent`              | Renders a JSON tree viewer                                                                                                              |
| `AttachmentContentType.Pdf`               | `PdfCanvasContent`               | Renders a PDF with highlight support and page-accurate navigation via an optional `page` field                                          |
| `AttachmentContentType.Ooxml`             | `OoxmlCanvasContent`             | Renders DOCX, XLSX, PPTX, or CSV with `@silurus/ooxml`; the persistent XLSX `fx` bar shows the selected cell's formula or display value |
| `AttachmentContentType.Code`              | `CodeCanvasContent`              | Renders syntax-highlighted source                                                                                                       |
| `AttachmentContentType.Html`              | `HtmlCanvasContent`              | Renders HTML in a sandboxed frame, or its source                                                                                        |
| `AttachmentContentType.McpApp`            | `McpAppCanvasContent`            | Mounts a sandboxed MCP App `ui://` resource through `McpAppCanvasRenderer`                                                              |
| `AttachmentContentType.Visualizer`        | `VisualizerCanvasContent`        | Renders a registered custom visualizer                                                                                                  |
| `AttachmentContentType.GroupedVisualizer` | `GroupedVisualizerCanvasContent` | Renders every attachment an application visualizer claims in one iframe                                                                 |
| `AttachmentContentType.Unsupported`       | `UnsupportedCanvasContent`       | Fallback for unsupported MIME types                                                                                                     |
| `AttachmentContentType.Error`             | `ErrorCanvasContent`             | Load failure or forbidden access                                                                                                        |

### HTML preview: same-origin download vs. srcdoc vs. external URL

`HtmlCanvasContent` renders three ways depending on which fields are set:

- **`srcdoc` only** — a locally picked file or inline HTML with no backing
  download URL. Rendered via `srcDoc` in a sandboxed iframe
  (`sandbox="allow-scripts"`). A `srcdoc` document inherits the embedding
  page's CSP, so under a strict policy its inline `<script>`/`<style>` are
  refused.
- **`srcdoc` + `srcdocHostUrl`** — the same content, rendered without
  inheriting the embedding page's CSP. The iframe loads `srcdocHostUrl` via
  `src` (still `sandbox="allow-scripts"`) and, once it loads, posts it
  `{ type: HTML_PREVIEW_FRAME_RENDER_MESSAGE, html: srcdoc }` with target
  `'*'` (the sandboxed frame has an opaque origin). The host serves that
  document with its own preview-scoped CSP; it should accept the message only
  from `window.parent` and replace itself with `html` (e.g. `document.write`).
  The HTML is posted once per content; a new `content` remounts the frame.
- **`url` + `isSameOriginUrl: true`** (with `resolveSourceText`, not
  `srcdoc`) — an attachment backed by this app's own file-download endpoint.
  Rendered via `src` with `sandbox="allow-scripts"` and no
  `allow-same-origin`, so the previewed document still runs at an opaque
  origin with no access to this app's cookies or session. The backend gives
  this response its own relaxed CSP so inline `<script>`/`<style>` in the
  previewed file are not blocked by the host document's stricter policy —
  see `apps/chat-api/README.md`'s CSP section. The HTML text itself is not
  fetched up front — `resolveSourceText` fetches it lazily, only when the
  "View source" toggle is used, avoiding a duplicate fetch alongside the
  iframe's own `src` load.
- **`url` with `isSameOriginUrl` absent/false** — a genuinely external HTML
  source (e.g. a web-search citation). Rendered via `src` with
  `sandbox="allow-scripts allow-same-origin"`, safe because the URL is a
  different origin from the host app.

```tsx
import {
  AttachmentContentType,
  type HtmlCanvasContent,
} from '@epam/ai-dial-attachment-canvas';

const sameOriginPreview: HtmlCanvasContent = {
  type: AttachmentContentType.Html,
  url: downloadUrl,
  isSameOriginUrl: true,
  resolveSourceText: () => fetchHtmlText(downloadUrl), // lazy, only for "View source"
};

const inlinePreview: HtmlCanvasContent = {
  type: AttachmentContentType.Html,
  srcdoc: inlineHtml,
  srcdocHostUrl: '/my-app/html-preview-frame', // host-served, own CSP
};
```

The message types are exported so a host's bootstrap document can match them:

```ts
import {
  HTML_PREVIEW_FRAME_RENDER_MESSAGE,
  HTML_PREVIEW_FRAME_SIZE_MESSAGE,
} from '@epam/ai-dial-attachment-canvas';
```

The render message may also carry `reportSize: true`. A bootstrap that honors it
appends a script that posts `{ type: HTML_PREVIEW_FRAME_SIZE_MESSAGE, height }`
to its parent as the content height changes. The package's own frame hook
(internal, used by `HtmlContent` and the inline HTML widget) accepts that
message only from its own iframe's window and only with a finite positive
`height`, and bounds it by caller limits; a document that never reports a size
leaves the frame at its minimum height.

`AttachmentErrorType` distinguishes the two failure kinds carried by
`ErrorCanvasContent`: `LoadFailed` (network error or a non-`403` non-OK
response) and `Forbidden` (HTTP `403`).

`OoxmlFileType` selects the installed runtime renderer: `Docx`, `Xlsx`, `Pptx`, or
`Csv`. The public name is retained for compatibility; `Csv` uses
`@silurus/ooxml`'s `XlsxSheetViewer` delimited-text mode rather than an OOXML
workbook parser.

### Office citation highlighting

`OoxmlCanvasContent` optionally carries `highlights?: OoxmlHighlight[]` and
`selectedHighlightId?: string`. Both are omitted (never `[]`) when there is
nothing to highlight — the self-loading, no-highlight preview path is taken
verbatim in that case. When `highlights` is present, `OoxmlContent` resolves
rectangles from the same parsed bytes the viewer paints (a DOCX/PPTX shared
parse; XLSX stays on its self-loading path since cell geometry lives on the
viewer), renders every highlight, and emphasises the one matching
`selectedHighlightId` on two channels (border weight and opacity).

```tsx
import {
  OoxmlHighlightKind,
  type OoxmlHighlight,
} from '@epam/ai-dial-attachment-canvas';

const highlight: OoxmlHighlight = {
  id: 'a',
  locations: [
    {
      kind: OoxmlHighlightKind.DocxTextRange,
      story: 'body',
      path: [3, 1],
      start: 0,
      endExclusive: 5,
      text: 'Hello',
    },
  ],
};
```

`OoxmlHighlightKind` discriminates `OoxmlHighlightLocation`:
`DocxTextRange` (`OoxmlDocxHighlightLocation` — `story`, `path`, `start`,
`endExclusive`, `text`), `PptxTextRange` (`OoxmlPptxHighlightLocation` —
`slide`, `shapeId`, `start`, `endExclusive`, `text`), and `XlsxCellRange`
(`OoxmlXlsxHighlightLocation` — `sheet`, `start: OoxmlCellAddress`, an
optional `end: OoxmlCellAddress` for a same-row range). `endExclusive` on the
DOCX/PPTX locations is already an exclusive upper bound — the caller
producing it (`libs/chat-hooks`'s `annotationToOoxmlCanvasContent`) must not
add 1 to the wire's `end`.

Temporary table-row support also exposes `DocxTableRow`
(`OoxmlDocxTableRowLocation`: `cells: string[]`, `occurrence: number`) and
`PptxTableRow` (`OoxmlPptxTableRowLocation`: the same fields plus `slide: number`).
Cells contain plain text in column order; `occurrence` counts matching complete
rows from 1 in the DOCX body or within the specified 1-based PPTX slide. Matching
is case-sensitive, normalizes whitespace and restores spaces at rendered line
breaks. It never joins different rows or tables. A row citation highlights the
text of every matched cell, not an inferred individual cell. DOCX waits for layout
completion, scrolls its preview to the matched text and caches scale-independent
geometry; PPTX navigates to the specified slide even if the row cannot be matched.
Unmatched rows draw nothing. These descriptors support the temporary workaround
for [#8863](https://github.com/epam/ai-dial-chat/issues/8863); remove the workaround
after precise backend ranges replace the anchors and persisted anchors no longer
need it. Markdown parsing stays in the annotation adapter, outside this renderer.

Highlight colours go through the same `AttachmentCanvasColors` mechanism as
every other themed surface: `ooxmlHighlightBorder` (defaults to
`--stroke-accent`) and `ooxmlHighlightBackground` (defaults to `transparent`,
so the cited text keeps its own contrast).

Two labels control the highlight overlay's accessible strings:
`ooxmlHighlightsLabel` (defaults to `'Cited locations'`, names the overlay
`role="region"`) and `ooxmlHighlightNavigatedLabel` (defaults to
`'Scrolled to the cited location'`, a `role="status"` announcement fired
once per navigation). Both are threaded through
`AttachmentCanvasLabels` → `AttachmentCanvasBodyLabels`'s `Pick` list →
`OoxmlContent`.

## Utilities

```tsx
import {
  downloadAttachmentContent,
  isDownloadable,
  isTextPreviewable,
  isHtmlPreviewable,
  isOoxmlPreviewable,
  getOoxmlFileType,
  getOoxmlMimeType,
  extensionToLanguage,
  createUnsupportedCanvasContent,
  createLoadErrorCanvasContent,
  createForbiddenCanvasContent,
} from '@epam/ai-dial-attachment-canvas';

// Check whether a file can be previewed by a built-in renderer
if (isTextPreviewable(fileName)) { ... }
if (isHtmlPreviewable(fileName)) { ... }
if (isOoxmlPreviewable(fileName, mimeType)) { ... }

// Resolve the format needed by OoxmlCanvasContent
const format = getOoxmlFileType(fileName, mimeType);

// Resolve the canonical MIME type for a recognized renderer format
const canonicalMimeType = getOoxmlMimeType(fileName, mimeType);

// Resolve a syntax-highlighting language from a file extension
const language = extensionToLanguage('ts');

// Build fallback content descriptors
const unsupported = createUnsupportedCanvasContent(url);
const loadError = createLoadErrorCanvasContent(url);
const forbidden = createForbiddenCanvasContent(url);

// Offer the raw file when preview is not possible
if (isDownloadable(content)) {
  downloadAttachmentContent(content, fileName);
}
```

## Types

Style overrides go through `AttachmentCanvasStyles` (`AttachmentCanvasColors`,
`AttachmentCanvasTypography`, plus a `panelStyles` passthrough to the underlying
`SidebarPanel`), and every user-visible string lives on
`AttachmentCanvasLabels`. `AttachmentCanvasProps`,
`AttachmentCanvasContainerProps`, `CodeContentProps`, `CodeContentLabels`, and
`AttachmentCanvasContextValue` are exported for hosts building those objects.
Every color the canvas paints has an `AttachmentCanvasColors` field, falling
back to the app theme token: besides the content-body fields, `headerBorder`
(`--stroke-tertiary`) colors a host-added panel header border (the header has
no divider by default; add one through `panelStyles.headerClassName`), `focusOutline`
(`--stroke-focus`) the XLSX formula field's focus ring, `codeBackground`
(`--bg-layer-raised`, or `--bg-layer-base` on a light syntax theme) the code
viewer, and `mcpAppLoadingBackground` (`--bg-layer-sunken`) and `mcpAppStatusText`
(`--text-primary`) the MCP App loading/error overlay, whose error icon and
detail line follow `errorIcon` and `statusText`.
Use `xlsxFormulaLabel` to localize the persistent XLSX `fx` bar's accessible
label; it defaults to `Formula`. The visual `fx` mark is direction-neutral and
does not replace that label for assistive technology. Its typography defaults
to the UI Kit's `dial-italic-text` and can be overridden through
`styles.typography.xlsxFormulaLabelClassName`. The active cell content beside
it defaults to `dial-code-text` and can be overridden through
`styles.typography.xlsxFormulaValueClassName`. Source code takes
`codeClassName` (`dial-code-text`), a collapsed JSON node
`jsonCollapsedClassName` (`dial-caption-text`), and the code/PDF load-error
message `errorMessageClassName` (`dial-body-text`).

`McpAppDisplayMode` is the display-mode union of the MCP UI protocol
(`'inline'` | `'fullscreen'` | `'pip'`) — the accepted values for
`hostContext.displayMode` and for `onRequestDisplayMode` requests and replies.

## Public class names

A host embedding this package cannot style it through its CSS-module locals —
they are hashed at build time — nor through DOM order or ARIA attributes, which
are structure and accessibility contracts rather than styling ones. Selected
elements therefore carry a stable public class.

| Key     | Class                          | Element                                                               |
| ------- | ------------------------------ | --------------------------------------------------------------------- |
| `panel` | `dial-attachment-canvas-panel` | The canvas panel wrapper — the box that owns its width and transition |

```tsx
import { ATTACHMENT_CANVAS_CLASS } from '@epam/ai-dial-attachment-canvas';

ATTACHMENT_CANVAS_CLASS.panel; // 'dial-attachment-canvas-panel'
```

The canvas is drawn by [`@epam/ai-dial-sidebar`](../sidebar/README.md), which
puts this class on the **wrapper** around the region rather than on the
`role="complementary"` element — that one carries `dial-sb-aside`. Size the
wrapper, and descend from it to reach the region:

```css
.dial-attachment-canvas-panel {
  inline-size: 720px;
}

.dial-attachment-canvas-panel .dial-sb-aside {
  background: var(--bg-layer-base);
}
```

The classes carry no declarations of their own: nothing in `styles.css`
selects on them, so they change nothing until a host writes a rule. Renaming
one, or moving it to a different element, is a breaking change. The convention
is in [`openspec/lib-styling-guide.md`](../../openspec/lib-styling-guide.md).

Write host overrides with CSS logical properties (`margin-inline-start`,
`inset-inline-end`) so they keep working under `dir="rtl"`.

## Tablet presentation

`AttachmentCanvas` and `AttachmentCanvasContainer` accept optional `isBoundedOverlay` (false by default), forwarded to SidebarPanel. A host can pass `useIsTablet()` for a bounded overlay at 768-1279px while preserving existing `isMobile` behavior elsewhere. Provide a positioned containing block and the preferred panel width; the overlay clamps even the default 600px minimum to available width minus 32px. This applies to every content type, including MCP. Route policy, source-panel exclusion and any persistence remain host responsibilities.
