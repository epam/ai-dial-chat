## MODIFIED Requirements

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
