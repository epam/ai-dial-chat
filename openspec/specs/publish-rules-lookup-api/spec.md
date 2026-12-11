# publish-rules-lookup-api Specification

## Purpose

The BFF endpoint that returns the publication access rules of one exact folder by proxying DIAL Core's getPublicationRules, so the publish panel can pre-fill the rules editor.

## Requirements

### Requirement: Rules-lookup endpoint proxies DIAL Core's getPublicationRules, scoped to the exact requested folder

The backend SHALL expose `GET /api/v1/publish/rules?folderPath=<path>` in `apps/chat-api/src/publish/` (new `publish-rules.controller.ts`, `publish-rules.service.ts`, `dto/publish-rules-result.dto.ts`, sibling to the existing `publish.controller.ts`/`publish.service.ts`), following `apps/chat-api/AGENTS.md` (thin controller, `@ApiTags`/`@ApiOperation`/`@ApiResponse` per status code, Logger + ConfigService, validated DTOs).

`PublishRulesService.getRules` SHALL NOT persist anything — it is a pure pass-through read of DIAL Core's own `getPublicationRules` response, called via `DialClientService` (`this.dialClient.client.getPublicationRules({ headers, body: { url } })`), identical in spirit to how `publish.service.ts` calls `createPublication`.

The service SHALL:
1. Build `url: "public/{folderPath}/"` with `getPublicTargetFolder(folderPath)` from the shared `publish-target.util.ts` already used for `createPublication`, which percent-encodes every path segment (`encodePlainDialResourcePath`), so folder-path encoding stays consistent across the publish and rules-lookup calls.
2. Call `this.dialClient.client.getPublicationRules({ headers: getBearerAuthHeaders(accessToken), body: { url } })`.
3. Decode the response's `rules` map keys (`stripPublicTargetFolder`: strip the leading `public/` and trailing slash, decode each segment) and return **only** the entry whose decoded, normalized key matches the requested `folderPath` exactly — every other key in the response (any ancestor folder's rules) SHALL be discarded server-side, never returned to the client. A folder with no rules of its own SHALL yield `rules: []`, not 404.

Request:
```
GET /api/v1/publish/rules?folderPath=Organization/Data%20Science/Shared%20chats
```

Core call made by the service (via `DialClientService.client.getPublicationRules`):
```json
{ "url": "public/Organization/Data%20Science/Shared%20chats/" }
```

Response (200), folder has its own rules:
```json
{
  "rules": [
    { "source": "role", "function": "CONTAIN", "targets": ["engineering"] }
  ]
}
```

Response (200), folder has no rules of its own:
```json
{ "rules": [] }
```

`folderPath` SHALL be validated with `class-validator` reusing the existing `IsDialCorePath` decorator, exactly as `PublishConversationDto.folderPath`/`PublishCatalogEntityDto.folderPath` are, to block `.`/`..` segments and absolute-path escapes before being forwarded to Core while accepting every folder name DIAL Core accepts.

Generated-client impact: new OpenAPI `operationId: getPublishRules`; request via a query DTO (`GetPublishRulesQueryDto { folderPath: string }`, `dto/get-publish-rules-query.dto.ts`); response DTO `PublishRulesResultDto { rules: PublishRuleDto[] }`, reusing the existing `PublishRuleDto` defined for the publish request bodies (same shape, no duplicate type). The controller is `PublishRulesController.getRules`, which wraps the service's `PublishRuleDto[]` in `{ rules }`. Frontend caller: `apps/chat/src/server-api/publish-rules.api.ts` exports `getPublishRules = createPublishApiClient(publishApi).getPublishRules`; the thin request logic lives in `libs/chat-hooks/src/catalog/create-publish-api.ts`, which calls the normal (non-`Raw`) generated `publishApi.getPublishRules({ folderPath })` and returns `response.rules` as `PublicationRule[]`.

