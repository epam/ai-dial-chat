# inline-html-widgets Specification

## Purpose

Lets an agent return an HTML attachment that the chat renders inside the
assistant message, isolated from the chat, with the same frame, actions and
canvas hand-off as an MCP App inline preview.

## Requirements

### Requirement: The `dial-inline` profile marks an inline HTML widget

An assistant message attachment SHALL be an inline HTML widget when its `type`
has the MIME base type `text/html` and a `profile` parameter equal to
`dial-inline`. The base type, parameter name and parameter value SHALL be
compared case-insensitively with surrounding whitespace ignored; other
parameters (for example `charset=utf-8`) SHALL NOT affect the result. The `profile`
value must equal `dial-inline` exactly: a list of several profile tokens is not a
widget, and when the parameter is repeated the last occurrence is the one compared.

The predicate `isInlineHtmlWidgetMime` and the parser `parseMimeType` SHALL live
in `libs/chat-shared/src/utils/mime-type.ts`. Attachments of user messages and
reference-only attachments (no `url` and no `data`) SHALL never be inline
widgets.

#### Scenario: Marked attachment is a widget

- **WHEN** an assistant attachment has type `text/html;profile=dial-inline`
- **THEN** it is an inline HTML widget

#### Scenario: Case, spacing and extra parameters are tolerated

- **WHEN** an assistant attachment has type `Text/HTML; charset=utf-8; Profile="dial-inline"`
- **THEN** it is an inline HTML widget

#### Scenario: Plain HTML stays an attachment

- **WHEN** an assistant attachment has type `text/html` or `text/html;profile=mcp-app`
- **THEN** it is not an inline HTML widget

### Requirement: Inline HTML widgets are behind an off-by-default feature flag

`chat-api` SHALL accept an optional boolean environment variable
`INLINE_HTML_WIDGETS_ENABLED` on its client-UI environment class
(`apps/chat-api/src/config/env/client-ui.env.ts`), default `false`, parsed
fail-closed as `ALLOW_VISUALIZER_SEND_MESSAGES` is: only `true`, `1` or `yes`
(trimmed, case-insensitive) enable it; any other value leaves it off. The config registry
(`apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`)
SHALL expose it as `features.inlineHtmlWidgets`: type `feature`, boolean,
visibility `client`, default `false`, managed as local-only for security policy.
It is not part of `ENABLED_FEATURES` / `ENABLED_FEATURES_ROLES` and has no
per-role setting.

Only `apps/chat` SHALL read the flag, through `useFeatureFlag('inlineHtmlWidgets')`.
When it is `false`, the chat SHALL render inline-widget attachments exactly as
other `text/html` attachments.

#### Scenario: Flag unset

- **WHEN** `INLINE_HTML_WIDGETS_ENABLED` is not set
- **THEN** `features.inlineHtmlWidgets` is `false` in the client config and no inline widget is rendered

#### Scenario: Flag set

- **WHEN** `INLINE_HTML_WIDGETS_ENABLED=true`
- **THEN** `features.inlineHtmlWidgets` is `true` in the client config

#### Scenario: Unrecognised value stays off

- **WHEN** `INLINE_HTML_WIDGETS_ENABLED=maybe`
- **THEN** `features.inlineHtmlWidgets` is `false`

### Requirement: Inline widgets render in the finished assistant message

When the flag is on, the chat SHALL render each inline-widget attachment of an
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
of the flag.

#### Scenario: Widget appears after the message finishes

- **WHEN** the flag is on and an assistant message with a `dial-inline` attachment is streaming
- **THEN** no widget is shown for it while streaming
- **AND** the widget appears when the message finishes

#### Scenario: Several widgets keep their order

- **WHEN** a finished message has two `dial-inline` attachments, A then B
- **THEN** widget A is shown above widget B

#### Scenario: History renders widgets

- **WHEN** the user opens a conversation whose earlier assistant message carries a `dial-inline` attachment
- **THEN** that message shows the widget

### Requirement: Widget HTML runs isolated from the chat

The widget SHALL render the attachment's HTML unchanged (no sanitizing) inside an
iframe with `sandbox="allow-scripts"` and no other sandbox token, so the
document has an opaque origin. The iframe SHALL load the chat's HTML-preview
bootstrap page (`GET /api/v1/files/html-preview-frame`), whose response carries
the same Content-Security-Policy as HTML previews in the canvas
(`createHtmlPreviewCspHeader` in `apps/chat-api/src/config/csp.ts`), and SHALL
receive the HTML text by `postMessage`. The iframe SHALL never load a DIAL Core
URL directly.

