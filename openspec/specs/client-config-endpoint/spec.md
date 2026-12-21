# client-config-endpoint Specification

## Purpose

`GET /api/v1/client-config`: the client-safe configuration payload and its fully annotated response DTO.
## Requirements
### Requirement: GET /api/v1/client-config returns client-safe configuration

The system SHALL expose `GET /api/v1/client-config` as a versioned business endpoint (version `'1'`). It SHALL accept a required `appId` query parameter that matches `^[a-z0-9][a-z0-9-]{0,62}$` and is one of the application identifiers the deployment serves (`CLIENT_CONFIG_APP_IDS`, default `ai-dial-chat`), and return all `visibility='client'` configuration values, including the new `dialCore.externalUrl` key added by the `config-registry-and-env-provider` capability.

**Authorization:** None required. The endpoint is public and MUST work before authentication.

**Caching:** In-memory cache via `@nestjs/cache-manager`. Cache key: `app-config:client:{encodedAppId}:user:{encodedUserId|anonymous}:roles:{sortedEncodedRoles|none}`, where each segment (and each role) is `encodeURIComponent`-encoded before joining. TTL: 60 seconds. Identity and roles MUST be included because role-gated flags can vary by caller. Future targeting dimensions MUST also be added to the cache key before they affect evaluation. When `MANAGED_CONFIG_MODE` is `active` and the `appId` is mapped to a Config Studio instance, the key SHALL end with `:managed:{encodedInstanceId}:{encodedRevisionId|none}:{state}`, so that a new revision and every change of managed state use a new entry. The TTL SHALL then be the smallest of 60 seconds, `MANAGED_CONFIG_CLIENT_REFRESH_SECONDS` (so the request a tab sends at its hint is resolved again rather than answered with the cached hint), the time until the next `startsAt`/`endsAt` boundary of any active managed feature in the captured snapshot, and the time until that snapshot exceeds its maximum staleness, with a minimum of 1 second. In modes `off` and `shadow` the key and TTL SHALL be unchanged.

**operationId:** `getClientConfig` (handler method name on the controller).

**Feature flag:** Not gated.

**RTL impact:** None (backend-only).

**i18n impact:** None.

**Observability:** Latency and error rate captured by the existing `MetricsInterceptor`. Resolution debug log per key (key name + provider that resolved it). No config values in logs. Managed refresh and state metrics are defined by `managed-config-runtime-reader`.

#### Scenario: Happy path — ASR configured

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called and `ASR_MODEL=whisper-1`, `TRANSCRIBE_SIZE_LIMIT_BYTES=10485760` are set
- **THEN** the response is `200 OK` with body:
  ```json
  {
    "appId": "ai-dial-chat",
    "features": { "asrEnabled": true },
    "config": {
      "asrModelId": "whisper-1",
      "transcribeSizeLimitBytes": 10485760,
      "dialCoreExternalUrl": null
    },
    "metadata": {
      "resolvedAt": "<ISO timestamp>",
      "cacheTtlSeconds": 60
    }
  }
  ```

#### Scenario: Happy path — ASR not configured

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called and `ASR_MODEL` is not set
- **THEN** the response is `200 OK` with `features.asrEnabled=false`, `config.asrModelId=null`, `config.transcribeSizeLimitBytes=5242880`

#### Scenario: Happy path — DIAL Core external URL configured

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called and `DIAL_CORE_EXTERNAL_URL=https://dial.example.com` is set
- **THEN** the response is `200 OK` with `config.dialCoreExternalUrl="https://dial.example.com"`

#### Scenario: Happy path — DIAL Core external URL not configured

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called and `DIAL_CORE_EXTERNAL_URL` is not set
- **THEN** the response is `200 OK` with `config.dialCoreExternalUrl=null`

#### Scenario: External connection origins

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called with
  `ALLOWED_CONNECT_ORIGINS` configured
- **THEN** the `200 OK` JSON response includes `config.allowedConnectOrigins`
  as a string array preserving the configured exact origins and wildcard patterns
- **AND** an unset value resolves to `[]`; the field is optional in the generated
  response contract so clients can default to `[]` against an older backend
- **AND** the public endpoint, required `appId` query, `400` validation responses,
  private no-store HTTP header, and 60-second server cache remain unchanged

#### Scenario: Always returns 200 even on resolution failure

- **WHEN** all providers fail to resolve a non-critical key
- **THEN** the response is `200 OK` with the static default value for that key; no 500 is returned

#### Scenario: Missing appId returns 400

- **WHEN** `GET /api/v1/client-config` is called without `appId`
- **THEN** the response is `400 Bad Request` with a validation error message

#### Scenario: Unknown appId returns 400

- **WHEN** `GET /api/v1/client-config?appId=unknown-app` is called and `unknown-app` is not listed in `CLIENT_CONFIG_APP_IDS`
- **THEN** the response is `400 Bad Request`

#### Scenario: Malformed appId returns 400

- **WHEN** `appId` is `Chat_UI`, `-x`, a 64-character identifier, or is repeated in the query
- **THEN** the response is `400 Bad Request` with a validation message, before any configuration is resolved

#### Scenario: Another served application

- **WHEN** `CLIENT_CONFIG_APP_IDS=launchpad,ai-dial-chat` and `GET /api/v1/client-config?appId=launchpad` is called
- **THEN** the response is `200 OK` with `appId` `launchpad`, and its `features` and `config` equal those returned for `appId=ai-dial-chat` under the same environment, session and roles

#### Scenario: Responses are cached per application

- **WHEN** the same user requests `appId=launchpad` and then `appId=ai-dial-chat`
- **THEN** the two responses use different cache entries, each echoing its own `appId`

#### Scenario: Response does not contain server-only values

- **WHEN** the registry contains a `visibility='server'` key
- **THEN** that key MUST NOT appear anywhere in the `200 OK` response body

#### Scenario: Response does not contain secrets or context

- **WHEN** a valid response is returned
- **THEN** the body MUST NOT contain env var names, provider credentials, user IDs, roles, or internal metadata beyond `resolvedAt` and `cacheTtlSeconds`, and, in managed `active` mode, `nextRefreshAt` and `managed` (see "client-config carries optional managed fields")

#### Scenario: Response never exposes the internal DIAL_CORE_URL value

- **WHEN** a valid response is returned
- **THEN** the body MUST NOT contain the value of the internal `DIAL_CORE_URL` environment variable under any key

#### Scenario: A new managed revision uses a new cache entry

- **WHEN** the mode is `active`, `ai-dial-chat` is mapped to `chat-dev`, a user's response for revision `R1` is cached, and revision `R2` is accepted 10 s later
- **THEN** that user's next request misses the cache and reflects `R2`

#### Scenario: Cache entry never outlives a window boundary

- **WHEN** an active managed feature's `startsAt` is 20 s after the response is resolved
- **THEN** the entry's TTL is at most 20 s, and the first request after `startsAt` reflects the opened window

#### Scenario: Cache entry never outlives staleness

- **WHEN** the captured snapshot exceeds its maximum staleness 5 s after the response is resolved
- **THEN** the entry's TTL is at most 5 s, and the next response reports `metadata.managed.state` `stale`

#### Scenario: Cache key is unchanged outside active mode

- **WHEN** the mode is `off` or `shadow`
- **THEN** the cache key is `app-config:client:{appId}:user:{userId}:roles:{roles}` and the TTL is 60 s

### Requirement: Response DTO is fully annotated for Swagger and generated client

`ClientConfigResponseDto` in `apps/chat-api/src/app-config/dto/client-config-response.dto.ts` SHALL use `@ApiProperty` on every field, including the new `config.dialCoreExternalUrl` field, so that the generated `@epam/ai-dial-chat-api-client` produces strongly-typed `AppConfigApi.getClientConfig()` with a concrete response type (not `void` or `any`).

**Generated client impact:**
- `operationId`: `getClientConfig`
- SDK method: `AppConfigApi.getClientConfig({ appId: 'ai-dial-chat' })`
- Request DTO: `GetClientConfigDto` with `appId: string`
- Response DTO: `ClientConfigResponseDto` with `appId`, `features`, `config` (now including `dialCoreExternalUrl: string | null`), `metadata`
- Frontend callers use the normal (non-`Raw`) generated method.

**RTL impact:** None. **i18n impact:** None.

#### Scenario: Generated client method is typed

- **WHEN** `npm run openapi` is run after the endpoint is added
- **THEN** `libs/chat-api-client/src/generated/src/apis/AppConfigApi.ts` EXISTS
- **AND** the `getClientConfig` method has a return type of `Promise<ClientConfigResponseDto>` (not `Promise<void>` or `Promise<any>`)

#### Scenario: Generated response type includes the new field

- **WHEN** `npm run openapi` is run after the endpoint is added
- **THEN** the generated `ClientConfigDto` type (the `config` property of `ClientConfigResponseDto`) includes `dialCoreExternalUrl: string | null`

---

### Requirement: GET /api/v1/config is removed

The old `GET /api/v1/config` endpoint SHALL be removed in the same PR that introduces `GET /api/v1/client-config`. The `AppConfigDto` (two-field DTO) SHALL be deleted. `apps/chat/src/server-api/config.api.ts` SHALL be deleted and replaced by `apps/chat/src/server-api/app-config.api.ts`.

**RTL impact:** None. **i18n impact:** None.

#### Scenario: Old endpoint no longer exists

- **WHEN** `GET /api/v1/config` is called after the migration
- **THEN** the response is `404 Not Found`

#### Scenario: New server-api wrapper uses generated client

- **WHEN** `getClientConfig()` is called from the frontend server-api layer
- **THEN** it uses `AppConfigApi` from `@epam/ai-dial-chat-api-client`, not the hand-rolled `base.ts` `get()` helper

