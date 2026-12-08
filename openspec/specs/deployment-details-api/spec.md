# deployment-details-api Specification

## Purpose

`GET /api/v1/deployments/{deployment}/details` and the shape of its response DTO.
## Requirements
### Requirement: GET /api/v1/deployments/{deployment}/details endpoint

The system SHALL expose `GET /api/v1/deployments/{deployment}/details` on the existing `DeploymentsController` (`apps/chat-api/src/deployments/deployments.controller.ts`), implemented by `DeploymentsDetailsService` (`apps/chat-api/src/deployments/details/deployments-details.service.ts`) behind the `DeploymentsService` facade, following the same encoded `:deployment` path-param convention already used by `:deployment/configuration` and `:deployment/limits`. The decoded value may contain structural `/` separators for DIAL resource identifiers. The endpoint fetches full per-entity data for one deployment id and returns it as `DeploymentDetailsDto`.

The endpoint:
- MUST require authentication via `SessionGuard`; respond 401 when no valid session is present.
- MUST reject an identifier longer than 2048 characters, an empty segment, a `.` or `..` segment, or an ASCII control character with 400 before calling DIAL Core; spaces and URL-reserved characters remain valid when percent-encoded by the caller.
- MUST percent-encode every validated `/`-separated segment independently before passing the identifier to any DIAL SDK detail method, preserving structural `/` separators.
- SHALL resolve the deployment's type from the `deployment` id prefix, mirroring the `toolsets/`/`applications/` prefix convention already relied on by the frontend (`libs/chat-hooks/src/catalog/map-deployment-to-catalog-item.ts`'s `TOOLSETS_PREFIX`/`APPLICATIONS_PREFIX`), rather than calling `listDeployments` — avoids an expensive full-catalog fetch just to classify one id:
  - `deployment` starting with `toolsets/` → call `getToolset` directly.
  - `deployment` starting with `applications/` → call `getApplication` directly.
  - otherwise (ambiguous — root-level applications and root-level toolsets, e.g. a copied toolset without a `toolsets/` prefix, are indistinguishable from a model id by shape alone) → call `getModel` first, then `getApplication`, then `getToolset` in turn, falling through to the next on a 404.
- SHALL treat a resolved-type call that succeeds with no response body the same as a 404 (throws `NotFoundException` rather than forwarding an empty/malformed detail object), so the id-resolution fallback chain above continues correctly.
- SHALL respond 404 when none of the applicable calls (direct call, or for ambiguous ids, `getModel` → `getApplication` → `getToolset` in sequence) find the deployment.
- SHALL call, based on resolved type: `this.dialClient.client.getModel(encodeDialResourcePath(deployment), …)` for models, `this.dialClient.client.getApplication(…)` for applications (plus `getCustomApplication` for `applications/{bucket}/{path}` ids), or `this.dialClient.client.getToolset(…)` for toolsets — using the `@epam/ai-dial-typescript-sdk` client shared via `DialClientService` (`apps/chat-api/src/dial/dial-client.service.ts`).
- SHALL map the SDK response into `DeploymentDetailsDto` using an explicit allowlist (see `DeploymentDetailsDto shape` requirement below); fields not on the allowlist MUST NOT be forwarded, even if present on the raw SDK response.
- SHALL respond 200 with `DeploymentDetailsDto` on success.
- SHALL respond 502 when DIAL Core returns a non-2xx response for the detail call.
- SHALL respond 503 when DIAL Core is unreachable or times out.
- SHALL cache the mapped `DeploymentDetailsDto` under key `deployments:details:<userSub>:<deployment>` for 60 000 ms, so entries and in-flight request deduplication are isolated by authenticated user and deployment.
- SHALL invalidate the affected `deployments:details:<userSub>:<deployment>` entry after a successful toolset update, delete, login, or logout, and after a successful application update (`ApplicationsService.updateApplication`, using the same `applicationName` string as the cache key), before the next details fetch is treated as fresh.
- SHALL ensure an in-flight `getDeploymentDetails` fetch that was dispatched before an invalidation for the same key never repopulates the cache with its (pre-invalidation) result, and is never joined by a request made after that invalidation began — see the requirements "Deployment details invalidation fences older fetches before any asynchronous step" and "Deployment details invalidation state is reclaimed once no older fetch can write" below.
- SHALL set response header `Cache-Control: private, no-store`; client and intermediary caches MUST NOT reuse the response, while the user-scoped BFF cache remains active.
- SHALL preserve OpenAPI `operationId: getDeploymentDetails`, path parameter `deployment: string`, response `DeploymentDetailsDto`, and normal generated `DeploymentsApi.getDeploymentDetails({ deployment })` usage; no `Raw` generated call is required because frontend callers do not consume the response header.
- SHOULD log, at debug level, the raw DIAL Core toolset response (redacting `auth_settings.client_secret`/`code_verifier`) and the final mapped `DeploymentDetailsDto` sent to the frontend, to aid diagnosing field-mapping gaps.
- MUST NOT log the session access token.
- MUST NOT forward `function.env`, `function.source_folder`, `function.target_folder`, `auth_settings.client_secret`, `auth_settings.code_verifier`, `editor_url`, or raw `reference` fields.