As a result, script in the widget:

- runs, including inline `<script>` and `<style>`;
- cannot read the chat's cookies, `localStorage`, `sessionStorage` or DOM;
- cannot make `fetch`, XHR, WebSocket or EventSource requests, submit forms,
  open popups or modal dialogs, create nested frames or workers, or navigate the
  chat page;
- can load embedded images and external images from `CONTENT_IMAGE_ALLOWED_ORIGINS` only. External stylesheets, fonts and media SHALL be blocked by the HTML preview CSP.

#### Scenario: Script runs but cannot reach the chat

- **WHEN** a widget's HTML runs `document.cookie`, `localStorage.getItem('x')` and `window.parent.document`
- **THEN** each access fails or returns nothing from the chat's origin
- **AND** the chat page is unaffected

#### Scenario: Network calls are blocked

- **WHEN** a widget's HTML calls `fetch('https://example.com')` or submits a form
- **THEN** the browser blocks the request under the widget's CSP

#### Scenario: Navigation is blocked

- **WHEN** a widget's HTML sets `window.top.location` or calls `window.open`
- **THEN** the chat page does not navigate and no window opens

#### Scenario: Automatically rendered widget uses the content image list
- **WHEN** widgets are enabled and a completed message contains images from a content host, a UI-only host and an unknown host
- **THEN** only the content host receives an image request, including after reopening history or opening Canvas
- **AND** external stylesheet, font and media requests are blocked even on the approved image host

### Requirement: Widget height follows its content within fixed limits

The widget's frame body SHALL take the height of the rendered content, clamped
to a minimum of 100px and a maximum of `50dvh`. Content taller than the maximum
SHALL scroll inside the iframe. The bootstrap page SHALL report the content
height by `postMessage` when the render message asks for it; the widget SHALL
accept a height only from its own iframe's window and only when it is a finite
positive number, and SHALL clamp every accepted value. Messages from any other
source SHALL be ignored. Until the first accepted size message, and when none
arrives, the frame body SHALL stay at the 100px minimum with the content
scrolling inside. When the widget's HTML has no doctype, the bootstrap page
SHALL put `<!doctype html>` in front of it before rendering, so the page renders
in standards mode and its height does not follow the frame height.

#### Scenario: Short content

- **WHEN** a widget's content is 300px tall on a 900px-tall viewport
- **THEN** the frame body is 300px tall and does not scroll

#### Scenario: Long content

- **WHEN** a widget's content is 5000px tall on a 900px-tall viewport
- **THEN** the frame body is 450px tall (`50dvh`) and the content scrolls inside it

#### Scenario: Page without a doctype

- **WHEN** a widget's HTML is `<html><body>Just one line of text</body></html>` with no doctype, on a 1000px-tall viewport
- **THEN** the frame body is as tall as the one line of text (at the 100px minimum), not 500px

#### Scenario: No size message arrives

- **WHEN** a widget's HTML leaves a `<script>` unclosed, so the bootstrap's measuring script never runs
- **THEN** the frame body stays 100px tall and the content scrolls inside it

#### Scenario: Forged size message from another window

- **WHEN** a window other than the widget's iframe posts `{ type: 'dial-html-preview:size', height: 99999 }`
- **THEN** the widget's height does not change

#### Scenario: Oversized value from the widget itself

- **WHEN** script inside the widget posts a size message with `height: 99999`
- **THEN** the frame body is no taller than `50dvh`

### Requirement: Widget frame, title and actions match the MCP App inline preview

The widget SHALL be drawn in the same frame as the MCP App inline preview:
rounded bordered card, header strip and body. The header SHALL show the
attachment's title when it has one and nothing otherwise, and a toolbar named
`attachmentCanvas.inlineHtmlActionsLabel` ("HTML content actions") with two
icon buttons:

- **Open in canvas** (`buttons.openInCanvas`): opens the same attachment in the
  canvas HTML viewer, as clicking its tile does today. While it is open there,
  the widget body SHALL show `attachmentCanvas.openedInCanvasLabel` instead of
  the iframe, as the MCP preview does.
- **Download** (`buttons.download`): downloads the attachment as a file, as the
  tile's download does today. When the title has no extension, the file name
  SHALL end in `.html`.

