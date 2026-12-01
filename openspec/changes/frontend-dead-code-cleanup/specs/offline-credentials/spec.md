## MODIFIED Requirements

### Requirement: Offline-credentials signout endpoint

The system SHALL expose `POST /api/v1/offline-credentials/signout`, proxying DIAL Core's `POST /v1/user/offline-credentials/signout` via `DialClientService` using the session user's bearer access token, with **no request body**. A valid session and at least one of `scheduledTasksEnabled` or `liveChatInteraction` SHALL be required (per-handler feature-guard placement, mirroring the `signin` handler). Responses SHALL be `Cache-Control: private, no-store`.

DIAL Core answers `200` with a boolean that says whether it deleted a stored grant. A `200 false` (no grant stored for the user) and a DIAL Core `404` SHALL both be treated as **idempotent success** (there was no grant left to revoke), mirroring `ExternalServicesService.signOut`'s 404 handling. Any other Core error SHALL map through the domain's existing `mapDialHttpStatus`/`handleDialFetchError` discipline. The authorization token SHALL never be logged.

Generated-client impact: the endpoint adds OpenAPI operationId **`signOutOfflineCredentials`** (SDK method on `OfflineCredentialsApi`), no request DTO, response DTO `OfflineCredentialsAuthResultDto` — consumed by the frontend through the normal (non-`Raw`) generated method on the configured `offlineCredentialsApi` instance from `apps/chat/src/server-api/api-client.ts`, which `apps/chat/src/hooks/offlineCredentials/useOfflineCredentialsAuth.ts` passes to `useOfflineCredentialsAuth` in `@epam/ai-dial-chat-hooks` as `offlineCredentialsClient`. `apps/chat/src/server-api/offline-credentials.ts` SHALL NOT export a sign-out wrapper, because no caller would use it. No `ApiEndpoints` enum entry (generated-client domain).

#### Scenario: Connected user signs out

- **WHEN** a session-authenticated user with `scheduledTasksEnabled` calls `POST /api/v1/offline-credentials/signout` with no body and DIAL Core revokes the grant and responds `200`
- **THEN** the endpoint returns `200` with `{ "success": true }`

#### Scenario: No session

- **WHEN** the caller has no valid session cookie
- **THEN** the endpoint returns `401` before invoking DIAL Core

#### Scenario: Feature disabled

- **WHEN** neither `scheduledTasksEnabled` nor `liveChatInteraction` is enabled for the caller
- **THEN** the endpoint returns `403`

#### Scenario: Core 200 false is idempotent success

- **WHEN** DIAL Core responds `200` with `false` (no grant stored for the user)
- **THEN** the endpoint returns `200` with `{ "success": true }` — not an error status

#### Scenario: Core 404 is idempotent success

- **WHEN** DIAL Core responds `404`
- **THEN** the endpoint returns `200` with `{ "success": true }` — not an error status

#### Scenario: Core error maps to 502

- **WHEN** DIAL Core responds with an error other than `404`
- **THEN** the endpoint returns `502` with the domain's standard error mapping

#### Scenario: Core unreachable

- **WHEN** DIAL Core is unreachable
- **THEN** the endpoint returns `503`

### Requirement: Offline-credentials generated client

The application SHALL use the normal (non-`Raw`) generated `OfflineCredentialsApi.getOfflineCredentials`, `OfflineCredentialsApi.signInOfflineCredentials`, and `OfflineCredentialsApi.signOutOfflineCredentials` methods. App code SHALL call `getOfflineCredentials` and `signInOfflineCredentials` through the thin wrappers in `apps/chat/src/server-api/offline-credentials.ts`. The shared `@epam/ai-dial-chat-hooks` offline-credentials hooks SHALL call `getOfflineCredentials` and `signOutOfflineCredentials` on the configured `offlineCredentialsApi` instance from `apps/chat/src/server-api/api-client.ts`, which the app passes in as `offlineCredentialsClient`. The wrapper module SHALL export only the wrappers that app code calls. The contract SHALL use `GetOfflineCredentialsResponseDto`, `OfflineCredentialsSigninBodyDto`, and `OfflineCredentialsAuthResultDto`; transport configuration and auth SHALL remain at the application edge.

#### Scenario: OAuth request uses the generated contract
- **WHEN** the callback submits `{ "code": "authorization-code", "redirectUri": "https://chat.example.com/auth/toolset-signin" }`
- **THEN** the app adapter calls the generated `signInOfflineCredentials` operation and receives `{ "success": true }` on HTTP 200

#### Scenario: Sign-out uses the configured client passed to the shared hook
- **WHEN** the user confirms Log out for offline credentials
- **THEN** `useOfflineCredentialsAuth` from `@epam/ai-dial-chat-hooks` calls `signOutOfflineCredentials()` on the `offlineCredentialsApi` instance that `apps/chat/src/hooks/offlineCredentials/useOfflineCredentialsAuth.ts` passes in
- **AND** `apps/chat/src/server-api/offline-credentials.ts` exports `getOfflineCredentials` and `signInOfflineCredentials` and no sign-out wrapper
