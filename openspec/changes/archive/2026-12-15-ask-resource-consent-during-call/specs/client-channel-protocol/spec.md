## MODIFIED Requirements

### Requirement: BFF proxies report and unsubscribe operations

The backend SHALL expose `POST /api/v1/client-channel/report` and `POST /api/v1/client-channel/unsubscribe`, both requiring a valid channel id and both applying the standard global `CsrfGuard` (no `@Public()` exemption).

`POST /api/v1/client-channel/report`:
- Request header: `X-DIAL-CLIENT-CHANNEL-ID` (required).
- Request body (`ReportClientChannelDto`): `{ "id": string, "result": "success" | "denied" }`, validated with `class-validator`:
  - `id` is allowlisted to a safe opaque-id character set: letters, digits, dashes, underscores, dots, `%` and slashes. The `%` is required because a `toolset/signin` or `external-service/signin` event's `id` is a percent-encoded resource path, e.g. an application name containing spaces.
  - `id` is at most 1024 characters, so that a `resource/consent` id (`<asking application id>/<id chosen by the application>`, the application id percent-encoded) fits.
  - `result` is restricted to the enum.
- Response: `200` with an empty body on success (the handler returns `void`).
- Error codes:
  - `400` for an invalid or missing channel id, or a malformed body (an `id` over the length limit included);
  - `401` with no valid BFF session;
  - `403` when the `liveChatInteraction` flag resolves `false` (see below);
  - a Core error status mapped through the shared `mapDialHttpStatus` (`apps/chat-api/src/common/dial/dial-error.mapper.ts`): Core `400`/`401`/`403`/`404`/`409`/`429` keep their status, any Core `5xx` becomes `502`;
  - `503` when Core cannot be reached, via `handleDialFetchError`.

`POST /api/v1/client-channel/unsubscribe`:
- Request header: `X-DIAL-CLIENT-CHANNEL-ID` (required).
- Response: forwards Core's HTTP status unchanged with an empty body, including `200`/`204` on success, `404` when the channel is already gone, and Core's error statuses. The status is read from the HTTP response regardless of whether Core supplies an error body. Returns `503` when Core cannot be reached; local validation, session, and CSRF failures retain their usual responses.

Generated-client impact: both endpoints SHALL be exposed through the generated `@epam/ai-dial-chat-api-client` (non-streaming JSON request/response) with `operationIdFactory` names `reportClientChannel` / `unsubscribeClientChannel`; the frontend calls them through thin wrappers in `apps/chat/src/server-api/client-channel.ts`, following the same pattern as `apps/chat/src/server-api/toolsets.ts`.

#### Scenario: Report success
- **WHEN** the frontend posts `{ id: "<eventId>", result: "success" }` with a valid channel id
- **THEN** the backend forwards the RPC response to Core via `reportClientChannel` and returns `200`

#### Scenario: Report with missing channel id header
- **WHEN** `POST /api/v1/client-channel/report` is called without `X-DIAL-CLIENT-CHANNEL-ID`
- **THEN** the backend returns `400` and does not call Core

#### Scenario: Report with invalid characters in channel id
- **WHEN** the `X-DIAL-CLIENT-CHANNEL-ID` header value fails the allowlist validation
- **THEN** the backend returns `400` without forwarding the value to Core or writing it to logs verbatim

#### Scenario: Report with a percent-encoded event id
- **WHEN** the frontend posts `{ id: "applications/<bucket>/My%20App__1.0/1", result: "denied" }`, an `id` containing `%` from percent-encoded path segments
- **THEN** the `id` allowlist accepts it and the backend forwards the report to Core

#### Scenario: Report with a long consent event id
- **WHEN** the frontend posts a `resource/consent` id of 400 allowlisted characters (an application in a deep folder whose percent-encoded Cyrillic name takes most of it, followed by `/<uuid4>`)
- **THEN** the backend accepts it and forwards the report to Core

#### Scenario: Report with an id over the length limit
- **WHEN** the frontend posts an `id` of 1025 characters
- **THEN** the backend returns `400` and does not call Core

#### Scenario: Unsubscribe on a channel Core has already dropped
- **WHEN** `POST /api/v1/client-channel/unsubscribe` targets a channel id Core responds to with 404
- **THEN** the backend returns `404` to the frontend with an empty body

#### Scenario: Unsubscribe preserves an upstream error status
- **WHEN** Core responds to unsubscribe with an error HTTP status, even with an empty body
- **THEN** the backend returns that same HTTP status with an empty body instead of reporting success

#### Scenario: Unsubscribe cannot reach Core
- **WHEN** the upstream unsubscribe request fails without an HTTP response
- **THEN** the backend returns `503`

#### Scenario: CSRF token required
- **WHEN** any of the three client-channel endpoints is called without a valid `X-CSRF-Token` header
- **THEN** the backend returns `403` via the existing global `CsrfGuard`, identical to other mutating endpoints