---

### Requirement: client-config exposes overlay eligibility

`GET /api/v1/client-config` SHALL include two additional `visibility='client'` keys under `config`: `overlayEnabled: boolean` (sourced from `EnvironmentVariables.OVERLAY_ENABLED`, default `false`) and `overlayAllowedOrigins: string[]` (sourced from `EnvironmentVariables.ALLOWED_IFRAME_ORIGINS`, default `[]`) — added to the same cached response `client-config-endpoint` already returns, with no change to the endpoint's existing path, query parameters, authorization (none required), or cache key/TTL.

`ClientConfigResponseDto.config` (`apps/chat-api/src/app-config/dto/client-config-response.dto.ts`) SHALL add `@ApiProperty` fields for both keys so the generated `@epam/ai-dial-chat-api-client` types them concretely.

**Generated client impact:** `operationId` `getClientConfig` is unchanged; its response type's `config` property gains `overlayEnabled: boolean` and `overlayAllowedOrigins: string[]`.

**RTL impact:** None. **i18n impact:** None.

#### Scenario: Overlay disabled by default

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called and `OVERLAY_ENABLED` is unset
- **THEN** the response includes `config.overlayEnabled: false` and `config.overlayAllowedOrigins: []`

#### Scenario: Overlay enabled with configured origins

- **WHEN** `OVERLAY_ENABLED=true` and `ALLOWED_IFRAME_ORIGINS=https://partner.example.com` are set
- **THEN** the response includes `config.overlayEnabled: true` and `config.overlayAllowedOrigins: ["https://partner.example.com"]`

#### Scenario: Generated client type includes both fields

- **WHEN** `npm run openapi` is run
- **THEN** the generated `ClientConfigDto` type (the `config` property of `ClientConfigResponseDto`) includes `overlayEnabled: boolean` and `overlayAllowedOrigins: string[]`

#### Scenario: overlayAllowedOrigins never leaks server-only origins

- **WHEN** `ALLOWED_IFRAME_ORIGINS` also happens to include an origin used for a purpose unrelated to overlay embedding
- **THEN** the response still returns the same allowlist verbatim — this key is defined as client-visible by design (the host page must know it is on the allowlist to self-diagnose), matching the existing `frame-src`/`frame-ancestors` use of this same variable, which is already effectively public (observable via the CSP response header)

### Requirement: client-config exposes enabledUiFeatures

`GET /api/v1/client-config` SHALL include an additional `visibility='client'` key under `config`: `enabledUiFeatures: string[] | null` (sourced from `EnvironmentVariables.ENABLED_UI_FEATURES`, filtered to recognized `OverlayFeature` values per `config-registry-and-env-provider`, default `null`) — added to the same cached response `client-config-endpoint` already returns, with no change to the endpoint's existing path, query parameters, authorization (none required), or cache key/TTL.

`ClientConfigResponseDto.config` (`apps/chat-api/src/app-config/dto/client-config-response.dto.ts`) SHALL add an `@ApiProperty` field for `enabledUiFeatures: string[] | null` with `nullable: true` so the generated `@epam/ai-dial-chat-api-client` types it concretely.

**Generated client impact:** `operationId` `getClientConfig` is unchanged; its response type's `config` property gains `enabledUiFeatures: string[] | null`. Request DTO unchanged. Frontend callers continue to use the normal (non-`Raw`) generated method.

**RTL impact:** None. **i18n impact:** None.

#### Scenario: No baseline configured — null returned

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called and `ENABLED_UI_FEATURES` is unset
- **THEN** the response includes `config.enabledUiFeatures: null`

#### Scenario: Baseline configured — array returned

- **WHEN** `ENABLED_UI_FEATURES=header,likes,hide-new-conversation` is set
- **THEN** the response includes `config.enabledUiFeatures: ["header", "likes", "hide-new-conversation"]`

#### Scenario: Generated client type includes the new field

- **WHEN** `npm run openapi` is run
- **THEN** the generated `ClientConfigDto` type (the `config` property of `ClientConfigResponseDto`) includes `enabledUiFeatures: string[] | null`

#### Scenario: Response never includes unrecognized entries

- **WHEN** `ENABLED_UI_FEATURES` includes a value that is not a member of `OverlayFeature`
- **THEN** the response's `config.enabledUiFeatures` array omits that value (filtered per `config-registry-and-env-provider`)

#### Scenario: A deprecated entry is returned under its current name

- **WHEN** `ENABLED_UI_FEATURES` includes a deprecated value listed in `DEPRECATED_UI_FEATURE_ALIASES` (e.g. `custom-applications`)
- **THEN** the response's `config.enabledUiFeatures` carries its replacement (`schema-apps`) exactly once, a deprecation warning is logged, and the value is not duplicated when the replacement is also supplied

#### Scenario: All-unrecognized input returns null, not empty array

- **WHEN** `ENABLED_UI_FEATURES` contains only values not in `OverlayFeature`
- **THEN** `config.enabledUiFeatures` is `null` — the empty-set footgun (which would disable the entire UI) is prevented

---

### Requirement: client-config response includes the announcement message

`GET /api/v1/client-config` SHALL include an `announcementHtml` field of type `string | null` in the `config` object of its response, sourced from the `announcement.html` registry key. The field SHALL carry the operator-configured message when set and SHALL be `null` when `ANNOUNCEMENT_HTML_MESSAGE` is not configured. The `ClientConfigDto` response DTO SHALL declare this field with Swagger metadata so the generated `@epam/ai-dial-chat-api-client` exposes it.

#### Scenario: Announcement message configured

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called and `ANNOUNCEMENT_HTML_MESSAGE` is set to `Welcome to DIAL!`
- **THEN** the response is `200 OK` with `config.announcementHtml="Welcome to DIAL!"`

#### Scenario: Announcement message not configured

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called and `ANNOUNCEMENT_HTML_MESSAGE` is not set
- **THEN** the response is `200 OK` with `config.announcementHtml=null`

---

### Requirement: client-config response includes the announcement title and description

`GET /api/v1/client-config` SHALL include `announcementTitle` and `announcementDescription`, both of type `string | null`, in the `config` object of its response, sourced from the `announcement.title` and `announcement.description` registry keys. Each SHALL be `null` when its environment variable is not configured or resolves to a blank string.

`announcementTitle` SHALL be returned as plain text — the service SHALL NOT interpret it as markup and SHALL NOT strip or escape its characters beyond trimming surrounding whitespace.

`announcementDescription` SHALL be sanitized server-side before it is returned, using the announcement allowlist: tags `a`, `b`, `strong`, `em`, `br`, `span`, and attributes `href`, `target`, `rel`. This allowlist SHALL match the client-side DOMPurify pass in `AnnouncementBanner` exactly, so the server never returns markup the client silently strips. It is deliberately narrower than the footer's allowlist, which additionally permits `u` and `p` — block-level and underline markup have no place on a single truncating line. Anchors whose `href` is not a hash link SHALL be rewritten to carry `target="_blank"` and `rel="noopener noreferrer"`, reusing the footer's anchor transform. If sanitization reduces the value to an empty string, the field SHALL be `null`.

The `ClientConfigDto` response DTO SHALL declare both fields with Swagger metadata so the generated `@epam/ai-dial-chat-api-client` exposes them.

#### Scenario: Title and description configured

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called with `ANNOUNCEMENT_TITLE="🎉 Welcome to DIAL! 🎉"` and `ANNOUNCEMENT_DESCRIPTION="Explore our AI offerings with your data."`
- **THEN** the response is `200 OK` with both fields populated with those values

#### Scenario: Title and description not configured

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called and neither variable is set
- **THEN** the response is `200 OK` with `config.announcementTitle=null` and `config.announcementDescription=null`

#### Scenario: Blank values resolve to null

- **WHEN** either variable is set to an empty string or to whitespace only
- **THEN** the corresponding response field is `null` rather than an empty or whitespace string

#### Scenario: Safe description markup is preserved

- **WHEN** `ANNOUNCEMENT_DESCRIPTION` is set to `Explore our <strong>AI offerings</strong>.`
- **THEN** the returned `config.announcementDescription` retains the `<strong>` element

#### Scenario: Description markup outside the allowlist is stripped

- **WHEN** `ANNOUNCEMENT_DESCRIPTION` is set to `Hi<script>alert(1)</script><img src=x onerror="alert(1)">`
- **THEN** the returned `config.announcementDescription` contains no `<script>` element, no `<img>` element, and no inline event handler attribute

#### Scenario: Description links are forced to open safely

- **WHEN** `ANNOUNCEMENT_DESCRIPTION` contains `<a href="https://dialx.ai">docs</a>`
- **THEN** the returned anchor carries `target="_blank"` and `rel="noopener noreferrer"`

#### Scenario: A description that sanitizes away becomes null

- **WHEN** `ANNOUNCEMENT_DESCRIPTION` is set to `<script>alert(1)</script>`
- **THEN** the returned `config.announcementDescription` is `null` rather than an empty string

#### Scenario: Title is not treated as markup

- **WHEN** `ANNOUNCEMENT_TITLE` is set to `Release <b>3.0</b>`
- **THEN** the returned `config.announcementTitle` is the literal string `Release <b>3.0</b>`, unmodified

---

### Requirement: Announcement fields are independent of one another and of the legacy message

The service SHALL resolve `announcementTitle`, `announcementDescription`, and the existing `announcementHtml` independently. Configuring any subset SHALL be valid; the service SHALL NOT require that they be set together, SHALL NOT derive one from another, and SHALL NOT clear `announcementHtml` when the new fields are set. Choosing which content to render is the client's responsibility (see the `announcement-banner` capability).