#### Scenario: Model detail returned

- **WHEN** an authenticated user calls `GET /api/v1/deployments/gpt-4/details` and `gpt-4` resolves to type `model`
- **THEN** the endpoint responds 200 with `DeploymentDetailsDto` whose `type` is `'model'` and `modelDetails` is populated from `getModel`

#### Scenario: Application detail returned

- **WHEN** an authenticated user calls `GET /api/v1/deployments/my-app/details` and `my-app` resolves to type `application`
- **THEN** the endpoint responds 200 with `DeploymentDetailsDto` whose `type` is `'application'` and `applicationDetails` is populated from `getApplication`, excluding `function.env`, `function.source_folder`, `function.target_folder`, and `editor_url`

#### Scenario: Toolset detail returned

- **WHEN** an authenticated user calls `GET /api/v1/deployments/my-toolset/details` and `my-toolset` resolves to type `toolset`
- **THEN** the endpoint responds 200 with `DeploymentDetailsDto` whose `type` is `'toolset'` and `toolsetDetails` is populated from `getToolset`, with `authSettings` forwarding every non-secret field DIAL Core returns (never `client_secret`/`code_verifier`)

#### Scenario: Unprefixed toolset id resolved via fallback

- **WHEN** an authenticated user calls `GET /api/v1/deployments/OauthToolset-copy/details` for a root-level toolset with no `toolsets/` prefix
- **THEN** `getModel` and `getApplication` both 404, `getToolset` succeeds, and the endpoint responds 200 with `type: 'toolset'`

#### Scenario: Unknown deployment id

- **WHEN** `GET /api/v1/deployments/{id}/details` is called with an id that does not exist in DIAL Core
- **THEN** the direct call (or, for an ambiguous unprefixed id, the full `getModel` → `getApplication` → `getToolset` fallback chain) returns 404 and the endpoint responds 404

#### Scenario: Unsafe deployment id is rejected at the BFF boundary

- **WHEN** the decoded `deployment` parameter contains `../`, an empty path segment, or an ASCII control character
- **THEN** the endpoint responds 400 without calling `getModel`, `getApplication`, `getToolset`, or `getToolSetTools`

#### Scenario: Success response with no body is treated as not found

- **WHEN** the resolved SDK call (e.g. `getModel`) resolves without an error flag but with an empty/undefined response body
- **THEN** the endpoint treats this the same as a 404 (continuing the fallback chain for ambiguous ids, or responding 404 directly) rather than throwing an unhandled error

#### Scenario: Cache hit avoids upstream detail call

- **WHEN** `deployments:details:<userSub>:<deployment>` is present in cache and not yet expired
- **THEN** the service returns the cached `DeploymentDetailsDto` without calling `getModel`/`getApplication`/`getToolset`

#### Scenario: Concurrent requests for the same uncached user and deployment share one upstream call

- **WHEN** two concurrent requests for the same authenticated user and uncached `deployment` arrive before the first has resolved
- **THEN** only one upstream detail call is made; the second request awaits and receives the same result through the in-memory map keyed by `deployments:details:<userSub>:<deployment>`

#### Scenario: Different users do not share deployment details

- **WHEN** two authenticated users request the same deployment id within the 60-second server cache window
- **THEN** each user resolves through a distinct `deployments:details:<userSub>:<deployment>` cache key and cannot receive the other user's detail snapshot

#### Scenario: Toolset write invalidates cached details

- **WHEN** a toolset update, delete, login, or logout succeeds for a user and toolset
- **THEN** the affected `deployments:details:<userSub>:<deployment>` entry is deleted before a subsequent details request can reuse it

#### Scenario: Toolset create leaves the details cache untouched

- **WHEN** a toolset create succeeds
- **THEN** `invalidateCaches(userSub)` runs without a toolset name, so no `deployments:details` entry is deleted
- **AND** this is safe because a newly created toolset has no cached details entry yet

#### Scenario: Application update invalidates cached details

- **WHEN** `PATCH /api/v1/applications/:applicationName` succeeds for an application whose `deployments:details:<userSub>:<applicationName>` entry is currently cached
- **THEN** that cache entry is deleted before a subsequent `GET .../details` request for the same id can reuse it, so the request re-fetches the just-updated `application_properties` from DIAL Core instead of returning the pre-update snapshot

#### Scenario: A request in flight when a logout invalidates its key does not resurrect stale data

- **WHEN** a `getDeploymentDetails` request for a toolset is still awaiting DIAL Core when a login/logout for that same toolset invalidates its cache key, and a second `getDeploymentDetails` request for the same key arrives after that invalidation
- **THEN** the second request fires its own upstream call rather than joining the first (still-pending) one, and once the first request resolves it does not overwrite the cache with its pre-invalidation result — the cache ends up holding only the second, post-change result

This closes a race observed as an unstable toolset login/logout indicator: a details fetch dispatched right before a logout could otherwise be joined by the post-logout refetch, or could win the cache write after the invalidation had already run, leaving `authSettings.userLevelAuthStatus` stuck on the pre-logout value for up to the 60 s TTL even though `GET /api/v1/toolsets` already reflected the change. Each details fetch is fenced by the identity of its own in-flight record in the service's pending-request map (`pendingDetailsRequests`): invalidation removes the key's record, so a later caller cannot join the older fetch, and a fetch writes its result to cache only while its own record is still the key's current one. No per-key counter survives the fetch.

