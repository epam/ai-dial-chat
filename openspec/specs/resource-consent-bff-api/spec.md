# resource-consent-bff-api Specification

## Purpose

Lets Chat read an application's resource-consent status and record the user's consent to the application's star (`*`) with the user's own token, through the BFF, so the client never talks to DIAL Core's `/v1/consent` directly.

## Requirements

### Requirement: BFF reads an application's resource-consent status

The backend SHALL expose `GET /api/v1/consent/{appId}` in a new `consent` domain (`apps/chat-api/src/consent/`). `{appId}` is the application id as **one path segment** with its slashes percent-encoded (`%2F`), validated with `@IsPlainDialResourceId()` (`apps/chat-api/src/common/validators/dial-resource-id.validator.ts`), which rejects `.`/`..` segments, encoded forms included, and forbidden characters. The backend SHALL call DIAL Core `GET /v1/consent/{id}` through the shared SDK client (`requestUserConsent` on `DialClientService`) with the session user's own access token, forwarding the id with its slashes kept (`encodeDialResourcePath`, `apps/chat-api/src/common/utils/encode-dial-path.ts`).

The response SHALL carry only what the consent question needs: `accepted` (the deployment consent) and `resourceConsentStatus` with `adminConsented` and `entries` (`url`, `access`, `consented`, `covered`, `required`; each access list holds `read`/`write`). `consent.deployments` and `dependencyResourceConsentStatus` are not returned. The response SHALL be sent with `Cache-Control: private, no-store` and SHALL NOT be cached in the BFF: a consent can change at any moment, from this tab or another.

Example:

```
GET /api/v1/consent/applications%2Fpublic%2Fpg%2Ftest%2Froman%2Fscheduling-assistant__1.0.0

200
{
  "accepted": true,
  "resourceConsentStatus": {
    "adminConsented": false,
    "entries": [
      { "url": "*", "access": ["read", "write"], "consented": ["read", "write"], "covered": ["read", "write"], "required": false }
    ]
  }
}
```

Errors: `400` for an invalid `appId`; `401` with no valid BFF session; `403` when the `liveChatInteraction` feature resolves `false`; Core statuses mapped through `mapDialHttpStatus` (`apps/chat-api/src/common/dial/dial-error.mapper.ts`): Core `400`/`401`/`403`/`404` keep their status, Core `5xx` becomes `502`; `502` when Core answers `200` without a body; `503` when Core cannot be reached (`handleDialFetchError`).

Authorization: any signed-in user, acting only with their own token; whether the user may see the application is DIAL Core's decision. Gating: the endpoint SHALL use `FeatureGuard` with `FeatureKey.LiveChatInteraction` (`apps/chat-api/src/app-config/feature-flags/feature-key.enum.ts`), the flag that already gates the client channel; no new feature key or role.

Generated client: operationId `getResourceConsent`, path DTO `GetResourceConsentParamsDto`, response DTO `ResourceConsentDocumentDto` (classes, with `@ApiProperty` on every field). The frontend calls the normal (non-`Raw`) generated method through `getResourceConsent(appId)` in `apps/chat/src/server-api/consent.ts`.

#### Scenario: Status of an application without resource dependencies
- **WHEN** the frontend requests `GET /api/v1/consent/applications%2Fpublic%2Fpg%2Ftest%2Froman%2Fscheduling-assistant__1.0.0` and Core returns `resourceConsentStatus: { adminConsented: false, entries: [] }`
- **THEN** the backend calls Core `GET /v1/consent/applications/public/pg/test/roman/scheduling-assistant__1.0.0` with the user's bearer token and returns `200` with `accepted` and that `resourceConsentStatus`

#### Scenario: Path traversal in the application id is rejected
- **WHEN** the frontend requests `GET /api/v1/consent/applications%2Fpublic%2F..%2Fsecret`
- **THEN** the backend returns `400` and does not call Core

#### Scenario: Core refuses the user
- **WHEN** Core answers the consent read with `403`
- **THEN** the backend returns `403`

#### Scenario: Core is unreachable
- **WHEN** the upstream request fails without an HTTP response
- **THEN** the backend returns `503`

#### Scenario: Feature off
- **WHEN** `liveChatInteraction` resolves `false` for the user
- **THEN** the backend returns `403` and does not call Core

### Requirement: BFF records the user's consent to an application's star

The backend SHALL expose `POST /api/v1/consent/{appId}` with the same `{appId}` validation and encoding as the read. The request body (`GrantResourceConsentDto`) SHALL be `{ "access": ("read" | "write")[] }`: non-empty, unique values, each one of the `ResourceAccess` enum members. The backend SHALL call Core `POST /v1/consent/{id}` (`acceptUserConsent`) with the session user's own token and the body `{ "resourceConsent": { "entries": [{ "url": "*", "access": <access> }] } }`. The backend SHALL only ever post the star entry: the client can name neither an explicit entry nor the deployment `consent`.

The backend SHALL answer `204` with an empty body when Core accepts the consent (Core answers `200` with an empty body). It SHALL apply the global `CsrfGuard` and SHALL NOT log the access token or the request body beyond the sanitised `appId` and the access list.

Example:

```
POST /api/v1/consent/applications%2Fpublic%2Fpg%2Ftest%2Froman%2Fscheduling-assistant__1.0.0
{ "access": ["read", "write"] }

204
```

Errors: `400` for an invalid `appId` or body, and for Core `400` (for example rights the application does not allow); `401`; `403` when the feature is off, and for Core `403` (`Only a user can consent to resources`, `Forbidden deployment: <id>`); `404` from Core; `502` for Core `5xx`; `503` when Core cannot be reached.

Generated client: operationId `grantResourceConsent`, path DTO `GetResourceConsentParamsDto`, body DTO `GrantResourceConsentDto`, no response body. The frontend calls the normal generated method through `grantResourceConsent(appId, access)` in `apps/chat/src/server-api/consent.ts`.

#### Scenario: Consent recorded
- **WHEN** the frontend posts `{ "access": ["read", "write"] }` for a valid `appId`
- **THEN** the backend calls Core with `{ resourceConsent: { entries: [{ url: "*", access: ["read", "write"] }] } }` and the user's bearer token, and returns `204`

#### Scenario: Empty access list rejected
- **WHEN** the frontend posts `{ "access": [] }`
- **THEN** the backend returns `400` and does not call Core

#### Scenario: Unknown access value rejected
- **WHEN** the frontend posts `{ "access": ["admin"] }`
- **THEN** the backend returns `400` and does not call Core

#### Scenario: Extra body fields rejected
- **WHEN** the frontend posts `{ "access": ["read"], "consent": {} }`
- **THEN** the global validation pipe returns `400` and does not call Core

#### Scenario: Missing CSRF token
- **WHEN** the POST is sent without a valid `X-CSRF-Token`
- **THEN** the backend returns `403` via the global `CsrfGuard`

#### Scenario: Core rejects the consent
- **WHEN** Core answers the consent write with `403`
- **THEN** the backend returns `403` and the response body carries no upstream token or cookie data
