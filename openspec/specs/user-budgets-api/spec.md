# user-budgets-api Specification

## Purpose

The authenticated budget-discovery and default-budget endpoints of the chat BFF: they let the browser list the DIAL Core spending budgets a signed-in user holds and set or clear the user's default budget. Both are thin, typed proxies of DIAL Core's own operations, so budget selection can be built on top of them.

## Requirements

### Requirement: Authenticated budget discovery endpoint

The BFF SHALL expose `GET /api/v1/user/budgets` returning the budgets the signed-in session user can indicate to DIAL Core with the `X-DIAL-BUDGET` header, together with the selection flags and the user's default.

The endpoint:

- MUST require a valid BFF session cookie (`SessionGuard`); an unauthenticated request SHALL be rejected with `401 Unauthorized`
- MUST proxy to `GET <DIAL_CORE_URL>/v1/user/budgets`, calling DIAL Core through `@epam/ai-dial-typescript-sdk` method `getUserBudgets({ headers })` with `Authorization: Bearer <session.at>` as the upstream credential
- MUST NOT use or forward `DIAL_API_KEY` on this route: an API key holds no choosable budgets, and the answer has to describe the user
- SHALL return `200 OK` with a `UserBudgetsResponseDto` body on success
- MUST NOT cache the response server-side, and MUST set `Cache-Control: private, no-store` on the HTTP response (spend is real-time and per user)
- MUST forward DIAL Core's values as received: it MUST NOT filter, re-order, merge, de-duplicate, derive or default any field, and MUST NOT parse or reformat `resetsAt` (the string is passed through unchanged). Numbers pass through JSON parsing, so a window `total` of DIAL Core's `Long.MAX_VALUE` arrives as `9223372036854776000`; consumers SHALL treat a `total` at or above `2^53` as unlimited and SHALL NOT compare for equality with `9223372036854775807`
- MUST NOT consult `SPENDING_LIMITS_MODE`; DIAL Core with spending limits off already answers an empty `budgets` list and no default
- SHALL map upstream errors through the shared DIAL Core mapper: `401`, `502` and `503` as for the other `user` routes, with upstream message text withheld for `401`
- Controller handler name / OpenAPI operationId: **`getUserBudgets`** → generated client method `getUserBudgets()` on the same generated API class as `getUserLimits`; frontend callers use the normal (non-`Raw`) method

The response carries these fields, all forwarded from DIAL Core:

- `autoBudgetSelection`, `budgetMandatory`: booleans mirroring DIAL Core's spending-limits settings
- `defaultBudget`: the `budget` of the caller's default; DIAL Core sends an explicit `null` when none is held in any returned budget, and the BFF forwards the `null` (consumers test `== null`, not `=== undefined`)
- `costObject` (optional): the cost object the caller's model calls are charged to, with the same meaning as the top-level `costObject` of `GET /api/v1/user/limits`. DIAL Core sends it from epam/ai-dial-core#2523 and omits it when its spending limits are off; an older DIAL Core never sends it. The BFF forwards it when present and SHALL NOT add it when absent. `UserBudgetsResponseDto` declares it with `@ApiPropertyOptional`, so the generated client types it `costObject?: string`
- `budgets[]`: one entry per budget instance the caller holds, ordered by DIAL Core (cost object, then priority, then id). Each entry has `budget` (the exact `X-DIAL-BUDGET` value, `<costObject>/<id>`), `costObject`, `displayName`, `default`, `packages`, `per`, and either `windows` or `slices` (never both), plus `caps[]`. Further entry fields DIAL Core adds (such as `policy` and `priority` from epam/ai-dial-core#2523) pass through untyped
- `caps[]` entries have `cap`, `displayName`, `attached` (the cap hangs on the budget of the entry rather than on the cost object), `packages`, `per`, and `windows` or `slices`
- `windows` is `{ day, month }`; a `slices[]` entry is `{ slice, windows }`; each window is `{ total, used, resetsAt? }` typed as `UserBudgetWindowStatsDto`, whose `resetsAt` is an ISO-8601 instant with the offset of DIAL Core's rate-limit schedule time zone, forwarded unchanged. A `total` at or above `2^53` (`9007199254740992`) is the unlimited sentinel (DIAL Core's `Long.MAX_VALUE`) and SHALL be documented as such in the DTO descriptions

**Example response (200)** for a user who holds two budgets in cost object `ORG`, one of them per model, from a DIAL Core that sends the top-level `costObject`:

```json
{
  "autoBudgetSelection": false,
  "budgetMandatory": true,
  "defaultBudget": "ORG/team-a",
  "costObject": "ORG",
  "budgets": [
    {
      "budget": "ORG/team-a",
      "displayName": "Team A",
      "costObject": "ORG",
      "default": true,
      "packages": ["*"],
      "windows": {
        "day": { "total": 9223372036854776000, "used": 1.2, "resetsAt": "2026-12-03T00:00:00Z" },
        "month": { "total": 200, "used": 42.5, "resetsAt": "2027-01-01T00:00:00Z" }
      },
      "caps": [
        {
          "cap": "weekend-guard",
          "displayName": "Weekend guard",
          "attached": true,
          "windows": {
            "day": { "total": 10, "used": 0, "resetsAt": "2026-12-03T00:00:00Z" },
            "month": { "total": 9223372036854776000, "used": 0 }
          }
        }
      ]
    },
    {
      "budget": "ORG/research",
      "displayName": "Research",
      "costObject": "ORG",
      "default": false,
      "packages": ["gpt-4o", "@premium"],
      "per": ["object"],
      "slices": [
        {
          "slice": "gpt-4o",
          "windows": {
            "day": { "total": 20, "used": 3, "resetsAt": "2026-12-03T00:00:00Z" },
            "month": { "total": 300, "used": 61, "resetsAt": "2027-01-01T00:00:00Z" }
          }
        }
      ]
    }
  ]
}
```