#### Scenario: Client-side caching is disabled

- **WHEN** an authenticated deployment-details request succeeds
- **THEN** the response contains `Cache-Control: private, no-store`, while the BFF may still serve the body from its user-scoped server cache

#### Scenario: DIAL Core unreachable

- **WHEN** the HTTP transport times out the detail call — no explicit SDK deadline is configured; the undici `headersTimeout`/`bodyTimeout` defaults apply
- **THEN** the endpoint responds 503

#### Scenario: DIAL Core returns error

- **WHEN** DIAL Core returns a non-2xx response to the underlying `getModel`/`getApplication`/`getToolset` call
- **THEN** the endpoint responds 502

#### Scenario: Unauthenticated request rejected

- **WHEN** `GET /api/v1/deployments/{id}/details` is called without a valid session cookie
- **THEN** the endpoint responds 401

#### Scenario: List endpoint response shape is unchanged

- **WHEN** `GET /api/v1/deployments` is called
- **THEN** the response is `{ deployments: DeploymentItemDto[] }` exactly as before this change — `DeploymentItemDto` gains no new fields as part of this change

---

### Requirement: DeploymentDetailsDto shape

`DeploymentDetailsDto` SHALL be a strongly typed Swagger DTO, structurally aligned with `libs/chat-hooks/src/catalog/entity-details.ts`'s `ModelEntityDetails` / `AgentEntityDetails` / `ToolsetEntityDetails` split so the frontend mapping step is a field-by-field transcription. It excludes most fields already returned by the list endpoint's `DeploymentItemDto` (`description`, `iconUrl`, `displayVersion`, `interfaces`, `topics`, `updatedAt`) — those are supplied to the UI via the already-loaded `CatalogItem`, not duplicated here. The exception is `applicationDetails.displayName`, which the code does return.

`ModelCatalogPropertiesDto` (`catalogProperties`) is `{ vendor?, license?, knowledgeCutoffDate?, parameters? }`, read as strings from DIAL Core's `catalog_properties` by `mapCatalogProperties` (`deployments/utils/deployment-mapper.util.ts`) and omitted when none of the four is present. The model branch instead uses `ModelCatalogPropertiesWithRoutesDto`, which extends it with `customRoutes?: ModelCustomRouteDto[]` normalized as the `model-custom-routes` capability defines; the model branch's `catalogProperties` is omitted only when none of the four strings is present and no valid custom route remains. `ModelCustomRouteDto` is `{ name: LocalizedText; method: ModelCustomRouteMethod; path: string; description?: LocalizedText; requestExample?: Record<string, unknown> }`, where `LocalizedText` is a string or a locale-to-string map (`oneOf` in Swagger) and `ModelCustomRouteMethod` is a string enum (`enumName: 'ModelCustomRouteMethod'`) of `GET`, `POST`, `PUT`, `PATCH`, `DELETE` and `WEBSOCKET`. Applications and toolsets keep `ModelCatalogPropertiesDto` and never carry `customRoutes`. `catalog_properties.provider` is not read for any entity type. A model's provider is `modelDetails.provider` (below). Applications and toolsets have no provider field, because DIAL Core added the top-level `provider` to models only.

- `id: string` — the requested deployment id
- `type: 'model' | 'application' | 'toolset'` — resolved discriminator
- `modelDetails?: ModelDetailsDto` — present only when `type === 'model'`:
  - `capabilities?: { completion?: boolean; chatCompletion?: boolean; embeddings?: boolean; fineTune?: boolean; inference?: boolean; scaleTypes?: string[] }` — from `ModelOpenAi.capabilities`
  - `lifecycleStatus?: string`
  - `provider?: string` — from DIAL Core's top-level `provider` (free-form, e.g. `AWS`, `Google`, `Azure`)
  - `deprecationDate?: string` — from `deprecation_date`; documented by Core as `YYYY-MM-DD`, forwarded verbatim without validation
  - `endOfService?: string` — from `end_of_service`; same rules as `deprecationDate`
  - `tokenizerModel?: string`
  - `limits?: { maxTotalTokens?: number; maxPromptTokens?: number; maxCompletionTokens?: number }`
  - `pricing?: Record<string, string | ModelPricingRateDto>` — `unit` names the billing unit; scalar prices and recursive conditional pricing trees from DIAL Core are forwarded verbatim. `ModelPricingRateDto` is `{ rate?: string; test?: object; ifTrue?: string | ModelPricingRateDto; ifFalse?: string | ModelPricingRateDto }`: a branch is either a per-unit price string or a nested tree, and the OpenAPI schema SHALL declare both (`oneOf`), so the generated client types the branches as `ModelPricingRateDtoIfTrue` / `ModelPricingRateDtoIfFalse` (`ModelPricingRateDto | string`)
  - `features?: DeploymentFeaturesDetailsDto` (see below)
  - `catalogProperties?: ModelCatalogPropertiesWithRoutesDto`
  - `owner?: string`
  - `inputAttachmentTypes?: string[]`
  - `defaultMaxTokens?: number` — from `defaults.max_tokens`
  - `createdAt?: number`