Caching: none. This is a live, interaction-scoped lookup fired once per folder-selection click, not a background-refreshed list; caching would risk surfacing stale rules immediately after another user changes them, at exactly the moment accuracy matters for a publisher deciding whether to add redundant rules.

Feature gate: the controller SHALL be refused with 403 `ForbiddenException` while `features.orgUnitsEnabled` is enabled for the caller, evaluated by the existing `FeatureGuard` (`apps/chat-api/src/app-config/feature-flags/feature.guard.ts`) with the same per-user context (`appId`, `userId`, roles) it uses for `@RequireFeature`. The guard learns the inverse condition from a new `@ForbidFeature(FeatureKey.OrgUnitsEnabled)` decorator in `apps/chat-api/src/app-config/feature-flags/` (a handler or class with `@ForbidFeature` is refused when the key is enabled). The 403 message SHALL name the feature, as `RequireFeature` refusals do. Rules and org units are mutually exclusive: DIAL Core stores no rules inside units, and a deployment with org units manages access through unit rights.

Authorization: caller SHALL be authenticated (existing session guard). No additional write-access enforcement is performed by this endpoint — it is a read of what rules already apply to a folder, not a write; DIAL Core's own response is passed through as-is.

#### Scenario: Folder with existing rules returns them
- **WHEN** an authenticated user requests rules for a folder that has previously configured rules
- **THEN** the endpoint returns 200 with `rules` containing exactly that folder's rule set, in DIAL Core's stored order

#### Scenario: Folder with no rules of its own returns an empty array
- **WHEN** an authenticated user requests rules for a folder that has never had rules configured
- **THEN** the endpoint returns 200 with `rules: []`, not a 404

#### Scenario: Ancestor-folder rules are never returned for a different exact path
- **GIVEN** DIAL Core's `getPublicationRules` response for a given lookup includes entries for both the requested folder and one of its ancestor folders
- **WHEN** the service processes the response
- **THEN** the returned `rules` array reflects only the exact requested `folderPath` entry; the ancestor folder's entry is discarded and never appears in the response

#### Scenario: Invalid folder path is rejected with 400
- **WHEN** `folderPath` fails `IsDialCorePath` validation (e.g. contains a `..` segment)
- **THEN** the request is rejected at the `ValidationPipe` with 400 before reaching the service or Core

#### Scenario: Upstream failure
- **WHEN** the Core `getPublicationRules` call fails unexpectedly (network error, 5xx, timeout)
- **THEN** a thrown SDK call (network error, timeout) is logged with `logger.error` (message and stack only, no request bodies or tokens) and rethrown as `BadGatewayException('Failed to reach DIAL Core')`
- **AND** a non-OK upstream response is mapped through `mapDialHttpStatus` on `result.response.status` (every 5xx → `BadGatewayException`; Core 4xx statuses map to their matching Nest exception); `handleDialSdkError` is not used, so no path currently throws `ServiceUnavailableException`

#### Scenario: Core rejects the request with a structured error
- **WHEN** `getPublicationRules` resolves with a non-OK response or a structured error response (`result.error`)
- **THEN** the service calls `mapDialHttpStatus` with `result.response.status`, `result.error`, and `extractDialErrorMessage(result.error)`, so the thrown exception's `message` is Core's own reason instead of a generic placeholder

#### Scenario: Lookup is refused while org units are enabled
- **WHEN** an authenticated user for whom `features.orgUnitsEnabled` is enabled calls `GET /api/v1/publish/rules?folderPath=Organization`
- **THEN** the endpoint answers 403 and DIAL Core is not called

#### Scenario: Lookup is allowed while org units are disabled
- **WHEN** `features.orgUnitsEnabled` is disabled for the caller
- **THEN** the endpoint behaves as specified above

#### Scenario: Unauthenticated request is rejected
- **WHEN** the endpoint is called without a valid session
- **THEN** the request is rejected with 401 before reaching the service or Core
