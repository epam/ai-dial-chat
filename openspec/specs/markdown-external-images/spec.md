# markdown-external-images Specification

## Purpose

Block cross-origin images in rendered markdown by default so message content cannot trigger third-party requests, with a host-injected origin allowlist configured through `MARKDOWN_IMAGE_ALLOWED_ORIGINS`.

## Requirements

### Requirement: Markdown renders only same-origin images by default

The markdown renderer SHALL decide, in `MarkdownRenderer`
(`libs/chat-shared/src/components/MarkdownRenderer/MarkdownRenderer.tsx`), for every `img` element it renders — from markdown image syntax and
from raw HTML alike — whether its `src` may be fetched. The decision SHALL be made
on the final URL, after the host `urlTransform` and react-markdown's protocol
allowlist have run, by resolving it against `window.location.href`:

- a URL whose resolved origin equals `window.location.origin` SHALL be rendered;
- any other URL, including a protocol-relative (`//host/…`) or backslash-prefixed
  (`/\host/…`) one, SHALL be rendered only when the active image policy allows it
  (see "Host-injected external image allowlist"); with no policy it SHALL NOT be;
- a URL that cannot be parsed SHALL NOT be rendered.

A blocked image SHALL NOT reach the DOM as an element carrying that URL in any
attribute (`src`, `srcset`, `title`, `data-*`), so the browser issues no request
for it. The check SHALL live in the URL transform the renderer always applies, not
only in the default `img` component, so a consumer's `components.img` override
cannot re-enable a blocked URL.

The decision SHALL be identical while a message is streaming and after it has
finished.

**Feature flag:** Not gated; it is a security control. **Memoisation:** the
composed URL transform SHALL stay memoised on `urlTransform` and the policy
callback (`useMemo`), so the renderer does not re-parse on every parent render.

#### Scenario: External markdown image in an assistant message
- **WHEN** an assistant message contains `![chart](https://other.example/x.png?d=secret)`
- **THEN** no `img` element with that URL is rendered and no request is sent to `other.example`
- **AND** the blocked-image placeholder is rendered with the alt text `chart`

#### Scenario: External raw HTML image
- **WHEN** a message contains `<img src="https://other.example/x.png" alt="a">`
- **THEN** no request is sent to `other.example` and the placeholder is rendered

#### Scenario: Protocol-relative image
- **WHEN** a message contains `![](//other.example/x.png)`
- **THEN** it is treated as cross-origin and blocked

#### Scenario: DIAL file image
- **WHEN** an assistant message contains `![](files/bucket-1/images/a.png)` and the host passes `resolveMarkdownUrl` as `urlTransform`
- **THEN** the image renders with `src` `/api/v1/files/download?bucket=bucket-1&path=images%2Fa.png`

#### Scenario: Consumer overrides the img component
- **WHEN** a consumer passes `components={{ img: (props) => <img {...props} /> }}` and the content has an external image
- **THEN** the override receives no external URL and the browser sends no request

### Requirement: Sanitized markdown cannot carry srcset

The renderer's sanitize schema SHALL NOT allow `srcSet` on any element, so
`<picture><source srcset="…">` and `<img srcset="…">` from raw HTML lose the
attribute before rendering. Other URL-bearing attributes that react-markdown's
URL transform does not visit SHALL NOT be added to the schema by this change.

#### Scenario: Picture source in raw HTML
- **WHEN** a message contains `<picture><source srcset="https://other.example/x.png"><img alt="x"></picture>`
- **THEN** the rendered DOM has no `srcset` attribute and no request is sent to `other.example`

### Requirement: Blocked-image placeholder

A blocked image SHALL be replaced by a non-interactive inline placeholder: a
Tabler `IconPhotoOff` (outline, `stroke={DIAL_KIT_ICON_STROKE}`, `aria-hidden`)
followed by the label text and, when the image had non-empty alt text, the alt
text. The placeholder SHALL NOT be a link or button, SHALL NOT be focusable, and
SHALL NOT display or embed the blocked URL. Its label SHALL come from the image
policy's `labels.blockedImage` with the English default `External image blocked`;
the lib SHALL NOT import i18n. Its color SHALL come from a `MarkdownRendererColors`
field `blockedImageText` set through `buildCssVars` with a fallback in the
component's `.module.scss`; its typography SHALL come from a `classNames` field
whose default is a kit `dial-*-text` class.