- `applicationDetails?: ApplicationDetailsDto` — present only when `type === 'application'`:
  - `displayName?: string` — DIAL Core `display_name`; a locale map resolves to its first string value (`resolveLocalizedValue`)
  - `applicationProperties?: Record<string, unknown>` — a **verbatim passthrough** of DIAL
    Core's stored `application_properties` object for this application (non-secret custom
    properties only — function-level secrets are excluded per the allowlist). It SHALL NOT be
    merged with, or have any key overwritten by, the top-level DIAL Core `features` JSON — a
    stored `application_properties.features` key (for example a Quick App's own
    `features.timestamp` flag) round-trips unchanged. The top-level DIAL Core `features` JSON is
    exposed separately as `customAppFeatures` (below), never mixed into this field.
    For `applications/{bucket}/{path}`, the object from `getCustomApplication` SHALL
    take precedence over `getApplication` deployment metadata, which can omit, redact
    or contain stale properties. An explicitly empty stored object `{}` SHALL remain
    empty. If the full-configuration response is unavailable or its properties are
    not an object, retain the existing `getApplication.application_properties` object
    fallback; otherwise omit the field. Reuse the existing full-configuration request.
  - `customAppFeatures?: Record<string, unknown>` — the raw top-level DIAL Core `features` JSON
    read from `getCustomApplication`, distinct from both `applicationProperties.features` (a
    schema-specific key some applications store, now passed through untouched) and from
    `features` (the allow-listed `DeploymentFeaturesDetailsDto` capability flags below, sourced
    from `getApplication`/list-shaped data). Present only for applications resolvable via
    `applications/{bucket}/{path}` (the same set `endpoint` is already scoped to), and only when
    DIAL Core's custom-application response carries a `features` key; this is the field the
    plain Custom App editor's Features textarea reads and writes through `updateApplication`'s
    `features` DTO field.
  - `functionRuntime?: string` — from `function.runtime`
  - `functionStatus?: string` — from `function.status`
  - `routes?: string[]` — route names (`Object.keys(raw.routes)`), not the route definitions themselves
  - `owner?: string`
  - `features?: DeploymentFeaturesDetailsDto`
  - `inputAttachmentTypes?: string[]`
  - `catalogProperties?: ModelCatalogPropertiesDto`
  - `applicationTypeSchemaId?: string`
  - `endpoint?: string` — the string `endpoint` from `getCustomApplication`, falling back to the `getApplication` payload's `endpoint`
  - `maxInputAttachments?: number` — `max_input_attachments` when it is a number
  - `createdAt?: number`
- `toolsetDetails?: ToolsetDetailsDto` — present only when `type === 'toolset'`:
  - `transport?: string`
  - `allowedTools?: string[]`
  - `allToolNames?: string[]` — from `GET /v1/toolset/{id}/tools` (`getToolSetTools`), a best-effort supplementary call: a failure or non-2xx response is logged and omits this field without failing the whole request
  - `authSettings?: ToolsetAuthSettingsDto` — `{ authenticationType?, dynamicallyRegistered?, globalAuthStatus?, appLevelAuthStatus?, userLevelAuthStatus?, scopesSupported?, authorizationEndpoint?, tokenEndpoint?, apiKeyHeader?, clientId?, redirectUri?, tokenEndpointAuthMethod?, codeChallenge?, codeChallengeMethod? }` — every field DIAL Core's `auth_settings` payload exposes except `client_secret`/`code_verifier`, which are never read or forwarded. Read defensively off the raw untyped payload (`mapToolsetAuthSettings` in `deployments/utils/deployment-mapper.util.ts`), mirroring `mapDeploymentFeatures`, since the SDK's typed `ResourceAuthSettingsData` shape declares fewer fields than DIAL Core actually returns (e.g. it omits `token_endpoint`/`token_endpoint_auth_method` even though DIAL Core sends them).
  - `owner?: string`
  - `features?: DeploymentFeaturesDetailsDto`
  - `catalogProperties?: ModelCatalogPropertiesDto`
  - `createdAt?: number`