#### Scenario: Only the title is configured

- **WHEN** `ANNOUNCEMENT_TITLE` is set and the description and legacy message are not
- **THEN** the response carries `config.announcementTitle` populated, `config.announcementDescription=null`, and `config.announcementHtml=null`

#### Scenario: Only the description is configured

- **WHEN** `ANNOUNCEMENT_DESCRIPTION` is set and the title and legacy message are not
- **THEN** the response carries `config.announcementDescription` populated, `config.announcementTitle=null`, and `config.announcementHtml=null`

#### Scenario: Legacy message and new fields are both configured

- **WHEN** `ANNOUNCEMENT_HTML_MESSAGE` and `ANNOUNCEMENT_TITLE` are both set
- **THEN** the response carries both `config.announcementHtml` and `config.announcementTitle` populated, with neither suppressing the other

---

### Requirement: client-config response includes the validated announcements list

`GET /api/v1/client-config` SHALL include an `announcements` field of type `AnnouncementItemDto[]` in the `config` object of its response, sourced from the `announcement.items` registry key. The field SHALL be `[]` when `ANNOUNCEMENTS` is not configured. Entries SHALL be returned in configured order.

Each entry SHALL carry a `title: string`, a `description: string | null`, a `link: AnnouncementLinkDto | null` whose link carries a `label: string` and an `href: string`, and a `severity: AnnouncementSeverity`.

`severity` SHALL always be present on a returned entry and SHALL be one of `info` or `warning`. The service SHALL resolve it from the configured entry's `severity` key as follows:

- absent or `null` → `info`, with no warning;
- a string equal to `info` or `warning` after trimming surrounding whitespace and ignoring letter case → that value, in lower case;
- any other value (an unrecognized or blank string, a number, a boolean, an array, an object) → `info`, with exactly one warning for that entry naming the entry's title and the rejected value.

An unrecognized `severity` SHALL NOT cause the entry to be dropped, unlike a present-but-invalid `link`: severity is presentation metadata, and a typo must never hide an announcement. The severity of an entry that is dropped for another reason (blank title, invalid link) SHALL NOT be evaluated or logged. Severity resolution SHALL happen in `normalizeAnnouncements` (`apps/chat-api/src/app-config/announcements.normalizer.ts`); the env admission step (`apps/chat-api/src/app-config/env-admission/announcements.admission.ts`) SHALL remain unchanged.

Example — `ANNOUNCEMENTS='[{"title":"Upcoming maintenance: DIAL 1.49","description":"Saturday 10:00 UTC","severity":"warning"},{"title":"We have upgraded to DIAL 1.48"}]'` yields:

```json
{
  "config": {
    "announcements": [
      {
        "title": "Upcoming maintenance: DIAL 1.49",
        "description": "Saturday 10:00 UTC",
        "link": null,
        "severity": "warning"
      },
      {
        "title": "We have upgraded to DIAL 1.48",
        "description": null,
        "link": null,
        "severity": "info"
      }
    ]
  }
}
```

The service SHALL include only entries that satisfy all of:

- `title` is a string that is non-blank after trimming;
- `link`, **when present**, has a non-blank string `label` and an `href` that parses as an absolute URL whose scheme is exactly `http:` or `https:`.

An entry with no `link` SHALL be included, rendering as an announcement without a call to action. An entry whose `link` is present but invalid SHALL be dropped entirely rather than returned without its link, so a broken call to action is never silently swallowed.

`description` SHALL be sanitized with the announcement allowlist (tags `a`, `b`, `strong`, `em`, `br`, `span`; attributes `href`, `target`, `rel`), with non-hash anchors rewritten to `target="_blank"` and `rel="noopener noreferrer"`. A description that is blank or sanitizes to an empty string SHALL be `null`. `title` and `link.label` SHALL be returned as plain text and SHALL NOT be interpreted as markup.

Every rejected entry SHALL be dropped and logged with a warning naming the entry and the reason. The service SHALL cap the returned list at the supported maximum, dropping and logging the excess. A malformed value (invalid JSON, or a JSON root that is not an array) SHALL result in `announcements: []` with a logged warning. Invalid announcements configuration SHALL NEVER cause the request to fail and SHALL NEVER suppress the banner's own announcement fields.

The service SHALL validate every configured entry — including entries beyond the supported maximum — before applying the cap: an entry past the maximum that is itself invalid (blank title, or a present-but-invalid link) SHALL still be dropped and logged with its own rejection warning, exactly as an invalid entry within the first N would be. The service SHALL NOT stop processing once N valid entries have been accumulated. The cap-exceeded warning, when the accepted-entry count exceeds the maximum, SHALL be logged last — after every per-entry rejection warning — and SHALL report the total number of entries that passed validation (before truncation), not the number configured or the number returned.

The service SHALL NOT mutate the resolved `announcement.items` value or any of its entry or link objects while validating and normalizing them; the returned `AnnouncementItemDto[]` SHALL be built from new objects. Duplicate entries (byte-for-byte identical title/description/link/severity) in the configured list SHALL each be evaluated independently and, if valid, SHALL each appear in the returned list — the service SHALL NOT deduplicate announcements.

`AnnouncementItemDto` and `AnnouncementLinkDto` SHALL be declared as classes with `@ApiProperty` metadata on every field, so `@nestjs/swagger` emits runtime metadata and the generated client exposes the shape. `AnnouncementItemDto.severity` SHALL be declared as a required property with `enum` and `enumName: 'AnnouncementSeverity'`, backed by a string enum in `apps/chat-api/src/app-config/dto/`, so the generated `@epam/ai-dial-chat-api-client` exports an `AnnouncementSeverity` const with the members `Info` (`info`) and `Warning` (`warning`) and types `AnnouncementItemDto.severity` with it. The `getClientConfig` operation, its query DTO and its response DTO are otherwise unchanged; frontend callers keep using the normal (non-`Raw`) generated method. The field is additive and SHALL NOT change the per-application response caching.

#### Scenario: A complete announcement is returned

- **WHEN** `ANNOUNCEMENTS` contains an entry with a title, a description, and an `https` link
- **THEN** the response is `200 OK` with that entry present, its description sanitized and its link intact

#### Scenario: Announcements not configured

- **WHEN** `ANNOUNCEMENTS` is not set
- **THEN** the response is `200 OK` with `config.announcements=[]`

#### Scenario: An entry without a link is kept

- **WHEN** an entry has a title but no `link` key
- **THEN** the entry is returned with `link: null`

#### Scenario: An entry with an invalid link href is dropped

- **WHEN** an entry's `link.href` is `javascript:alert(1)`, `data:text/html,x`, a relative path such as `/settings`, or an unparseable string
- **THEN** that entry is absent from `config.announcements` and a warning is logged

#### Scenario: An entry with a blank link label is dropped

- **WHEN** an entry has a `link` whose `label` is blank or missing
- **THEN** that entry is absent from `config.announcements` and a warning is logged

#### Scenario: An entry with a blank title is dropped

- **WHEN** an entry has a blank or missing `title`
- **THEN** that entry is absent from `config.announcements` and a warning is logged

#### Scenario: One bad entry does not discard the good ones

- **WHEN** `ANNOUNCEMENTS` contains one valid entry and one entry with a `javascript:` link href
- **THEN** `config.announcements` contains exactly the valid entry

#### Scenario: Descriptions are sanitized per entry

- **WHEN** an entry's description contains `<script>alert(1)</script>Hello`
- **THEN** the returned description contains no `<script>` element and retains `Hello`

#### Scenario: A description that sanitizes away becomes null

- **WHEN** an entry's description is `<script>alert(1)</script>`
- **THEN** the entry is returned with `description: null` rather than an empty string

#### Scenario: Titles are not treated as markup

- **WHEN** an entry's title is `Release <b>3.0</b>`
- **THEN** the returned title is the literal string `Release <b>3.0</b>`, unmodified

#### Scenario: Malformed JSON degrades to an empty list

- **WHEN** `ANNOUNCEMENTS` resolves to a value that is not an array
- **THEN** the response is `200 OK` with `config.announcements=[]`, a warning is logged, and the banner's `announcementTitle` / `announcementDescription` are still populated

#### Scenario: Excess entries are capped

- **WHEN** `ANNOUNCEMENTS` contains more entries than the supported maximum
- **THEN** `config.announcements` contains only the first N entries in configured order and a warning names the dropped ones

#### Scenario: An invalid entry beyond the cap is still individually rejected and logged

- **WHEN** `ANNOUNCEMENTS` contains more valid entries than the supported maximum, and one of the entries positioned after the maximum has a blank title
- **THEN** that entry's own rejection warning is logged, in addition to the cap-exceeded warning, and `config.announcements` contains exactly the first N valid entries

#### Scenario: The cap warning is logged last and counts valid entries

- **WHEN** `ANNOUNCEMENTS` contains a mix of valid entries exceeding the supported maximum and at least one invalid entry interleaved among them
- **THEN** each invalid entry's rejection warning is logged before the cap-exceeded warning, and the cap-exceeded warning reports the total count of entries that passed validation, not the count configured or the count ultimately returned

#### Scenario: Duplicate announcements are preserved

- **WHEN** `ANNOUNCEMENTS` contains two entries with identical title, description, and link
- **THEN** `config.announcements` contains both entries, neither deduplicated nor merged

#### Scenario: The configured input is not mutated

- **WHEN** `GET /api/v1/client-config` is called with a non-empty `ANNOUNCEMENTS` value
- **THEN** resolving `announcement.items` again for a subsequent, independent request returns entries with the same values as the first resolution, unaffected by any normalization performed for the first request

