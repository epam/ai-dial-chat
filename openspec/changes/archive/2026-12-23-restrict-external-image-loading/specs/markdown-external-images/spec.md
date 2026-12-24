## REMOVED Requirements

### Requirement: MARKDOWN_IMAGE_ALLOWED_ORIGINS configuration

**Reason**: One list now governs Markdown, attachment previews and HTML preview images.
**Migration**: Replace the old environment variable with `CONTENT_IMAGE_ALLOWED_ORIGINS`. The old name grants no permissions. The v1 JSON response property is renamed to `contentImageAllowedOrigins`; the former name never shipped in a release.

## ADDED Requirements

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

## MODIFIED Requirements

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
