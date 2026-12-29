# markdown-external-images Specification

## Purpose

Render a markdown image only when the host policy allows its URL, so message content cannot trigger third-party requests — directly, or through a same-origin BFF route that forwards to a third party. Cross-origin images are allowed through a host-injected origin allowlist configured with `CONTENT_IMAGE_ALLOWED_ORIGINS`.

## Requirements

### Requirement: Markdown renders only images the host policy allows

The markdown renderer SHALL decide, in `MarkdownRenderer`
(`libs/chat-shared/src/components/MarkdownRenderer/MarkdownRenderer.tsx`), for every `img` element it renders — from markdown image syntax and
from raw HTML alike — whether its `src` may be fetched. The decision SHALL be made
on the final URL, after the host `urlTransform` and react-markdown's protocol
allowlist have run, by resolving it against `window.location.href`:

- every resolved `http:`/`https:` URL SHALL be passed to the active image policy
  (see "Host-injected image policy") together with whether its origin equals
  `window.location.origin`, and SHALL be rendered only when the policy allows it.
  A same-origin URL is not trusted on its own: a BFF route can forward its path
  and query to a third party;
- a protocol-relative (`//host/…`) or backslash-prefixed (`/\host/…`) URL SHALL
  be classified by its resolved origin, so it reaches the policy as cross-origin;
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

### Requirement: Host-injected image policy

`@epam/ai-dial-chat-shared` SHALL export `MarkdownImagePolicyProvider` and
`useMarkdownImagePolicy`, following the lib-owned context pattern of
`libs/chat-shared/src/components/UnsavedChangesProvider/unsaved-changes-context.ts`.
The provider SHALL accept:

```ts
interface MarkdownImageUrlContext {
  /** Whether the URL has the page's own origin. */
  isSameOrigin: boolean;
}

interface MarkdownImagePolicy {
  /** Called for every parsed http(s) image URL. */
  isImageAllowed: (url: URL, context: MarkdownImageUrlContext) => boolean;
  labels?: { blockedImage?: string };
}
```

`MarkdownRenderer` SHALL read the policy from the nearest provider; with no
provider, `isImageAllowed` SHALL allow exactly the same-origin URLs and the labels
SHALL be their English defaults. A host whose origin serves routes that forward
requests to third parties SHALL mount a provider that narrows same-origin URLs to
its own image endpoints. The callback SHALL NOT be able to allow a protocol other
than `http:`/`https:`. The lib SHALL NOT read environment variables or client
config, and SHALL NOT contain origin lists or host route paths; both decisions
are wholly the host's.

The provider value SHALL be memoised by the host (`useMemo`) so markdown
consumers do not re-render when unrelated host state changes.

#### Scenario: No provider
- **WHEN** a host renders `MarkdownRenderer` without `MarkdownImagePolicyProvider`
- **THEN** every same-origin image renders and every cross-origin image is blocked

#### Scenario: Policy sees same-origin URLs
- **WHEN** a provider is mounted and a message contains `![](/some/path.png)`
- **THEN** its `isImageAllowed` is called with that URL resolved against the page and `{ isSameOrigin: true }`, and the image is blocked when it returns `false`

#### Scenario: Host allows an origin
- **WHEN** the provider's `isImageAllowed` returns `true` for `https://img.example.com`
- **THEN** `![](https://img.example.com/a.png)` renders as an `img` with that `src`
- **AND** `![](https://other.example/a.png)` is still blocked

### Requirement: Client config exposes the image allowlist

The public `GET /api/v1/client-config?appId=ai-dial-chat` operation SHALL retain its required app ID query, optional session, role evaluation and no request body. It SHALL return HTTP 200 with a `ClientConfigResponseDto` whose nested `ClientConfigDto` includes `contentImageAllowedOrigins: string[]` mapped from `content.allowedImageOrigins` by `apps/chat-api/src/app-config/client-config.mapper.ts`. Unset or invalid lists SHALL resolve to `[]`. The UI-only list SHALL be absent. Missing, invalid or unserved app IDs return HTTP 400. Existing server errors keep their 5xx handling.

In `apps/chat-api/src/app-config/dto/client-config-response.dto.ts` the `contentImageAllowedOrigins` property SHALL be optional in Swagger with `@ApiPropertyOptional({ type: [String] })` and describe `CONTENT_IMAGE_ALLOWED_ORIGINS` and its scope. It replaces the former unreleased `markdownImageAllowedOrigins` field without an alias; `libs/chat-api-client` SHALL be regenerated from Swagger so the SDK field carries the same name. Keep operationId `getClientConfig`, generated request `GetClientConfigRequest` and the normal `appConfigApi.getClientConfig` call through `apps/chat/src/server-api/app-config.api.ts`. Retain `private, no-store` and the existing per-context server cache. No new cache or roles.

Example response fragment

```json
{ "config": { "contentImageAllowedOrigins": ["https://img.example.com", "https://*.cdn.example.com"] } }
```

`AppConfigContext` in `apps/chat/src/context/AppConfigContext.tsx` SHALL map the v1 field to `config.contentImageAllowedOrigins`, defaulting to `[]` before the first successful load and on a missing or malformed field. A failed background refresh retains the last accepted config.

#### Scenario: Configured origins reach the client
- **WHEN** `CONTENT_IMAGE_ALLOWED_ORIGINS=https://img.example.com`
- **THEN** `GET /api/v1/client-config?appId=ai-dial-chat` returns `config.contentImageAllowedOrigins: ["https://img.example.com"]`
- **AND** the app context exposes the same list as `config.contentImageAllowedOrigins`

