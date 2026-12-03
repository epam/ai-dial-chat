## MODIFIED Requirements

### Requirement: Publish endpoint proxies DIAL Core's Publication API

The backend SHALL expose authenticated `POST /api/v1/catalog/{entityType}/{entityId}/publish` through the existing `apps/chat-api/src/publish/` domain. The controller remains thin and delegates to `PublishService`, which calls `DialClientService.client.createPublication` and stores no publish records locally. DIAL Core remains the authorization and persistence authority.

`entityType` SHALL accept `model | toolset | application | prompt | skill`. `entityId` SHALL be the entity's full DIAL Core resource path. A Prompt SHALL use its whole `prompts/{bucket}/{path}` resource URL, exactly like a Skill uses its whole `skills/{bucket}/{path}` resource URL — neither requires bucket qualification by `PublishService`, since `PromptResponseDto.id` (see `prompts-api`) is already the full path. Neither Skill nor Prompt SHALL ever use an individual file URL.

`PublishCatalogEntityDto` SHALL contain:

- required `folderPath: string`, validated with `IsValidFilePath`;
- optional `version?: string`, validated with `@IsOptional()` and `@IsString()`;
- optional `author?: string`, validated with `@IsOptional()`, `@IsString()`, `@MaxLength(200)`, and `@Matches(/^[^\p{Cc}]*$/u)`;
- optional `rules?: PublishRuleDto[]`, validated and gated as specified by the access-rules requirement below.

A request without `rules` SHALL produce a `createPublication` body with no `rules` key, so DIAL Core leaves the target folder's existing publication rules untouched. A request with `rules` is handled by the access-rules requirement below.

Existing callers MAY continue sending `version`. When it is absent or empty, `PublishService` SHALL recover it from a versioned `{name}__{version}` resource id. An unversioned Prompt or Skill SHALL use an empty string in `PublishResultDto.version`, and the Core publication title SHALL contain only the decoded resource name without a synthetic version or trailing space.

`author` SHALL be the display author recorded on the publication. `PublishController.publish` SHALL resolve the effective value with `resolveDisplayAuthor(author, claims)` (`apps/chat-api/src/common/utils/user-display-name.ts`, which returns `author?.trim() || getUserDisplayName(claims)`) and pass that single string as the `author` field of the `PublishRequest` object (`apps/chat-api/src/publish/publish-request.ts`) that `PublishService.publish` receives; the service SHALL send it unchanged as `displayAuthor` on the `createPublication` body (see `publish-service-decomposition`). A request that omits `author`, or sends it blank or whitespace-only, SHALL therefore behave exactly as it did before this change.

`author` SHALL NOT affect authorization or the recorded actor. DIAL Core continues to derive the publication's `author` from the caller's bearer token and to enforce target-folder write access against it; `displayAuthor` is presentation only. `PublishResultDto.publishedBy` SHALL report the publication's display author, reading `publication.displayAuthor` before `publication.author` (`readPublicationDisplayAuthor`), so the response and publish history name the author the publisher chose. Core always records its own `author`, so reading that first would leave a submitted display author unobservable in every response this API returns.

Example versioned toolset request with a custom author:

```http
POST /api/v1/catalog/toolset/toolsets%2Fbucket-123%2Fteam-a%2Fjira__1.2.0/publish
Content-Type: application/json

{
  "folderPath": "Organization/Data Science",
  "version": "1.2.0",
  "author": "DIAL Team"
}
```

The Core call for that request SHALL carry `displayAuthor: "DIAL Team"`.

Example unversioned skill request:

```http
POST /api/v1/catalog/skill/skills%2Fbucket-123%2Fteam-a%2Fdocs-helper/publish
Content-Type: application/json

{
  "folderPath": "Organization/Data Science"
}
```

The Core call SHALL use `targetFolder: public/Organization/Data%20Science/`, `sourceUrl: skills/bucket-123/team-a/docs-helper`, and `targetUrl: skills/public/Organization/Data%20Science/docs-helper`. Folder segments SHALL remain encoded through `encodeDialResourcePath`; publishing to the public root SHALL continue to use `public/`.

