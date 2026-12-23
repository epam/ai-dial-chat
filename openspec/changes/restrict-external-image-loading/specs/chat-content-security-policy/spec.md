## MODIFIED Requirements

### Requirement: Markdown image origins extend img-src

`createHelmetOptions` in `apps/chat-api/src/config/csp.ts` SHALL emit `img-src 'self' data: blob:` followed by the deduplicated union of `CONTENT_IMAGE_ALLOWED_ORIGINS` and `UI_IMAGE_ALLOWED_ORIGINS`. It SHALL NOT include blanket HTTP(S) or standalone wildcard sources. This applies to the enforced policy in both modes and the report-only candidate when present, for chat HTML including deep links, embedded chat and enabled overlay sandbox HTML served by `apps/chat-api/src/app/static-assets.ts`. Adding an image origin SHALL NOT grant other permissions.

`UI_IMAGE_ALLOWED_ORIGINS` SHALL be a startup-only server setting with the same comma-separated HTTP(S) origin validation, optional leading wildcard label, trimming, empty-entry handling and empty default as `CONTENT_IMAGE_ALLOWED_ORIGINS`. It SHALL NOT enter client config, the managed schema or the preview policy.

The BFF SHALL retire `CSP_IMG_SRC_ALLOW_HTTPS` as a policy switch in all authentication modes. For migration it SHALL accept an absent, empty or false value and reject true or invalid values at startup with a message naming both replacement lists.

#### Scenario: Bare https: removed
- **WHEN** a deployment keeps `CSP_IMG_SRC_ALLOW_HTTPS=false` or leaves it empty
- **THEN** the enforced and any report-only policies use the same restricted image sources as when the setting is absent
- **AND** configured content and UI origins remain available to the shell

#### Scenario: Legacy deployment explicitly allows arbitrary HTTPS images
- **WHEN** a deployment sets `CSP_IMG_SRC_ALLOW_HTTPS=true`
- **THEN** validation stops startup and directs the operator to `CONTENT_IMAGE_ALLOWED_ORIGINS` and `UI_IMAGE_ALLOWED_ORIGINS`

#### Scenario: No image origins configured
- **WHEN** both lists are empty or unset
- **THEN** the shell image directive is exactly `img-src 'self' data: blob:`

#### Scenario: Image origins configured
- **WHEN** content origins include `https://img.example.com,https://*.cdn.example.com` and UI origins include `https://avatars.example.com,https://img.example.com`
- **THEN** the shell includes each source once under `img-src`
- **AND** these settings do not extend `connect-src`, `script-src`, `frame-src` or `frame-ancestors`
- **AND** client config contains only the two content origins in the v1 `markdownImageAllowedOrigins` field

#### Scenario: Report-only rollout
- **WHEN** the server uses `CSP_MODE=report-only`
- **THEN** both HTML policies carry the same restricted image directive
- **AND** the enforced policy blocks an unlisted image even in a legacy shell

#### Scenario: Malformed UI origins
- **WHEN** a UI entry contains a path, credentials, query, fragment, directive separator or standalone wildcard
- **THEN** startup fails naming `UI_IMAGE_ALLOWED_ORIGINS`

#### Scenario: HTTPS enforcement is independent of the app
- **WHEN** the document contains an image element pointing directly to a controlled HTTPS origin on neither list
- **THEN** the browser blocks it before that server receives any request in both modes
- **AND** a permitted HTTPS image in the same fixture loads successfully

#### Scenario: Redirect leaves the permitted set
- **WHEN** an approved image response redirects to an origin outside the document's CSP
- **THEN** the destination receives zero requests

### Requirement: HTML file downloads carry their own preview-scoped CSP

The file-download route SHALL overwrite the response's `Content-Security-Policy`
header with a dedicated sandbox policy — built by
`createHtmlPreviewCspHeader` in `apps/chat-api/src/config/csp.ts` — whenever the
downloaded file's `content-type` starts with `text/html`, and SHALL remove any
`Content-Security-Policy-Report-Only` header from that response. SVG and other active XML downloads SHALL keep the dedicated sandbox and report-only removal from `file-download`. Every remaining
download response SHALL keep the chat app's normal enforced/report-only policy
from the global security-headers middleware, unmodified.

This exists so an HTML file attachment can be previewed by loading this route's
response directly into an iframe (`src=`, not `srcdoc`) without its inline
`<script>`/`<style>` being blocked by the strict policy the chat app enforces for
its own document — that policy has no `'unsafe-inline'`/`'unsafe-eval'`, but an
arbitrary previewed HTML file cannot be expected to carry a nonce or avoid inline
styles. Both the download route and `html-preview-frame` pass the configured
`ALLOWED_IFRAME_ORIGINS`, and the preview-scoped policy's `frame-ancestors` is
built by `buildDownloadFrameAncestorsDirective` as `'self'` followed by every
`ALLOWED_IFRAME_ORIGINS` entry: `'self'` covers this app's own preview iframe,
and the overlay-host origins are required because `frame-ancestors` validates the
entire ancestor chain, so when this app is itself embedded in an overlay host a
bare `'self'` would fail the check for the host page's origin.

