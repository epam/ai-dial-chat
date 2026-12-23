# message-image-policy Specification

## Purpose

Restrict which external image sources chat messages and attachments may load, with refusal applied consistently across chat surfaces.

## Requirements

### Requirement: Chat checks every message image before use

`AppConfigContext` and `MarkdownImagePolicyHost` SHALL own the effective message policy for all users without a new flag or roles. An app hook SHALL memoize attachment resolvers using the active policy and refresh derived display models when it changes. The only external content input SHALL be `config.contentImageAllowedOrigins`. Before any preview, preload or image request the app SHALL resolve supported file and project IDs and evaluate the final browser-normalized HTTP(S) URL with the same first-party paths and external origin matching as Markdown. No URL from the UI-only list, connection list or iframe list gains permission by membership there. No raw image URL SHALL be sent to a generic proxy. No per-image log, telemetry or analytics event SHALL include or record the refusal.

#### Scenario: Config is loading or unavailable
- **WHEN** no client configuration has been accepted yet, the first load fails, or the accepted response lacks a valid content origin list
- **THEN** no external Markdown or attachment image is fetched
- **AND** successful config arrival re-evaluates visible attachments without changing stored messages

#### Scenario: Background refresh
- **WHEN** a background refresh fails after a successful load
- **THEN** the app retains the last accepted policy following `openspec/specs/app-config-context/spec.md`
- **AND** a later accepted response removing an origin disables new requests, retries and actions for that origin, including from an open Canvas
- **AND** identical settings keep the memoized resolver stable

#### Scenario: First-party and local sources
- **WHEN** an attachment carries a supported DIAL file, project context file or artifact ID
- **THEN** the permitted first-party download source is used with the existing root-relative thumbnail paths, including encoded nested project artifacts
- **AND** valid inline image bytes and locally created File previews still render without external requests
- **AND** a local file with bytes retains precedence while a zero-byte file-manager placeholder still uses its valid DIAL download

#### Scenario: Same-origin forwarding routes
- **WHEN** a normalized candidate points at a deployment route, MCP resource passthrough or other path outside the Markdown first-party list
- **THEN** no request reaches that route even if the chat origin is listed

#### Scenario: Allowed response fails to decode
- **WHEN** a permitted server returns an error or bytes that cannot be displayed as an image
- **THEN** the app shows its existing settled error state without retrying a raw or alternate URL

#### Scenario: Origin matching
- **WHEN** an image matches a configured content origin or a strict subdomain of a configured wildcard with matching scheme and port
- **THEN** it can render
- **AND** the wildcard alone grants neither the apex nor a similarly named domain

#### Scenario: Invalid and alternate input
- **WHEN** a remote DTO supplies a malformed URL, unsupported scheme, untrusted data or blob string, unsupported DIAL folder, or a protocol-relative address resolving to an unlisted host
- **THEN** the app blocks the image with no fallback to raw, reference or inline fields

### Requirement: Refusal follows the image across chat surfaces

The app SHALL apply this decision in user and assistant messages, the editor, nested stages, Sources, citation previews, grouped visualizer payloads and Canvas. It SHALL preserve the original DTO and prevent blocked actions including direct and bulk download. Libraries SHALL receive decisions, resolved values and labels through host callbacks and props. Canvas SHALL recheck candidate image URLs before use even when a caller supplies stale display data.

#### Scenario: Live and restored conversations
- **WHEN** a refused image appears during streaming, on completion, in history, or in shared or published conversations
- **THEN** the denied origin receives zero requests even with browser CSP disabled in the frontend test fixture
- **AND** expanding a stage, opening Sources or showing a citation never creates an image request for it

#### Scenario: Alternate actions
- **WHEN** a blocked attachment is passed to the preview, Canvas or download handlers directly or as part of a group
- **THEN** no image, fetch, navigation or download is initiated for it and permitted siblings remain usable

#### Scenario: Image references and links
- **WHEN** a source or annotation is routed to an image preview without going through the message mapper
- **THEN** the app evaluates the URL before choosing a preview, download or fallback
- **AND** a denied preview never degrades into a browser navigation or download
- **AND** independent, explicitly activated citation hyperlinks retain their existing behavior

#### Scenario: Alternate presentation and candidate selection
- **WHEN** an image is presented as a link, has a reference-only image type inferred from metadata or path, or carries different raw, resolved and reference URLs
- **THEN** the app checks each actual image candidate before handing it to a renderer, frame or action regardless of the visible tile type
- **AND** an explicit rejection is terminal even when another field names a permitted origin
- **AND** unrelated links and non-image attachments keep their existing behavior

#### Scenario: A file and its source have different types
- **WHEN** a permitted DIAL image cites an HTML article, PDF or untyped article URL
- **THEN** stage and Sources actions still open and download the image
- **AND** a separate image reference that loses permission stops the action, including a queued download, even if its URL has no extension

#### Scenario: Incomplete DIAL file ID
- **WHEN** an image attachment has an empty bucket or path such as `files//chart.png` or `files/demo/`
- **THEN** the app refuses the preview before building a download or metadata URL and never falls back to the raw address or inline bytes

#### Scenario: Dispatch after revocation
- **WHEN** an approved image loses permission while Canvas is open or a bulk action is pending
- **THEN** the open preview cannot render again, retry or download the revoked image
- **AND** delayed handlers consult the current policy and skip only refused items

#### Scenario: Blocked card and accessibility
- **WHEN** a read-only blocked card renders at 360px and desktop widths in LTR or RTL
- **THEN** its localized `chat.blockedExternalImage` label is readable by assistive technology with logical alignment, no horizontal overflow and no URL, directional icon, focusable action, skeleton or busy state
- **AND** the English default comes from the library labels contract and dynamic feedback uses an already mounted live region

#### Scenario: Permitted thumbnail is loading
- **WHEN** a permitted image is pending
- **THEN** only the thumbnail uses the existing timed skeleton and `attachments.imageLoadingLabel` announcement following `openspec/specs/loading-skeletons/spec.md`
- **AND** the settled image or error placeholder appears after loading and a fast load never flashes the skeleton