#### Scenario: An entry without severity is returned as info

- **WHEN** an `ANNOUNCEMENTS` entry has a valid title and no `severity` key
- **THEN** the entry is returned with `severity: "info"` and no severity warning is logged

#### Scenario: A configured value written before severity existed keeps working

- **WHEN** `ANNOUNCEMENTS` holds entries in the pre-existing `{ title, description, link }` shape
- **THEN** every entry is returned exactly as before, with `severity: "info"` added

#### Scenario: A warning severity is returned

- **WHEN** an entry has `"severity": "warning"`
- **THEN** that entry is returned with `severity: "warning"`

#### Scenario: Severity is matched without regard to case or surrounding whitespace

- **WHEN** an entry has `"severity": " Warning "`
- **THEN** that entry is returned with `severity: "warning"` and no severity warning is logged

#### Scenario: A null severity is treated as absent

- **WHEN** an entry has `"severity": null`
- **THEN** the entry is returned with `severity: "info"` and no severity warning is logged

#### Scenario: An unknown severity falls back to info and is logged once

- **WHEN** an entry titled `Maintenance` has `"severity": "critical"`
- **THEN** the entry is still present in `config.announcements` with `severity: "info"`, and exactly one warning naming `Maintenance` and `critical` is logged for that entry

#### Scenario: A non-string severity falls back to info

- **WHEN** an entry has `"severity": 2` or `"severity": ""`
- **THEN** the entry is returned with `severity: "info"` and one warning is logged for that entry

#### Scenario: A dropped entry's severity is not evaluated

- **WHEN** an entry has a blank title and `"severity": "critical"`
- **THEN** the entry is dropped with its blank-title warning only, and no severity warning is logged for it

#### Scenario: Generated client exposes the severity enum

- **WHEN** `npm run openapi` regenerates `libs/chat-api-client`
- **THEN** the generated models export `AnnouncementSeverity` with `Info: 'info'` and `Warning: 'warning'`, and `AnnouncementItemDto.severity` is typed `AnnouncementSeverity`

### Requirement: Custom client variables remain isolated from built-in settings

The client-config response SHALL include `config.customVariables`, an arbitrary JSON object from the `customVariables` registry key. It SHALL default to `{}` when no object is resolved. It SHALL NOT be spread into built-in config, features, or metadata. Its keys are owned and validated by consuming clients, with no client-specific BFF variables or defaults, with one exception: when an active managed account menu list applies (`account-menu-managed-config`), the BFF SHALL add it under `launchpad.accountMenu` and SHALL NOT change any other key. The DTO and generated OpenAPI client SHALL expose this generic map.

This object is public, including before authentication, and SHALL be the same for every allowed appId, except that the managed account menu lists apply to `ai-dial-chat` only; it is not a tenant-specific or secret store. Operators SHALL supply only public settings. Environment changes take effect after a BFF restart without a frontend rebuild.

#### Scenario: Client keys do not override built-in configuration

- **WHEN** custom variables contain keys also named like built-in config or feature flags
- **THEN** those keys remain under `config.customVariables` and leave built-in values unchanged

#### Scenario: Custom variables are unconfigured

- **WHEN** no valid custom variable object is configured
- **THEN** client-config succeeds with `config.customVariables: {}`

#### Scenario: Managed account menu lists are added to an otherwise empty object

- **WHEN** no custom variable object is configured and an active snapshot publishes `accountMenu.applications`
- **THEN** `config.customVariables` is `{ launchpad: { version: 1, accountMenu: { applications: [...] } } }`

#### Scenario: Other variables are untouched by the merge

- **WHEN** custom variables hold `supportUrl` and a managed list is merged
- **THEN** `supportUrl` keeps its value and no other key changes

---

### Requirement: client-config response includes the welcome-screen description

`GET /api/v1/client-config` SHALL include a `welcomeScreenDescription` field of type `string | null` in the `config` object of its response, sourced from the `welcomeScreen.description` registry key (env var `WELCOME_SCREEN_DESCRIPTION`). The field SHALL be `null` when the variable is not configured or resolves to a blank string.

`welcomeScreenDescription` SHALL be returned as plain text — the service SHALL NOT interpret it as markup and SHALL NOT strip or escape its characters beyond trimming surrounding whitespace, matching the `announcementTitle` treatment.

The `ClientConfigResponseDto` response DTO SHALL declare this field with Swagger metadata so the generated `@epam/ai-dial-chat-api-client` exposes it.

#### Scenario: Description configured

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called and `WELCOME_SCREEN_DESCRIPTION` is set to `Your secure, all-in-one AI assistant.`
- **THEN** the response is `200 OK` with `config.welcomeScreenDescription="Your secure, all-in-one AI assistant."`

#### Scenario: Description not configured

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called and `WELCOME_SCREEN_DESCRIPTION` is not set
- **THEN** the response is `200 OK` with `config.welcomeScreenDescription=null`

#### Scenario: Blank value resolves to null

- **WHEN** `WELCOME_SCREEN_DESCRIPTION` is set to an empty string or to whitespace only
- **THEN** `config.welcomeScreenDescription` is `null` rather than an empty or whitespace string

#### Scenario: Value is not treated as markup

- **WHEN** `WELCOME_SCREEN_DESCRIPTION` is set to `Explore <b>everything</b> DIAL offers`
- **THEN** the returned `config.welcomeScreenDescription` is the literal string `Explore <b>everything</b> DIAL offers`, unmodified

### Requirement: client-config exposes the skill file count limit

`GET /api/v1/client-config` SHALL return the validated chat-api setting `SKILL_UPLOAD_MAX_FILES` as the positive integer `config.skillUploadMaxFiles`. Its default is 100. The count includes the root `SKILL.md`. The field describes the limit enforced by chat-api independently of DIAL Core's settings.

#### Scenario: Operator raises the file count limit

- **WHEN** chat-api starts with `SKILL_UPLOAD_MAX_FILES=500` and the editor requests client configuration
- **THEN** the response contains the number `500` in `config.skillUploadMaxFiles`

### Requirement: client-config exposes skill upload byte limits

The endpoint SHALL expose the validated byte limits `SKILL_FILE_UPLOAD_MAX_BYTES` and `SKILL_UPLOAD_MAX_TOTAL_BYTES` as `config.skillFileUploadMaxBytes` and `config.skillUploadMaxTotalBytes`. Both limits are inclusive and include the root manifest.

#### Scenario: Operator raises skill upload sizes

- **WHEN** the per-file limit is 10485760 and the total is 104857600
- **THEN** the client configuration carries both numbers in bytes

### Requirement: client-config exposes maxAttachmentFileSizeBytes

`GET /api/v1/client-config` SHALL include an additional `visibility='client'` key under `config`: `maxAttachmentFileSizeBytes: number` (sourced from `EnvironmentVariables.FILE_UPLOAD_MAX_BYTES` via the `attachments.maxFileSizeBytes` registry entry, default `536870912`) — added to the same cached response `client-config-endpoint` already returns, with no change to the endpoint's existing path, query parameters, authorization (none required), or cache key/TTL.

`ClientConfigResponseDto.config` (`apps/chat-api/src/app-config/dto/client-config-response.dto.ts`) SHALL add an `@ApiProperty` field for `maxAttachmentFileSizeBytes: number` so the generated `@epam/ai-dial-chat-api-client` types it concretely.

**Generated client impact:** `operationId` `getClientConfig` is unchanged; its response type's `config` property gains `maxAttachmentFileSizeBytes: number`. Request DTO unchanged. Frontend callers continue to use the normal (non-`Raw`) generated method.

**RTL impact:** None. **i18n impact:** None — a raw byte count, not localized copy.

#### Scenario: Default limit returned when unconfigured

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called and `FILE_UPLOAD_MAX_BYTES` is unset
- **THEN** the response includes `config.maxAttachmentFileSizeBytes: 536870912`

#### Scenario: Operator-configured limit is returned

- **WHEN** `FILE_UPLOAD_MAX_BYTES=104857600` is set
- **THEN** the response includes `config.maxAttachmentFileSizeBytes: 104857600` — the same value that now also governs the `POST /api/v1/files` Multer limit, since both read the same environment variable

#### Scenario: Generated client type includes the new field

- **WHEN** `npm run openapi` is run
- **THEN** the generated `ClientConfigDto` type (the `config` property of `ClientConfigResponseDto`) includes `maxAttachmentFileSizeBytes: number`

### Requirement: client-config exposes applicationVisualizers

`GET /api/v1/client-config` SHALL include an `applicationVisualizers` field on its
response DTO (`apps/chat-api/src/app-config/dto/client-config-response.dto.ts`),
sourced from the `applicationVisualizers` registry key.

- Type: an object map of application id → `ApplicationVisualizerDto`, declared to
  Swagger with `additionalProperties: { $ref: ApplicationVisualizerDto }` so the
  generated client types it as a record rather than `object`.
- `ApplicationVisualizerDto` is a class (not an interface), so Swagger emits runtime
  metadata, and every field carries `@ApiProperty` with a description and an example.
- Default: `{}` when `APPLICATION_VISUALIZERS` is unset — the feature is dark by
  default.
- The `@ApiProperty` description SHALL state that the field is sourced from
  `APPLICATION_VISUALIZERS`, that each entry's origin must also appear in
  `ALLOWED_IFRAME_ORIGINS`, and that `passAuthInfo` / `passExplicitToken` are accepted
  for configuration parity but are not consumed.

