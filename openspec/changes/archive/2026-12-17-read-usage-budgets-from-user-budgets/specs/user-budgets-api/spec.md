# Spec Delta

## MODIFIED Requirements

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