The iframe SHALL have a `title` equal to the attachment title, or
`attachmentCanvas.inlineHtmlFrameTitle` ("HTML content") when it has none. Both
buttons SHALL be reachable with Tab and activated with Enter or Space, and their
icons SHALL be `aria-hidden`. The frame SHALL use logical properties only, so it
mirrors under RTL; neither icon is directional. MCP App inline previews SHALL NOT
gain a Download button.

#### Scenario: Title shown when present

- **WHEN** a widget attachment has the title `Quarterly report.html`
- **THEN** the header shows `Quarterly report.html` and the iframe is titled the same

#### Scenario: No title

- **WHEN** a widget attachment has an empty title
- **THEN** the header shows no text and the iframe is titled "HTML content"

#### Scenario: Open in canvas

- **WHEN** the user activates "Open in canvas"
- **THEN** the canvas opens the attachment in the HTML viewer
- **AND** the widget body shows "Opened in canvas" until the canvas closes or shows something else
- **AND** the frame reloads when the widget body returns, so script state and scroll position inside it are lost

#### Scenario: Download

- **WHEN** the user activates "Download" on a widget titled `report`
- **THEN** the browser downloads the HTML as `report.html`

### Requirement: Widget loading and error states

The widget SHALL fetch the HTML text through the host's attachment text resolver
(the BFF download route, with the existing attachment text cache and its
metadata-based freshness check; no new cache key or TTL). While the text loads,
the frame body SHALL show one kit skeleton at the minimum height, timed and
announced as described in `openspec/specs/loading-skeletons/spec.md`, with the
label `basic.loading`; the header title and actions SHALL stay visible and
usable.

When the text cannot be loaded, the body SHALL show
`attachmentCanvas.inlineHtmlLoadErrorLabel` ("Failed to load HTML content"),
announced through the frame's live region, and the header actions SHALL stay
available. When the resolver reports that the attachment has no text source,
its text is larger than 1 MiB or its text is empty or whitespace only, the widget SHALL not be shown and the attachment
SHALL appear as a tile (see `attachment-response-display`).

#### Scenario: Slow load shows a skeleton

- **WHEN** the HTML text takes longer than the skeleton delay to load
- **THEN** the body shows a skeleton announced as "Loading" and then the rendered HTML

#### Scenario: Fast load shows no skeleton

- **WHEN** the HTML text loads before the skeleton delay
- **THEN** no skeleton is drawn

#### Scenario: Load failure

- **WHEN** the download route answers with an error
- **THEN** the body shows "Failed to load HTML content" and it is announced
- **AND** "Open in canvas" and "Download" remain available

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
`onDownload` / `onUnavailable` callbacks, and never builds an `/api` path or
reads the flag. The object and function props the app passes to these memoized
components SHALL be memoized.

#### Scenario: Existing previews unchanged

- **WHEN** an MCP App inline preview and a visualizer inline preview render after this change
- **THEN** the roles, accessible names, class names and existing tests of their controls and regions are unchanged
- **AND** the only additions are the frame's own empty, visually hidden status region and layout utilities that do not alter the rendered result

#### Scenario: Lib stays host-agnostic

- **WHEN** the `libs/attachment-canvas` and `libs/chat-hooks` sources are searched for `/api/` and for `inlineHtmlWidgets`
- **THEN** neither the inline widget code nor `partitionInlineHtmlWidgets` contains them

### Requirement: Agent authors have a documented contract

The repository SHALL document, for agent authors, how to return an inline HTML
widget: the attachment `type` `text/html;profile=dial-inline`, `url` (a DIAL
file) or `data` (base-64 encoded text), the 1 MiB limit (1,048,576 characters after decoding), the isolation rules (inline scripts and styles only, external images limited to `CONTENT_IMAGE_ALLOWED_ORIGINS`, no external stylesheets, fonts or media), the
height limits (including that viewport units such as `100vh`, and `height: 100%`
on the root, make the widget follow the frame instead of its content, so authors
should avoid them), and that the operator must set `INLINE_HTML_WIDGETS_ENABLED=true`.
It lives in a new `docs/inline-html-widgets.md`, linked from
`apps/chat-api/README.md` next to the variable and from `docs/architecture.md`.

#### Scenario: Contract is findable

- **WHEN** an agent author reads `docs/inline-html-widgets.md`
- **THEN** it describes the `dial-inline` profile, the limits and the flag as listed above