**Generated-client impact:** no new operation. The existing `getClientConfig`
operation's response type gains the field, so `npm run openapi` and
`npm run openapi:check` MUST be run and the regenerated `libs/chat-api-client` output
committed in the same change. Frontend callers keep using the existing non-`Raw`
generated method through `apps/chat/src/server-api`.

**Authorization:** unchanged. The endpoint's existing access rules apply; no new role
is required, and the registry is operator configuration containing no per-user data.

**Caching:** unchanged. The field participates in the endpoint's existing config
resolution and caching behaviour; no new cache key or TTL is introduced, and the value
changes only on redeploy.

Example response fragment:

```json
{
  "config": {
    "applicationVisualizers": {
      "my-app-deployment-id": {
        "title": "my-viz",
        "url": "https://viz.example.com",
        "contentType": "application/x-my-viz, application/x-my-viz-v2",
        "height": 600,
        "mobileHeight": 400
      }
    }
  }
}
```

#### Scenario: Populated registry is returned

- **WHEN** `APPLICATION_VISUALIZERS` declares one entry and the client requests `GET /api/v1/client-config`
- **THEN** the response's `config.applicationVisualizers` contains that entry under its application id

#### Scenario: Unset registry returns an empty object

- **WHEN** `APPLICATION_VISUALIZERS` is unset
- **THEN** `config.applicationVisualizers` is `{}`

#### Scenario: Parity fields survive the round trip

- **WHEN** an entry declares `passAuthInfo: true`
- **THEN** the response preserves `passAuthInfo: true` on that entry
- **AND** no `accessToken` field appears anywhere in the response

### Requirement: client-config response assembly separates orchestration from field mapping

`AppConfigService.getClientConfig` SHALL own orchestration only. It SHALL handle the
cache lookup and write, resolve `app.version` in advance, resolve client-visible
definitions sequentially, apply `value ?? definition.defaultValue`, map `features.*`,
and produce `metadata`. The default value and conversion of each non-feature `config`
field SHALL be owned by a typed, app-local mapping module in
`apps/chat-api/src/app-config/`. That module SHALL have exactly one mapping entry per
client-visible non-feature registry key other than `app.version`. The module SHALL be a
pure module. It SHALL NOT be a Nest provider, and it SHALL hold no mutable module-level
response state.

The observable contract of `GET /api/v1/client-config` SHALL be unchanged by this
separation. That covers the HTTP method and path, the `appId` validation, the status
codes, the `ClientConfigResponseDto` shape, the OpenAPI `operationId` `getClientConfig`,
and the generated-client types. No regeneration of `libs/chat-api-client` and no change
to frontend callers SHALL be required. The endpoint SHALL remain ungated by any feature
flag. It SHALL introduce no user-visible strings and has no RTL impact.

**Caching:** unchanged. The key is
`app-config:client:{encodedAppId}:user:{encodedUserId|anonymous}:roles:{sortedEncodedRoles|none}`.
The TTL is 60 seconds, passed to the cache as `60000` milliseconds, and entries expire
by TTL only.

**Observability:** unchanged. There is still one resolution debug log per key, emitted
by `CompositeConfigProvider`, and the normalizer warnings are still logged under the
`AppConfigService` logger context. Unmapped keys SHALL NOT produce any new logs,
metrics, or exceptions.

#### Scenario: Every mapped field keeps its current value policy

- **WHEN** providers resolve any combination of absent, `null`, `false`, `0`, empty-string, whitespace-only, wrong-typed, or well-formed values for the client-visible keys
- **THEN** each `config` field equals what the pre-refactor service returned for the same inputs. For example, `transcribeSizeLimitBytes` returns `0` unchanged, a non-number falls back to `5242880`, and a whitespace-only `announcement.title` becomes `null`. An empty-string `announcement.html` stays `''`, and a non-string `footer.html` becomes `''`. `mcpAppTheme` becomes `null` for any value other than `light` or `dark`. A non-object or array `customVariables` becomes `{}`. A non-array `fileManagerTabs` becomes the four default tabs `['all', 'my_files', 'shared', 'organization']`

#### Scenario: Provider null falls back to the registry default before conversion

- **WHEN** a provider returns `null` for `fileManager.availableTabs`
- **THEN** the registry `defaultValue` `['all', 'my_files', 'shared', 'organization']` is converted and returned, exactly as before the refactor

#### Scenario: Response field set and order are unchanged

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called with all providers returning `undefined`
- **THEN** `Object.keys(response.config)` lists the same fields in the same order as before the refactor, starting with `aiTextRefinementAvailable`, `appVersion`, `activeEventId` and ending with `maxAttachmentFileSizeBytes`

#### Scenario: app.version is resolved once, first

- **WHEN** the cache misses
- **THEN** the composite provider is called with `app.version` exactly once, before any other key. Each remaining client-visible definition is then resolved exactly once in `CONFIG_DEFINITIONS` order, sequentially, and every call receives the full evaluation context

#### Scenario: Footer and appVersion use the same resolved version

- **WHEN** `CHAT_VERSION` resolves to `2026.08.10-a1b2c3d` and `FOOTER_HTML_MESSAGE` contains `%%VERSION%%`
- **THEN** `config.appVersion` is `2026.08.10-a1b2c3d` and `config.footerHtmlMessage` contains that same string in place of the token

#### Scenario: Field-specific text policies stay distinct

- **WHEN** `announcement.html`, `announcement.title`, `announcement.description`, `welcomeScreen.description`, and `footer.html` each resolve to a string containing markup and surrounding whitespace
- **THEN** `announcementHtml` is passed through verbatim. `announcementTitle` and `welcomeScreenDescription` are trimmed plain text. `announcementDescription` is trimmed and then passed through the announcement sanitizer. `footerHtmlMessage` gets `%%VERSION%%` substitution and the footer sanitizer

#### Scenario: Normalizer warnings are unchanged

- **WHEN** `ENABLED_UI_FEATURES` contains a deprecated alias and an unrecognized entry, and `ANNOUNCEMENTS` contains a rejected entry
- **THEN** the same warning messages are logged in the same order and with the same count as before the refactor

#### Scenario: A cache hit has no resolution side effects

- **WHEN** a second request with the same app, user, and role set (in any role order) arrives within the TTL
- **THEN** the cached response is returned with its original `metadata.resolvedAt`, the composite provider is not called, and no normalizer warning is logged

#### Scenario: Per-call state is isolated across callers

- **WHEN** two requests with different role sets resolve different values for the same key, one after the other or concurrently
- **THEN** each response reflects only its own resolved values, and each response gets its own `config` object. A field that falls back because its value has the wrong shape gets a fresh copy of the mapping module's default. Provider-returned values, including registry `defaultValue` arrays and objects returned through `value ?? definition.defaultValue`, are still passed through by reference and never mutated, as before the refactor

#### Scenario: An unmapped non-feature key is ignored silently

- **WHEN** the mapping lookup receives a key that has no entry, including inherited property names such as `constructor` or `__proto__`
- **THEN** the accumulator is left unchanged and no exception or log is produced

### Requirement: client-config exposes resolved catalog creation permissions

`GET /api/v1/client-config?appId=ai-dial-chat` SHALL include required `config.catalogCreationPermissions` with required `allowedTypes` (an array of the five creation-type enum values) and `restrictedSchemaIds` (a string array). Evaluation follows `catalog-creation-role-restrictions`. Both arrays SHALL always be present, including when empty. The role maps and user roles SHALL never be serialized.

Request: existing required `GetClientConfigDto.appId`, allowlisted to `ai-dial-chat`, no body or new headers. Authorization SHALL stay `@Public()` plus `OptionalSessionGuard`; no role is required to read config, and anonymous callers receive evaluation with no roles. Response SHALL remain 200 for a valid request, 400 for missing/invalid appId. This change adds no auth, schema-lookup, upstream dependency, or new 401/403/404/502/503 outcome; existing unexpected failures retain the sanitized framework 500 response. A policy is validated at boot, not silently discarded during a request.

Example policy: `{"types":{"custom-app":["developers"]},"schemas":{"schema-A":["team-A"]}}`. Response to a user holding neither role (unrelated fields abbreviated):

```http
GET /api/v1/client-config?appId=ai-dial-chat
```

```json
{
  "appId": "ai-dial-chat",
  "features": { "asrEnabled": false },
  "config": {
    "enabledUiFeatures": null,
    "catalogCreationPermissions": {
      "allowedTypes": ["schema-app", "toolset", "prompt", "skill"],
      "restrictedSchemaIds": ["schema-A"]
    }
  },
  "metadata": { "resolvedAt": "2026-10-27T10:00:00.000Z", "cacheTtlSeconds": 60 }
}
```

`ClientConfigDto` in `apps/chat-api/src/app-config/dto/client-config-response.dto.ts` SHALL document the object through concrete Swagger types and a string enum for creation categories. Append the service-assembled field after the mapped config fields. Update the response key-order and mapper coverage tests.

**Generated client:** retain operationId/SDK method `getClientConfig`, existing request DTO `GetClientConfigDto` and `ClientConfigResponseDto`. Add a non-optional typed permission DTO field to `ClientConfigDto`; enum arrays MUST NOT degrade to `any` or untyped objects. Regenerate `libs/chat-api-client`; retain the normal, non-Raw method through `apps/chat/src/server-api/app-config.api.ts` and its existing singleton.

**Cache:** unchanged `app-config:client:<encodedAppId>:user:<encodedUserId>:roles:<sortedEncodedRoles>`, existing anonymous/no-role sentinels, TTL 60 seconds, expiry/restart invalidation, `Cache-Control: private, no-store`. **Observability:** existing endpoint metrics only, no raw rules/roles in logs. **RTL / i18n:** none at the endpoint.

