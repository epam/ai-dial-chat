# toolset-write-api Specification

## Purpose
TBD - created by archiving change add-toolset-editor-flow. Update Purpose after archive.
## Requirements
### Requirement: Create toolset endpoint
The backend SHALL expose `POST /api/v1/toolsets` that creates a toolset by proxying DIAL
Core using the caller's session access token. The request body SHALL be validated via a DTO;
the per-user toolset list cache SHALL be invalidated on success, and DIAL Core error statuses
SHALL be mapped to typed HTTP responses. The DTO SHALL NOT define an `intro` field — a request
body that still includes an `intro` property SHALL be rejected with a 400 (the global
`ValidationPipe`'s `forbidNonWhitelisted` behavior). The `endpoint` field SHALL be required to
be present but MAY be an empty string — an empty string is accepted so the toolset editor can
create a draft toolset right after its General step, before the endpoint is collected on the
Settings step; when non-empty, `endpoint` SHALL still be validated as a well-formed
`http(s)://` URL. DIAL Core validates the URI scheme of the endpoint it stores and accepts
only `http`/`https`, answering anything else with a 400 `invalid URI scheme <x>`; the SSE
transport is an ordinary `http(s)://` endpoint selected through `transport`, so an `sse://`
endpoint SHALL be rejected by the DTO rather than forwarded to DIAL Core. The `authSettings`
field SHALL be required to be present in the request body — an entirely omitted
`authSettings` SHALL fail DTO validation and SHALL NOT reach the DIAL Core call, regardless
of whether its nested `authenticationType` is itself valid.

The `name` field SHALL match `DISPLAY_NAME_PATTERN`
(`apps/chat-api/src/common/validators/display-name.pattern.ts`): 1-256 characters with no
control or surrogate characters. The same pattern applies to every additional-locale `name`.
The optional `description` SHALL be `@MaxLength(2000)`. Both bounds come from
`apps/chat-api/src/common/validators/entity-field-limits.ts` and appear as `maxLength` in the
OpenAPI spec. There is no generated-client method change; `ToolsetBodyDto` only gains the
`maxLength` metadata.

#### Scenario: Successful create with a draft (empty) endpoint
- **WHEN** an authenticated user POSTs a toolset body with `endpoint` set to an empty string
- **THEN** the service proxies the create to DIAL Core and returns the created toolset
  identifier

#### Scenario: Missing endpoint field
- **WHEN** an authenticated user POSTs a toolset body with the `endpoint` field omitted
  entirely
- **THEN** the endpoint responds with a 400 and does not call DIAL Core

#### Scenario: Missing authSettings field
- **WHEN** an authenticated user POSTs a toolset body with the `authSettings` field omitted
  entirely
- **THEN** the endpoint responds with a 400 naming `authSettings` and does not call DIAL Core

#### Scenario: Successful create
- **WHEN** an authenticated user POSTs a valid toolset body
- **THEN** the service proxies the create to DIAL Core, invalidates the user's toolset list
  cache, and returns `201` with `MutatedToolsetDto` (`{ id }`, the
  `toolsets/<bucket>/<encoded name>__<version>` identifier)

#### Scenario: Request body still includes intro
- **WHEN** an authenticated user POSTs a toolset body that includes an `intro` property
- **THEN** the endpoint responds with a 400 validation error (unknown property) and does not
  call DIAL Core

#### Scenario: Invalid create body
- **WHEN** the request body fails DTO validation
- **THEN** the endpoint responds with a 400 and does not call DIAL Core

#### Scenario: Name or description over its limit
- **WHEN** an authenticated user POSTs a toolset body whose `name` is 257 characters or whose
  `description` is 2001 characters (a 256-character name is accepted)
- **THEN** the endpoint responds with a 400 naming that property and does not call DIAL Core

#### Scenario: Endpoint using the sse:// scheme
- **WHEN** an authenticated user POSTs a toolset body with `endpoint` set to
  `sse://mcp-test.example.com/events`, whether or not `transport` is `SSE`
- **THEN** the endpoint responds with a 400 naming `endpoint` and does not call DIAL Core

#### Scenario: SSE transport over an https endpoint
- **WHEN** an authenticated user POSTs a toolset body with `transport` set to `SSE` and
  `endpoint` set to an `https://` URL
- **THEN** the body passes DTO validation and is forwarded to DIAL Core

#### Scenario: DIAL Core create error
- **WHEN** DIAL Core returns an error status during create
- **THEN** the endpoint maps it to the corresponding typed HTTP error (e.g. 502/503)

### Requirement: Additional-locale translations on create and update
The create and update request bodies SHALL accept an optional `locales` array of
`{language, name, description}` entries and an optional `primaryLocale` string. When `locales`
is non-empty, `primaryLocale` SHALL be required by DTO validation; each entry's `language` SHALL
be validated against a locale-code pattern, and any unrecognized property on an entry (such as a
client-side `id`) SHALL be rejected. When `locales` is absent or empty, the service SHALL send
DIAL Core a plain-string `displayName`/`description`, identical to a request that predates this
field. When `locales` is non-empty, the service SHALL compose `displayName`/`description` into a
map keyed by `primaryLocale` (seeded from `name`/`description`) plus one key per `locales` entry.

#### Scenario: Create with additional locales composes a locale map
- **WHEN** an authenticated user POSTs a toolset body with one `locales` entry and a
  `primaryLocale`
- **THEN** the service sends DIAL Core a `displayName`/`description` map keyed by
  `primaryLocale` and by each entry's `language`

#### Scenario: Create without locales sends a plain string
- **WHEN** an authenticated user POSTs a toolset body with `locales` omitted
- **THEN** the service sends DIAL Core a plain-string `displayName`, unchanged from a request
  that predates additional-locale support

#### Scenario: Non-empty locales without primaryLocale is rejected
- **WHEN** an authenticated user POSTs a toolset body with a non-empty `locales` array and no
  `primaryLocale`
- **THEN** the endpoint responds with a 400 and does not call DIAL Core

#### Scenario: A locale entry with a stray client-side id is rejected
- **WHEN** an authenticated user POSTs a `locales` entry that includes an `id` property
- **THEN** the endpoint responds with a 400 and does not call DIAL Core

#### Scenario: Update without locales replaces an existing locale map with a plain string
- **WHEN** an authenticated user PATCHes an existing toolset whose `displayName` is currently a
  locale map, omitting `locales` from the request body
- **THEN** the service sends DIAL Core a plain-string `displayName`, replacing the existing map

### Requirement: Update and delete toolset endpoints
The backend SHALL expose `PATCH /api/v1/toolsets/:toolsetName` and
`DELETE /api/v1/toolsets/:toolsetName` that proxy DIAL Core, validate the toolset name
parameter against an allowlist (`GetToolsetDto` with `@IsPlainDialResourceId`), and invalidate the affected caches on success. Update responds `200` with `MutatedToolsetDto` (`{ id: toolsetName }`); delete responds `204`. When the update body's `authSettings.authenticationType` is `OAUTH`, the service first reads the stored toolset and preserves its hidden auth settings in the saved body.

#### Scenario: Successful update
- **WHEN** an authenticated user PATCHes an existing toolset with a valid body
- **THEN** the service proxies the update to DIAL Core and invalidates the relevant caches

#### Scenario: Successful delete
- **WHEN** an authenticated user DELETEs an existing toolset
- **THEN** the service proxies the delete to DIAL Core and invalidates the relevant caches

#### Scenario: Invalid toolset name
- **WHEN** the toolset name path parameter contains disallowed characters
- **THEN** the endpoint responds with a 400 and does not call DIAL Core

### Requirement: Login and logout endpoints
The backend SHALL expose `POST /api/v1/toolsets/:toolsetName/login` and
`POST /api/v1/toolsets/:toolsetName/logout` that proxy DIAL Core credential submission and
revocation. The login endpoint SHALL accept the credentials level and either an API key or
an OAuth `code` + `redirectUri`, validated via a DTO.

Both endpoints SHALL accept valid bucketless platform deployment IDs, including platform
toolsets and applications configured as toolsets, as well as bucket-qualified toolset
references. The service SHALL derive the upstream `url` from the validated `toolsetName`
route parameter rather than the request body's `url`. Platform IDs SHALL NOT acquire an
invented bucket or resource prefix. Valid percent-encoded names SHALL be decoded once for
Core's credential API; bucket-qualified toolsets SHALL retain their bucket and nested path.
An incomplete `toolsets/` resource reference SHALL still be rejected with `400 Bad Request`
before credentials are sent upstream. This authentication behavior SHALL NOT relax the
validation used by resource CRUD operations.

The endpoints SHALL proxy `POST /v1/ops/toolset/signin` and
`POST /v1/ops/toolset/signout`, respectively, with the caller's session access token and
return `200` with `{ "success": true }` (`ToolsetAuthResultDto`) on success, invalidating the toolset caches. When the logout body omits `authenticationType`, the service SHALL look up the toolset's stored `authSettings.authenticationType` first (a failed lookup surfaces as `404`). A DIAL Core `404` from signout SHALL be treated as an idempotent success (already signed out). Supporting bucketless IDs SHALL preserve
the existing request and response DTOs and generated `loginToolset` / `logoutToolset`
operations.

#### Scenario: API key login
- **WHEN** an authenticated user submits an API key login for a toolset
- **THEN** the service proxies the credential submission to DIAL Core and returns the result

#### Scenario: OAuth code login
- **WHEN** an authenticated user submits an OAuth `code` and `redirectUri` for a toolset
- **THEN** the service proxies the code exchange to DIAL Core and returns the result

#### Scenario: Logout
- **WHEN** an authenticated user requests logout for a toolset
- **THEN** the service proxies the credential revocation to DIAL Core

#### Scenario: Logout when no credential is stored
- **WHEN** DIAL Core answers the signout request with `404`
- **THEN** the endpoint still returns `200` with `{ "success": true }`

#### Scenario: Platform toolset login without a bucket
- **WHEN** an authenticated user submits valid API-key or OAuth credentials to
  `POST /api/v1/toolsets/NS_toolset_1097_test/login`
- **THEN** the service submits them to Core with `url: "NS_toolset_1097_test"`, without
  requiring or adding a bucket

#### Scenario: Platform application configured as a toolset
- **WHEN** an authenticated user logs in or out through these endpoints using the
  bucketless ID `NS_application_1097_test` of an application configured as a toolset
- **THEN** the service uses that ID as the upstream `url` without adding a `toolsets/`
  or `applications/` prefix

#### Scenario: Logout before login uses the platform ID
- **WHEN** a login flow first revokes existing credentials for `NS_toolset_1097_test`,
  or the user explicitly logs out of that toolset
- **THEN** the logout request reaches Core with `url: "NS_toolset_1097_test"` and is not
  rejected solely because the ID has no bucket

#### Scenario: Route identifier takes precedence over body URL
- **WHEN** a valid login or logout request targets `NS_toolset_1097_test` but its body
  contains `url: "different-resource"`
- **THEN** the service sends Core `url: "NS_toolset_1097_test"`

#### Scenario: Percent-encoded platform name
- **WHEN** the validated route parameter is `Platform%20toolset`
- **THEN** the upstream credential request contains `url: "Platform toolset"`

#### Scenario: Bucket-qualified nested paths retain their identity
- **WHEN** the validated route parameter is
  `toolsets/test-bucket/folder/My%20toolset__0.0.1`
- **THEN** the upstream credential request contains
  `url: "toolsets/test-bucket/folder/My toolset__0.0.1"`
- **AND** a literal percent encoded as `%25` is decoded once without double-encoding

#### Scenario: Incomplete resource reference remains invalid
- **WHEN** a login or logout request targets `toolsets/bucket` or `toolsets//name`
- **THEN** the endpoint returns `400 Bad Request` without submitting credentials to Core

### Requirement: Secrets are never returned or logged
The write API SHALL NOT return credential secrets (such as API key or client secret) in
responses and SHALL NOT log credential payloads. Existing secret redaction SHALL be applied
to any toolset returned to the client.

#### Scenario: Secret redaction on response
- **WHEN** a toolset response would include a client secret
- **THEN** the secret is stripped before the response is returned to the client

#### Scenario: No credential logging
- **WHEN** a login request is processed
- **THEN** the API does not write the API key, client secret, or code to logs

### Requirement: Endpoints are versioned and documented
All new write endpoints SHALL be URI-versioned at `/api/v1/toolsets` and SHALL
document every response status via `@ApiResponse`, with
handler names suitable for the generated client (e.g. `createToolset`, `updateToolset`,
`deleteToolset`, `loginToolset`, `logoutToolset`).

#### Scenario: OpenAPI contract regenerated
- **WHEN** the new endpoints are added
- **THEN** `npm run openapi` regenerates the spec, `npm run openapi:check` passes, and the
  generated `@epam/ai-dial-chat-api-client` exposes the new operations

#### Scenario: Authentication required
- **WHEN** a request to a write endpoint has no valid session cookie
- **THEN** the endpoint responds with 401

### Requirement: OAuth resource in toolset auth settings

`POST /api/v1/toolsets` and `PATCH /api/v1/toolsets/:toolsetName` SHALL accept an optional
`authSettings.resource` on `ToolsetAuthSettingsBodyDto`
(`apps/chat-api/src/toolsets/dto/toolset-body.dto.ts`) — the RFC 8707 resource indicator DIAL Core
stores in `auth_settings.resource` and sends on the token exchange and refresh
(epam/ai-dial-core#2218). Without the field, the global `ValidationPipe`'s `forbidNonWhitelisted`
would reject every body the toolset editor sends for a static OAuth toolset with `400`.

- **Validation.** `resource` SHALL be a string that is either `''` or an absolute URI without a
  fragment, at most 2048 characters, checked with the allowlist `OAUTH_RESOURCE_PATTERN`
  (`apps/chat-api/src/common/validators/oauth-resource.pattern.ts`, shared with the external-service
  DTO) before it reaches Core, a log line or an error message. An invalid value is `400` without a
  Core call.
- **Forwarding.** `toDialAuthSettings` (`apps/chat-api/src/toolsets/utils/toolset-mapper.util.ts`)
  SHALL forward it as `auth_settings.resource` only for `authenticationType: OAUTH`, and only when it
  is not `undefined`/`null` — `''` is forwarded as `''`, which DIAL Core reads as "clear the stored
  value"; an omitted field keeps the stored value in Core. For `NONE` and `API_KEY` it is dropped,
  as the other OAuth fields are.
- **No merge.** `resource` SHALL NOT be added to `OAUTH_MERGEABLE_KEYS`. DIAL Core already keeps an
  omitted value on update, and re-sending a stored value for a dynamically registered toolset would
  make Core reject the save (Core accepts `resource` only for static registration).
- **Read.** `mapAuthSettings` SHALL copy `auth_settings.resource` into
  `DialToolsetAuthSettingsDto.resource` (`apps/chat-api/src/openapi/openapi-response.dto.ts`) for
  `GET /api/v1/toolsets` and `GET /api/v1/toolsets/:toolsetName`; it is public, not a secret.
- **Types.** chat-api SHALL depend on `@epam/ai-dial-typescript-sdk` `0.2.0-dev.23` or later, whose
  `ResourceAuthSettings` declares `resource?: string`; `DialAuthSettings` stays the plain SDK type, with
  no local extension.

Example `PATCH /api/v1/toolsets/toolsets%2Fbkt%2Fnotion` body (other fields as today):

```json
{
  "name": "Notion",
  "endpoint": "https://mcp.notion.com/mcp",
  "transport": "HTTP",
  "authSettings": {
    "authenticationType": "OAUTH",
    "clientId": "dial-chat",
    "authorizationEndpoint": "https://mcp.notion.com/authorize",
    "tokenEndpoint": "https://mcp.notion.com/token",
    "redirectUri": "https://chat.example.com/auth/toolset-signin",
    "resource": "https://mcp.notion.com/mcp"
  }
}
```

Core receives `authSettings: { authentication_type: "OAUTH", client_id: "dial-chat", …, resource: "https://mcp.notion.com/mcp" }`;
the response stays `200` `MutatedToolsetDto` (`{ "id": "toolsets/bkt/notion" }`). A later
`GET /api/v1/toolsets/toolsets%2Fbkt%2Fnotion` returns
`authSettings: { "authenticationType": "OAUTH", "dynamicallyRegistered": false, "clientId": "dial-chat", …, "resource": "https://mcp.notion.com/mcp" }`.
Errors are unchanged: `400` validation (including a Core `400` for a `resource` it rejects), `401`,
`403`, `404`, `502`, `503`. Caching is unchanged: the existing toolset caches are invalidated on
every successful create/update as today; no new cache key.

Generated client: no operation id or method changes; the regenerated
`ToolsetAuthSettingsBodyDto` and `DialToolsetAuthSettingsDto` models gain an optional `resource`, and
callers keep the normal (non-`Raw`) `createToolset` / `updateToolset` / `getToolset` methods through
`apps/chat/src/server-api`. The endpoints stay behind the same feature gate as today; no new
`ENABLED_FEATURES` key. No telemetry change.

#### Scenario: Static OAuth toolset saved with a resource

- **WHEN** the example body is PATCHed
- **THEN** Core's save body carries `authSettings.resource: "https://mcp.notion.com/mcp"` and the
  endpoint answers `200`

#### Scenario: Cleared resource is forwarded as blank

- **WHEN** the body carries `authSettings.resource: ""`
- **THEN** Core's save body carries `authSettings.resource: ""`

#### Scenario: Omitted resource is not filled from the stored toolset

- **WHEN** an OAuth update body has no `resource` and the stored toolset has
  `auth_settings.resource`
- **THEN** Core's save body has no `resource` key, while the other `OAUTH_MERGEABLE_KEYS` are still
  carried over

#### Scenario: Resource dropped for non-OAuth types

- **WHEN** the body has `authenticationType: "API_KEY"` and a `resource`
- **THEN** Core's save body has no `resource` key

#### Scenario: Invalid resource rejected

- **WHEN** `authSettings.resource` is `mcp.notion.com/mcp`, `https://mcp.notion.com/mcp#tools`, or
  contains whitespace
- **THEN** the endpoint answers `400` and does not call DIAL Core

#### Scenario: Stored resource returned on read

- **WHEN** Core's toolset carries `auth_settings.resource`
- **THEN** `GET /api/v1/toolsets/:toolsetName` and the toolset listing return it as
  `authSettings.resource`, and omit the property when Core has none

### Requirement: List Personal toolset folders
The system SHALL expose `GET /api/v1/toolsets/folders` with optional query `path` (validated with `@IsDialCorePath()`; empty = root). It returns `200` `ResourceFoldersResponseDto { folders: { name, path }[] }`: the FOLDER nodes directly under `toolsets/{sessionBucket}/{path}/`, listed through the DIAL SDK toolset-metadata call. The list is not cached.

- operationId `listToolsetFolders`, normal generated method.
- Errors: `400`, `401`, `502`.
- The route SHALL be registered before `GET /api/v1/toolsets/:toolsetName` so that `folders` is not read as a toolset name.

Example: `GET /api/v1/toolsets/folders` → `200 {"folders":[{"name":"Search","path":"Search"}]}`

#### Scenario: Listing does not collide with toolset lookup
- **WHEN** an authenticated user calls `GET /api/v1/toolsets/folders`
- **THEN** the folder listing is returned, not a toolset lookup for a toolset named `folders`

### Requirement: Create toolset accepts a target folder and create-only
The create toolset body SHALL accept optional `folderPath: string` (`@IsDialCorePath()`) and `createOnly: boolean` (default `false`). The storage path SHALL become `{folderPath}/{name}__{version}`, with each segment encoded. With `createOnly`, the write uses `If-None-Match: *`. Whether a toolset with the same displayed name and version already exists is decided first, by the duplicate check below, which rejects with `409` before any write. Only once that check passes, on Core's 412 precondition failure the BFF SHALL retry at the next candidate path (`{folderPath}/{name}-2__{version}`, `{name}-3__{version}`, …, up to 20 candidates in total, the same limit applications use), each attempt again with `If-None-Match: *`, keeping the displayed name the caller supplied and returning the `id` of the path actually created. Before each next candidate the duplicate check SHALL run again on fresh lists: when the path is held by a toolset with the same displayed identity (a concurrent create that raced the first check) the BFF SHALL answer the coded `409` instead, so the retry only places a new toolset next to one that holds the path under a different displayed identity (a renamed toolset). Only when every candidate is taken SHALL the BFF answer `409` `Toolset version already exists`. Without either field, behaviour is unchanged.

#### Scenario: New version is created, never overwritten
- **WHEN** a toolset is created with `{ name: "search", version: "1.1.0", createOnly: true }` and an own toolset displayed as `search` version `1.1.0` already exists in the target folder
- **THEN** the response is `409` with `code` `name-taken-toolset` and the existing toolset is unchanged

#### Scenario: Name of a renamed toolset is reused
- **WHEN** a toolset created as `old` was later renamed to `search`, and the caller creates a toolset `old` version `1.0.0` with `createOnly: true`
- **THEN** the renamed toolset is untouched and the new toolset is created at `old-2__1.0.0` with the displayed name `old`

#### Scenario: Every candidate path is taken
- **WHEN** all 20 candidate paths respond 412
- **THEN** the response is `409` `Toolset version already exists` and no cache is invalidated

### Requirement: Move a toolset to a Personal folder
The system SHALL expose `POST /api/v1/toolsets/:toolsetName/move` with body `MoveResourceDto { folderPath }`. It calls the SDK `moveResource` (`overwrite: false`) to `toolsets/{sessionBucket}/{folderPath}/{leaf}` and returns `200` `ResourceIdResponseDto { id }`. On success it invalidates the toolsets list cache key, the same key create and update invalidate. Hidden auth settings and secrets SHALL be neither read nor logged by the move.

- operationId `moveToolset`.
- Errors: `400`, `401`, `403` (source not in the caller's bucket), `404`, `409` (target exists), `502`.

#### Scenario: Move into a subfolder
- **WHEN** the owner moves `toolsets/b1/search__1.0.0` to `Search`
- **THEN** the response id is `toolsets/b1/Search/search__1.0.0`

### Requirement: Toolset writes reject a duplicate name and version

`POST /api/v1/toolsets`, `PATCH /api/v1/toolsets/:toolsetName` and `POST /api/v1/toolsets/:toolsetName/move` SHALL apply the duplicate rule of the `resource-name-uniqueness` capability against the Toolsets tab of the caller's own bucket before writing: toolset resources and applications whose `interfaces` include `mcp`. A create is compared when it is create-only. The folder compared is the target folder (`folderPath` on create and move; the stored folder on update). On update and move the toolset's stored identity (name, version, folder) and ownership SHALL be read from the fresh toolsets list entry whose id matches the toolset being written, and the version SHALL be defaulted exactly as the write defaults it (absent means the platform default) before comparing, so an omitted version is not mistaken for a change. The comparison SHALL run on update only when the displayed name or version changes, and on move for the target folder, excluding the toolset being written; only after the identity is seen to change is the deployments list read. A toolset the caller does not own, or one missing from the list, is not compared.

A duplicate SHALL answer `409` with `code` `name-taken-toolset` or `name-taken-agent`
as `resource-name-uniqueness` defines (a toolset write always answers
`name-taken-toolset`), and no DIAL Core write. The error codes SHALL be a
Swagger-visible enum so the generated client exposes them. The OpenAPI operations
`createToolset`, `updateToolset` and `moveToolset` keep their operation ids and DTOs; their
`409` responses SHALL describe both conflict shapes, and the generated client SHALL be
regenerated (`npm run openapi`). Frontend callers keep using the same generated methods.

Cache: the check reads current data (see `resource-name-uniqueness`); a rejected write
invalidates nothing. A successful write keeps invalidating `toolsets:list:{userSub}` as
today.

#### Scenario: Toolset blocked by an MCP-capable agent

- **WHEN** an own agent with `interfaces` `chat` and `mcp` named `search` version `1.0.0` exists in the bucket root and the caller posts a toolset `{ "name": "search", "version": "1.0.0", "createOnly": true }`
- **THEN** the response is `409` with `code` `name-taken-agent` and no toolset is written

#### Scenario: Toolset blocked by another toolset whose path differs

- **WHEN** an own toolset created as `old` was renamed to `search`, its version is `1.0.0`, and the caller creates a toolset `search` version `1.0.0` in the same folder
- **THEN** the response is `409` with `code` `name-taken-toolset` even though no path collides

#### Scenario: Rename into an existing identity

- **WHEN** the caller updates own toolset `a` version `1.0.0` to name `b` and an own toolset `b` version `1.0.0` exists in the same folder
- **THEN** the response is `409` with `code` `name-taken-toolset`

#### Scenario: Move into a folder with the same identity

- **WHEN** the caller moves own toolset `search` version `1.0.0` into a folder that already holds an own toolset `search` version `1.0.0`
- **THEN** the response is `409` with `code` `name-taken-toolset` and the source is unchanged

#### Scenario: Description-only update

- **WHEN** the caller updates only the description of an own toolset
- **THEN** no duplicate check runs and the response is `200`

#### Scenario: Omitted version on update is not a change

- **WHEN** the caller updates own toolset `search` stored at version `1.0.0` with a body that omits `version`
- **THEN** the omitted version is treated as the default `1.0.0`, equals the stored value, and no duplicate check runs
