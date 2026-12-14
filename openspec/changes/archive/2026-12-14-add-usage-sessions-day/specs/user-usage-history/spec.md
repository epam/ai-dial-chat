# Spec Delta

## ADDED Requirements

### Requirement: Usage sessions of one day

With `date`, a session SHALL be listed when it has at least one counted row on that UTC date, and every figure of the
body (each session's instants, `turns`, `requests`, `spend`, token sums and `mcpCalls`, `totals`, `withoutSession` and
the `daily` entry) SHALL count only that date's rows, by the rules of a period request. The page, its order and
`truncated` SHALL apply unchanged.

#### Scenario: A session's figures are the day's

- **GIVEN** a session with 4 counted rows of 2 traces on `2026-12-01` and 3 counted rows of 1 trace on `2026-12-02`,
  priced 0.10 each
- **WHEN** the client requests `date=2026-12-02`
- **THEN** the session reads `turns: 1`, `requests: 3`, `spend: 0.3`, with `firstRequestAt` and `lastRequestAt` on
  `2026-12-02`

#### Scenario: The list adds up to the day

- **GIVEN** a requested date with fewer than 101 sessions
- **WHEN** the sessions are returned
- **THEN** `totals.sessions` equals the `daily` entry's `sessions` and the number of listed sessions, `totals.requests`
  and `totals.spend` equal the sums over the listed sessions (spend to rounding), and the `daily` entry's `durationMs`
  equals the sum over the listed sessions of `lastRequestAt − firstRequestAt`

#### Scenario: The page applies to a busy day

- **GIVEN** 140 sessions on the requested date
- **WHEN** the sessions are returned
- **THEN** `sessions` has the 100 with the latest `lastRequestAt`, `truncated` is `true`, `totals.sessions` and the
  `daily` entry's `sessions` are `140`, and the `daily` entry's `durationMs` includes the 40 unlisted sessions

#### Scenario: MCP calls of the day

- **GIVEN** a listed session with 5 MCP tool calls on the requested date and 9 on the day before
- **WHEN** the client requests that date
- **THEN** the session reads `mcpCalls: 5`

#### Scenario: A day in budget scope

- **GIVEN** a session whose model calls on the requested date were paid partly by budget `engineering` /
  `policies/company/pro` and partly by another budget
- **WHEN** the client requests that date with that budget
- **THEN** the session's figures count only that budget's paid calls of that date, and the body has `budget`

### Requirement: Usage sessions of one day are bounded

A `date` request SHALL send the same constant documents as a `period` request, differing only in the timestamp
literals of its window, read at most one day-bounds range, and so make at most six ADAS calls in the three steps of
"Usage sessions bounded work". A requested date with 1000 or more sessions SHALL answer `unavailable` as any date that
fills a day-bounds page does.

#### Scenario: A day's documents

- **GIVEN** the request instant `2026-11-18T14:05:09.120Z` and `date=2026-11-17`
- **WHEN** the session page, totals, daily and day-bounds documents are built, in user and in budget scope
- **THEN** each equals the document of `period=month` at that instant with the lower bound `1794873600000` and the
  upper bound `1794960000000` in place of the month's, and is otherwise byte-identical

#### Scenario: Six calls for a day

- **GIVEN** a caller's schema that lists the session, token, `event_kind` and `mcp_method` columns, and sessions on the
  requested date
- **WHEN** the client requests `date=2026-12-01`
- **THEN** ADAS receives the schema read, then the page, totals and daily queries, then the MCP count and exactly one
  day-bounds read covering `2026-12-01T00:00:00.000Z` to `2026-12-02T00:00:00.000Z`, and no other request

#### Scenario: A day without sessions

- **GIVEN** no counted row with a session id on the requested date
- **WHEN** the client requests that date
- **THEN** no day-bounds read and no MCP count is sent, and the `daily` entry reads `sessions: 0` and `durationMs: 0`

#### Scenario: A day that fills a page