#### Scenario: No rules returns all creation types
- **WHEN** the policy is absent
- **THEN** the object contains all five type values and `restrictedSchemaIds: []`

#### Scenario: Roles affect only the new permission field
- **WHEN** users with and without a required role request the same configured UI-feature baseline
- **THEN** their permission objects differ but `config.enabledUiFeatures` does not

#### Scenario: An explicit baseline is not filtered
- **WHEN** `ENABLED_UI_FEATURES=header,custom-apps` and custom-app creation is denied
- **THEN** `config.enabledUiFeatures` remains `["header", "custom-apps"]`

#### Scenario: The default baseline stays null
- **WHEN** `ENABLED_UI_FEATURES` is unset and creation is restricted
- **THEN** `config.enabledUiFeatures` remains null and only the new permission object carries creation restrictions

#### Scenario: No role map is disclosed
- **WHEN** any client-config response is serialized
- **THEN** it contains no policy role names or raw policy maps

#### Scenario: Generated client preserves the strong contract
- **WHEN** OpenAPI and the client are regenerated
- **THEN** the permission object and arrays are non-optional and typed, and `npm run openapi:check` passes

### Requirement: client-config exposes additionalContentLocales

`GET /api/v1/client-config` SHALL include one more `visibility='client'` field under `config`: `additionalContentLocales: string[]`. It is sourced from the `content.additionalLocales` registry entry (`ADDITIONAL_CONTENT_LOCALES`, falling back to the deprecated `AVAILABLE_LOCALES`), with default `[]`. The field is added to the response `client-config-endpoint` already returns. The endpoint's path, query parameters, authorization (none required) and cache key/TTL are unchanged, so the field is cached and invalidated together with the rest of the response.

`CLIENT_CONFIG_MAPPINGS` (`apps/chat-api/src/app-config/client-config.mapper.ts`) SHALL map `content.additionalLocales` to `additionalContentLocales`. An array value passes through, and anything else becomes `[]`. The empty default SHALL be added to the mapper's default config object. `ClientConfigResponseDto` (`apps/chat-api/src/app-config/dto/client-config-response.dto.ts`) SHALL add an `@ApiProperty({ type: [String] })` field `additionalContentLocales!: string[]`, so the generated `@epam/ai-dial-chat-api-client` types it concretely.

**Generated client impact:** `operationId` `getClientConfig` is unchanged, and its response type's `config` property gains `additionalContentLocales: string[]`. The request DTO is unchanged. Frontend callers keep using the normal (non-`Raw`) generated method.

**RTL impact:** none. **i18n impact:** none; values are locale codes.

Example response (abridged):

```json
GET /api/v1/client-config?appId=ai-dial-chat
200 OK
{
  "config": {
    "additionalContentLocales": ["de", "fr-FR"]
  }
}
```

#### Scenario: Empty list returned when unconfigured

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called and neither `ADDITIONAL_CONTENT_LOCALES` nor `AVAILABLE_LOCALES` is set
- **THEN** the response includes `config.additionalContentLocales: []`

#### Scenario: Operator-configured locales are returned canonicalised

- **WHEN** `ADDITIONAL_CONTENT_LOCALES=de,fr-fr` is set
- **THEN** the response includes `config.additionalContentLocales: ["de", "fr-FR"]`

#### Scenario: Registry-coverage test accepts the new key

- **WHEN** the client-config mapper coverage test (`apps/chat-api/src/app-config/tests/client-config.mapper.spec.ts`) runs
- **THEN** `content.additionalLocales` has exactly one mapping entry, and `additionalContentLocales` is written by no other entry

#### Scenario: Generated client type includes the new field

- **WHEN** `npm run openapi` is run
- **THEN** the generated `ClientConfigDto` type includes `additionalContentLocales: string[]`, and `npm run openapi:check` passes

### Requirement: client-config exposes model catalog availability

`GET /api/v1/client-config` SHALL include `config.modelCatalogAvailable: boolean`. It is `true` when `MODEL_CATALOG_API_KEY` is configured (non-blank after trimming) and `false` otherwise. A frontend can then decide whether to call `GET /api/v1/model-catalog` without probing it (see the `model-catalog` capability).

- `AppConfigService.getClientConfig` (`apps/chat-api/src/app-config/app-config.service.ts`) SHALL assemble the field itself from `ConfigService`, as it does `aiTextRefinementAvailable`. The field is not a config-registry key and has no entry in the mapping module (`apps/chat-api/src/app-config/client-config.mapper.ts`). `MappedClientConfig` SHALL omit it, and the mapper spec's list of service-assembled fields SHALL include it.
- The service SHALL decide availability with the same key-resolution helper as the catalog service, so the flag and the route can never disagree.
- The field SHALL be emitted on every response. It SHALL be appended after `catalogCreationPermissions`, so every existing field keeps its position.
- `ClientConfigDto` SHALL declare it with `@ApiPropertyOptional({ type: Boolean })` and a description stating that a missing value means unavailable, so a client generated against this BFF tolerates an older BFF. The generated `ClientConfigDto` type in `@epam/ai-dial-chat-api-client` gains `modelCatalogAvailable?: boolean`. No frontend caller in `apps/chat` reads it.
- The value SHALL NOT vary by user, role or `appId`, and SHALL never carry the key. It is cached as part of the existing client-config entry (60-second TTL, unchanged key). The key is read at boot, so no invalidation is needed.
- No i18n string, UI, RTL impact or feature gate is introduced.

#### Scenario: Key configured

- **GIVEN** `MODEL_CATALOG_API_KEY=catalog-key`
- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called
- **THEN** `response.config.modelCatalogAvailable` is `true` and no field of the response contains `catalog-key`

#### Scenario: Key unset or blank

- **GIVEN** `MODEL_CATALOG_API_KEY` is unset, or is `"  "`
- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called
- **THEN** `response.config.modelCatalogAvailable` is `false`

#### Scenario: Field order keeps existing positions

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called with all providers returning `undefined`
- **THEN** `Object.keys(response.config)` equals the previous list with `modelCatalogAvailable` appended after `catalogCreationPermissions`

#### Scenario: DIAL_API_KEY does not affect the flag

- **GIVEN** `DIAL_API_KEY` is set and `MODEL_CATALOG_API_KEY` is unset
- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called
- **THEN** `response.config.modelCatalogAvailable` is `false`

### Requirement: client-config exposes the themes base URL

`GET /api/v1/client-config` SHALL include `config.themesBaseUrl: string` when `THEMES_PUBLIC_URL` is configured: the value trimmed, without trailing slashes. It SHALL be omitted when the variable is unset or blank. `THEMES_CONFIG_URL` SHALL never be exposed: it is the address `chat-api` fetches themes from and is often in-cluster (for example `http://dial-themes`), so it does not match the public host that absolute `icon_url` values name. DIAL can list one theme icon in two forms — a theme-relative name (`gpt4.svg`) and an absolute URL on the themes host — and a browser fetches each URL separately, so the frontend uses this value to load both forms through one `GET /api/themes/icon` URL.

- `AppConfigService.getClientConfig` (`apps/chat-api/src/app-config/app-config.service.ts`) SHALL assemble the field itself from `ConfigService`, as it does `modelCatalogAvailable`. `MappedClientConfig` SHALL omit it, and the mapper spec's list of service-assembled fields SHALL include it. It is appended last, so every existing field keeps its position, and a response without it keeps the previous key list.
- `ClientConfigDto` SHALL declare it with `@ApiPropertyOptional({ type: String })`. The generated `ClientConfigDto` in `@epam/ai-dial-chat-api-client` gains `themesBaseUrl?: string`.
- The value SHALL NOT vary by user, role or `appId`. It is cached as part of the existing client-config entry (60-second TTL, unchanged key).
- In `apps/chat`, `resolveCatalogIconUrl` (`apps/chat/src/utils/icon-path.ts`) SHALL map an absolute icon URL of the form `<themesBaseUrl>/<name>`, where `<name>` matches the icon proxy's `^[a-zA-Z0-9_.-]+$`, to `/api/themes/icon?iconName=<name>`. Every other absolute URL, and every URL while the base URL is unknown, is returned unchanged. Deployment, toolset, conversation and usage icons resolve through `useResolveCatalogIconUrl` (`apps/chat/src/hooks/catalog/useResolveCatalogIconUrl.ts`) or the catalog mapper's `themesBaseUrl` option. Only the displayed URL changes; the stored `icon_url` and the value an editor saves are untouched.
- No i18n string, UI, RTL impact or feature gate is introduced.

#### Scenario: Themes URL configured

- **GIVEN** `THEMES_CONFIG_URL=http://dial-themes` and `THEMES_PUBLIC_URL=https://themes.example.com/`
- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called
- **THEN** `response.config.themesBaseUrl` is `https://themes.example.com` and no field of the response contains `dial-themes`

#### Scenario: Themes URL unset or blank

- **GIVEN** `THEMES_PUBLIC_URL` is unset, or is `"  "`, whatever `THEMES_CONFIG_URL` is
- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called
- **THEN** `response.config` has no `themesBaseUrl` key

#### Scenario: Both forms of one icon load from one URL

- **GIVEN** `themesBaseUrl` is `https://themes.example.com`, one model lists `icon_url: gpt4.svg` and another `icon_url: https://themes.example.com/gpt4.svg`
- **WHEN** the catalog renders both
- **THEN** both icons use `/api/themes/icon?iconName=gpt4.svg`

### Requirement: The deployment declares the application identifiers it serves