Only an image the policy blanked is a blocked image. An image whose `src` was
empty, unparsable or not `http(s)` before the policy check SHALL NOT render the
placeholder; it SHALL render as an `img` without `src`, as it did before this
change.

**Accessibility:** the visible text is the accessible name (no `role="img"`, no
separate `aria-label`), so screen readers announce "External image blocked: chart".
Contrast SHALL meet WCAG 2.1 AAA for text against the message background.
**RTL:** logical spacing only (`ms-*`/`gap-*`); the icon is not directional and is
not mirrored.

#### Scenario: Empty or unfetchable image is not reported as blocked
- **WHEN** a message contains `![chart]()`, `<img alt="chart">` or `![chart](data:image/png;base64,AAAA)`
- **THEN** no placeholder is rendered and the image renders as an `img` with alt text `chart` and no `src`

#### Scenario: Placeholder content
- **WHEN** `![Revenue](https://other.example/r.png)` is blocked
- **THEN** the placeholder reads `External image blocked: Revenue` and contains no element with `href`, `src` or `tabindex`

#### Scenario: Placeholder without alt text
- **WHEN** `![](https://other.example/r.png)` is blocked
- **THEN** the placeholder reads `External image blocked`

#### Scenario: Translated label
- **WHEN** `apps/chat` renders a blocked image
- **THEN** the placeholder label is `t(ChatI18nKeys.BlockedExternalImage)` (translation key `chat.blockedExternalImage`, English value `External image blocked`)

### Requirement: Host-injected external image allowlist

`@epam/ai-dial-chat-shared` SHALL export `MarkdownImagePolicyProvider` and
`useMarkdownImagePolicy`, following the lib-owned context pattern of
`libs/chat-shared/src/components/UnsavedChangesProvider/unsaved-changes-context.ts`.
The provider SHALL accept:

```ts
interface MarkdownImagePolicy {
  /** Called only for a parsed cross-origin http(s) image URL. */
  isExternalImageAllowed: (url: URL) => boolean;
  labels?: { blockedImage?: string };
}
```

`MarkdownRenderer` SHALL read the policy from the nearest provider; with no
provider, `isExternalImageAllowed` SHALL behave as `() => false` and the labels as
their English defaults. The callback SHALL NOT be called for same-origin URLs (which
always render) and SHALL NOT be able to allow a protocol other than `http:`/`https:`.
The lib SHALL NOT read environment variables, client config, or contain origin
lists; the allowlist decision is wholly the host's.

The provider value SHALL be memoised by the host (`useMemo`) so markdown
consumers do not re-render when unrelated host state changes.

#### Scenario: No provider
- **WHEN** a host renders `MarkdownRenderer` without `MarkdownImagePolicyProvider`
- **THEN** every cross-origin image is blocked

#### Scenario: Host allows an origin
- **WHEN** the provider's `isExternalImageAllowed` returns `true` for `https://img.example.com`
- **THEN** `![](https://img.example.com/a.png)` renders as an `img` with that `src`
- **AND** `![](https://other.example/a.png)` is still blocked

### Requirement: MARKDOWN_IMAGE_ALLOWED_ORIGINS configuration

`chat-api` SHALL accept `MARKDOWN_IMAGE_ALLOWED_ORIGINS` in
`apps/chat-api/src/config/env/server.env.ts` with the same parsing and validation
as `ALLOWED_CONNECT_ORIGINS`: a comma-separated list, entries trimmed, empty entries
ignored, default empty, each entry an HTTP(S) origin (`scheme://host[:port]`) or a
single leading-wildcard-label origin (`scheme://*.host[:port]`) matching
`IFRAME_ORIGIN_PATTERN` from `apps/chat-api/src/config/env/env-patterns.ts`.
An invalid entry SHALL fail startup validation naming the variable. The variable
SHALL be added to the snapshot in
`apps/chat-api/src/config/tests/environment-composition.spec.ts`.