A successful request SHALL return 201 with the existing `PublishResultDto` shape. For the request above it includes:

```json
{
  "entityId": "skills/bucket-123/team-a/docs-helper",
  "entityType": "skill",
  "folderPath": "Organization/Data Science",
  "version": "",
  "publishedAt": "2026-07-13T10:00:00.000Z",
  "publishedBy": "user@example.com"
}
```

The endpoint SHALL return 400 for invalid path/body input, 401 for an unauthenticated caller, 403 when Core denies target-folder write access or when `rules` is sent while `features.orgUnitsEnabled` is enabled for the caller, 429 when DIAL Core rejects the request due to its rate limit, 502 for an upstream non-OK response, and 503 when Core is unavailable. Structured Core errors SHALL continue through `mapDialHttpStatus` with the upstream message. A successful publish SHALL invalidate `publish-history:{entityType}:{entityId}`.

OpenAPI operation `publishCatalogEntity` SHALL expose `PublishCatalogEntityDto.version?: string`, `PublishCatalogEntityDto.author?: string` and `PublishCatalogEntityDto.rules?: PublishRuleDto[]` alongside the unchanged `PublishResultDto`; frontend callers SHALL use the normal generated method through `apps/chat/src/server-api/publish.api.ts`. Because `author` and `rules` are optional, the regenerated client SHALL stay source-compatible with request literals that omit them.

#### Scenario: Owned skill is published without version

- **WHEN** an authenticated user with target-folder write access publishes `skills/{bucket}/{path}` without `version`
- **THEN** the BFF calls Core for the whole skill resource, returns 201, and reports `version: ""`

#### Scenario: Owned prompt is published using its own full resource id

- **WHEN** an authenticated user with target-folder write access publishes their own prompt using its `entityId: 'prompts/{bucket}/{path}'`
- **THEN** the BFF calls Core with that resource path as `sourceUrl`, only percent-encoded per segment by `encodeDialResourcePath` — no bucket qualification step runs — returns 201, and reports `version: ""`

#### Scenario: Versioned entity remains backward compatible

- **WHEN** an existing client publishes an application or toolset with `version: "1.2.0"`
- **THEN** the request succeeds unchanged and the response retains `version: "1.2.0"`

#### Scenario: Version is recovered when omitted

- **WHEN** a versioned `{name}__{version}` resource is published without the optional field
- **THEN** the BFF derives the publication title and response version from `entityId`

#### Scenario: Custom author is forwarded to Core as displayAuthor

- **WHEN** an authenticated user publishes with `author: "DIAL Team"`
- **THEN** the `createPublication` body sent to Core carries `displayAuthor: "DIAL Team"` instead of the session-derived display name

#### Scenario: Author is trimmed before it reaches Core

- **WHEN** a request sends `author: "  DIAL Team  "`
- **THEN** the `createPublication` body carries `displayAuthor: "DIAL Team"`

#### Scenario: Omitted author falls back to the session display name

- **WHEN** a request body has no `author` field at all (an older client, or a client not using the new UI)
- **THEN** the controller passes `getUserDisplayName(claims)` to the service and Core receives exactly the `displayAuthor` it received before this change

#### Scenario: Blank author falls back to the session display name

- **WHEN** a request sends `author: "   "`
- **THEN** the trimmed value is empty, the controller falls back to `getUserDisplayName(claims)`, and Core never receives an empty `displayAuthor`

#### Scenario: Custom author is reported back as the publication author

- **WHEN** a user publishes with an `author` different from their own display name and the publication is read back
- **THEN** `PublishResultDto.publishedBy` reports `publication.displayAuthor` (the submitted author), falling back to Core's own `publication.author` only when Core stored no display author
- **AND** authorization and the actor Core records are unchanged — `displayAuthor` is presentation only

#### Scenario: Over-long author is rejected before Core

- **WHEN** `author` exceeds 200 characters
- **THEN** the `ValidationPipe` returns 400 without calling Core