- `DeploymentFeaturesDetailsDto` — shared feature-flag shape reused by all three detail types (DIAL Core's runtime `features` payload extends one common schema): `rate`, `mcp`, `tokenize`, `truncatePrompt`, `hasConfigurationSchema` (named to avoid an OpenAPI-generator collision with the generated client's own `Configuration` runtime class — the raw field is `configuration`), `systemPrompt`, `tools`, `seed`, `urlAttachments`, `folderAttachments`, `allowResume`, `accessibleByPerRequestKey`, `contentParts`, `temperature`, `cache`, `autoCaching`, `parallelToolCalls`, `assistantAttachmentsInRequest`, `chatCompletion`, `responsesApi`, `anthropicMessages`, `skillsSupported` (from DIAL Core's `skills_supported`, PR #1976 — whether the deployment accepts custom skills), `maxTokensSupported`, `maxCompletionTokensSupported`, `customTemperatureSupported`, `reasoningEfforts?: string[]` — all read defensively off the raw untyped payload (`mapDeploymentFeatures` in `deployments/utils/deployment-mapper.util.ts`) since the SDK's typed `DeploymentFeatures` shape declares fewer flags than DIAL Core actually returns. `skillsSupported` follows the same defensive boolean rule as its neighbors: absent or non-boolean source values map to `undefined`, never throw.

The three model fields `provider`, `deprecationDate` and `endOfService` SHALL be read from the typed `ModelData` of `@epam/ai-dial-typescript-sdk` (`0.3.0-dev.3` or later), with no cast and no defensive `getString` read. Each SHALL be absent from the JSON body when Core omits it. Regenerating `@epam/ai-dial-chat-api-client` SHALL add the three optional properties to `ModelDetailsDto` and remove `provider` from `ModelCatalogPropertiesDto`. Regenerating it for model custom routes SHALL add `ModelCustomRouteDto`, `ModelCustomRouteMethod` and `ModelCatalogPropertiesWithRoutesDto`, and type `ModelDetailsDto.catalogProperties` with the latter, a structural superset of the former type; `ApplicationDetailsDto` and `ToolsetDetailsDto` are unchanged. `operationId: getDeploymentDetails` and `DeploymentsApi.getDeploymentDetails({ deployment })` do not change. The response still uses the user-scoped details cache (`deployments:details:<userSub>:<deployment>`, 60-second TTL), with unchanged invalidation.

For model/application details, `anthropicMessages` SHALL be derived from declared-interface metadata rather than a legacy features flag. `chatCompletion`/`responsesApi` SHALL come only from Core's explicit boolean `chat_completion`/`responses_api` flags; a missing or malformed flag SHALL stay omitted and SHALL NOT be derived from an `openaiChatCompletions`/`openaiResponses` declaration, because `GenerationApiSelector` routes completions on `responsesApi`. `anthropicMessages` SHALL be added to the features object mapped from Core's `features`; a payload without a features object SHALL keep omitting `features`, as Core's model and application payloads always carry one. Toolset feature semantics SHALL remain unchanged. The additional generated property is optional `anthropicMessages`?: boolean; `getDeploymentDetails` and its normal generated method remain unchanged.

No `any` types are allowed in the success response shape.

#### Scenario: Best-effort all-tools fetch failure does not fail the request

- **WHEN** `GET /v1/toolset/{id}/tools` returns a non-2xx response or throws
- **THEN** the endpoint still responds 200 with the rest of `toolsetDetails` populated, and `allToolNames` is omitted

#### Scenario: Model provider and lifecycle dates are forwarded

- **WHEN** DIAL Core returns a model with `provider: "Azure"`, `deprecation_date: "2026-12-31"` and `end_of_service: "2027-03-31"`
- **THEN** `modelDetails` carries `provider: "Azure"`, `deprecationDate: "2026-12-31"` and `endOfService: "2027-03-31"`

#### Scenario: Absent lifecycle fields are omitted

- **WHEN** DIAL Core returns a model with none of `provider`, `deprecation_date` or `end_of_service`
- **THEN** the response's `modelDetails` has no `provider`, `deprecationDate` or `endOfService` key, and every other field is unchanged

#### Scenario: catalog_properties.provider is never forwarded

- **WHEN** DIAL Core returns a model, an application or a toolset with `catalog_properties: { "provider": "Legacy", "vendor": "OpenAI" }`
- **THEN** the branch's `catalogProperties` is `{ "vendor": "OpenAI" }`, and a model's `provider` comes only from Core's top-level `provider`

#### Scenario: A provider-only catalog_properties omits catalogProperties

- **WHEN** DIAL Core returns a model with no top-level `provider` and `catalog_properties: { "provider": "Legacy" }`
- **THEN** `modelDetails` has neither `provider` nor `catalogProperties`

#### Scenario: Model custom routes are forwarded in catalogProperties

- **WHEN** DIAL Core returns a model with `catalog_properties: { "customRoutes": [{ "name": "Realtime", "method": "WEBSOCKET", "path": "/openai/realtime?deployment=gpt-4o", "key": "sk-secret" }] }` and no other catalog property
- **THEN** `modelDetails.catalogProperties` is `{ "customRoutes": [{ "name": "Realtime", "method": "WEBSOCKET", "path": "/openai/realtime?deployment=gpt-4o" }] }`
- **AND** the response body does not contain `sk-secret`

#### Scenario: Applications and toolsets never carry customRoutes

- **WHEN** DIAL Core returns an application or a toolset with `catalog_properties: { "vendor": "OpenAI", "customRoutes": [{ "name": "R", "method": "GET", "path": "/v1/r" }] }`
- **THEN** its branch's `catalogProperties` is `{ "vendor": "OpenAI" }`

#### Scenario: Model details omit application/toolset fields

- **WHEN** `type` is `'model'`
- **THEN** `applicationDetails` and `toolsetDetails` are both absent from the response

#### Scenario: Sensitive fields never serialize

- **WHEN** the underlying DIAL Core response for an application includes `function.env` or a toolset includes `auth_settings.client_secret`/`code_verifier`-shaped fields
- **THEN** the mapped `DeploymentDetailsDto` does not contain those values anywhere in its JSON representation, including in any debug-level log line

#### Scenario: Non-secret auth fields are forwarded, not just authenticationType

- **WHEN** a toolset's `auth_settings` includes `client_id`, `redirect_uri`, `token_endpoint_auth_method`, `code_challenge`, and `code_challenge_method`
- **THEN** all five values appear in `toolsetDetails.authSettings` under their camelCase names

#### Scenario: skills_supported maps to features.skillsSupported in details

- **WHEN** a deployment's raw `features` payload includes `skills_supported: true`
- **THEN** the detail type's `features.skillsSupported` is `true` in the response

#### Scenario: Absent or non-boolean skills_supported omits the field in details

- **WHEN** a deployment's raw `features` payload has no `skills_supported` field, or a non-boolean value there
- **THEN** the detail type's `features.skillsSupported` is `undefined` and the request still succeeds

#### Scenario: Deployment metadata omits saved application configuration

- **WHEN** deployment metadata contains missing, empty or stale application properties and the full custom-application response contains the saved configuration
- **THEN** details return the full stored object, including orchestrator, file contexts, skills, tool sets and schema-specific features, without merging deployment metadata into it

#### Scenario: The stored application configuration is explicitly empty

- **WHEN** the full custom-application response contains `application_properties: {}` while deployment metadata contains nonempty properties
- **THEN** details return `applicationProperties: {}`, without restoring stale deployment properties

#### Scenario: Full application properties are unavailable

- **WHEN** the full custom-application response cannot be obtained or does not contain object-valued properties
- **THEN** details retain the existing deployment properties fallback, or omit the field when neither source contains an object

#### Scenario: A Quick App's own features key is not overwritten by the top-level DIAL Core features
- **WHEN** a Quick App's stored `application_properties` includes `{ features: { timestamp: true }, orchestrator: {...} }` and DIAL Core's custom-application response also carries an unrelated top-level `features` JSON
- **THEN** the response's `applicationDetails.applicationProperties.features` is `{ timestamp: true }`, unchanged from what is stored, and the top-level DIAL Core `features` JSON appears only in `applicationDetails.customAppFeatures`

#### Scenario: The plain Custom App editor reads the relocated features field
- **WHEN** a plain custom application (no Quick Apps schema) has a top-level DIAL Core `features` JSON and an empty or absent `application_properties`
- **THEN** the response's `applicationDetails.customAppFeatures` carries that JSON and
  `applicationDetails.applicationProperties` is `undefined` (or omits `features` entirely) —
  matching what the plain Custom App editor's Features field (`apps/chat/src/pages/ApplicationEditor/definitions/customAppDefinition.tsx`) reads

#### Scenario: An application's own application_properties round-trips through read, edit, and save unchanged
- **WHEN** a Quick App's `applicationDetails.applicationProperties` is read via `GET
  .../details`, sent back unmodified as the `applicationProperties` body of a `PATCH
  .../applications/:applicationName` update, and then read again via `GET .../details`
- **THEN** the second read's `applicationDetails.applicationProperties` is identical to the
  first, including any `features` key it carries

#### Scenario: A conditional price branch may be a plain price string

- **WHEN** DIAL Core returns `pricing.prompt` as `{ test: { field: 'promptTokens', operator: '>', value: '200000' }, ifTrue: '0.000004', ifFalse: '0.000002' }`
- **THEN** `modelDetails.pricing.prompt` carries the same object unchanged, and the OpenAPI schema for `ModelPricingRateDto.ifTrue`/`ifFalse` accepts the string branches

### Requirement: Toolset details expose the stored client secret hint

`ToolsetAuthSettingsDto` (`apps/chat-api/src/deployments/dto/deployment-details.dto.ts`) SHALL gain an optional `clientSecretHint?: string`, mapped by `mapToolsetAuthSettings` (`apps/chat-api/src/deployments/utils/deployment-mapper.util.ts`) from DIAL Core's `auth_settings.client_secret_hint` without modification, so `GET /api/v1/deployments/{deployment}/details` for a toolset carries it in `toolsetDetails.authSettings`. `client_secret` and `code_verifier` SHALL remain unread and unforwarded, and the debug log of the raw Core toolset response SHALL keep redacting them through `redactToolsetAuthSettings`; the hint is not a secret and needs no redaction.

Generated-client impact: operationId `getDeploymentDetails` is unchanged; the generated `ToolsetAuthSettingsDto` gains optional `clientSecretHint`. No frontend surface reading `toolsetDetails.authSettings` (catalog details, `AppEditorIframe`) is required to render it.

Caching is unchanged: the field rides in the existing `deployments:details:<user.sub>:<deployment>` entry (60 s), which `ToolsetsListingService.invalidateCaches` clears after every toolset write.

#### Scenario: Toolset details carry the hint

- **GIVEN** DIAL Core's `getToolset` response for `toolsets/<bucket>/github_valery__1.0.0` has `auth_settings.client_secret_hint: "d4c6"`
- **WHEN** the user calls `GET /api/v1/deployments/toolsets%2F<bucket>%2Fgithub_valery__1.0.0/details`
- **THEN** `toolsetDetails.authSettings.clientSecretHint` is `"d4c6"`
- **AND** `toolsetDetails.authSettings` has no `clientSecret` or `codeVerifier`

### Requirement: Deployment details expose independently declared API capabilities

GET /api/v1/deployments/{deployment}/details SHALL expose Anthropic Messages support as optional `modelDetails.features.anthropicMessages` (and `applicationDetails.features.anthropicMessages` when an application declares it). Support MUST come from Core's canonical `anthropicMessages` declaration, never from the deployment ID, provider, model type or a hypothetical legacy Messages flag.

An object-valued `interface_configs` SHALL be the primary declaration source. A canonical key SHALL count as declared when its descriptor is an object, including an empty object; null, arrays and primitives SHALL NOT activate an interface. Unknown keys SHALL be ignored. Empty or unknown-only object metadata SHALL report no known declared APIs. `interface_configs` SHALL be the only declaration source: when it is absent or not an object, declaration metadata SHALL count as unavailable, and an `interfaces` list SHALL NOT be read as a declaration, because Core's model and application payloads carry declarations only in `interface_configs`.

`anthropicMessages` SHALL be true when declared, false when usable metadata excludes it, and omitted when declaration metadata is unavailable. Explicit boolean `chat_completion` and `responses_api` flags SHALL retain their own values; absent/non-boolean flags SHALL stay omitted even when the corresponding OpenAI interface is declared, so declaration metadata never changes the generation API. Anthropic support SHALL NOT enable either OpenAI capability.

The response SHALL NOT expose `interface_configs`, interface defaults, default headers or upstream addresses as part of this metadata addition. All pre-existing detail fields SHALL remain intact.

The request remains authenticated GET with no body, the existing deployment path validation, and the existing error mapping including 400 validation, 401 session, 403 authorization, 404 missing resource, 429 upstream limits, 502 upstream failure and 503 unavailable/timeout. OpenAPI operationId `getDeploymentDetails`, its deployment string request parameter and `DeploymentDetailsDto` response SHALL remain stable; the generated normal `DeploymentsApi.getDeploymentDetails` call SHALL deserialize the optional capability. No Raw method is required.

Existing state ownership, cache and observability SHALL remain unchanged: `useCatalogItemDetails` consumes the details response; the BFF cache key is deployments:details:<userSub>:<deployment>, TTL 60000 ms, invalidated by existing successful application/toolset mutations and toolset auth changes. No new cache/invalidation event, frontend context, i18n string, telemetry event, or `ENABLED_FEATURES`/`ENABLED_FEATURES_ROLES` gate SHALL be introduced by the metadata contract itself.

Example request:

```http
GET /api/v1/deployments/messages-only/details HTTP/1.1
Cookie: <session cookie>
```

Example Core input:

```json
{"id":"messages-only","object":"model","features":{"chat_completion":false,"responses_api":false},"interface_configs":{"anthropicMessages":{}}}
```

Relevant response fields:

```json
{"id":"messages-only","type":"model","modelDetails":{"features":{"chatCompletion":false,"responsesApi":false,"anthropicMessages":true}}}
```

#### Scenario: Mixed APIs retain independent capabilities

- **WHEN** Core declares `openaiChatCompletions`, `openaiResponses` and `anthropicMessages` and reports both legacy OpenAI flags as true
- **THEN** the model detail features contain `chatCompletion`: true, `responsesApi`: true and `anthropicMessages`: true

#### Scenario: Messages-only deployment

- **WHEN** Core supplies `interface_configs`: { "`anthropicMessages`": {} } and features with `chat_completion`: false and `responses_api`: false
- **THEN** `modelDetails.features` contains `anthropicMessages`: true, `chatCompletion`: false and `responsesApi`: false

#### Scenario: OpenAI declarations do not stand in for missing flags

- **WHEN** Core declares all three APIs in `interface_configs` and sends a features object without the legacy OpenAI flags
- **THEN** the detail features contain `anthropicMessages`: true and omit `chatCompletion` and `responsesApi`, so the completion keeps the Chat Completions API

#### Scenario: An interfaces list is not a declaration

- **WHEN** `interface_configs` is absent and `interfaces` includes the canonical `anthropicMessages` name
- **THEN** the details omit `anthropicMessages`

#### Scenario: Missing metadata preserves legacy OpenAI behavior

- **WHEN** a deployment has no usable declarations and legacy `chat_completion`: true and `responses_api`: false
- **THEN** details preserve `chatCompletion`: true and `responsesApi`: false and omit `anthropicMessages`

#### Scenario: Explicit OpenAI false is not overridden

- **WHEN** metadata declares `openaiChatCompletions` and `anthropicMessages` but legacy `chat_completion` is false
- **THEN** `chatCompletion` remains false and `anthropicMessages` is true

#### Scenario: Malformed and unknown metadata cannot manufacture Messages support

- **WHEN** Core sends an unknown-only declaration map, an `anthropicMessages` descriptor that is null/a primitive/an array, or malformed `interface_configs`
- **THEN** the request succeeds without `anthropicMessages`: true, and explicit legacy OpenAI booleans are unchanged

#### Scenario: Model and provider names are not capabilities

- **WHEN** the model ID begins anthropic. or the provider is Anthropic but neither metadata source advertises `anthropicMessages`
- **THEN** the detail response does not advertise Messages support

#### Scenario: Private interface configuration does not reach the response

- **WHEN** a declared interface contains defaults, `default_headers` and arbitrary nested settings
- **THEN** details expose only its capability, not those settings or raw `interface_configs`

### Requirement: Deployment details invalidation fences older fetches before any asynchronous step

Invalidating `deployments:details:<userSub>:<deployment>` SHALL fence every older fetch for that key before its first asynchronous step, then delete the cached details and `deployments:interfaces:<userSub>:<deployment>`. An older fetch SHALL NOT cache its result, and no caller arriving after invalidation began SHALL join it. If an invalidation runs while a fenced fetch's cache write is in flight, the entry SHALL be deleted again.

#### Scenario: An older fetch settles while the invalidation's cache delete is still pending

- **WHEN** a details fetch is awaiting DIAL Core, an invalidation for the same key starts, and the fetch resolves before the invalidation's cache delete has completed
- **THEN** the fetch returns its result to its own callers but does not write it to `deployments:details:<userSub>:<deployment>`, and the next details request fetches from DIAL Core

#### Scenario: A caller arriving during the invalidation's cache delete does not join the older fetch

- **WHEN** an invalidation has started for a key with a pending fetch and a new details request for the same key arrives before the invalidation's cache delete has completed
- **THEN** the new request starts its own upstream call and returns its own result

#### Scenario: Invalidation overlaps an older fetch's cache write

- **WHEN** a fetch has passed its fence check and its cache write is still in flight when an invalidation for the same key runs
- **THEN** after both settle, `deployments:details:<userSub>:<deployment>` does not hold that fetch's result; at worst the next request is a cache miss

#### Scenario: Old and new fetches settle in either order

- **WHEN** an older fetch is invalidated, a newer fetch for the same key starts, and the two resolve in either order
- **THEN** the cache holds only the newer fetch's result, and each fetch returns its own result to its own callers

#### Scenario: A failed fetch on either side of an invalidation

- **WHEN** the older or the newer fetch rejects (502, 503 or 404 as mapped today)
- **THEN** the rejecting fetch's callers receive the same error as before this change, nothing is cached for it, and the other fetch is unaffected

#### Scenario: A request still reading the cache when invalidation starts counts as post-invalidation

- **WHEN** a details request has started but is still reading the cache, without having called DIAL Core, when an invalidation for the same key runs
- **THEN** its upstream call is sent after the fence, so it reads the post-write state; callers arriving after the invalidation may join it, and its result may be cached

#### Scenario: Companion interfaces entry is still invalidated

- **WHEN** `deployments:details:<userSub>:<deployment>` is invalidated
- **THEN** `deployments:interfaces:<userSub>:<deployment>` is deleted as well, so the next `getDeploymentInterfaces` call re-reads DIAL Core

### Requirement: Deployment details invalidation state is reclaimed once no older fetch can write

`DeploymentsDetailsService` SHALL keep per-key invalidation and coalescing state only in its pending-request map, at most one record per `deployments:details:<userSub>:<deployment>` key with a current fetch. A record SHALL be removed when that fetch settles or the key is invalidated. A key with no current fetch SHALL retain no state, however often it was invalidated. No hard count SHALL evict a current record.

#### Scenario: Many distinct keys invalidated while idle retain nothing

- **WHEN** invalidations run for many distinct user × deployment keys with no details fetch in flight
- **THEN** the service holds no per-key state for any of them afterwards

#### Scenario: Repeated invalidation during one live request

- **WHEN** the same key is invalidated several times while one older fetch is still awaiting DIAL Core, and that fetch then settles
- **THEN** the fetch does not cache its result, and once it settles no state remains for the key

#### Scenario: State is reclaimed after success and after rejection

- **WHEN** a current fetch for a key resolves or rejects
- **THEN** its record is removed from the pending-request map in both cases, and only if it is still the key's current record

#### Scenario: Coalesced callers share one record

- **WHEN** several callers request the same uncached key in the same epoch while its fetch is pending
- **THEN** they all join one upstream call and one record, and that record is removed once the call settles

#### Scenario: An older fetch's cleanup does not remove a newer record

- **WHEN** an older, invalidated fetch settles after a newer fetch has registered its own record for the same key
- **THEN** the newer record stays in place, and callers arriving afterwards still join the newer fetch

### Requirement: Retention for details fetches that never settle

A details fetch whose upstream call never settles SHALL keep at most its own record, and only until the key is invalidated. After that it SHALL hold no map entry: only its own promise chain retains it. The service SHALL NOT claim an absolute bound, because detail calls carry no explicit deadline and rely on the HTTP transport's default timeouts.

#### Scenario: A hung current fetch keeps one record until invalidation

- **WHEN** a details fetch's upstream call neither resolves nor rejects
- **THEN** exactly one record remains for its key, callers in the same epoch join it, and an invalidation of that key removes the record so the next caller starts a new fetch

#### Scenario: A hung invalidated fetch holds no map entry

- **WHEN** a fetch that has already been invalidated never settles
- **THEN** the pending-request map holds no entry for it, and when it eventually settles the fence rejects its cache write