The backend SHALL read `CLIENT_CONFIG_APP_IDS`, a comma-separated list of application identifiers declared on `ClientUiEnv` in `apps/chat-api/src/config/env/client-ui.env.ts`. Entries SHALL be trimmed, de-duplicated preserving order, and each SHALL match `^[a-z0-9][a-z0-9-]{0,62}$`. A non-matching entry SHALL fail startup with an `Environment validation failed:` message naming the variable. An absent, empty or blank value SHALL mean `["ai-dial-chat"]`. The list SHALL be at most 16 entries. Only `GET /api/v1/client-config` uses the list. Server-side feature evaluation (`FeatureGuard`, text refinement) SHALL keep evaluating with `appId` `ai-dial-chat`, because those gates protect Chat BFF endpoints whichever frontend a deployment serves.

**Feature flag:** Not gated. **RTL impact:** None. **i18n impact:** None. **Cache:** Defined by "GET /api/v1/client-config returns client-safe configuration"; `appId` is always a segment, and a mapped `appId` in managed `active` mode also adds its instance, revision and state. A served identifier MAY additionally be mapped to a Config Studio instance (`MANAGED_CONFIG_INSTANCES`, see `managed-config-runtime-reader`); a mapping for an identifier this list does not serve SHALL fail startup.

#### Scenario: Default serves only Chat

- **WHEN** `CLIENT_CONFIG_APP_IDS` is unset
- **THEN** `appId=ai-dial-chat` is accepted and `appId=launchpad` is `400 Bad Request`

#### Scenario: Invalid entry fails startup

- **WHEN** `CLIENT_CONFIG_APP_IDS=ai-dial-chat,Bad_Id`
- **THEN** environment validation fails and names `CLIENT_CONFIG_APP_IDS` without printing other environment values

#### Scenario: Transitional list

- **WHEN** a Launchpad deployment sets `CLIENT_CONFIG_APP_IDS=launchpad,ai-dial-chat` while older Launchpad builds still send the legacy `chat-ui`
- **THEN** both the old and the new builds receive `200 OK`

#### Scenario: Server-side gates keep the Chat contract

- **WHEN** a deployment sets `CLIENT_CONFIG_APP_IDS=launchpad` and a request reaches an endpoint protected by `FeatureGuard`
- **THEN** the feature is evaluated with `appId` `ai-dial-chat`, Chat's own identifier

### Requirement: client-config carries optional managed fields

In `MANAGED_CONFIG_MODE=active`, the response of `GET /api/v1/client-config` for an `appId` mapped to a Config Studio instance SHALL add these optional fields. Every existing field, its type, and its order SHALL be unchanged, and so SHALL `Cache-Control: private, no-store`. The added fields:

- `metadata.managed`, with:
  - `instanceId`;
  - `state`, one of `fresh`, `degraded`, `stale`, `unavailable`, `not_published`;
  - when the state is `fresh` or `degraded`, also `revisionId`, `schemaVersion`, and `publishedAt`.
- `metadata.nextRefreshAt`: an ISO instant. It SHALL be the earliest of the resolution time plus `MANAGED_CONFIG_CLIENT_REFRESH_SECONDS`, the next window boundary of an active managed feature, and the snapshot's staleness expiry.
- `appConfig`, only for an `appId` other than `ai-dial-chat` with a usable snapshot (see `managed-config-activation`). It is `{ schemaVersion, schemaSha256, revisionId, publishedAt, payload }`, where `payload` is an arbitrary JSON object.

In modes `off` and `shadow`, and for an unmapped `appId`, none of these fields SHALL be present. The fields SHALL NOT carry operator identities, publication reasons, revision hashes other than `schemaSha256` in `appConfig`, roles, policy definitions of features, or credentials.

Example request and response (`active`, `ai-dial-chat` → `chat-dev`, `welcomeScreen.description` active):

```http
GET /api/v1/client-config?appId=ai-dial-chat
200 OK
Cache-Control: private, no-store

{
  "appId": "ai-dial-chat",
  "features": { "usageLimitsControl": false },
  "config": { "welcomeScreenDescription": "Welcome", "...": "unchanged fields" },
  "metadata": {
    "resolvedAt": "2026-11-20T10:00:00.000Z",
    "cacheTtlSeconds": 60,
    "nextRefreshAt": "2026-11-20T10:02:00.000Z",
    "managed": {
      "instanceId": "chat-dev",
      "state": "fresh",
      "revisionId": "20261120T095500000Z-0123456789abcdef",
      "schemaVersion": "1.0.0",
      "publishedAt": "2026-11-20T09:55:00.000Z"
    }
  }
}
```

Foreign application (`launchpad` → `launchpad-dev`):

```json
{
  "appId": "launchpad",
  "features": { "...": "ai-dial-chat environment values" },
  "config": { "...": "ai-dial-chat environment values" },
  "appConfig": {
    "schemaVersion": "2.0.0",
    "schemaSha256": "4f1c…",
    "revisionId": "20261120T090000000Z-fedcba9876543210",
    "publishedAt": "2026-11-20T09:00:00.000Z",
    "payload": { "blocks": [{ "id": "news" }] }
  },
  "metadata": {
    "resolvedAt": "…",
    "cacheTtlSeconds": 60,
    "nextRefreshAt": "…",
    "managed": { "instanceId": "launchpad-dev", "state": "fresh", "revisionId": "…", "schemaVersion": "2.0.0", "publishedAt": "…" }
  }
}
```

Errors are unchanged: `400` for a missing, malformed, repeated, or unserved `appId` or an undeclared query parameter. Managed failures never produce a 4xx or 5xx; they are reported through `metadata.managed.state`.

**Authorization:** Unchanged: public, works before authentication. **Generated-client impact:** `operationId` `getClientConfig` and the normal generated method are unchanged. `ClientConfigMetadataDto` gains optional `nextRefreshAt` and `managed` (`ClientConfigManagedMetadataDto`, with a string enum `ManagedConfigState`). `ClientConfigResponseDto` gains optional `appConfig` (`ClientAppConfigDto`, with `payload` typed as a free-form object). They are regenerated in `libs/chat-api-client/openapi.json`. **Feature flag:** Not gated through `ENABLED_FEATURES`. **RTL impact:** None. **i18n impact:** None. **Cache:** As in "GET /api/v1/client-config returns client-safe configuration".

#### Scenario: Off mode has no managed fields

- **WHEN** `MANAGED_CONFIG_MODE` is unset
- **THEN** the response contains neither `metadata.managed`, `metadata.nextRefreshAt`, nor `appConfig`

#### Scenario: Unusable state carries no revision

- **WHEN** the mode is `active` and the mapped instance is `unavailable`
- **THEN** `metadata.managed` is `{ "instanceId": "chat-dev", "state": "unavailable" }`

#### Scenario: Chat never receives appConfig

- **WHEN** `appId=ai-dial-chat` is served from a fresh snapshot
- **THEN** the response has no `appConfig`

#### Scenario: Refresh hint follows the next boundary

- **WHEN** `MANAGED_CONFIG_CLIENT_REFRESH_SECONDS=120` and an active managed feature's `endsAt` is 45 s after resolution
- **THEN** `metadata.nextRefreshAt` is the `endsAt` instant

#### Scenario: Generated client exposes the optional fields

- **WHEN** `npm run openapi` runs
- **THEN** the generated `ClientConfigResponseDto` has optional `appConfig`, and `ClientConfigMetadataDto` has optional `nextRefreshAt` and `managed`

### Requirement: The legacy chat-ui identifier is an alias of ai-dial-chat

`ai-dial-chat` SHALL be Chat's application identifier, defined once as `CHAT_APP_ID` in `apps/chat-api/src/config/env/app-ids.ts`. The former identifier `chat-ui` (`LEGACY_CHAT_APP_ID`) SHALL be a deprecated alias. Wherever an application identifier is read, `chat-ui` SHALL be replaced with `ai-dial-chat` before any other check:

- the `appId` query parameter of `GET /api/v1/client-config`, before the served-identifier check, the cache key, and the managed view;
- each entry of `CLIENT_CONFIG_APP_IDS`, before de-duplication;
- the application side of each `MANAGED_CONFIG_INSTANCES` pair, before the cross-variable checks.

A response to either identifier SHALL be identical and SHALL carry `"appId": "ai-dial-chat"`. Listing both identifiers in `CLIENT_CONFIG_APP_IDS` SHALL serve one identifier. Mapping both in `MANAGED_CONFIG_INSTANCES` SHALL fail startup with the existing duplicate-mapping message. The alias SHALL NOT apply to a Config Studio snapshot: a snapshot whose `appId` is `chat-ui`, read for `ai-dial-chat`, SHALL be rejected with `identity_mismatch`. No other identifier has an alias.

**Feature flag:** Not gated. **RTL impact:** None. **i18n impact:** None. **Generated client:** unchanged operations and types (`getClientConfig`); only the OpenAPI examples change.

#### Scenario: Legacy request

- **WHEN** a caller requests `GET /api/v1/client-config?appId=chat-ui` with default settings
- **THEN** the response is `200 OK` with `"appId": "ai-dial-chat"` and the same body as `appId=ai-dial-chat` for the same identity and roles

#### Scenario: Legacy list entry

- **WHEN** `CLIENT_CONFIG_APP_IDS=launchpad,chat-ui`
- **THEN** the deployment serves `launchpad` and `ai-dial-chat`, and `appId=chat-ui` is accepted

#### Scenario: Both spellings listed

- **WHEN** `CLIENT_CONFIG_APP_IDS=chat-ui,ai-dial-chat`
- **THEN** the deployment serves exactly one identifier, `ai-dial-chat`

#### Scenario: Both spellings mapped

- **WHEN** `MANAGED_CONFIG_MODE=shadow` and `MANAGED_CONFIG_INSTANCES=chat-ui=chat-dev,ai-dial-chat=chat-prod`
- **THEN** startup fails with "MANAGED_CONFIG_INSTANCES maps an application identifier twice"