As with the WebAssembly exception above, this CSP relaxation is scoped to one
response and never substitutes for document policy. The primary control that
prevents the previewed HTML from reading this app's cookies, session, or APIs is
the policy's own `sandbox allow-scripts` directive (no `allow-same-origin`),
which forces the response to render at an opaque origin even when it is opened
directly (new tab, bookmark, external link) rather than through the preview
iframe. The policy also sets `connect-src`, `object-src`, `base-uri`,
`form-action`, `worker-src`, `frame-src`, and `child-src` each explicitly to
`'none'`, and `script-src` to `'unsafe-inline'` only (no `'unsafe-eval'`, no
remote/data/blob script sources). The iframe's `sandbox="allow-scripts"`
attribute set by the attachment-canvas viewer is redundant defense-in-depth on
top of that directive. See the `attachment-canvas-html-viewer` spec's `HtmlContent`
renderer requirement for the sandbox rationale.

#### Scenario: HTML download gets the preview CSP
- **WHEN** the file-download route returns a response whose `content-type` starts
  with `text/html`
- **THEN** the response's `Content-Security-Policy` header is
  `createHtmlPreviewCspHeader()`'s value, not the global enforced/report-only
  policy
- **AND** no `Content-Security-Policy-Report-Only` header is present on that
  response

#### Scenario: Preview CSP allows the overlay host chain and sandboxes itself
- **GIVEN** `ALLOWED_IFRAME_ORIGINS` is `https://host.example`
- **WHEN** the file-download route returns a `text/html` response, or
  `GET /api/v1/files/html-preview-frame` is requested
- **THEN** the preview CSP contains `frame-ancestors 'self' https://host.example`
  and `sandbox allow-scripts`
- **AND** it contains `connect-src 'none'`

#### Scenario: Non-HTML download keeps the standard policy
- **WHEN** the file-download route returns a response whose `content-type` does
  not start with `text/html` and does not qualify for the XML sandbox
- **THEN** the response's CSP headers are the global security-headers
  middleware's unmodified output

#### Scenario: XML downloads keep separate protection
- **WHEN** a file or project download serves SVG, XHTML or another active XML media type, including mixed case with parameters
- **THEN** it retains `SVG_CONTENT_SECURITY_POLICY` and no report-only policy even when image origins and reporting are configured

## ADDED Requirements

### Requirement: HTML preview limits subresources and supports reporting

The BFF SHALL enforce one preview policy on HTML file downloads, project files and artifacts served as HTML, and the HTML preview bootstrap, including inline widgets. In both CSP modes the policy SHALL use `default-src 'none'`, `img-src data: blob:` plus only the configured `CONTENT_IMAGE_ALLOWED_ORIGINS`, `font-src data:`, `media-src data: blob:` and inline-only styles and scripts. It SHALL retain sandboxing, ancestor checks and explicit prohibitions from the HTML download requirement. No UI, connection or iframe allowlist SHALL independently authorize preview subresources. Preview HTML SHALL receive no report-only header.

#### Scenario: Empty content list
- **WHEN** a preview references external resources and the content list is empty
- **THEN** external image, stylesheet, font and media servers receive zero requests
- **AND** embedded data images, inline styles and inline scripts still work

#### Scenario: Approved image host
- **WHEN** an image host is on the content list
- **THEN** the same file or widget can render its images
- **AND** the host cannot supply stylesheets, fonts, media or scripts
- **AND** images hosted exclusively on a UI origin stay blocked

#### Scenario: Resource classification in HTML
- **WHEN** a file, bootstrap preview or widget uses CSS images, responsive images or dynamically created image elements
- **THEN** each image is subject to the same preview image policy
- **AND** unlisted origins receive no requests including after redirects
- **AND** the app's origin is not implicitly permitted for preview subresources

#### Scenario: Reporting configured
- **WHEN** `CSP_REPORT_URI` is set to a valid HTTPS collector
- **THEN** the sandboxed preview's enforced header includes `report-uri` alone, without `report-to` or `Reporting-Endpoints`, for delivery from the opaque origin
- **AND** the shell retains `report-uri`, `report-to csp` and the matching `Reporting-Endpoints`

#### Scenario: Reporting works end to end
- **WHEN** a supported browser blocks a synthetic image request in each document type with a reachable test collector configured
- **THEN** the collector receives a matching image violation from both the shell and the preview
- **AND** the denied image server receives no request
- **AND** no reports are expected from frontend refusals that never reach the DOM

#### Scenario: Reporting absent
- **WHEN** no collector is configured
- **THEN** preview enforcement remains identical with no reporting directives or endpoint header