#### Scenario: Config still loading
- **WHEN** the client config has not loaded yet
- **THEN** `useAppConfig().config.contentImageAllowedOrigins` is `[]` and external images are blocked

#### Scenario: Absent or malformed v1 field
- **WHEN** the frontend receives no `contentImageAllowedOrigins` or a malformed origin list
- **THEN** it uses an empty content list without crashing or falling back to a UI setting
- **AND** a single invalid entry, including a non-string, a URL with a path or a bad port, invalidates the entire field before normalization

### Requirement: apps/chat supplies the policy

`apps/chat` SHALL mount one `MarkdownImagePolicyProvider` inside
`AppConfigProvider` and above every route, so chat, overlay mode, catalog,
projects and scheduled tasks share it (`apps/chat/src/context/MarkdownImagePolicyHost.tsx`).

For a same-origin URL its `isImageAllowed` SHALL allow only the app's own image
endpoints, matched case-sensitively on the normalised pathname by
`isFirstPartyImagePath` in `apps/chat/src/utils/markdown-image-policy.ts`:

- the DIAL file download route `/api/v1/files/download`;
- a project context file or output, `/api/v1/projects/{id}/files/{name}` and
  `/api/v1/projects/{id}/artifacts/{name}`, each a single encoded segment;
- theme assets `/api/v1/themes/assets/{id}` and theme icons `/api/themes/icon`;
- the built frontend's static files: anything under `/assets/` and a file at the
  root (`/favicon.ico`).

Every other same-origin path SHALL be blocked, in particular the BFF passthroughs
`/api/v1/deployment-route/…` (forwards path and query to an application route) and
`/api/v1/toolsets/{name}/mcp-app-resource` (forwards `resourceUri` to an MCP server).

For a cross-origin URL its `isImageAllowed` SHALL normalise
`config.contentImageAllowedOrigins` with the same normalisation the PDF preview
loader uses (extracted to a shared util under `apps/chat/src/utils/` and reused by
`apps/chat/src/hooks/attachment/usePdfPreviewLoader.ts`) and match `url.origin`
with `matchesAllowedOrigin` from `apps/chat/src/utils/overlay-origin.ts`. A
leading `*.` pattern SHALL match subdomains only, not the bare host. Its
`labels.blockedImage` SHALL be `t(ChatI18nKeys.BlockedExternalImage)`.

#### Scenario: Deployment route image
- **WHEN** a message contains `![](/api/v1/deployment-route/my-app/x?d=secret)`
- **THEN** it is blocked and no request reaches the BFF

#### Scenario: MCP app resource image
- **WHEN** a message contains `![](/api/v1/toolsets/t/mcp-app-resource?resourceUri=ui://x/secret)`
- **THEN** it is blocked

#### Scenario: Case variant of an API route
- **WHEN** a message contains `![](/API/v1/files/download?bucket=b&path=a.png)`
- **THEN** it is blocked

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

### Requirement: CONTENT_IMAGE_ALLOWED_ORIGINS configuration

`chat-api` SHALL accept `CONTENT_IMAGE_ALLOWED_ORIGINS` in
`apps/chat-api/src/config/env/server.env.ts` with the same list parsing and origin syntax
as `ALLOWED_CONNECT_ORIGINS`: a comma-separated list, entries trimmed, empty entries
ignored, default empty, each entry an HTTP(S) origin (`scheme://host[:port]`) or a
single leading-wildcard-label origin (`scheme://*.host[:port]`) matching
`IFRAME_ORIGIN_PATTERN` from `apps/chat-api/src/config/env/env-patterns.ts`.
All image, connection and iframe settings SHALL require a browser-parseable origin after removing any wildcard label, including a valid port. Validate syntax before normalizing. An invalid entry SHALL fail startup validation naming the variable. The variable
SHALL be added to the snapshot in
`apps/chat-api/src/config/tests/environment-composition.spec.ts`.

The config registry (`apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`)
SHALL gain key `content.allowedImageOrigins` (`valueType: 'json'`,
`visibility: 'client'`, default `[]`, `envVar: 'CONTENT_IMAGE_ALLOWED_ORIGINS'`)
classified `localOnlyKey(LocalOnlyReason.SecurityPolicy)`, so it never appears in
the managed-config schema.

#### Scenario: Unset
- **WHEN** `CONTENT_IMAGE_ALLOWED_ORIGINS` is unset or empty
- **THEN** the resolved value is `[]` and no extra image origins are granted for Markdown, attachments or HTML previews

#### Scenario: Invalid entry
- **WHEN** the value is `https://img.example.com/path` or `*` or `https://a.example;img-src *`
- **THEN** `chat-api` fails to start with a validation error naming `CONTENT_IMAGE_ALLOWED_ORIGINS`

#### Scenario: Invalid port
- **WHEN** either image list contains `https://img.example.com:65536` alongside a valid origin
- **THEN** startup fails and identifies the affected setting

#### Scenario: Managed config payload
- **WHEN** a managed-config payload contains `content.allowedImageOrigins`
- **THEN** it is rejected as an unknown key

#### Scenario: Retired names never grant permissions
- **WHEN** only the retired variable is set
- **THEN** the effective content list is empty
- **AND** if both names exist only the new one contributes origins
- **AND** neither the old nor the new registry key is managed