#### Scenario: Legacy mapping

- **WHEN** `MANAGED_CONFIG_INSTANCES=chat-ui=ai-dial-chat` in mode `shadow`
- **THEN** the instance `ai-dial-chat` is read for the identifier `ai-dial-chat`

#### Scenario: Snapshot with the legacy identifier

- **WHEN** the mapped instance returns a snapshot whose `appId` is `chat-ui`
- **THEN** the snapshot is rejected with `identity_mismatch` and the previous snapshot, if any, is kept

### Requirement: Client config publishes the project context count

`GET /api/v1/client-config` SHALL return the positive integer `config.projectContextMaxFiles` from `PROJECT_CONTEXT_MAX_FILES`. The normal generated `getClientConfig` method exposes the optional field for compatibility with older servers. Chat passes the resolved count to the create and edit forms.

#### Scenario: Configured count reaches the editor

- **WHEN** chat-api starts with `PROJECT_CONTEXT_MAX_FILES=500`
- **THEN** client config reports `projectContextMaxFiles: 500`.

### Requirement: App config service specs are organized per concern

The cases of `AppConfigService` SHALL live in per-concern spec files in `apps/chat-api/src/app-config/tests/`:

| File | Cases |
| --- | --- |
| `app-config.service.client-config.spec.ts` | `getClientConfig` fields other than served application identifiers, catalog creation permissions and the caching and ordering cases |
| `app-config.service.served-applications.spec.ts` | `getClientConfig` › served application identifiers |
| `app-config.service.client-config-caching.spec.ts` | `getClientConfig` caching per role set, resolution and key order, and value mapping |
| `app-config.service.catalog-permissions.spec.ts` | `getClientConfig` › `catalogCreationPermissions` |
| `app-config.service.flags.spec.ts` | `isEnabled`, `resolveValue`, deployment role gate |
| `app-config.service.managed.spec.ts` | managed classification, managed view capture |

A slice of the cut `getClientConfig` describe SHALL keep the `AppConfigService › getClientConfig` chain, so full test names are unchanged. Shared constants and the service factory SHALL live in `app-config-service.fixtures.ts`, and every function it exports SHALL declare its return type.

Splitting SHALL NOT drop, rename or weaken a case.

#### Scenario: Each file passes alone

- **WHEN** any one of the six files runs on its own
- **THEN** all of its cases pass

### Requirement: client-config exposes publicationFilterSources

`GET /api/v1/client-config` SHALL include an additional `visibility='client'` key under `config`: `publicationFilterSources: string[]` (sourced from `EnvironmentVariables.PUBLICATION_FILTER_SOURCES` via the `publish.publicationFilterSources` registry entry, default `['title', 'role', 'dial_roles']`) — added to the same cached response `client-config-endpoint` already returns, with no change to the endpoint's existing path, query parameters, authorization (none required), or cache key/TTL. The field SHALL be mapped immediately before `additionalContentLocales`, where it was before #9975, so `Object.keys(response.config)` keeps every other field in its current order. The value is returned whatever `features.orgUnitsEnabled` resolves to; the client decides whether to use it.

`ClientConfigResponseDto.config` (`apps/chat-api/src/app-config/dto/client-config-response.dto.ts`) SHALL add an `@ApiProperty` field for `publicationFilterSources: string[]` so the generated `@epam/ai-dial-chat-api-client` types it concretely.

**Generated client impact:** `operationId` `getClientConfig` is unchanged; its response type's `config` property gains `publicationFilterSources: string[]`. Request DTO unchanged. Frontend callers continue to use the normal (non-`Raw`) generated method.

**RTL impact:** None. **i18n impact:** None — values are raw claim/category strings, not localized copy.

#### Scenario: Default sources returned when unconfigured

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called and `PUBLICATION_FILTER_SOURCES` is unset
- **THEN** the response includes `config.publicationFilterSources: ["title", "role", "dial_roles"]`

#### Scenario: Operator-configured sources are returned

- **WHEN** `PUBLICATION_FILTER_SOURCES=roles,department` is set
- **THEN** the response includes `config.publicationFilterSources: ["roles", "department"]`

#### Scenario: Generated client type includes the new field

- **WHEN** `npm run openapi` is run
- **THEN** the generated `ClientConfigDto` type (the `config` property of `ClientConfigResponseDto`) includes `publicationFilterSources: string[]`

### Requirement: Frontend AppConfigContext exposes publicationFilterSources with a safe default

`AppConfigContext.tsx`'s `AppConfigState.config` SHALL gain `publicationFilterSources: string[]`, initialized in `INITIAL_STATE` and on fetch failure to a new `DEFAULT_PUBLICATION_FILTER_SOURCES = ['title', 'role', 'dial_roles']` constant (mirroring `DEFAULT_FILE_MANAGER_TABS`'s existing pattern), and populated in `loadConfig` from `response.config?.publicationFilterSources ?? DEFAULT_PUBLICATION_FILTER_SOURCES`. Consumers (`PublishConversationPanelContainer`, `PublishProjectPanelContainer`, `CatalogView`, `ResourceSavePanelContainer`) SHALL read this value via `useAppConfig().config.publicationFilterSources` to populate `ruleSourceOptions`, rather than hardcoding a list.

#### Scenario: Source list is available before the panel opens

- **WHEN** `AppConfigProvider` has resolved its initial fetch
- **THEN** `useAppConfig().config.publicationFilterSources` reflects the value returned by `GET /api/v1/client-config`

#### Scenario: Config fetch failure still yields a usable default

- **WHEN** `getClientConfig` rejects (network error)
- **THEN** `useAppConfig().config.publicationFilterSources` remains `DEFAULT_PUBLICATION_FILTER_SOURCES`, so the access-rules source picker is never left with zero options

### Requirement: The chat app decides once whether publication access rules are enabled

`apps/chat/src/context/AppConfigContext.tsx` SHALL export `usePublishAccessRulesEnabled(): boolean` next to `useFeatureFlag`. It SHALL return `true` only when `useAppConfig().status` is `UserConfigStatus.Ready` and `features.orgUnitsEnabled` is not `true`. Every publish surface (`CatalogView`, `PublishConversationPanelContainer`, `PublishProjectPanelContainer`, `ResourceSavePanelContainer`) SHALL use this hook rather than reading the flag itself, so the rule "org units or access rules, never both" lives in one place. The hook only derives a value from `AppConfigContext`; it adds no state and no context. `useFeatureFlag` returns `false` while the config is not ready, so a bare `!useFeatureFlag('orgUnitsEnabled')` would wrongly offer rules during loading or after a failed load; the hook therefore checks `status` explicitly.

**Feature gate:** the existing `features.orgUnitsEnabled` registry key (env `ORG_UNITS_ENABLED`, local-only, default `false`, evaluated per user by the BFF), inverted. No `ENABLED_FEATURES` key is added.

#### Scenario: Org units off and config ready
- **WHEN** the client config is `Ready` and `features.orgUnitsEnabled` is `false`
- **THEN** `usePublishAccessRulesEnabled()` returns `true`

#### Scenario: Org units on
- **WHEN** the client config is `Ready` and `features.orgUnitsEnabled` is `true`
- **THEN** `usePublishAccessRulesEnabled()` returns `false`

#### Scenario: Config loading or failed
- **WHEN** the client config status is `Loading` or `Error`
- **THEN** `usePublishAccessRulesEnabled()` returns `false`

### Requirement: Mapping defaults come from the registry through the mapping entries

`createDefaultClientConfig` in `apps/chat-api/src/app-config/client-config.mapper.ts` SHALL contain no per-field default literal. It SHALL build a fresh `MappedClientConfig` on each call by applying every `CLIENT_CONFIG_MAPPINGS` entry, in table order, to the `defaultValue` of the matching `CONFIG_DEFINITIONS` entry. The conversion SHALL be the same one `AppConfigService.getClientConfig` runs, with:

- an empty `appVersion`;
- a `warn` callback that logs nothing;
- an empty set of extra onboarding hint targets.

The result SHALL deep-equal the per-field object the module returned before this change, and SHALL have the same `Object.keys` order. `CLIENT_CONFIG_MAPPINGS` SHALL be ordered so that this holds. Each call SHALL return new arrays and objects, as before.

Each of the following defaults SHALL be declared once in `apps/chat-api/src/app-config/config-registry/client-config-defaults.ts`. Both the registry `defaultValue` and the mapping entry's wrong-shape fallback SHALL import it:

- the transcription size limit, `5 * 1024 * 1024`;
- the attachment size limit, `536_870_912`;
- the usage-limit warning threshold, `75`;
- the publication filter sources, `['title', 'role', 'dial_roles']`.

This requirement SHALL NOT change any field of the `GET /api/v1/client-config` response, its order, the OpenAPI document, or the generated `@epam/ai-dial-chat-api-client` types.

#### Scenario: Derived defaults match the former literal

- **WHEN** `createDefaultClientConfig()` is called
- **THEN** its result deep-equals the former literal defaults, with the same key order, starting with `activeEventId` and ending with `projectContextAllowedExtensions`

#### Scenario: A new mapped key needs no separate default

- **WHEN** a developer adds a client-visible registry key with a `defaultValue` and its `CLIENT_CONFIG_MAPPINGS` entry
- **THEN** `createDefaultClientConfig()` includes that field, converted from the registry default, with no other edit to the mapper

#### Scenario: Response order is unchanged

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called with all providers returning `undefined`
- **THEN** `Object.keys(response.config)` lists the same fields in the same order as before this change