#### Scenario: Author containing control characters is rejected before Core

- **WHEN** `author` contains a control character such as a newline or a NUL byte
- **THEN** the `ValidationPipe` returns 400 without calling Core

#### Scenario: Invalid request is rejected before Core

- **WHEN** `entityType`, `entityId`, `folderPath`, `version`, `author`, or `rules` fails DTO validation, or the body carries a field the DTO does not declare
- **THEN** the request returns 400 without calling Core

#### Scenario: Core request without rules carries no rules key

- **WHEN** a valid publish request without `rules` reaches `PublishService.publish`
- **THEN** the `createPublication` body has no `rules` key, and the folder's existing Core rules are unchanged

#### Scenario: Core rejects publication

- **WHEN** Core denies access or returns a structured upstream failure
- **THEN** the BFF maps it to the documented 403/502/503 response without logging tokens or request bodies

## ADDED Requirements

### Requirement: Publish request accepts optional, validated access rules
`PublishCatalogEntityDto` SHALL gain an optional `rules?: PublishRuleDto[]` field (`@IsOptional`, `@IsArray`, `@ArrayMaxSize(20)`, `@ValidateNested({ each: true })`, `@Type(() => PublishRuleDto)`). `PublishRuleDto` (new, `apps/chat-api/src/publish/dto/publish-rule.dto.ts`) SHALL validate:
- `source: string` — `@IsString`, `@IsNotEmpty`, `@MaxLength(200)`.
- `function: PublishRuleFunction` — `@IsEnum(PublishRuleFunction)`, where `PublishRuleFunction` has exactly the members `Equal = 'EQUAL'`, `Contain = 'CONTAIN'`, `Regex = 'REGEX'`.
- `targets: string[]` — `@IsArray`, `@ArrayMinSize(1)`, `@ArrayMaxSize(20)`, `@IsString({ each: true })`, `@IsNotEmpty({ each: true })`, `@MaxLength(200, { each: true })`.

`source` values SHALL NOT be validated against `publish.publicationFilterSources` (or any other allowlist) at the DTO layer — DIAL Core's own `Rule.source` field is untyped `string`, and Core treats an unrecognized source as "never matches" rather than a validation error; enforcing an allowlist here would require the DTO layer to read live, operator-configurable config-registry state, which is a layering violation for a pure request-shape validator. The frontend still only ever offers the configured sources in its selector, so an out-of-allowlist `source` reaching this endpoint can only come from a deliberately hand-crafted request, which Core already neutralizes harmlessly.

