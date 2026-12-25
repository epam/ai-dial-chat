# catalog-publish-api Specification

## Purpose
Lets a user with write access to a target folder publish a catalog entity (toolset, application, prompt, or skill — `model` is accepted as an `entityType` value) to the shared public catalog, and retrieve that entity's publish history, via BFF endpoints that proxy DIAL Core's Publication API. `chat-api` holds no durable publish state of its own — DIAL Core's Publication API is the sole source of truth.

## Requirements

### Requirement: Publish endpoint proxies DIAL Core's Publication API

The backend SHALL expose authenticated `POST /api/v1/catalog/{entityType}/{entityId}/publish` through the existing `apps/chat-api/src/publish/` domain. The controller remains thin and delegates to `PublishService`, which calls `DialClientService.client.createPublication` and stores no publish records locally. DIAL Core remains the authorization and persistence authority.

`entityType` SHALL accept `model | toolset | application | prompt | skill`. `entityId` SHALL be the entity's full DIAL Core resource path. A Prompt SHALL use its whole `prompts/{bucket}/{path}` resource URL, exactly like a Skill uses its whole `skills/{bucket}/{path}` resource URL — neither requires bucket qualification by `PublishService`, since `PromptResponseDto.id` (see `prompts-api`) is already the full path. Neither Skill nor Prompt SHALL ever use an individual file URL.

`PublishCatalogEntityDto` SHALL contain:

- required `folderPath: string`, validated with `IsDialCorePath` (see "A publish folder path is validated like DIAL Core, not like a new name");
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

The endpoint SHALL return 400 for invalid path/body input, 401 for an unauthenticated caller, 403 when Core denies target-folder write access or when `rules` is sent while `features.orgUnitsEnabled` is enabled for the caller, 429 when DIAL Core rejects the request due to its rate limit, 502 for an upstream non-OK response, and 503 when Core is unavailable. Structured Core errors SHALL continue through `mapDialHttpStatus` with the upstream message. A successful publish SHALL invalidate `publish-history:{bucket}:{entityType}:{entityId}`.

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
---

### Requirement: Publish history endpoint derives history from Core publications, not chat-api storage
The backend SHALL expose `GET /api/v1/catalog/{entityType}/{entityId}/publish-history` returning publish entries for the given entity **across every folder it has ever been published to** (folder-scoping happens client-side, in `PublishPanel`), most recent first. It SHALL call DIAL Core's `getPublications` with a `ResourceLink` body scoped to the caller's own-bucket publication list (`{ url: "publications/{bucket}/" }`, built by `getPublicationsListScope` from the session `bucket`, never from `entityId`), then narrow the response to publications whose `resources[].sourceUrl` reference the entity's own resource url, mapped to `PublishHistoryEntryDto[]`. Core exposes no per-resource publication filter, so a bucket-wide scan plus a local narrowing is the only available shape.

That narrowing SHALL NOT read `resources` off the list response. Core's `getPublications` returns publication **metadata only** — `url`, `status`, `targetFolder`, `createdAt`, `author` — with no `resources` array, so filtering the list on `resources[].sourceUrl` matches nothing: a live Core returned 60 publications and history still came back empty, hiding `Unpublish` on an entity that was demonstrably published. Each candidate SHALL therefore be re-read through Core's `getPublication` (`{ url: publication.url }`) and matched on that detailed record. A publication SHALL be a candidate when its status is `APPROVED` or absent (`isDetailCandidate` in `publication.util.ts`), so a publication Core reports as `PENDING` or `REJECTED` is never re-read. A `PENDING` request has not created a published copy yet and a `REJECTED` one never will, so neither describes a folder the entity is published to, and skipping them keeps the number of detail lookups proportional to real publications. A publication with **no** status is still read — an absent field is not evidence that the publication is unfinished, and dropping it would silently shorten history.

A publication that already carries `resources` SHALL be matched without a round trip. The lookups SHALL be issued in bounded-concurrency batches (`PUBLICATION_DETAIL_CONCURRENCY = 8`) rather than all at once, and a failed lookup SHALL drop that one publication rather than fail the request: history is informational, and one unreadable publication must not take down the publish panel for the whole entity.

