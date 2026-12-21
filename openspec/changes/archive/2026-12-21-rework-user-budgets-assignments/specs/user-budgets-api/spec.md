# Spec Delta

## MODIFIED Requirements

### Requirement: Default budget endpoint

The BFF SHALL expose `PUT /api/v1/user/budgets/default` to set, replace or clear the signed-in user's default budget, the budget DIAL Core charges when a call names none and the default lies in the call's cost object.

The endpoint is **deprecated** and kept only for other hosts of the BFF: its OpenAPI operation SHALL be marked `deprecated: true` (so the generated client marks `putUserDefaultBudget` deprecated), and its behaviour below is unchanged. This app SHALL NOT call it: the Chats budget is stored as `chat.budget` in the user config (capability `user-config-api`, `PATCH /api/v1/user-config/budgets`), and the Settings Save no longer changes DIAL Core's default budget, which stays the last fallback of the Chats budget and of the Scheduled tasks default.

The endpoint:

- MUST require a valid BFF session cookie and, as a state-changing request, the same CSRF protection as the other `PUT` routes
- MUST accept the JSON body `{ "budget": "<costObject>/<id>" }` to set the default, or `{ "budget": null }` to clear it, validated before any upstream call: `budget` SHALL be present, SHALL be `null` or a string of 1 to 256 characters without control or surrogate characters (the repository's shared display-name rule), and unknown body properties SHALL be rejected; a violation SHALL return `400`
- MUST proxy to `PUT <DIAL_CORE_URL>/v1/user/budgets/default` through the SDK method `putUserDefaultBudget({ headers, body })` with the session access token, forwarding the budget string without rewriting it
- SHALL return `200 OK` with a `DefaultBudgetResponseDto` body `{ "budget": "<id>" }`, or `{ "budget": null }` when the default is cleared or none is set (DIAL Core answers an explicit `null`, forwarded as received)
- MUST pass DIAL Core's `400` ("You hold no budget <id>") through with its message, since the text is about the caller's own request; MUST withhold upstream text for `401` and `403`
- MUST NOT cache and MUST set `Cache-Control: private, no-store`
- Controller handler name / OpenAPI operationId: **`putUserDefaultBudget`** → generated client method `putUserDefaultBudget({ updateDefaultBudgetRequestDto })`; request DTO `UpdateDefaultBudgetRequestDto`, response DTO `DefaultBudgetResponseDto`; frontend callers use the normal (non-`Raw`) method

There SHALL be no BFF route for `GET /v1/user/budgets/default`: its only field is already `defaultBudget` in the discovery response.

**Example request** `PUT /api/v1/user/budgets/default` with body `{ "budget": "ORG/research" }` → `200 { "budget": "ORG/research" }`. With body `{ "budget": null }` → `200 { "budget": null }`.

#### Scenario: Set the default

- **WHEN** a signed-in user sends `{ "budget": "ORG/research" }` and DIAL Core accepts it
- **THEN** the BFF returns `200` with DIAL Core's body `{ "budget": "ORG/research" }`; that a following `GET /api/v1/user/budgets` reports it as default is DIAL Core's behavior, which the BFF passes through

#### Scenario: Clear the default

- **WHEN** a signed-in user sends `{ "budget": null }`
- **THEN** the BFF calls DIAL Core with a null budget and returns `200` with DIAL Core's body `{ "budget": null }`

#### Scenario: Budget the user does not hold

- **WHEN** DIAL Core answers `400` with "You hold no budget ORG/other"
- **THEN** the BFF returns `400` carrying DIAL Core's message unchanged and adds no detail of its own (DIAL Core words the message the same for any id the caller does not hold)

#### Scenario: Malformed body is rejected locally

- **WHEN** the body is `{}`, `{ "budget": 7 }`, `{ "budget": "" }`, a string over 256 characters, a string containing a newline, or has an extra property
- **THEN** the BFF returns `400` from validation and makes no DIAL Core call

#### Scenario: Missing CSRF token

- **WHEN** the request carries a session cookie but no valid CSRF token
- **THEN** the application-wide CSRF guard rejects it as it rejects every other state-changing request, and no DIAL Core call is made (the route adds no CSRF code of its own)

#### Scenario: Unauthenticated request is rejected

- **WHEN** `PUT /api/v1/user/budgets/default` is sent without a valid session cookie
- **THEN** the BFF returns `401` and makes no DIAL Core call

#### Scenario: Deprecated but still served

- **WHEN** the OpenAPI document is generated and another host calls `PUT /api/v1/user/budgets/default` with `{ "budget": "ORG/research" }`
- **THEN** the operation is marked deprecated, and the call is still proxied to DIAL Core and answered `200 { "budget": "ORG/research" }`

#### Scenario: Chat's Settings does not call it

- **WHEN** a user changes the Chats budget in Settings and saves
- **THEN** the app sends `PATCH /api/v1/user-config/budgets` and no `PUT /api/v1/user/budgets/default`