- **GIVEN** the daily series counts 1000 sessions on the requested date
- **WHEN** the client requests that date
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, one `error` line gives the pair count and the
  limit, and no range is read

## MODIFIED Requirements

### Requirement: Usage sessions parameters

The route SHALL take exactly one of `period` (`today`, `week` or `month`) and `date` (a UTC calendar date written
`YYYY-MM-DD`, from the first day of the previous UTC month through the current UTC date, both read at the request
instant), and optionally `costObject` with `policy`, both or neither, each non-empty and at most 1024 characters, the
budget rules of the history route. Both or neither of `period` and `date`, a missing, empty, repeated, unknown,
malformed or out-of-range value, one budget parameter alone, or any other parameter SHALL be rejected with `400`, in
the global validation error shape, before any call to ADAS.

#### Scenario: Missing period is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions`, with neither `period` nor `date`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: A past date is accepted

- **GIVEN** the request instant is `2026-12-09T15:00:00.000Z`
- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?date=2026-11-03`
- **THEN** the response status is `200`

#### Scenario: The current date is accepted

- **GIVEN** the request instant is `2026-12-09T23:59:59.999Z`
- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?date=2026-12-09`
- **THEN** the response status is `200`

#### Scenario: The first day of the previous month is the earliest date

- **GIVEN** the request instant is `2026-12-09T15:00:00.000Z`
- **WHEN** an authenticated client sends `?date=2026-11-01`, and then `?date=2026-10-31`
- **THEN** the first response status is `200`, and the second is `400` with no call to ADAS

#### Scenario: The earliest date across a year boundary

- **GIVEN** the request instant is `2027-01-01T00:00:00.000Z`
- **WHEN** an authenticated client sends `?date=2026-12-01`, and then `?date=2026-11-30`
- **THEN** the first response status is `200`, and the second is `400` with no call to ADAS

#### Scenario: A future date is rejected

- **GIVEN** the request instant is `2026-12-09T23:59:59.999Z`
- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?date=2026-12-10`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: A malformed or impossible date is rejected

- **WHEN** an authenticated client sends `date` as `2026-12-9`, `20261209`, `2026-12-09T00:00:00Z`, ` 2026-12-09`,
  `2026-02-30`, `2026-13-01`, an empty value, or twice (`?date=2026-12-08&date=2026-12-09`)
- **THEN** each response status is `400` and no call to ADAS is made

#### Scenario: Period and date together are rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?period=today&date=2026-12-09`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: A date with a budget is accepted

- **WHEN** an authenticated client sends
  `GET /api/v1/user/usage/sessions?date=2026-12-08&costObject=engineering&policy=policies/company/pro`
- **THEN** the response status is `200` and every query carries that budget's predicates