The config registry (`apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`)
SHALL gain key `markdown.allowedImageOrigins` (`valueType: 'json'`,
`visibility: 'client'`, default `[]`, `envVar: 'MARKDOWN_IMAGE_ALLOWED_ORIGINS'`)
classified `localOnlyKey(LocalOnlyReason.SecurityPolicy)`, so it never appears in
the managed-config schema.

#### Scenario: Unset
- **WHEN** `MARKDOWN_IMAGE_ALLOWED_ORIGINS` is unset or empty
- **THEN** the resolved value is `[]` and every external markdown image is blocked

#### Scenario: Invalid entry
- **WHEN** the value is `https://img.example.com/path` or `*` or `https://a.example;img-src *`
- **THEN** `chat-api` fails to start with a validation error naming `MARKDOWN_IMAGE_ALLOWED_ORIGINS`

#### Scenario: Managed config payload
- **WHEN** a managed-config payload contains `markdown.allowedImageOrigins`
- **THEN** it is rejected as an unknown key

### Requirement: Client config exposes the image allowlist

`GET /api/v1/client-config` SHALL include `config.markdownImageAllowedOrigins: string[]`
mapped from `markdown.allowedImageOrigins` in
`apps/chat-api/src/app-config/client-config.mapper.ts` (non-array values map to
`[]`), documented on `ClientConfigResponseDto` in
`apps/chat-api/src/app-config/dto/client-config-response.dto.ts` with
`@ApiPropertyOptional({ type: [String] })`. No endpoint, operationId or SDK method
is added; the existing `getClientConfig` response DTO gains the optional field and
`libs/chat-api-client` is regenerated. The field is part of the client-config
response and shares its existing caching; no new cache key is introduced.

Example response fragment:

```json
{ "config": { "markdownImageAllowedOrigins": ["https://img.example.com", "https://*.cdn.example.com"] } }
```

`AppConfigContext` (`apps/chat/src/context/AppConfigContext.tsx`) SHALL expose it
as `config.markdownImageAllowedOrigins`, defaulting to `[]` while loading and after
a first-load error.

#### Scenario: Configured origins reach the client
- **WHEN** `MARKDOWN_IMAGE_ALLOWED_ORIGINS=https://img.example.com`
- **THEN** `GET /api/v1/client-config` returns `config.markdownImageAllowedOrigins: ["https://img.example.com"]`

#### Scenario: Config still loading
- **WHEN** the client config has not loaded yet
- **THEN** `useAppConfig().config.markdownImageAllowedOrigins` is `[]` and external images are blocked

### Requirement: apps/chat supplies the policy

`apps/chat` SHALL mount one `MarkdownImagePolicyProvider` inside
`AppConfigProvider` and above every route, so chat, overlay mode, catalog,
projects and scheduled tasks share it. Its `isExternalImageAllowed` SHALL normalise
`config.markdownImageAllowedOrigins` with the same normalisation the PDF preview
loader uses (extracted to a shared util under `apps/chat/src/utils/` and reused by
`apps/chat/src/hooks/attachment/usePdfPreviewLoader.ts`) and match `url.origin`
with `matchesAllowedOrigin` from `apps/chat/src/utils/overlay-origin.ts`. A
leading `*.` pattern SHALL match subdomains only, not the bare host. Its
`labels.blockedImage` SHALL be `t(ChatI18nKeys.BlockedExternalImage)`.

#### Scenario: Wildcard origin
- **WHEN** the allowlist is `["https://*.cdn.example.com"]`
- **THEN** `https://a.cdn.example.com/x.png` renders and `https://cdn.example.com/x.png` is blocked

#### Scenario: Scheme mismatch
- **WHEN** the allowlist is `["https://img.example.com"]` and the image is `http://img.example.com/x.png`
- **THEN** it is blocked

### Requirement: Observability

Blocking SHALL NOT emit analytics, telemetry or console output per image; a
message with many images must not flood logs. No new metric is introduced.

#### Scenario: Many blocked images
- **WHEN** a message contains 50 external images
- **THEN** 50 placeholders render and nothing is written to the console