`function: REGEX` rules are not required to have `targets.length === 1` at the DTO layer (the same `@ArrayMaxSize(20)` applies uniformly); the UI enforces "exactly one pattern for REGEX" before submission, and a non-UI client sending more than one target under `REGEX` is harmless (Core would only ever evaluate meaningfully against the rule as DIAL Core's own semantics define, and is not a security concern this backend needs to additionally police).

The controller SHALL forward `dto.rules` as the optional `rules` field of the `PublishRequest` object (`apps/chat-api/src/publish/publish-request.ts`). `PublishService.publish` SHALL add `rules` to the `createPublication` body only when it is defined, passing it through unchanged; when `rules` is absent the body SHALL contain no `rules` key (never `rules: []`), so DIAL Core keeps the target folder's stored rules.

**Feature gate.** Rules and org units are mutually exclusive. While `features.orgUnitsEnabled` is enabled for the caller, `PublishController.publish` SHALL refuse a body whose `rules` is defined (an empty array included) with 403 `ForbiddenException`, before calling DIAL Core. The flag SHALL be evaluated through `FeatureFlagsService.isEnabled(FeatureKey.OrgUnitsEnabled, context)` with the same per-user context `FeatureGuard` builds (`appId`, `userId`, roles), so the BFF and the client's `useFeatureFlag('orgUnitsEnabled')` agree. A body without `rules` is unaffected by the flag.

#### Scenario: Valid EQUAL rule is accepted
- **WHEN** a publish request includes `rules: [{ source: 'title', function: 'EQUAL', targets: ['Internal Tools'] }]`
- **THEN** the request passes validation and Core receives that exact rule object

#### Scenario: Valid multi-target CONTAIN rule is accepted
- **WHEN** a publish request includes `rules: [{ source: 'roles', function: 'CONTAIN', targets: ['engineering', 'support'] }]`
- **THEN** the request passes validation and Core receives that exact rule object

#### Scenario: Valid REGEX rule with one target is accepted
- **WHEN** a publish request includes `rules: [{ source: 'dial_roles', function: 'REGEX', targets: ['^eng-.*$'] }]`
- **THEN** the request passes validation and Core receives that exact rule object

#### Scenario: Missing rules field sends no rules key
- **WHEN** a publish request omits `rules` entirely
- **THEN** validation passes, `dto.rules` resolves to `undefined`, and the `createPublication` body has no `rules` key

#### Scenario: Empty rules array is accepted while org units are disabled
- **WHEN** `features.orgUnitsEnabled` is disabled for the caller and a publish request includes `rules: []`
- **THEN** validation passes and Core receives `rules: []`, the publisher's explicit choice to clear the folder's rules

#### Scenario: Rules are refused while org units are enabled
- **WHEN** `features.orgUnitsEnabled` is enabled for the caller and a publish request includes `rules` (any array, empty included)
- **THEN** the endpoint answers 403 and DIAL Core is not called

#### Scenario: A request without rules is unaffected by the flag
- **WHEN** `features.orgUnitsEnabled` is enabled for the caller and a publish request has no `rules`
- **THEN** the request is handled exactly as before this change, and the Core body has no `rules` key

#### Scenario: Invalid function enum value is rejected with 400
- **WHEN** a publish request includes a rule with `function: 'MATCHES'` (not a member of `PublishRuleFunction`)
- **THEN** the `ValidationPipe` rejects the request with 400 before it reaches the service or Core

#### Scenario: Empty source string is rejected with 400
- **WHEN** a publish request includes a rule with `source: ''`
- **THEN** the `ValidationPipe` rejects the request with 400

#### Scenario: Empty targets array is rejected with 400
- **WHEN** a publish request includes a rule with `targets: []`
- **THEN** the `ValidationPipe` rejects the request with 400 (`@ArrayMinSize(1)`)

#### Scenario: A target that is an empty string is rejected with 400
- **WHEN** a publish request includes a rule with `targets: ['engineering', '']`
- **THEN** the `ValidationPipe` rejects the request with 400 (`@IsNotEmpty({ each: true })`)

#### Scenario: More than 20 rules is rejected with 400
- **WHEN** a publish request includes 21 rule objects
- **THEN** the `ValidationPipe` rejects the request with 400 (`@ArrayMaxSize(20)` on `PublishCatalogEntityDto.rules`)

#### Scenario: More than 20 targets in one rule is rejected with 400
- **WHEN** a publish request includes a rule with 21 entries in `targets`
- **THEN** the `ValidationPipe` rejects the request with 400 (`@ArrayMaxSize(20)` on `PublishRuleDto.targets`)

#### Scenario: A source or target string longer than 200 characters is rejected with 400
- **WHEN** a publish request includes a rule with a `source` or a `targets` entry longer than 200 characters
- **THEN** the `ValidationPipe` rejects the request with 400 (`@MaxLength(200)`)

#### Scenario: Malformed nested rule object is rejected with 400
- **WHEN** a publish request includes `rules: [{ source: 123, function: 'CONTAIN', targets: 'engineering' }]` (wrong types, not arrays/strings as required)
- **THEN** the `ValidationPipe` rejects the request with 400, since `@ValidateNested` + `@Type(() => PublishRuleDto)` validates the nested object's own decorators

#### Scenario: An unrecognized source is accepted, not rejected
- **WHEN** a publish request includes a rule with `source: 'not_a_configured_source'` that is not present in `publish.publicationFilterSources`
- **THEN** the request still passes DTO validation and is forwarded to Core unchanged — the backend does not enforce source-allowlist membership