The `getPublications` response SHALL be accepted both as the bare array the SDK types (`ListPublication = Publication[]`) and as the `{ publications: [...] }` envelope a live Core returns. Calling `.filter` straight on the envelope threw `TypeError: (result.data ?? []).filter is not a function`, which `handleDialFetchError` reported as "DIAL Core is currently unavailable" (503) — this, not a Core outage, is what [GH #7897](https://github.com/epam/ai-dial-chat/issues/7897) actually was, and what led to both frontend publish-history fetches being stubbed out. An unrecognised shape SHALL degrade to an empty list with a warning, never a throw.

Resource-url comparison SHALL tolerate a percent-encoding difference between the url Core echoes and the url the service built, so an encoded `sourceUrl` cannot silently produce an empty history for a working publication. `entityId` SHALL be used as that resource url directly — for a Prompt just as for a Skill, since both are already full resource paths and neither goes through a bucket-qualification helper. Each entry's `folderPath` SHALL have Core's `public/` prefix and trailing slash stripped back off before being returned, so it matches the plain folder-path form the frontend sends when publishing and uses for `selectedFolderPath` comparisons. Each entry's `version` SHALL be recovered from the `{name}__{version}` suffix of the `targetUrl` that publication sent the entity to (`getPublicationSourceTargetUrl`), falling back to `entityId`'s own suffix when the publication carries no target — never from `Publication.name`; an unversioned Prompt or Skill yields an empty version. The target, not `entityId`, is authoritative because editing an application's or toolset's version keeps its original `{name}__{version}` path ([GitHub issue #9428](https://github.com/epam/ai-dial-chat/issues/9428)).

A publication whose matching resource carries `action: 'DELETE'` SHALL never itself appear in the result. Such a publication is a removal request submitted by the unpublish endpoint (see `catalog-unpublish-api`), not a publication of the entity. Including it would list the same folder twice — once for the original `ADD`, once for the `DELETE` — and would read as a second publish to that folder.

Whether the removal also cancels the `ADD` it targets depends on its status, and the two cases differ:

- A removal Core has **not** positively approved leaves the `ADD` alone. Until an administrator approves it the entity genuinely is still published there, so the folder SHALL continue to appear exactly once, sourced from its `ADD`.
- An **approved** removal SHALL cancel every `ADD` for the same target folder and published-copy `targetUrl` that is not newer than it, removing the folder from history. Offering Unpublish for a copy Core has already deleted is exactly the failure this cancellation prevents.

A removal SHALL be paired with the `ADD` it removes by the published copy it targets — the same target folder and the same `targetUrl`, compared tolerating percent-encoding — and SHALL NOT be paired by `sourceUrl`. Catalog Unpublish acts on the published copy under `public/` (see `catalog-unpublish-flow`), so the removal's `sourceUrl` is that public path and never equals the entity's own resource url, which is what the original `ADD` carries as its `sourceUrl`. `targetUrl` is the one field publish and unpublish both derive from the same helper, and Core returns it when the publication is read back. A removal therefore need not reference the entity's own resource url to cancel its `ADD`: it is recognised by the published copy it removes. A removal that targets a different published copy — a different resource name in the same folder, or the same name in another folder — SHALL cancel nothing.

This applies to a removal in the caller's own bucket, which is the only bucket history reads. A removal submitted by another account lands in that account's bucket and is out of scope of this requirement.

The stricter test for a removal than for a detail candidate is deliberate: cancelling an `ADD` on an *assumed* approval is the more expensive mistake, because it both hides Unpublish for a live copy and offers a Publish that Core then rejects for an already-occupied target.

When a publication carries no usable `createdAt`, the comparison SHALL fall back asymmetrically — an undateable approved removal counts as infinitely recent, an undateable `ADD` as infinitely old — so a removal wins any comparison it cannot make on timestamps. That deliberately also cancels a genuine re-publish created after the removal; the trade is that this outcome is recoverable (the panel lists the folder and the resulting error names the conflict) while the alternative leaves an unpublish request that can never succeed. Core stamps every publication, so the fallback fires only on a malformed response, and SHALL be logged as a warning rather than applied silently.

This filter is what makes the endpoint safe to use as the visibility source for the Unpublish action (see `catalog-unpublish-flow`): the folder list it returns is the set of folders a published copy currently exists in.

Response (200):
```json
[
  {
    "entityId": "toolsets/bucket-123/tool-abc123__1.2.0",
    "entityType": "toolset",
    "folderPath": "Organization/Data Science/Published models",
    "version": "1.2.0",
    "publishedAt": "2026-07-13T10:00:00.000Z",
    "publishedBy": "user@example.com"
  }
]
```

Generated-client impact: OpenAPI `operationId: getCatalogPublishHistory`; response DTO `PublishHistoryEntryDto[]`. Frontend caller: `apps/chat/src/server-api/publish.api.ts`, normal generated method.

Caching: this endpoint MAY cache the mapped Core response with key `publish-history:{bucket}:{entityType}:{entityId}`, TTL 60 seconds, invalidated immediately on a successful publish **or unpublish** for the same `entityType`/`entityId` from the same bucket (cache entry deleted synchronously after the endpoint commits). `{bucket}` is the caller's session bucket: the history is built from the caller's own publications, so one caller's cached history SHALL NOT be served to a caller in another bucket. This caches a read of Core's own source of truth — it is a performance optimization, not a persistence layer, and losing the cache (e.g. on restart) SHALL NOT lose any data since Core remains authoritative.

This supersedes the requirement's earlier `{ url: entityId }` call shape, which was recorded here as an unresolved open issue (task 6.8 of the `add-catalog-publish` change): Core's OpenAPI spec defines `getPublications`'s `url` as the list **scope**, not a resource filter, and passing the resource's own url there was rejected with a 400. `PublishService.getPublishHistory` now passes the list scope and filters locally, and `getPublicationsListScope`'s own doc comment records the confirmation against Core's spec. That open issue is closed, and the history scenarios below are no longer to be read as unverified.

The endpoint is load-bearing beyond the publish panel: the Unpublish action's visibility derives from it, so an empty or failed result hides that action entirely (see `catalog-unpublish-flow`). Its frontend caller SHALL therefore actually issue the call rather than resolving to a frozen empty list — see `catalog-publish-flow`, which lifts that workaround.

#### Scenario: History returned for entity with prior publishes
- **WHEN** a caller requests history for an entity that has been published before
- **THEN** the endpoint returns 200 with entries mapped from matching Core publications, ordered by `publishedAt` descending

#### Scenario: History returned for entity with no prior publishes
- **WHEN** a caller requests history for an entity that has never been published
- **THEN** the endpoint returns 200 with an empty array

#### Scenario: History for a prompt uses its own full id with no qualification step
- **WHEN** history is requested for `entityId: 'prompts/{bucket}/{path}'`
- **THEN** the service compares Core's echoed `sourceUrl` against that `entityId` directly, with no bucket-qualification helper involved

#### Scenario: History folderPath strips the public-bucket prefix and trailing slash
- **WHEN** Core returns a publication with `targetFolder: "public/Organization/Data Science/"`
- **THEN** the mapped `PublishHistoryEntryDto.folderPath` is `"Organization/Data Science"` (or `""` when Core's `targetFolder` is the bare string `"public/"`)

#### Scenario: A pending removal does not duplicate or drop the folder
- **GIVEN** the entity has an approved `ADD` publication and a pending `DELETE` publication for the same folder
- **WHEN** history is requested
- **THEN** the folder appears exactly once, sourced from the `ADD` publication

#### Scenario: An approved removal drops the folder
- **GIVEN** the entity has an `ADD` publication and a later **approved** `DELETE` publication for the same folder
- **WHEN** history is requested
- **THEN** the folder does not appear at all

#### Scenario: A re-publish after an approved removal is listed again
- **GIVEN** an approved `DELETE` for a folder, followed by a newer `ADD` for that same folder
- **WHEN** history is requested
- **THEN** the folder appears once, sourced from the newer `ADD`

#### Scenario: A cached history is never served to a caller in another bucket
- **GIVEN** a caller in bucket A has just read the history of an entity, so it is cached under `publish-history:A:{entityType}:{entityId}`
- **WHEN** a caller in bucket B requests the history of the same entity within the TTL
- **THEN** the BFF reads bucket B's own publications from Core and caches them under `publish-history:B:{entityType}:{entityId}`, and bucket A's entries (folders, authors, credentials) are not returned

#### Scenario: An approved removal submitted from the public copy cancels the ADD
- **GIVEN** an `APPROVED` `ADD` with `sourceUrl: prompts/{bucket}/{name}` and `targetUrl: prompts/public/{folder}/{name}`, and a newer `APPROVED` `DELETE` with `sourceUrl` and `targetUrl` both `prompts/public/{folder}/{name}` in the same target folder
- **WHEN** history is requested for `prompts/{bucket}/{name}`
- **THEN** the folder does not appear at all

#### Scenario: A pending removal submitted from the public copy leaves the folder listed
- **GIVEN** the same `ADD` and a `PENDING` `DELETE` whose `sourceUrl` and `targetUrl` are the public path
- **WHEN** history is requested for `prompts/{bucket}/{name}`
- **THEN** the folder appears exactly once, sourced from the `ADD`

#### Scenario: A re-publish after a removal submitted from the public copy is listed again
- **GIVEN** an approved `DELETE` of the public copy, followed by a newer `ADD` for the same folder and `targetUrl`
- **WHEN** history is requested
- **THEN** the folder appears once, sourced from the newer `ADD`

#### Scenario: A removal of a different published copy cancels nothing
- **GIVEN** an approved `ADD` for the entity in folder `A`, and an approved `DELETE` whose `targetUrl` is another resource name in folder `A`, or the same resource name in folder `B`
- **WHEN** history is requested
- **THEN** the folder `A` entry for the entity still appears

#### Scenario: Removal pairing tolerates percent-encoding
- **GIVEN** an `ADD` whose `targetUrl` is percent-encoded and an approved `DELETE` whose `targetUrl` is the same path in plain text, or the reverse
- **WHEN** history is requested
- **THEN** the removal cancels the `ADD`

#### Scenario: An undateable approved removal cancels its folder and is logged
- **GIVEN** an approved `DELETE` whose `createdAt` is missing or unusable
- **WHEN** history is requested
- **THEN** every `ADD` for that folder is cancelled, including one created later, and a warning naming the publication is logged

#### Scenario: An entity whose only publication is a pending removal
- **GIVEN** the entity's only matching publication carries `action: 'DELETE'`
- **WHEN** history is requested
- **THEN** the endpoint returns an empty array

#### Scenario: The list response carries no resources
- **GIVEN** Core's `getPublications` returns publications with `url`, `status` and `targetFolder` but no `resources` array
- **WHEN** history is requested
- **THEN** each `APPROVED` publication is re-read through `getPublication` and the entity's own publications are returned, rather than an empty array

#### Scenario: Pending and rejected publications are never re-read
- **GIVEN** the bucket's publication list contains `PENDING` and `REJECTED` publications
- **WHEN** history is requested
- **THEN** no `getPublication` call is made for them and they contribute no entries

#### Scenario: A publication with no status is still re-read
- **GIVEN** a listed publication carries no `status` field at all
- **WHEN** history is requested
- **THEN** it is treated as a candidate and re-read, rather than skipped

#### Scenario: One unreadable publication does not fail the request
- **GIVEN** one candidate's `getPublication` call fails while another succeeds and matches
- **WHEN** history is requested
- **THEN** the endpoint returns 200 with the matching entry and omits the unreadable publication

#### Scenario: Core returns the publication list as an envelope
- **GIVEN** Core answers `getPublications` with `{ "publications": [...] }` rather than a bare array
- **WHEN** history is requested
- **THEN** the endpoint reads the publications out of the envelope and returns 200, never a 503

#### Scenario: Cache invalidation on new publish
- **WHEN** a publish request for `{entityType}/{entityId}` succeeds
- **THEN** the next history request for the same `{entityType}/{entityId}` bypasses the stale cache entry and re-reads Core, reflecting the new entry

#### Scenario: Cache invalidation on unpublish
- **WHEN** an unpublish request for `{entityType}/{entityId}` succeeds
- **THEN** the next history request for the same pair bypasses the stale cache entry and re-reads Core

#### Scenario: Unknown entity
- **WHEN** `entityId` does not correspond to an existing catalog entity of `entityType`
- **THEN** the service performs no existence check of its own: no listed publication references it, so the endpoint returns 200 with an empty array

#### Scenario: Upstream failure
- **WHEN** the Core `getPublications` call throws unexpectedly
- **THEN** `withCachedDialRequest` passes the error to `handleDialFetchError`, which throws `BadGatewayException` or `ServiceUnavailableException`

#### Scenario: Core rejects the history request with a structured error
- **WHEN** `getPublications` resolves with a structured error response (`result.error`)
- **THEN** the service calls `mapDialHttpStatus` with `result.error` and `extractDialErrorMessage(result.error)`, so the thrown exception's `message` is Core's own reason instead of a generic placeholder

---

### Requirement: Skill publication uses the whole-skill resource URL; no version recovery is required

Skill publication SHALL always target the whole skill (`skills/{bucket}/{path}`), and SHALL NOT invent or require a skill version. The resource does not follow the application/toolset `{name}__{version}` convention, so an omitted publish-request version and every skill publish-history entry SHALL use an empty string.

An older caller MAY still supply a version; the immediate `PublishResultDto` SHALL echo that value for backward compatibility, while publish history remains empty-versioned because DIAL Core metadata has no durable skill version field.

The app adapter SHALL omit `version` when `CatalogItem.version` is empty and expose the existing Publish control only for an owned personal skill. Shared-with-me and public skills SHALL not expose Publish even when metadata reports write permission. The surface remains gated by `OverlayFeature.Skills`. No new labels, layout, directional icon, focus behavior, telemetry, or hand-authored library API are introduced; the existing Publish button and panel retain their keyboard, mobile, and RTL behavior.

#### Scenario: Personal skill exposes Publish

- **WHEN** an owned personal skill is opened in the catalog details panel
- **THEN** Publish is available and submission omits the empty version field

#### Scenario: Shared and public skills cannot start publication

- **WHEN** a skill is shared-with-me or public
- **THEN** the catalog does not render its Publish action even if metadata reports write permission or ownership

#### Scenario: Skill publish still records the caller-supplied version for the publish call itself

- **WHEN** a skill publish request supplies `version: "2.1.0"`
- **THEN** the immediate `PublishResultDto` response for that call echoes `version: "2.1.0"`, because the value comes from the request body rather than from `entityId` parsing

#### Scenario: Skill history remains unversioned

- **WHEN** publish history is requested for a skill id without a `__{version}` suffix
- **THEN** every `PublishHistoryEntryDto.version` is an empty string

### Requirement: A new version is published under its own target name

DIAL Core stores applications and toolsets as `{name}__{version}`, but updating an existing one's version (`updateToolset`, `updateApplication`) rewrites only the version inside the resource; its path keeps the version it was created with. `PublishService.publish` SHALL therefore build the `targetUrl` resource name with `getVersionedTargetResourceName` (`apps/chat-api/src/publish/publish-target.util.ts`): for an `applications/` or `toolsets/` source whose name has a `__` suffix, the suffix is replaced by the request's `version` when that version matches the DTO version charset (`TARGET_VERSION_PATTERN`: 1–64 letters, digits, `_`, `.`, `+`, `-`, not only dots; percent-encoded); every other case keeps the source's own resource name. A `version` outside that charset never reaches the path.

#### Scenario: Publishing an edited toolset's new version to a folder holding the old one
- **GIVEN** a toolset stored at `toolsets/{bucket}/my-tool__1.0.0` whose version was edited to `1.0.1`, and `my-tool__1.0.0` already published to `Team`
- **WHEN** it is published to `Team` with `version: '1.0.1'`
- **THEN** the `ADD` resource's `targetUrl` is `toolsets/public/Team/my-tool__1.0.1`, so DIAL Core no longer rejects it with "Target resource already exists"

### Requirement: Publish request accepts an optional publishCredentials flag

`PublishCatalogEntityDto` SHALL gain an optional `publishCredentials?: boolean` field, validated with `@IsOptional()` and `@IsBoolean()` and documented with `@ApiPropertyOptional`. It SHALL mean "publish this entity together with the publisher's own credentials for it", which DIAL Core honours by copying the credential onto the published copy so members of the organization use the entity without authorising individually.

`PublishController.publish` SHALL pass the field through to `PublishService.publish` unchanged; the controller SHALL NOT derive, infer, or override it. Whether the caller holds a credential at all is the frontend's decision (see `catalog-publish-flow`) — being signed in is exactly the state in which both `true` and `false` are legitimate, so the value carries the publisher's intent and nothing else.

`PublishService.publish` SHALL include `publishCredentials: true` on the single `ADD` resource of the `createPublication` body **only** when the flag is `true`, and SHALL omit the property entirely otherwise:

```ts
resources: [
  {
    action: 'ADD',
    sourceUrl,
    targetUrl,
    ...(publishCredentials ? { publishCredentials: true } : {}),
  },
];
```

This keeps the Core request byte-identical to the pre-change request for every caller that does not send the field, so no existing publication path can change behaviour.

The flag SHALL NOT affect authorization or the recorded actor. DIAL Core continues to derive the publication's `author` from the caller's bearer token, to enforce target-folder write access against it, and to hold the publication `PENDING` until an administrator approves it. This endpoint SHALL apply no role gate of its own: any caller who may publish the entity may set the flag.

No credential value SHALL ever appear in the request, the response, or any log line — only the boolean crosses the wire.

The unpublish endpoint SHALL NOT accept the field: a `DELETE` resource grants nobody anything.

OpenAPI operation `publishCatalogEntity` SHALL expose `PublishCatalogEntityDto.publishCredentials?: boolean`. Because the field is optional, the regenerated `libs/chat-api-client` SHALL stay source-compatible with request literals that omit it.

#### Scenario: Publish with shared credentials sets the flag on the Core resource

- **WHEN** an authenticated user with target-folder write access publishes a toolset with `publishCredentials: true`
- **THEN** the `createPublication` body's single `ADD` resource carries `publishCredentials: true`, and the endpoint returns 201

#### Scenario: Publish without the field sends the pre-change request

- **WHEN** a request body omits `publishCredentials` entirely
- **THEN** the `ADD` resource sent to Core has no `publishCredentials` property at all, exactly as before this change

#### Scenario: Explicit false is omitted rather than sent

- **WHEN** a request sends `publishCredentials: false`
- **THEN** the `ADD` resource sent to Core has no `publishCredentials` property

#### Scenario: Non-boolean value is rejected before Core

- **WHEN** a request sends `publishCredentials: "yes"`
- **THEN** the `ValidationPipe` returns 400 without calling Core

#### Scenario: The flag applies no additional authorization

- **WHEN** a non-administrator with target-folder write access publishes with `publishCredentials: true`
- **THEN** the request is accepted and forwarded to Core on exactly the same terms as a publish without the flag — Core's own write-access check and pending-approval lifecycle are the only gates

#### Scenario: Unpublish rejects the field

- **WHEN** an unpublish request body includes `publishCredentials`
- **THEN** the global `ValidationPipe`'s `forbidNonWhitelisted` returns 400, and the `DELETE` resource sent to Core is unchanged

### Requirement: Publish history reports whether each publication carried shared credentials

`PublishHistoryEntryDto` SHALL gain a required `publishCredentials: boolean` field, reporting whether that publication requested the publisher's credentials be shared. It SHALL be read from the `publishCredentials` property of the same resource the history narrowing already matches by `sourceUrl`, and SHALL default to `false` when Core omits the property — the field is always present in the response, never optional, so a frontend never has to distinguish "false" from "unknown".

`publication.util.ts` SHALL expose a helper alongside `getPublicationSourceAction` that reads the flag off that matched resource, and `PublicationResourceLike` SHALL gain the optional `publishCredentials?: boolean` property. The narrowing, the `DELETE`-cancellation rules, the bounded-concurrency detail lookups, and the caching behaviour of the history endpoint SHALL be otherwise unchanged.

The field reports what the publication **requested**, not what DIAL Core ultimately applied. Core is the authority on whether a credential was actually copied; this endpoint holds no publish state of its own and SHALL NOT assert more than the publication record says.

Response (200):

```json
[
  {
    "entityId": "toolsets/bucket-123/tool-abc123__1.2.0",
    "entityType": "toolset",
    "folderPath": "Organization/Data Science/Published models",
    "version": "1.2.0",
    "publishedAt": "2026-07-13T10:00:00.000Z",
    "publishedBy": "user@example.com",
    "publishCredentials": true
  }
]
```

#### Scenario: History reports a publication made with shared credentials

- **WHEN** the entity's matched publication resource carries `publishCredentials: true`
- **THEN** that history entry reports `publishCredentials: true`

#### Scenario: History reports a publication made without shared credentials

- **WHEN** the entity's matched publication resource carries `publishCredentials: false`
- **THEN** that history entry reports `publishCredentials: false`

#### Scenario: A publication predating the field reports false

- **WHEN** Core returns a matched resource with no `publishCredentials` property at all
- **THEN** that history entry reports `publishCredentials: false` rather than omitting the field

#### Scenario: The new field does not change history narrowing

- **WHEN** publish history is read for an entity with a mix of `ADD` and approved `DELETE` publications
- **THEN** the set of entries returned, their order, and their folder paths are exactly what they were before this change — only the extra field is added to each entry

### Requirement: Project publication uses the whole-project resource URL

`CatalogEntityType` in `apps/chat-api/src/publish/dto/catalog-entity-params.dto.ts` SHALL gain `Project = 'project'`, so every `/api/v1/catalog/{entityType}/{entityId}/…` publish route accepts `entityType: project`.

- **Resource URL.** A project SHALL be published as its whole `projects/{bucket}/{path}` resource URL, never as an individual file URL, exactly as a Skill is.
- **Target.** The target is derived from the id's prefix by the existing `getResourceTypePrefix` / `getPublishedTargetUrl` (`apps/chat-api/src/publish/publish-target.util.ts`). Projects are not in `VERSIONED_RESOURCE_PREFIXES`.
- **Version.** An omitted version and every project publish-history entry use an empty string.
- **Core support.** DIAL Core's publication service accepts the `PROJECT` resource type.

Validation, status codes, the history cache key `publish-history:{bucket}:{entityType}:{entityId}` (60 s TTL, invalidated on publish and unpublish) and authorization are unchanged.

**Generated-client impact:** `PublishCatalogEntityEntityTypeEnum.Project = 'project'` after `npm run openapi`. `CatalogPublishEntityType` in `libs/chat-hooks/src/catalog/publish.ts` gains `'project'`.

Example request:

```http
POST /api/v1/catalog/project/projects%2Fa1b2c3%2Fq4-launch/publish HTTP/1.1
Content-Type: application/json

{ "folderPath": "Marketing" }
```

Example `201` response:

```json
{
  "entityId": "projects/a1b2c3/q4-launch",
  "entityType": "project",
  "folderPath": "Marketing",
  "version": "",
  "publishedAt": "2026-10-28T12:00:00.000Z",
  "publishedBy": "jane.doe"
}
```

#### Scenario: Owned project is published without version

- **WHEN** an owner publishes `projects/a1b2c3/q4-launch` to `Marketing`
- **THEN** the BFF calls Core for the whole project resource with target `projects/public/Marketing/q4-launch`, returns 201, and reports `version: ""`

#### Scenario: Unknown entity type is still rejected

- **WHEN** `entityType` is `folder`
- **THEN** the response is 400

### Requirement: Publishing an application may submit its dependencies in the same Core request

The publish endpoint of an application (`POST /api/v1/catalog/applications/:entityId/publish`, `operationId` unchanged) SHALL submit the application's first-level private dependencies as additional `ADD` resources in the same DIAL Core `createPublication` request, as defined by the `application-publish-dependencies` capability. The endpoint's request DTO and success response (`PublishResultDto`) are unchanged.

Two responses are added for an application of the caller's own bucket:

- `409` when the same application is already being published. The body carries the domain code `publish-in-progress` (`PublishConflictCode.PublishInProgress`), beside `target-exists` on the same `PublishConflictDto`, so a client can tell the two apart and show its own translated text.
- `503` when DIAL Core's dependency listing for the application fails, so the dependencies to publish cannot be known (see `application-publish-dependencies`). No publication is created.

Both SHALL be described in the endpoint's `@ApiResponse` metadata: the `503` description names the listing beside the existing cause (the session user bucket could not be resolved). `libs/chat-api-client/openapi.json` SHALL be regenerated with `npm run openapi` and checked with `npm run openapi:check`.

Any other failure or refusal while the dependencies and the copy are prepared does not fail the publish: the application is published without its dependencies (see the fallback requirement of `application-publish-dependencies`). A refusal of `createPublication` itself is returned as the mapped Core error the endpoint already returns. Frontend callers keep using the normal generated method through `apps/chat/src/server-api/publish.api.ts`.

Example (shape), request:
```
POST /api/v1/catalog/applications/applications%2Fbucket-123%2FHelper__1.0.0/publish
{ "folderPath": "Organization/Agents", "version": "1.0.0" }
```
Core request sent (shape):
```json
{
  "name": "Helper 1.0.0",
  "targetFolder": "public/Organization/Agents/",
  "resources": [
    { "action": "ADD", "sourceUrl": "<temporary copy of the application>", "targetUrl": "applications/public/Organization/Agents/Helper__1.0.0" },
    { "action": "ADD", "sourceUrl": "skills/bucket-123/Docs%20helper", "targetUrl": "skills/public/Organization/Agents/.Helper__1.0.0.deps/bucket-123/Docs%20helper" }
  ]
}
```

#### Scenario: Dependencies travel in the same request
- **WHEN** an application with one private skill is published
- **THEN** the single Core request lists the application and the skill, and the response is the usual `PublishResultDto`

#### Scenario: Unreadable dependencies do not fail the publish
- **GIVEN** DIAL Core's dependency listing succeeds, and preparing the temporary copy then fails (for example Core refuses the copy)
- **WHEN** the application is published
- **THEN** the application is published without its dependencies, with the Core request and response it would have had without them

#### Scenario: The dependency listing fails
- **WHEN** DIAL Core's dependency listing for the application fails
- **THEN** the response is `503` and no publication is created

#### Scenario: Unchanged for an application without dependencies
- **WHEN** an application with no private references is published
- **THEN** the Core request and the response are identical to the request and response before this change

### Requirement: A publish whose target already exists answers 409 with code target-exists

A published copy is addressed by `{type}/public/{folder}/{name}` (applications and toolsets: `{name}__{version}`) and the path carries no author, so two authors' resources can address the same target. DIAL Core never overwrites a published resource. When `POST /api/v1/catalog/{entityType}/{entityId}/publish` is rejected because the derived target already holds a resource, the endpoint SHALL answer `409` with the body `{ statusCode: 409, message, error: "Conflict", code: "target-exists" }` instead of forwarding Core's raw message in a `400`.

The endpoint SHALL treat Core's rejection as a taken target when Core answers `400` or `409` and either the caller's own read of the derived target's metadata finds a resource, or Core's message says the target already exists. The metadata read SHALL use the caller's own bearer token. The message signal exists so that a copy the caller cannot read (hidden by access rules, or pending approval) is still reported as `target-exists`. Any other rejection SHALL keep its existing mapping.

The `409` applies to every entity type the endpoint accepts (`toolset`, `application`, `prompt`, `skill`, `project`). `code` SHALL be a new enum value, distinct from `name-taken-agent` and `name-taken-toolset`, which describe a duplicate inside the caller's own bucket. The endpoint's documented `409` response SHALL declare this body in the OpenAPI document, and `libs/chat-api-client` SHALL be regenerated from it.

#### Scenario: Second author publishes the same name to the same folder
- **GIVEN** a published copy already exists at the derived target
- **WHEN** another user publishes a different resource that derives the same target
- **THEN** the endpoint answers `409` with `code: "target-exists"`, not `400`

#### Scenario: Copy hidden from the caller
- **GIVEN** the target holds a copy the caller's metadata read cannot see
- **WHEN** Core rejects the publication with a message saying the target already exists
- **THEN** the endpoint still answers `409` with `code: "target-exists"`

#### Scenario: Unrelated Core rejection keeps its mapping
- **WHEN** Core answers `400` for any reason other than an existing target (for example an invalid folder)
- **THEN** the endpoint answers `400` with Core's message, as before

#### Scenario: Prompt, skill and project targets
- **WHEN** a prompt, skill or project publication is rejected because its target exists
- **THEN** the endpoint answers `409` with `code: "target-exists"`

### Requirement: A path to an existing resource is validated like DIAL Core, not like a new name

A path or id that names a resource DIAL Core already holds SHALL be validated by what Core itself accepts, never by the application's rule for new names. Four validators carry this: `IsDialCorePath` (`apps/chat-api/src/common/validators/dial-core-path.validator.ts`) for a folder or file path, `IsDialResourceId` (`apps/chat-api/src/common/validators/dial-resource-id.validator.ts`) for a full resource id embedded in a URL as Core emits it, such as `CreateConversationDto.deploymentId`, the `modelId` of `POST /api/v1/rate`, and the `snapshotId` of an application version commit, `IsPlainDialResourceId` for a resource id or name the framework has already decoded (a route or query parameter such as `entityId`, `applicationName`, `toolsetName`, `deployment`, the `appId` of every external-services route (`GET /api/v1/external-services/{appId}` and `{appId}/{serviceId}`, `signin`, `signout`, `PUT` and `DELETE`, which all inherit it from `ListExternalServicesDto`) a skill `path`, the login and logout `url` of a toolset) and for a skill url, which the application builds from the decoded names Core returns (`skills/b/C# Expert`) and every consumer encodes (each `skillUrls` entry of a scheduled task, the favorite `id` and `custom_content.skills[].url`), where `?`, `#` and a literal `%` are ordinary name characters (an agent called `C# Expert`), and the existing name rules for what the application writes. All four share the character, dot-segment and percent-decoding rules in `apps/chat-api/src/common/validators/dial-core-rules.ts`. Every publish-domain `folderPath` SHALL use `IsDialCorePath`, never `IsValidFilePath`. This covers `POST .../publish`, `GET .../publish-target`, `GET /api/v1/publish/rules`, the unpublish bodies, the org-unit copy body and the conversation publish and unpublish bodies. `entityId` is a resource id rather than a folder and uses `IsPlainDialResourceId`. The `folderPath` of the agent, toolset and skill endpoints, the folder listing `path` and the move target use `IsDialCorePath` too, and a test (`apps/chat-api/src/common/tests/existing-reference-fields.spec.ts`) lists every such field with the values it must accept and refuse. The read-only file endpoints (`GET /api/v1/files/download`, `list`, `public`, `shared`, `metadata` and the `path` of each `download-archive` item) also use `IsDialCorePath`, because a published agent's files and folders sit under a folder such as `AI & Data` that was created in Core. Deleting items (`delete`), discarding shared items (`discard-shared`) and revoking access (`revoke-access`) name items that already exist, so their `path` also uses `IsDialCorePath`. The file endpoints that write a new name (upload, create-folder, rename, move, copy, upload-archive) keep `IsValidFilePath`.

The two validators answer different questions. `IsValidFilePath` guards the file-transfer API and carries the application's rule for names it writes (`: ; , = &` and friends are refused; the client applies the same list when a user types a new name). A publish `folderPath` is a reference to a folder that already exists in DIAL Core, often an organization or org-unit folder created outside the chat UI, so it is held to what Core itself enforces. `IsDialCorePath` SHALL accept a string that:

- does not start with `/`;
- has no `.` or `..` segment, raw or percent-encoded, after splitting on `/` once more per decoded segment (`Organization/%2e%2e/x` and `Organization%2F..%2Fx` are refused; a dot inside a name such as `v1..2` is not);
- has no control character (U+0000 to U+001F), `{`, `}`, `"` or `\`.

Every other character, notably `& : ; , =` and a literal `%`, is accepted. This is the set DIAL Core refuses in a path segment (`/ { } "`, control characters, dot segments; `ResourceDescriptorFactory` in `ai-dial-core`) plus the backslash, kept as a defence in depth. The `folderPath` is plain text: `encodePlainDialResourcePath` percent-encodes each segment before it reaches Core, so an accepted `&` never reaches a URL or query string unencoded, and a literal `%` (`100%`, `a%5cb`, `%252e%252e`) is a plain character of the name that reaches Core as `%25...`, never decoded into a separator or a dot segment. The old `IsValidFilePath` refused a `%` that is not valid percent-encoding and the encoded `%2e`, `%2f` and `%5c`; the publish validator does not, because the value is never decoded again on its way to Core. The validator does not check for an empty or doubled segment (`Organization//x`): that is left to Core, and only the org-unit copy body adds `RESOURCE_FOLDER_PATH_PATTERN` to refuse it. The validator changes only what the publish domain accepts; the rule for creating a new folder or file name is untouched.

#### Scenario: A folder name with an ampersand is accepted
- **WHEN** `folderPath` is `Organization/Demo Folder/Operations/AI & Data`
- **THEN** every publish-domain DTO accepts it, and Core decides whether the caller may write there

#### Scenario: Characters Core accepts are accepted
- **WHEN** `folderPath` contains `:`, `;`, `,` or `=` inside a segment
- **THEN** validation passes

#### Scenario: A literal percent sign is a plain character
- **WHEN** `folderPath` is `Organization/100%` or `Organization/a%5cb`
- **THEN** validation passes, and the segment is sent to Core percent-encoded again (`100%25`, `a%255cb`)

#### Scenario: A doubled slash is not checked here
- **WHEN** `folderPath` is `Organization//x` on any publish-domain DTO except the org-unit copy body
- **THEN** `IsDialCorePath` passes it and Core decides; the org-unit copy body answers 400 through `RESOURCE_FOLDER_PATH_PATTERN`

#### Scenario: Traversal and absolute paths are refused
- **WHEN** `folderPath` starts with `/`, or has a `.` or `..` segment raw or percent-encoded
- **THEN** the `ValidationPipe` answers 400 before the service or Core is called

#### Scenario: Characters Core refuses are refused
- **WHEN** `folderPath` contains a control character, `{`, `}`, `"` or `\`
- **THEN** the `ValidationPipe` answers 400

#### Scenario: The file API still refuses an ampersand when it writes
- **WHEN** an upload, create-folder, rename, move or copy request carries `&` in a path it writes to
- **THEN** `IsValidFilePath` still refuses it with 400

#### Scenario: An agent published into an ampersand folder can be used
- **GIVEN** an application published into `Organization/team/AI & Data`
- **WHEN** the caller reads its files, loads its external services, or starts a conversation with its id
- **THEN** none of those requests is refused with 400 for the `&`, and Core decides

### Requirement: A target-check endpoint reports whether a publish target is taken

The backend SHALL expose authenticated `GET /api/v1/catalog/{entityType}/{entityId}/publish-target` with the query parameters `folderPath` (required, validated like the publish `folderPath`) and `version` (optional, validated like the publish `version`). It SHALL answer `200` with `{ taken: boolean }`: `true` when the caller's own read of the target's metadata finds a resource, `false` when Core reports it absent.

The target SHALL be derived by the same function the publish endpoint uses, from the same `entityType`, `entityId`, `folderPath` and `version`, so a check and a publish for the same inputs address the same path. The endpoint SHALL create nothing and SHALL call Core with the caller's own bearer token.

`taken: false` means the caller could not find a resource, not that none exists: a copy hidden from the caller by access rules, or a publication still pending approval, is not detected. The publish endpoint's `409` remains the safety net for those cases, and for a publication that lands between a check and a submit.

The endpoint SHALL answer the same validation, authentication and Core-failure statuses as the publish endpoint (400, 401, 403, 404 where Core reports the entity unknown, 502, 503). It SHALL be declared in the OpenAPI document with its own response DTO, and `libs/chat-api-client` SHALL be regenerated.

#### Scenario: Target is taken
- **GIVEN** a published copy exists at the target derived from the request
- **WHEN** the caller requests the check for that entity and folder
- **THEN** the answer is `200 { "taken": true }`

#### Scenario: Target is free
- **WHEN** the caller requests the check for a folder that holds no such copy
- **THEN** the answer is `200 { "taken": false }` and nothing is created

#### Scenario: Version changes the target of an application
- **GIVEN** an application published as `{name}__1.0.0` in a folder
- **WHEN** the caller checks the same application and folder with `version=2.0.0`
- **THEN** the answer is `200 { "taken": false }`, because the target is `{name}__2.0.0`

#### Scenario: Check and publish agree
- **WHEN** the check and the publish are given the same `entityType`, `entityId`, `folderPath` and `version`
- **THEN** both derive the same target path

#### Scenario: Invalid input is rejected before Core
- **WHEN** `folderPath` or `version` fails validation
- **THEN** the endpoint answers `400` without calling Core

### Requirement: Publish and unpublish also clear the version statuses publications cache

Wherever publishing and unpublishing clear the `publish-history` cache entry of an entity, they SHALL also clear the caller's `publish:bucket-publications:{bucket}` entry used by the version statuses endpoint (`catalog-version-statuses-api`), so a status read after a publish or unpublish never serves the previous publications. The `publish-history` behavior, its key and its output SHALL be unchanged, and the detail resolution it shares with the statuses service SHALL return the same entries as before for every input.

#### Scenario: Publish clears both entries
- **WHEN** an application version is published
- **THEN** both the `publish-history` entry of that entity and the bucket's publications entry are cleared

#### Scenario: Unpublish clears both entries
- **WHEN** a published version is unpublished
- **THEN** both entries are cleared

#### Scenario: publish-history output is unchanged
- **WHEN** `publish-history` is requested for any entity after the shared detail resolution was split
- **THEN** its entries are identical to those returned before the split

### Requirement: Publish service specs are organized per concern

The `PublishService` cases SHALL live in per-concern spec files in `apps/chat-api/src/publish/tests/`, with shared helpers in `apps/chat-api/src/publish/tests/publish-service.fixtures.ts`:

| File | Describe blocks |
| --- | --- |
| `publish.service.publish-request.spec.ts` | `PublishService` › `publish`: request shape and title, rules, credentials, versions, the application read and its icons |
| `publish.service.publish-target.spec.ts` | `PublishService` › `publish`: target folder and URL encoding, Core errors, `when Core rejects because the target exists` |
| `publish.service.check-target.spec.ts` | `PublishService` › `checkPublishTarget` |
| `publish.service.dependencies.spec.ts` | `PublishService, publishing an application with its dependencies` |

Every function the fixtures module exports SHALL declare its return type. Splitting SHALL NOT drop, rename or weaken a case.

#### Scenario: Publish spec names are unchanged by the split

- **WHEN** the sorted full test names of the four files are compared with those of the former `publish.service.spec.ts`
- **THEN** both lists are identical, and each file passes when run alone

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
- **WHEN** a publish request includes `rules: [{ source: 'dial_roles', function: 'REGEX', targets: ['^eng-.*] }]`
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