#### Scenario: A date with one budget parameter is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?date=2026-12-08&costObject=engineering`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: The rejection uses the global validation error shape

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?date=2026-02-30`
- **THEN** the body is `{ "statusCode": 400, "message": [<one or more messages>], "error": "Bad Request" }`, as for
  every other rejected parameter of the route

#### Scenario: Cost object alone is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?period=today&costObject=engineering`
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: Smuggled query input is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?period=week&search=abc` (or `offset=100`)
- **THEN** the response status is `400` and no call to ADAS is made

#### Scenario: A repeated period is rejected

- **WHEN** an authenticated client sends `GET /api/v1/user/usage/sessions?period=week&period=month`
- **THEN** the response status is `400` and no call to ADAS is made

### Requirement: Usage sessions window

With `period`, the route SHALL use the window of "UTC calendar windows": from the start of the current UTC day, ISO
week or month to the request instant, half-open, with one `daily` entry per UTC date from the date of `period.from` to
the date of `period.to`. With `date`, the window SHALL run from that date's 00:00:00.000Z to the next 00:00:00.000Z, or
to the request instant when `date` is the current UTC date, half-open, with exactly one `daily` entry, that date. Every
figure SHALL cover only the rows of that window.

#### Scenario: Week across a month boundary

- **GIVEN** the request instant is `2026-12-02T10:00:00.000Z`, a Wednesday
- **WHEN** the client requests `period=week`
- **THEN** `period.from` is `2026-11-30T00:00:00.000Z`, `period.to` is `2026-12-02T10:00:00.000Z`, and `daily` lists
  `2026-11-30`, `2026-12-01` and `2026-12-02`

#### Scenario: A session that started before the window

- **GIVEN** a session with counted rows on `2026-11-29` and on `2026-12-01`, and `period=week` from
  `2026-11-30T00:00:00.000Z`
- **WHEN** the sessions are returned
- **THEN** the session is listed with `firstRequestAt` on `2026-12-01`, and its figures count only the rows of the
  window

#### Scenario: A past day

- **GIVEN** the request instant is `2026-12-02T10:00:00.000Z`
- **WHEN** the client requests `date=2026-12-01`
- **THEN** `period.from` is `2026-12-01T00:00:00.000Z`, `period.to` is `2026-12-02T00:00:00.000Z`, and `daily` lists
  only `2026-12-01`

#### Scenario: The current day

- **GIVEN** the request instant is `2026-12-02T10:00:00.000Z`
- **WHEN** the client requests `date=2026-12-02`
- **THEN** `period.from` is `2026-12-02T00:00:00.000Z`, `period.to` is `2026-12-02T10:00:00.000Z`, `daily` lists only
  `2026-12-02`, and every figure equals the one `period=today` returns at the same instant

#### Scenario: The current day at midnight

- **GIVEN** the request instant is `2026-12-02T00:00:00.000Z`
- **WHEN** the client requests `date=2026-12-02`
- **THEN** `period.from` and `period.to` are both `2026-12-02T00:00:00.000Z`, the totals are zero, `sessions` is `[]`,
  and `daily` has exactly one zero entry, `2026-12-02`

#### Scenario: A session across midnight on a requested day

- **GIVEN** a session with counted rows at `2026-12-01T23:50:00.000Z` and `2026-12-02T00:10:00.000Z`
- **WHEN** the client requests `date=2026-12-02`
- **THEN** the session is listed with `firstRequestAt` and `lastRequestAt` both `2026-12-02T00:10:00.000Z`, and its
  figures count only the row of `2026-12-02`

### Requirement: Usage sessions available response shape

An available body SHALL have `available: true`, `period` (`{ name, from, to }` for a `period` request, `{ date, from,
to }` for a `date` request, never both `name` and `date`), `currency: "USD"`, `totals`,
`withoutSession`, `daily`, `sessions` and `truncated`; `budget` `{ costObject, policy }` only in budget scope.
Instants SHALL be ISO-8601 UTC with milliseconds. Each `spend` SHALL be a JSON number rounded on its own to 6 decimal
places, half away from zero; every count and every `durationMs` a non-negative integer.

#### Scenario: Example available response

- **GIVEN** a session, a configured and reachable ADAS whose caller schema lists the session, token and `event_kind`
  columns, and the request instant `2026-12-02T10:00:00.000Z`
- **WHEN** the client sends `GET /api/v1/user/usage/sessions?period=week`
- **THEN** the response is `200` with a body of this shape:

```json
{
  "available": true,
  "period": { "name": "week", "from": "2026-11-30T00:00:00.000Z", "to": "2026-12-02T10:00:00.000Z" },
  "currency": "USD",
  "totals": { "sessions": 3, "turns": 41, "requests": 118, "spend": 4.183201 },
  "withoutSession": { "requests": 6, "spend": 0.052 },
  "daily": [
    { "date": "2026-11-30", "sessions": 1, "durationMs": 1907250 },
    { "date": "2026-12-01", "sessions": 0, "durationMs": 0 },
    { "date": "2026-12-02", "sessions": 2, "durationMs": 8731698 }
  ],
  "sessions": [
    {
      "id": "2f6d1c3e-8a7b-4c19-9e55-0b1d2a3c4e5f",
      "source": "x-claude-code-session-id",
      "client": "claudecode",
      "firstRequestAt": "2026-12-02T08:11:03.120Z",
      "lastRequestAt": "2026-12-02T09:58:41.007Z",
      "turns": 27,
      "requests": 96,
      "spend": 3.912,
      "promptTokens": 2840000,
      "cachedPromptTokens": 2556000,
      "mcpCalls": 14
    },
    {
      "id": "5b0e7f42-1d3a-4e6b-8c9d-7a2f1e0d3c4b",
      "source": "chat_id",
      "client": "chat",
      "firstRequestAt": "2026-12-02T07:02:15.500Z",
      "lastRequestAt": "2026-12-02T07:40:09.311Z",
      "turns": 9,
      "requests": 15,
      "spend": 0.2,
      "promptTokens": 41200,
      "cachedPromptTokens": 12800,
      "mcpCalls": 2
    },
    {
      "id": "019ad3c1-7e2f-7b40-9a61-3c5d8e9f0a1b",
      "source": "thread-id",
      "client": "codex",
      "firstRequestAt": "2026-11-30T16:20:00.000Z",
      "lastRequestAt": "2026-11-30T16:51:47.250Z",
      "turns": 5,
      "requests": 7,
      "spend": 0.071201,
      "promptTokens": 88000,
      "cachedPromptTokens": 61000,
      "mcpCalls": 0
    }
  ],
  "truncated": false
}
```

#### Scenario: Example day response

- **GIVEN** the sessions of the example above and the same instant, `2026-12-02T10:00:00.000Z`, with no other counted
  row on `2026-11-30`
- **WHEN** the client sends `GET /api/v1/user/usage/sessions?date=2026-11-30`
- **THEN** the response is `200` with a body of this shape:

```json
{
  "available": true,
  "period": { "date": "2026-11-30", "from": "2026-11-30T00:00:00.000Z", "to": "2026-12-01T00:00:00.000Z" },
  "currency": "USD",
  "totals": { "sessions": 1, "turns": 5, "requests": 7, "spend": 0.071201 },
  "withoutSession": { "requests": 0, "spend": 0 },
  "daily": [{ "date": "2026-11-30", "sessions": 1, "durationMs": 1907250 }],
  "sessions": [
    {
      "id": "019ad3c1-7e2f-7b40-9a61-3c5d8e9f0a1b",
      "source": "thread-id",
      "client": "codex",
      "firstRequestAt": "2026-11-30T16:20:00.000Z",
      "lastRequestAt": "2026-11-30T16:51:47.250Z",
      "turns": 5,
      "requests": 7,
      "spend": 0.071201,
      "promptTokens": 88000,
      "cachedPromptTokens": 61000,
      "mcpCalls": 0
    }
  ],
  "truncated": false
}
```

#### Scenario: Example budget response without the optional fields

- **GIVEN** the same instant, a caller schema that lists the session and budget columns but hides
  `cached_prompt_tokens` and `event_kind`, and one session whose model calls the budget paid for
- **WHEN** the client sends
  `GET /api/v1/user/usage/sessions?period=week&costObject=engineering&policy=policies/company/pro`
- **THEN** the response is `200` with `budget: { "costObject": "engineering", "policy": "policies/company/pro" }`,
  and the session entry has no `promptTokens`, `cachedPromptTokens` or `mcpCalls`

#### Scenario: No session in the window

- **GIVEN** the caller has no counted row with a session id in the window
- **WHEN** the sessions are returned
- **THEN** `available` is `true`, `totals` is `{ "sessions": 0, "turns": 0, "requests": 0, "spend": 0 }`,
  `sessions` is `[]`, `truncated` is `false`, and every `daily` entry reads `sessions: 0` and `durationMs: 0`

#### Scenario: Unavailable body

- **WHEN** the sessions are unavailable for any reason
- **THEN** the body is exactly `{ "available": false, "reason": <reason> }`

### Requirement: Usage sessions OpenAPI and generated client contract

The route SHALL have operationId `getUserUsageSessions`, tag `user`, a query DTO whose optional `period` uses the
named enum `UsageHistoryPeriod` and whose optional `date` is a string with the pattern `^\d{4}-\d{2}-\d{2}$` and no
`format`, and the response DTO `UserUsageSessionsResponseDto`, in which `available` is required, `reason` uses the
named enum `UsageSessionsUnavailableReason`, and `period` is the sessions route's own `UsageSessionsWindowDto` with an
optional `name` (`UsageHistoryPeriod`), an optional `date` and the required `from` and `to`. It SHALL document `200`,
`400` and `401`, and the `400` description SHALL name the `period`/`date` rules.

#### Scenario: Generated client exposes the operation

- **WHEN** `npm run openapi` regenerates the client
- **THEN** the generated `UserApi` has `getUserUsageSessions` taking the optional `period`, `date` (typed `string`, not
  `Date`), `costObject` and `policy`, returning a typed `UserUsageSessionsResponseDto` with no `any` in the endpoint
  signature

#### Scenario: The other usage operations are unchanged

- **WHEN** the regenerated OpenAPI document is compared with the previous one
- **THEN** `getUserUsageHistory`, `getUserUsageTotals`, their DTO schemas (`UsageHistoryWindowDto` included),
  `UsageHistoryPeriod` and `UsageHistoryUnavailableReason` are byte-identical, and `UsageSessionsUnavailableReason` lists `not_configured`, `unavailable`, `forbidden`,
  `budget_unsupported` and `sessions_unsupported`

#### Scenario: No frontend caller

- **WHEN** this capability ships
- **THEN** `apps/chat` calls neither the operation nor the route; the first UI consumer adds its own server-api
  wrapper

### Requirement: Generated client types the daily groups

The history's `UsageHistoryDailyEntryDto` SHALL document an optional `byClient` record of numbers. The sessions'
`UsageSessionsDailyEntryDto` SHALL document a required integer `durationMs` with minimum `0`. Both SHALL reach the
generated client, and neither property SHALL change an operation, parameter, reason enum or other schema.

#### Scenario: Regenerated client

- **WHEN** `npm run openapi` regenerates the client
- **THEN** `UsageHistoryDailyEntryDto` has `byClient?: { [key: string]: number }`, `UsageSessionsDailyEntryDto` has
  `durationMs: number`, `getUserUsageHistory` keeps its parameters and return type, and `getUserUsageSessions` keeps
  its return type

#### Scenario: Other schemas unchanged

- **WHEN** the regenerated OpenAPI document is compared with the previous one
- **THEN** the only differences are those two properties, and `getUserUsageTotals`, its DTO schemas and both reason
  enums are byte-identical

### Requirement: Usage sessions exposure and observability

The route SHALL NOT be gated by `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES`; only `ANALYTICS_URL` enables it. It
SHALL log each unavailable outcome once: `warn` for `forbidden`, `budget_unsupported`, `sessions_unsupported` and an
omitted optional field, `error` for `unavailable`, with the period (or the date of a `date` request) and the ADAS
outcome as "Feature exposure and observability" defines it, never the token or row values.

#### Scenario: Unavailable outcome is logged

- **GIVEN** ADAS answers `502` to the session page query
- **WHEN** a sessions request completes
- **THEN** one `error` log line names the ADAS status and the period, and contains neither the token nor any session
  id

#### Scenario: A day request names its date

- **GIVEN** ADAS answers `502` to the session page query
- **WHEN** a request with `date=2026-12-08` completes
- **THEN** its one `error` log line names the ADAS status and `2026-12-08`

#### Scenario: A network failure is not logged as 503

- **GIVEN** the connection to ADAS is refused for the session page query
- **WHEN** a sessions request completes as `unavailable`
- **THEN** its one `error` line says DIAL Analytics was unreachable, and contains neither `503` nor
  `ServiceUnavailableException`

#### Scenario: No UI surface

- **WHEN** this capability ships
- **THEN** it adds no user-visible string, i18n key, RTL behavior, accessibility surface, metric or environment
  variable