#### Scenario: Authenticated user lists budgets

- **WHEN** a request with a valid session cookie is sent to `GET /api/v1/user/budgets` and DIAL Core answers with two budgets
- **THEN** the BFF returns `200` with `budgets` of length 2 in DIAL Core's order, `defaultBudget` and both selection flags unchanged, and `Cache-Control: private, no-store`

#### Scenario: Unauthenticated request is rejected

- **WHEN** `GET /api/v1/user/budgets` is sent without a valid session cookie
- **THEN** the BFF returns `401` and makes no DIAL Core call

#### Scenario: Spending limits are off in DIAL Core

- **WHEN** DIAL Core answers `{ "autoBudgetSelection": false, "budgetMandatory": false, "budgets": [] }`
- **THEN** the BFF returns `200` with that body unchanged, whatever `SPENDING_LIMITS_MODE` is set to, and with no `costObject`

#### Scenario: Cost object is forwarded

- **WHEN** DIAL Core answers with a top-level `"costObject": "ORG"`
- **THEN** the BFF response carries `"costObject": "ORG"` unchanged

#### Scenario: Older DIAL Core without a cost object

- **WHEN** DIAL Core answers without a top-level `costObject`
- **THEN** the BFF response has no `costObject` key

#### Scenario: Values are not rewritten

- **WHEN** DIAL Core returns a window with an unlimited `total` and a `resetsAt` string
- **THEN** the response `total` is still at or above `2^53`, `resetsAt` is the same string byte for byte, and a window without `resetsAt` stays without it

#### Scenario: Upstream failure is mapped

- **WHEN** DIAL Core is unreachable or times out
- **THEN** the BFF returns `503`; when DIAL Core answers with an error status the BFF returns the mapped status (`502` for a server error) and no token or upstream body text that the mapper withholds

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

### Requirement: Budgets API contract artifacts

The OpenAPI document and the generated `@epam/ai-dial-chat-api-client` SHALL be regenerated in the same change as the endpoints, so `getUserBudgets` and `putUserDefaultBudget` exist as typed methods and the document passes `npm run openapi:check`. Every success response SHALL declare a response DTO, every status the endpoints return SHALL be declared with `@ApiResponse`, and every DTO field SHALL carry `@ApiProperty` or `@ApiPropertyOptional` metadata. `UpdateDefaultBudgetRequestDto.budget`, `DefaultBudgetResponseDto.budget` and `UserBudgetsResponseDto.defaultBudget` SHALL be declared nullable, so the generated client types them `string | null` and accepts `null` to clear. Frontend wrappers live in `apps/chat/src/server-api/user-budgets.api.ts`. Under the `libs/chat-hooks` exception of AGENTS.md, `libs/chat-hooks` MAY import the generated types `UserBudgetsResponseDto`, `UserBudgetDto`, `UserBudgetSliceDto` and `UserBudgetWindowStatsDto` for its budget hooks and mappers. It receives the calls as callbacks the app passes, and never constructs or configures a client. No other hand-authored library SHALL call these routes or import the generated client for them.

The routes SHALL NOT be gated behind `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES`, SHALL add no cache and no new telemetry beyond the global request metrics, and SHALL introduce no user-visible string, so there is no i18n key and no RTL impact.

#### Scenario: Generated client exposes the operations

- **WHEN** `npm run openapi` has run
- **THEN** the generated client has `getUserBudgets()` returning `UserBudgetsResponseDto` and `putUserDefaultBudget(...)` returning `DefaultBudgetResponseDto`, and `npm run openapi:check` reports no drift

#### Scenario: Window type is its own

- **WHEN** a consumer reads a budget window
- **THEN** it is typed as `UserBudgetWindowStatsDto` with `total`, `used` and optional `resetsAt`, not as the shared `LimitStatsDto`, because DIAL Core anchors budget windows to its configured rate-limit schedule time zone and sends `resetsAt` with that zone's offset (`Z` for the default UTC schedule), so the UTC-boundary wording of `LimitStatsDto.resetsAt` does not hold for it

#### Scenario: Reserved word `default` keeps its name in the generated client

- **WHEN** the client is generated
- **THEN** `UserBudgetDto` exposes `default`, matching the JSON key, and no `_default` property exists

#### Scenario: Libraries stay isolated

- **WHEN** the budget UI change is merged
- **THEN** among hand-authored libraries only `libs/chat-hooks` imports the generated budget types, it constructs no client and calls no route itself, and no other hand-authored library imports them
