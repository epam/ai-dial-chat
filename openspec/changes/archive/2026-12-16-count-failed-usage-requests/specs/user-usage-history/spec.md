# Spec Delta

## MODIFIED Requirements

### Requirement: Prompt token totals

When read, an available body SHALL include `tokens` `{ prompt, cached, cacheCreation }`: the window's sums of
`prompt_tokens`, `cached_prompt_tokens` and `cache_creation_tokens` over the caller's own rows with a
`deployment_price`, at any depth and whatever their `event_kind`; in budget scope, the budget's paid ones only. An
`embedding` row and a NULL counter SHALL add `0`. `prompt` includes `cached` and `cacheCreation`. On the rollup path
(Usage read source) they SHALL be the sums of the rollup's three token columns, which already leave out embedding
calls, over the scope's rows whose `spend` is not null (Counted rows on the rollup).

#### Scenario: Model rows under an application are counted

- **GIVEN** a request to application `my-app` (own row: `prompt_tokens` 0, no `deployment_price`) that called
  `gpt-4o` (child row: `deployment_price` 0.25, `prompt_tokens` 1200, `cached_prompt_tokens` 800,
  `cache_creation_tokens` 100)
- **WHEN** the history is returned with `tokens`
- **THEN** `tokens` is `{ "prompt": 1200, "cached": 800, "cacheCreation": 100 }`

#### Scenario: An application's own usage report is not added

- **GIVEN** the same request, but `my-app` copies its model's usage into its own report, so its own row, which has
  no `deployment_price`, also has `prompt_tokens` 1200 and `cached_prompt_tokens` 800
- **WHEN** the history is returned with `tokens`
- **THEN** `tokens` is `{ "prompt": 1200, "cached": 800, "cacheCreation": 100 }`

#### Scenario: Messages and Responses calls are counted

- **GIVEN** a Claude Code call to `/anthropic/v1/messages` and a Codex call to the OpenAI Responses API, both priced, with
  `event_kind` `''`, `prompt_tokens` 5000 and 2000, `cached_prompt_tokens` 4000 and 1500, and
  `cache_creation_tokens` 600 and 0
- **WHEN** the history is returned with `tokens`
- **THEN** `tokens` is `{ "prompt": 7000, "cached": 5500, "cacheCreation": 600 }`

#### Scenario: Embedding rows are not counted

- **GIVEN** the caller's only rows in the window are priced embedding calls (`event_kind` `embedding`) with prompt
  tokens
- **WHEN** the history is returned with `tokens`
- **THEN** `tokens` is `{ "prompt": 0, "cached": 0, "cacheCreation": 0 }`, and the root calls that made them
  still count in `totals`

#### Scenario: Rows without a price are not counted

- **GIVEN** a call to a model without pricing, a call that failed (`503`) and a call that spending limits refused,
  each with a null `deployment_price` and non-zero `prompt_tokens`
- **WHEN** the history is returned with `tokens`
- **THEN** none of them adds to `prompt`, `cached` or `cacheCreation`

#### Scenario: A provider that reports no cache counters

- **GIVEN** two priced model rows: one with `prompt_tokens` 500 and NULL cache counters, one with `prompt_tokens` 300,
  `cached_prompt_tokens` 200 and `cache_creation_tokens` 0
- **WHEN** the history is returned with `tokens`
- **THEN** `tokens` is `{ "prompt": 800, "cached": 200, "cacheCreation": 0 }`

#### Scenario: Budget scope

- **WHEN** a caller requests `period=month&costObject=engineering&policy=policies/company/pro` and `tokens` is read
- **THEN** the token totals query filters on the window, the own-rows comparison, the three budget predicates and the
  priced-row condition on `deployment_price`, with no `event_kind` comparison and no root-span predicate

#### Scenario: A paid call that failed adds no tokens

- **GIVEN** a model call the budget's check marked `paid` whose upstream then answered `503`, so its row has outcome
  `paid`, a null `deployment_price` and `prompt_tokens` 900, and one paid call with `deployment_price` 0.25 and
  `prompt_tokens` 1200
- **WHEN** the caller requests that budget's history with `tokens`
- **THEN** `tokens.prompt` is `1200`, while `totals.requests` is `2`

#### Scenario: No row in the window

- **GIVEN** ADAS answers the token totals query with one row whose sums are all null
- **WHEN** the history is returned
- **THEN** `tokens` is `{ "prompt": 0, "cached": 0, "cacheCreation": 0 }`

#### Scenario: The token totals stay confined to the caller's rows

- **WHEN** the token totals query is sent
- **THEN** its filter carries the own-rows comparison of `user_hash` with `caller.user_hash` as a top-level conjunct
  and holds no user identifier as a literal

#### Scenario: Token totals on the rollup

- **GIVEN** a caller whose schema lists `user_usage_hourly`, and rollup rows of the window with a `spend` and
  `prompt_tokens` 7000, `cached_prompt_tokens` 5500 and `cache_creation_tokens` 600 in total
- **WHEN** the history is returned with `tokens`
- **THEN** `tokens` is `{ "prompt": 7000, "cached": 5500, "cacheCreation": 600 }`, and the token totals document sums
  the three columns directly, with no `if` or `event_kind`, over the rows whose `spend` is not null

### Requirement: Own-rows predicate in every usage query

Every structured query the BFF sends to ADAS SHALL carry, as a top-level conjunct of its `filter`, the comparison of
the field `user_hash` with the `param` `caller.user_hash`, in user and budget scope alike, including the per-day model
query and the client split. The predicate SHALL apply to the `dial_usage_log` rows; joined enrichment fields SHALL
NOT replace or loosen it. The BFF SHALL NOT send a usage query without it.

#### Scenario: User scope

- **WHEN** a caller requests `period=week` with no budget
- **THEN** the daily totals, model ranking, per-day model and client split queries each filter on
  `{"op": "eq", "args": [{"type": "field", "name": "user_hash"}, {"type": "param", "name": "caller.user_hash"}]}`
  beside the window bounds, the root-span condition and the condition that `deployment` is not empty

#### Scenario: Budget scope

- **WHEN** a caller requests `period=month&costObject=engineering&policy=policies/company/pro`
- **THEN** every query filters on the own-rows comparison beside the window bounds and the three budget
  predicates, and the token totals also on the priced-row condition on `deployment_price`

#### Scenario: Client split stays confined to the caller's rows

- **GIVEN** ADAS exposes `usage_client_identity.client_type` to the caller
- **WHEN** the client split query is sent
- **THEN** its filter carries the own-rows comparison on the `dial_usage_log` field `user_hash`, and its grouping on
  the enrichment field cannot add rows of another user

#### Scenario: Administrator sees only their own rows

- **GIVEN** the caller holds an ADAS role that reads `dial_usage_log` with no row policy, so ADAS reports
  `permissions.read: true` and `permissions.rows_restricted: false`
- **WHEN** the caller requests `period=month`
- **THEN** the usage queries run with the own-rows predicate, and the body has `available: true` with only the rows ADAS
  returns for that predicate

#### Scenario: Caller without a user hash

- **GIVEN** ADAS resolves no user hash for the caller (for example ADAS in `none` security mode, or without its
  `logging-*` settings), so every query returns no rows
- **WHEN** the caller requests `period=week`
- **THEN** the body has `available: true`, `totals` `{ "spend": 0, "requests": 0 }`, `byModel` `[]`, and a zero entry
  for every day of the window

### Requirement: Spend totals fixed queries

The route SHALL send one fixed aggregate document per window. On the log path its filter SHALL be the window bounds,
the own-rows predicate and `budget_outcome = 'paid'`, with no cost object, policy, root-span or price condition. It SHALL select the exact decimal text of `sum(deployment_price)`
and `count()`, group by nothing and ask for one row. On the rollup path it SHALL be the totals document of Fixed rollup
documents. Only the window's timestamp literals SHALL vary.

#### Scenario: The document of a window

- **GIVEN** the window `2026-10-01T00:00:00.000Z` to `2026-10-20T14:05:09.120Z`, and a caller whose schema does not
  list `user_usage_hourly`
- **WHEN** its query is sent to `POST /v1/queries/execute`
- **THEN** the body is:

```json
{
  "entity": "dial_usage_log",
  "mode": "aggregate",
  "filter": {
    "op": "and",
    "args": [
      { "op": "ge", "args": [{ "type": "field", "name": "request_time" }, { "type": "value", "value_type": "timestamp", "value": "1790812800000" }] },
      { "op": "lt", "args": [{ "type": "field", "name": "request_time" }, { "type": "value", "value_type": "timestamp", "value": "1792505109120" }] },
      { "op": "eq", "args": [{ "type": "field", "name": "user_hash" }, { "type": "param", "name": "caller.user_hash" }] },
      { "op": "eq", "args": [{ "type": "field", "name": "budget_outcome" }, { "type": "value", "value_type": "string", "value": "paid" }] }
    ]
  },
  "select": [
    { "expr": { "type": "fn", "name": "to_string", "args": [{ "type": "fn", "name": "sum", "args": [{ "type": "field", "name": "deployment_price" }] }] }, "as": "usage_spend" },
    { "expr": { "type": "fn", "name": "count", "args": [] }, "as": "usage_requests" }
  ],
  "group_by": [],
  "sort": [],
  "page": { "type": "offset", "offset": 0, "limit": 1 }
}
```

#### Scenario: Only the window varies

- **WHEN** the current and previous documents of one request, or the documents of two users at the same instant, are
  compared
- **THEN** they differ only in the two timestamp literal values, and every document carries the own-rows comparison
  and the caller's bearer token

#### Scenario: More than one row is an unexpected response

- **GIVEN** ADAS returns two rows, or a spend cell that is not decimal text, for a totals query
- **WHEN** the response is built
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`

### Requirement: Usage history service specs are organized per concern

The cases of `UsageHistoryService` SHALL live in per-concern spec files in `apps/chat-api/src/usage-history/tests/`:

| File | Describe blocks |
| --- | --- |
| `usage-history.service.availability.spec.ts` | `access`, `available history`, `unavailable states`, `client breakdown` |
| `usage-history.service.budget.spec.ts` | `budget scope`, `budget breakdown modes` |
| `usage-history.service.totals.spec.ts` | `counted rows`, `token totals` |
| `usage-history.service.rollup.spec.ts` | `read source`, `rollup figures`, `call concurrency` |

Each file SHALL wrap its blocks in `describe('UsageHistoryService', …)` with the outer setup, which starts a fake ADAS server, freezes `Date` and spies on the logger. Full test names are therefore unchanged.

`usage-history-service.fixtures.ts` SHALL hold the fake ADAS schemas, queries and request helpers. Every function it exports SHALL declare its return type.

Splitting SHALL NOT drop, rename or weaken a case.

`usage-request-counting.spec.ts` SHALL hold the cases that run one list of calls through both `UsageHistoryService` and
`UsageTotalsService`, on the rollup and on the log. As it covers two services, it SHALL be exempt from the
`describe('UsageHistoryService', …)` wrapper and SHALL name the source in its outer block.

#### Scenario: Each file passes alone

- **WHEN** any one of these five files runs on its own
- **THEN** all of its cases pass

### Requirement: Fixed rollup documents

Every rollup document SHALL be a constant defined in the BFF, varying only as the log documents do (Fixed usage
queries). It SHALL filter on the window over `"hour"`, the own-rows predicate, the scope's budget conjuncts and, where
Counted rows on the rollup asks for it, `spend` `ne` a null literal (the token totals) or `deployment` `ne` `''` (the
whole history's other documents), in that order. It SHALL carry no root-span predicate
and no `max(request_time)` column.

#### Scenario: The daily totals document

- **WHEN** the rollup daily totals document of a user-scope request is inspected
- **THEN** it selects `to_string(date_trunc('day', "hour"))`, the decimal text of `sum(spend)` and `sum(requests)`,
  groups by the day, sorts by it ascending and asks for at most 31 rows. In budget scope it selects `sum(calls)`
  instead of `sum(requests)`

#### Scenario: The totals document of a window

- **GIVEN** the window `2026-10-01T00:00:00.000Z` to `2026-10-20T14:05:09.120Z`
- **WHEN** its rollup query is sent to `POST /v1/queries/execute`
- **THEN** the body is:

```json
{
  "entity": "user_usage_hourly",
  "mode": "aggregate",
  "filter": {
    "op": "and",
    "args": [
      { "op": "ge", "args": [{ "type": "field", "name": "hour" }, { "type": "value", "value_type": "timestamp", "value": "1790812800000" }] },
      { "op": "lt", "args": [{ "type": "field", "name": "hour" }, { "type": "value", "value_type": "timestamp", "value": "1792505109120" }] },
      { "op": "eq", "args": [{ "type": "field", "name": "user_hash" }, { "type": "param", "name": "caller.user_hash" }] },
      { "op": "eq", "args": [{ "type": "field", "name": "budget_outcome" }, { "type": "value", "value_type": "string", "value": "paid" }] }
    ]
  },
  "select": [
    { "expr": { "type": "fn", "name": "to_string", "args": [{ "type": "fn", "name": "sum", "args": [{ "type": "field", "name": "spend" }] }] }, "as": "usage_spend" },
    { "expr": { "type": "fn", "name": "sum", "args": [{ "type": "field", "name": "calls" }] }, "as": "usage_requests" }
  ],
  "group_by": [],
  "sort": [],
  "page": { "type": "offset", "offset": 0, "limit": 1 }
}
```

#### Scenario: The same documents for every caller

- **GIVEN** two users request the same period at the same instant, and both read the rollup
- **WHEN** their ADAS query documents are compared
- **THEN** they are identical, and each carries the own-rows comparison of `user_hash` with the `param`
  `caller.user_hash` as a top-level conjunct

#### Scenario: Unknown client on the rollup

- **GIVEN** a rollup client split whose first ranked names are `chat` and `unknown`
- **WHEN** the per-day client query is sent
- **THEN** its filter compares `client_type` `in` `['chat', '']`, as the log path compares the enrichment field

### Requirement: Daily client split

When `byClient` is present, every `daily` entry SHALL carry `byClient`: that UTC date's spend per client over the
client breakdown's rows. With at most 10 clients the keys SHALL be the `byClient` names. Otherwise they SHALL be the
first 10 names other than `other`, plus `other`: that date's spend minus the listed clients'. A client without spend
SHALL NOT take the place a paid `other` frees (Entries without spend). A key with zero spend and zero requests on that
date SHALL be omitted.

#### Scenario: Ten or fewer clients are listed by name

- **GIVEN** `byClient` lists `chat`, `claudecode` and `unknown`, and on one date only `chat` and `unknown` were used
- **WHEN** the history is returned
- **THEN** that date's `byClient` has exactly the keys `chat` and `unknown`, each with that date's spend of the
  client, and no date has an `other` key

#### Scenario: More than ten clients are folded into other

- **GIVEN** 12 client types with usage in the window
- **WHEN** the history is returned
- **THEN** every `daily[].byClient` key is one of the first 10 `byClient` names or `other`, and on a date when only
  the two lowest-ranked clients were used, `byClient` is `{ "other": <that date's spend> }`

#### Scenario: The enrichment's own other label

- **GIVEN** more than 10 client types with usage, one of them the enrichment's own label `other`
- **WHEN** the history is returned
- **THEN** that client is not listed per day, and its spend is part of each date's `other`

#### Scenario: The enrichment's own other label among ten clients

- **GIVEN** exactly 10 client types with usage, one of them the enrichment's own label `other`
- **WHEN** the history is returned
- **THEN** `other` is listed per day by name like the other nine, with that client's own spend

#### Scenario: Requests without an enrichment value

- **GIVEN** `byClient` lists `unknown` among its first 10 names
- **WHEN** the history is returned
- **THEN** each date's `unknown` is that date's spend of the counted rows without an enrichment value, as on the
  top-level entry

#### Scenario: The daily client split adds up to the day

- **WHEN** an available history with `byClient` is returned
- **THEN** each date's `byClient` values add up to that date's `spend`, up to rounding, and a date without usage has
  `byClient: {}`

#### Scenario: Budget scope

- **GIVEN** a budget history whose caller schema lists the enrichment
- **WHEN** the history is returned
- **THEN** each date's `byClient` counts only the model calls the budget paid for, as the top-level `byClient` does,
  whatever the breakdown mode

### Requirement: Spend totals response shape

An available body SHALL have `available: true`, `period` (the requested value), `currency: "USD"`, and `current` and
`previous`, each `{ from, to, spend, requests }` with ISO-8601 UTC instants with milliseconds. Each `spend` SHALL be
exact in transit and rounded once to 6 decimal places, half away from zero; each `requests` a non-negative integer.
An unavailable body SHALL hold only `available: false` and `reason`.

#### Scenario: Example available response

- **GIVEN** a session, a configured and reachable ADAS, and the request instant `2026-10-20T14:05:09.120Z`
- **WHEN** the client sends `GET /api/v1/user/usage/totals?period=month`
- **THEN** the response is `200` with a body of this shape:

```json
{
  "available": true,
  "period": "month",
  "currency": "USD",
  "current": {
    "from": "2026-10-01T00:00:00.000Z",
    "to": "2026-10-20T14:05:09.120Z",
    "spend": 318.0,
    "requests": 412
  },
  "previous": {
    "from": "2026-09-01T00:00:00.000Z",
    "to": "2026-09-20T14:05:09.120Z",
    "spend": 265.0,
    "requests": 377
  }
}
```

#### Scenario: Money is rounded to six decimals

- **GIVEN** ADAS reports a window spend of `0.123456789012`
- **WHEN** the response is built
- **THEN** that window's `spend` is `0.123457`

#### Scenario: No paid calls

- **GIVEN** ADAS reports for a window a null spend with a count of `0`, or with a null count, as a sum over no rollup row
  can be
- **WHEN** the response is built
- **THEN** that window has spend `0` and requests `0`, and `available` is `true`

#### Scenario: Unavailable body

- **WHEN** the totals are unavailable for any reason
- **THEN** the body is exactly `{ "available": false, "reason": <reason> }`, with no `period`, `currency`, `current`
  or `previous`

## ADDED Requirements

### Requirement: Root request counting

Each user request SHALL be counted once, whether it succeeded or failed. On the log path (Usage read source), every
figure except `tokens` SHALL come only from root calls that reached a deployment: rows whose `parent_deployment` is
null and whose `deployment` is not empty, with or without a price. Spend SHALL be the sum of their chain-inclusive
`total_price`, a null adding `0`, and `requests` their number. On the rollup path, Rollup figures applies instead.

#### Scenario: An application chain counts once

- **GIVEN** the user made one request to application `my-app` (root span, `total_price` 0.30), which called `gpt-4o`
  (child span, `parent_deployment` `my-app`, `total_price` 0.25)
- **WHEN** the history is returned
- **THEN** `totals` is `{ "spend": 0.3, "requests": 1 }` and `byModel` holds `my-app` with spend `0.3` and no `gpt-4o`
  entry

#### Scenario: A root call without a price counts as a request

- **GIVEN** a root span of `my-app` whose `total_price` is null
- **WHEN** the history is returned
- **THEN** it adds `1` to `requests` and `0` to `spend`

#### Scenario: A failed call is counted

- **GIVEN** DIAL Core writes analytics rows for failed calls (ai-dial-core#2320), and in the window the user made one
  priced request to `gpt-4o` (`total_price` 0.10) and two that failed: one answered `503` and one stream that broke
  after its headers and kept status `200`, both with a null `total_price`
- **WHEN** the history is returned
- **THEN** `totals` is `{ "spend": 0.1, "requests": 3 }` and the `gpt-4o` entry has spend `0.1` and `requests` `3`

#### Scenario: A refused call is counted in the whole history

- **GIVEN** spending limits in `enforce` refused a root call of the user to `gpt-4o` (`budget_outcome` `exhausted` or
  `no_budget`, null `total_price`)
- **WHEN** the whole history is returned
- **THEN** that call adds `1` to `requests` of `totals`, of its date and of the `gpt-4o` entry, and adds no spend

#### Scenario: A call to a model without pricing is counted

- **GIVEN** a successful root call to a model that has no pricing configured, so its `total_price` is null
- **WHEN** the history is returned
- **THEN** that call adds `1` to `requests` and `0` to `spend`

#### Scenario: A request that reached no deployment is not counted on the log

- **GIVEN** one root call to `gpt-4o`, and one root row with an empty `deployment`, because DIAL Core answered `404` for
  an unknown deployment
- **WHEN** the history is returned from the log
- **THEN** `available` is `true`, `totals.requests` is `1`, and no `byModel` entry stands for the second request

#### Scenario: Root calls that never have a price

- **GIVEN** the user's client sent one MCP request to toolset `my-tools` (a root row with `deployment` `my-tools` and no
  price) and nothing else in the window
- **WHEN** the history is returned from the log
- **THEN** `totals` is `{ "spend": 0, "requests": 1 }` and `byModel` is
  `[{ "deployment": "my-tools", "spend": 0, "requests": 1 }]`

#### Scenario: Tokens of an application chain come from its model rows

- **GIVEN** the same request to `my-app`, whose own row reports no usage, and whose `gpt-4o` child row reports
  `prompt_tokens` 1200 and `cached_prompt_tokens` 800
- **WHEN** the history is returned with `tokens`
- **THEN** `totals` is still `{ "spend": 0.3, "requests": 1 }`, and `tokens` is
  `{ "prompt": 1200, "cached": 800, "cacheCreation": 0 }`

#### Scenario: The same chain on the rollup

- **GIVEN** the same request to `my-app`, and a caller whose schema lists `user_usage_hourly`
- **WHEN** the history is returned
- **THEN** `totals.spend` is the chain's sum of `deployment_price` (`0.25` when `gpt-4o` is its only priced model
  call), not the root's `total_price`, and no document names `parent_deployment` or `total_price`

### Requirement: Daily usage series

`daily` SHALL have exactly one entry per UTC calendar date from the date of `period.from` to the date of `period.to`
inclusive, ascending, with `date` as `YYYY-MM-DD`. A date without counted rows SHALL read spend `0`, requests `0` and
an empty `byModel`. Each entry's `byModel` SHALL use only the keys of the top-level `byModel`, `other` and
`unattributed` included, and SHALL omit keys with zero spend and zero requests on that date.

#### Scenario: Days without usage are zero-filled

- **GIVEN** a `week` window from Monday to Thursday, with usage only on Tuesday, and a caller schema without the
  client-identity enrichment
- **WHEN** the history is returned
- **THEN** `daily` has four entries in date order, and Monday, Wednesday and Thursday each read
  `{ "spend": 0, "requests": 0, "byModel": {} }`

#### Scenario: Days without usage are zero-filled with the client split

- **GIVEN** the same window and usage, and a caller schema with the client-identity enrichment
- **WHEN** the history is returned
- **THEN** Monday, Wednesday and Thursday each read `{ "spend": 0, "requests": 0, "byModel": {}, "byClient": {} }`

#### Scenario: A day with only failed calls has requests and no spend

- **GIVEN** a `week` window in which the user's only root calls of Wednesday are two calls to `gpt-4o` that failed, so
  neither has a price, made from client `chat`
- **WHEN** the history is returned
- **THEN** Wednesday reads `{ "spend": 0, "requests": 2, "byModel": { "gpt-4o": 0 } }`, and its `byClient`, when present,
  is `{ "chat": 0 }`

#### Scenario: Empty usage

- **GIVEN** the caller has no counted row in the window
- **WHEN** the history is returned
- **THEN** `available` is `true`, `totals` is `{ "spend": 0, "requests": 0 }`, `byModel` is `[]`, and every `daily`
  entry is zero

#### Scenario: Daily keys in a root mode

- **GIVEN** a budget history in a root mode with 12 named roots and rows without a root
- **WHEN** the history is returned
- **THEN** every `daily[].byModel` key is one of the 10 listed roots, `other` or `unattributed`, and never a model
  name or one of the two folded roots

### Requirement: Model usage breakdown

`byModel` SHALL list at most 10 named entries by spend descending, then requests descending, then name ascending: the
root deployments of the user's whole history; in budget scope the models the budget paid for (`model`) or the roots
the user called (`root`, `root_nested`). Every deployment or root with a counted row SHALL make an entry, with or
without spend (Entries without spend). The entries SHALL sum to `totals`, up to rounding.

#### Scenario: A deployment with only failed calls is listed last

- **GIVEN** `gpt-4o` with spend 0.10 and 1 request, and `claude` whose 5 calls in the window all failed
- **WHEN** the history is returned
- **THEN** `byModel` is `gpt-4o` with spend `0.1` and requests `1`, then `claude` with spend `0` and requests `5`

#### Scenario: A budget in model mode names the serving model

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=model`, and the user called alias `pro-tier`, whose paid calls `gpt-4o` served
- **WHEN** the caller requests that budget's history
- **THEN** `byModel` has an entry `gpt-4o` and none for `pro-tier`

### Requirement: Model remainder entry

When more than 10 named entries have usage, or in a root mode a real root is named `other` or `unattributed` (Reserved
names in a root breakdown), one `byModel` entry `deployment: "other"` SHALL follow the named ones with the remainder
of spend and requests. In a root mode `unattributed` SHALL come last.

#### Scenario: More than ten deployments are folded into other

- **GIVEN** 12 root deployments with usage in the window
- **WHEN** the history is returned
- **THEN** `byModel` has 11 entries: the 10 highest-spend deployments, then `other` with the summed spend and requests
  of the remaining two, and each `daily[].byModel` uses those same keys

#### Scenario: Ten or fewer deployments have no other entry

- **GIVEN** 3 root deployments with usage in the window
- **WHEN** the history is returned
- **THEN** `byModel` has exactly 3 entries and no `other`

#### Scenario: Daily other is the day's remainder

- **GIVEN** 12 root deployments with usage, and a day on which only the two lowest-ranked deployments were used
- **WHEN** the history is returned
- **THEN** that day's `byModel` is `{ "other": <that day's spend> }`

### Requirement: Client usage breakdown

`byClient` SHALL be present only when the caller's view of ADAS exposes the client-identity enrichment
(`usage_client_identity.client_type`) and the client split and per-day client split were both read. Otherwise it SHALL
be absent, not an empty list, on the body and every `daily` entry. It SHALL list `{ client, spend, requests }` per
client type, by spend descending, from the counted rows only. Counted rows without an enrichment value SHALL be client
`unknown`.

#### Scenario: Enrichment available

- **GIVEN** ADAS exposes `usage_client_identity.client_type` to the caller
- **WHEN** the history is returned
- **THEN** `byClient` is present, and its client values are ADAS's own labels (for example `chat`, `claudecode`,
  `dialcli`, `other`) or `unknown`

#### Scenario: A client with only failed calls is listed

- **GIVEN** ADAS exposes the enrichment, and both root calls of client `dialcli` in the window failed on Tuesday
- **WHEN** the history is returned
- **THEN** `byClient` has a `dialcli` entry with spend `0` and requests `2`, after every client with spend, and Tuesday's
  `byClient` has `dialcli` with the value `0`

#### Scenario: Enrichment missing

- **GIVEN** ADAS does not expose `usage_client_identity.client_type` to the caller
- **WHEN** the history is returned
- **THEN** the body has no `byClient` key, no `daily` entry has a `byClient` key, and every other field is unchanged

#### Scenario: Enrichment lookup fails but the core queries succeed

- **GIVEN** the totals, daily and model queries succeed, and the client-identity check or client query fails
- **WHEN** the history is returned
- **THEN** `available` is `true`, `byClient` is absent from the body and from every `daily` entry, the per-day client
  query is not sent, and the failure is logged at `warn`

#### Scenario: The per-day client query fails

- **GIVEN** the client split succeeds and ADAS answers the per-day client query with an error or a timeout
- **WHEN** the history is returned
- **THEN** `available` is `true`, `byClient` is absent from the body and from every `daily` entry, and one `warn` line
  says the client breakdown was omitted and why

#### Scenario: A malformed per-day client row

- **GIVEN** a per-day client row whose day is outside the window, whose client was not requested, or whose spend or
  requests cell is malformed
- **WHEN** the history is built
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, as for a malformed client split or per-day
  model row

### Requirement: Latest request time

On the log path (Usage read source), an available body SHALL include `latestRequestAt` when the window has a counted
row: the latest `request_time` of the rows its `totals` count, failed calls included, as ISO-8601 UTC with
milliseconds. It SHALL be absent when no row is counted, and on the rollup path, which has no request times. It is not
an ingest watermark: rows ingested later can move it. It SHALL add no ADAS call.

#### Scenario: Latest request across days

- **GIVEN** a `week` window whose daily totals report a latest request of `2026-11-02 18:20:01.500` on Monday and
  `2026-11-03 09:52:17.204` on Tuesday
- **WHEN** the history is returned
- **THEN** `latestRequestAt` is `"2026-11-03T09:52:17.204Z"`

#### Scenario: A later failed call moves it

- **GIVEN** the caller's latest priced root call of the window was at `2026-11-03T09:52:17.204Z`, and a root call to
  `gpt-4o` at `2026-11-03T09:58:00.000Z` failed with a null `total_price`
- **WHEN** the history is returned from the log
- **THEN** `latestRequestAt` is `"2026-11-03T09:58:00.000Z"`

#### Scenario: Empty window

- **GIVEN** the caller has no counted row in the window
- **WHEN** the history is returned
- **THEN** `available` is `true` and the body has no `latestRequestAt` key

#### Scenario: Budget scope

- **GIVEN** a budget whose latest paid model call in the window was at `2026-11-03T09:41:05.000Z`, and a
  later call of the same user that no budget paid for
- **WHEN** the caller requests that budget's history
- **THEN** `latestRequestAt` is `"2026-11-03T09:41:05.000Z"`

#### Scenario: Every text rendering of the timestamp

- **GIVEN** ADAS renders the latest request of a day as `2026-11-03 09:52:17`, `2026-11-03 09:52:17.204` or
  `2026-11-03 09:52:17.204000`
- **WHEN** the history is returned
- **THEN** `latestRequestAt` is `"2026-11-03T09:52:17.000Z"`, `"2026-11-03T09:52:17.204Z"` and
  `"2026-11-03T09:52:17.204Z"` respectively

#### Scenario: A malformed latest-request cell is an unexpected response

- **GIVEN** a daily totals row whose latest-request cell is null, not text, not a timestamp, or on another date than
  the row's day
- **WHEN** the history is built
- **THEN** the body is `{ "available": false, "reason": "unavailable" }`, logged at `error` without the cell value

#### Scenario: No latest request on the rollup

- **GIVEN** a caller whose schema lists `user_usage_hourly`, with counted calls in the window
- **WHEN** the history is returned
- **THEN** `available` is `true`, the body has no `latestRequestAt` key, and the daily totals document selects no
  latest-request column

### Requirement: Fixed usage queries

Every ADAS query document SHALL be a constant defined in the BFF. Only bound values SHALL vary, as typed literals: the
window bounds; the ranked names of the per-day model and served-by queries; the client names of the per-day client
query; the session ids of the sessions MCP count; and in budget scope the validated `costObject` and `policy`. The
breakdown mode, the read source and the caller's schema SHALL only select among the documents.

#### Scenario: Only bound values vary

- **WHEN** two requests for different periods are compared
- **THEN** their ADAS query documents differ only in the timestamp literal values

#### Scenario: The per-day client document

- **GIVEN** a client split whose first ranked names are `chat`, `unknown` and `claudecode`
- **WHEN** the per-day client query is sent
- **THEN** its filter is the client split's followed by `usage_client_identity.client_type` `in`
  `['chat', '', 'claudecode']` (`unknown` is read as the empty value of a row without one), it selects the UTC
  day, the client type, the decimal text of the summed price and `count()`, groups by the day and the client type,
  sorts by both ascending and asks for at most 310 rows

#### Scenario: Rows without a root are read by a constant query

- **GIVEN** a root mode
- **WHEN** the BFF reads the per-day spend of rows without a root
- **THEN** its document compares `root_deployment` with a null literal on the log path and with `''` on the rollup
  path, holds no name, and no query uses a function to replace a null root

#### Scenario: Only root modes name the root column

- **WHEN** the `dial_usage_log` documents of `model` and of a root mode are compared for the same budget and period
- **THEN** only the root mode's documents name `root_deployment`, and the daily totals, client split, per-day client
  and token totals documents are identical in both

#### Scenario: The latest counted request is a constant column of the daily totals

- **WHEN** the `dial_usage_log` daily totals documents of two requests for different periods, scopes or breakdown
  modes are compared
- **THEN** each selects the same `to_string(max(request_time))` column beside the day, spend and request columns, and
  they differ only as the daily totals documents did before that column existed

### Requirement: Usage queries carry no other input

The own-rows predicate SHALL be part of every ADAS query document and SHALL NOT vary. The BFF SHALL NOT build SQL,
SHALL NOT use ADAS's SQL endpoint, and SHALL NOT forward into a query any browser input other than the bound values of
Fixed usage queries.

#### Scenario: Two users send identical documents

- **GIVEN** two different users request the same period at the same instant
- **WHEN** their ADAS query documents are compared
- **THEN** they are identical, because the caller is identified by ADAS from each request's token, not by the document

### Requirement: Row conditions of the log documents

Of the `dial_usage_log` documents, only the token totals and the sessions documents other than the MCP count SHALL
carry the priced-row condition, `deployment_price` `ne` a null literal. The whole history's other documents SHALL
instead test `deployment` `ne` `''`. A budget's other documents and the spend totals SHALL carry neither. The rollup
documents follow Fixed rollup documents.

#### Scenario: The counted rows follow the scope

- **WHEN** the `dial_usage_log` daily totals, model ranking, per-day model, client split, per-day client, per-day
  without a root and served-by documents of a user-scope and a budget-scope request are inspected
- **THEN** no filter compares a price column; after the window bounds and the own-rows predicate, a user-scope filter
  holds `parent_deployment` `eq` a null literal and then
  `{ "op": "ne", "args": [{ "type": "field", "name": "deployment" }, { "type": "value", "value_type": "string", "value": "" }] }`,
  and a budget-scope filter holds the three budget predicates; any `in` list or root-null comparison comes last

#### Scenario: The token totals document is constant

- **WHEN** the `dial_usage_log` token totals documents of a user-scope and a budget-scope request for the same period
  are compared
- **THEN** both select the same three sums, `sum(if(equals(event_kind, 'embedding'), 0, <counter>))` over
  `prompt_tokens`, `cached_prompt_tokens` and `cache_creation_tokens`; have no `group_by` and ask for one row; filter,
  after the window bounds, the own-rows predicate and the scope conjuncts, on exactly one priced-row condition on
  `deployment_price`; compare `event_kind` in no conjunct and carry no root-span predicate; and differ only in the
  scope conjuncts: none beside the own-rows predicate in user scope, the three budget predicates in budget scope

#### Scenario: The sessions documents price on deployment_price in both scopes

- **WHEN** the session page, totals, daily and day-bounds documents of a user-scope and a budget-scope sessions
  request are inspected
- **THEN** each filter holds, after the window bounds, the own-rows predicate and the scope conjuncts (none in user
  scope, the three budget predicates in budget scope), exactly one priced-row condition on `deployment_price`, and no
  root-span predicate; the MCP count holds `event_kind = 'mcp'`, `mcp_method = 'tools/call'` and the `in` list of
  session ids instead

### Requirement: Usage history of one budget

`GET /api/v1/user/usage/history` SHALL accept optional `costObject` and `policy` query parameters. When both are
present, every figure of an available response SHALL cover only the model calls that budget paid for: rows of the
window whose `budget_cost_object` and `budget_policy` equal them and whose `budget_outcome` is `paid`, at any depth of
the call chain. Spend SHALL be the sum of `deployment_price` and `requests` the number of those calls.

#### Scenario: Budget narrowing

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN` is unset
- **WHEN** a signed-in caller requests `period=month&costObject=engineering&policy=policies/company/pro` and DIAL
  Analytics lists the budget columns
- **THEN** every query filters the window by the three budget predicates, without the root-span predicate, and only
  the token totals add the priced-row condition on `deployment_price`; every query except the token totals sums `deployment_price`;
  and the body includes `budget: { costObject: "engineering", policy: "policies/company/pro", breakdown: "model" }`

### Requirement: Failed and refused calls of a budget

In a budget's history, a paid call without a price, such as one that failed after the budget check, SHALL count in
`requests` and add no spend and no `tokens`. A call that spending limits refused has no `paid` outcome and SHALL count
in no figure.

#### Scenario: A paid call that failed is counted

- **GIVEN** a model call the budget's check marked `paid` whose upstream then answered `503`, so its row has outcome
  `paid` and a null `deployment_price`, and one paid call with `deployment_price` 0.25
- **WHEN** the caller requests that budget's history
- **THEN** `totals` is `{ "spend": 0.25, "requests": 2 }`, on the log path and on the rollup path

#### Scenario: A refused call is not the budget's usage

- **GIVEN** one paid call with `deployment_price` 0.25, and one call refused with outcome `exhausted` and one with
  `no_budget`
- **WHEN** the caller requests that budget's history
- **THEN** `totals` is `{ "spend": 0.25, "requests": 1 }`, and the refused calls are in no `daily`, `byModel` or
  `byClient` entry

### Requirement: Budget of the usage history response

An available response narrowed to a budget SHALL include `budget` with the requested `costObject` and `policy` and the
configured `breakdown`. Without the parameters, the response SHALL NOT include `budget` and the queries SHALL be those
of the whole history. The values SHALL reach DIAL Analytics only as string literals of the fixed structured queries.

#### Scenario: No budget requested

- **WHEN** the caller requests only `period`
- **THEN** the queries keep the root-span predicate and `total_price`, and the body has no `budget`

### Requirement: Paid usage across all budgets

Each window's figures SHALL cover the caller's model calls that any budget paid for, failed ones included: rows of the
window whose `budget_outcome` is `paid`, at any depth of a call chain. `spend` SHALL be the sum of their
`deployment_price`, a null adding `0`, and `requests` their number. Rows without an outcome or with another one SHALL
count in neither. On the rollup path (Usage read source) they SHALL be the sums of `spend` and `calls` over the `paid`
rows.

#### Scenario: An application chain counts its paid model call once

- **GIVEN** in the window the user called application `my-app` (no outcome), which called `gpt-4o`, whose row has
  outcome `paid` and `deployment_price` 0.25
- **WHEN** the totals are returned
- **THEN** that window has spend `0.25` and requests `1`

#### Scenario: Calls of two budgets are summed

- **GIVEN** in the window one paid call of cost object `engineering` (0.10) and one of `research` (0.20)
- **WHEN** the totals are returned
- **THEN** that window has spend `0.3` and requests `2`

#### Scenario: Calls no budget paid for are not counted

- **GIVEN** in the window a call that spending limits refused (`budget_outcome` `exhausted` or `no_budget`), and a row written before DIAL Core logged
  the charged budget (no outcome)
- **WHEN** the totals are returned
- **THEN** neither adds to `spend` or `requests`

#### Scenario: A paid call without a price is counted

- **GIVEN** in the current window one paid call with `deployment_price` 0.10, and one paid call whose upstream failed
  after the budget check, so its row has outcome `paid` and a null `deployment_price`
- **WHEN** the totals are returned
- **THEN** `current` has spend `0.1` and requests `2`, and `previous` follows the same rule

#### Scenario: The same calls on the rollup

- **GIVEN** a caller whose schema of `user_usage_hourly` lists `budget_outcome`, `spend` and `calls`, and the calls of
  the scenarios above
- **WHEN** the totals are returned
- **THEN** each window has the same spend and requests as on the log path, read from the rollup's paid rows

### Requirement: Counted rows on the rollup

Budget scope and the totals SHALL count every rollup row whose `budget_outcome` is `paid`. The whole history, the
token totals apart, SHALL count only rows whose `deployment` is not empty. Only the token totals SHALL leave out rows
whose `spend` is null. A row groups the calls of one hour, root, deployment, client and budget, so a call without a
price can add tokens it reported only when a priced call shares its row.

#### Scenario: A paid call without a price in its own row is counted

- **GIVEN** budget `A` paid for one priced `gpt-4o` call at 10:15, and a `gpt-4o` call it paid for at 12:40 failed
  without a price, the only one of its rollup row
- **WHEN** budget `A`'s history and the totals are returned from the rollup
- **THEN** both count `2` requests with the spend of the priced call, and the failed call adds to no `tokens` figure

#### Scenario: A paid call without a price that shares a priced row

- **GIVEN** the same two calls, both between 10:00 and 11:00 with the same root, deployment, client and budget
- **WHEN** budget `A`'s history is returned from the rollup
- **THEN** its `totals.requests` is `2` and its spend is that of the priced call

#### Scenario: A request that reached no deployment is not counted

- **GIVEN** in the window one request to `gpt-4o`, and one request whose rollup row has an empty `deployment`, an empty
  `root_deployment` and a null `spend`
- **WHEN** the whole history is returned from the rollup
- **THEN** `totals.requests` is `1`, and `byModel` has no `unattributed` entry

#### Scenario: The whole history keeps an application's request

- **GIVEN** one request to `my-app`, whose own rollup row has a null `spend` and `requests` 1
- **WHEN** the whole history is returned from the rollup
- **THEN** the request is counted, because no document but the token totals compares `spend` with a null literal

#### Scenario: A refused call on the rollup

- **GIVEN** a rollup row of `gpt-4o` with `budget_outcome` `no_budget`, a null `spend`, `requests` 1 and `calls` 1
- **WHEN** the whole history, a budget's history and the totals are returned from the rollup
- **THEN** only the whole history counts it, as `1` request without spend

### Requirement: Same request counts on both sources

For the same calls, the rollup path and the log path SHALL give the same `requests` in `totals` and every `daily`
entry of the whole history and of a budget's history, and in both windows of the spend totals. Calls made since the
rollup's last refresh and windows that end inside an hour (Rollup windows are whole hours) are excepted. `byModel` and
`byClient` MAY group the requests differently.

#### Scenario: Mixed calls of one day

- **GIVEN** on one past date the user called `my-app`, which made two `gpt-4o` calls budget `A` paid for, one priced and
  one failed; called `gpt-4o` directly once with success and once with a failure, both paid by `A`; and had one direct
  call refused with `no_budget`
- **WHEN** the whole history, budget `A`'s history and the totals are returned from the log and from the rollup
- **THEN** on both sources the whole history counts `4` requests on that date, budget `A`'s history counts `4`, and the
  totals count `4`

#### Scenario: A failed call that shares an hour with a priced one

- **GIVEN** a priced and a failed `gpt-4o` call paid by budget `A`, first in the same UTC hour and then in two different
  hours
- **WHEN** budget `A`'s history is returned from either source
- **THEN** `totals.requests` is `2` in both cases

### Requirement: Entries without spend

A model, root, served-by model or client whose counted calls in the window all lack a price SHALL be listed with spend `0`
and its requests, under the same ordering as every other entry. It SHALL therefore come after every entry with spend,
and SHALL NOT take one of the 10 named places from an entry with spend.

#### Scenario: Ten paid models and one with only failed calls

- **GIVEN** 10 models with spend in the window, and an 11th with 500 requests that all failed
- **WHEN** the history is returned
- **THEN** `byModel` lists the 10 models with spend, then `other` with spend `0` and requests `500`

#### Scenario: Fewer than ten paid models

- **GIVEN** 3 models with spend, and two with only failed calls: `model-a` with 2 requests and `model-b` with 7
- **WHEN** the history is returned
- **THEN** `byModel` lists the 3 models with spend, then `model-b`, then `model-a`, both with spend `0`, and no `other`

#### Scenario: A served-by model with only failed calls

- **GIVEN** `root_nested`, and root `pro-tier` whose paid calls went to `gpt-4o` (spend 0.8, 30 calls) and to
  `gpt-4o-mini` (3 calls, all failed)
- **WHEN** the budget's history is returned
- **THEN** the `pro-tier` entry has requests `33` and `servedBy`
  `[{ "deployment": "gpt-4o", "spend": 0.8, "requests": 30 }, { "deployment": "gpt-4o-mini", "spend": 0, "requests": 3 }]`

#### Scenario: A real entry named other frees a place

- **GIVEN** outside a root breakdown 10 models with spend, one of them named `other`, and an 11th whose calls all failed
- **WHEN** the history is returned
- **THEN** `byModel` lists the 9 other models with spend, then `other` with the usage of the model named `other` and of
  the 11th, and the 11th is not listed by name. The per-day client split follows the same rule for a client named
  `other`

## REMOVED Requirements

### Requirement: Priced root-span counting

**Reason**: A failed request is still a request the user made. The log left out every root call without a price, while
the rollup counts them.

**Migration**: Read "Root request counting". `requests` on the log now includes root calls without a `total_price`.
Spend does not change.

### Requirement: Daily series

**Reason**: A day with only failed calls no longer reads zero: it has requests and no spend.

**Migration**: Read "Daily usage series". A client that counts active days by `requests` counts such a day; one that
wants days with spend tests `spend`.

### Requirement: Model breakdown

**Reason**: A deployment or root whose calls all lack a price is now listed, with spend `0`.

**Migration**: Read "Model usage breakdown" and "Model remainder entry". The order, the limit of 10 and the remainder
rule do not change.

### Requirement: Client breakdown

**Reason**: A client whose calls all failed is now listed, with spend `0`.

**Migration**: Read "Client usage breakdown". When `byClient` is present and how it is ordered do not change.

### Requirement: Latest counted request

**Reason**: A failed call is now counted, and the latest counted request is the latest request, failed or not.

**Migration**: Read "Latest request time". Presence, format and cost do not change.

### Requirement: Fixed server-side queries

**Reason**: The priced-row condition is no longer part of every log document.

**Migration**: Read "Fixed usage queries", "Usage queries carry no other input" and "Row conditions of the log
documents". Only the condition on the price changes.

### Requirement: Usage history narrowed to one budget

**Reason**: A paid call that failed now counts in the budget's requests.

**Migration**: Read "Usage history of one budget", "Failed and refused calls of a budget" and "Budget of the usage
history response". The parameters and the `budget` field do not change.

### Requirement: Spend across all budgets

**Reason**: A paid call that failed now counts in the window's requests.

**Migration**: Read "Paid usage across all budgets". `spend` does not change.

### Requirement: Priced rows on the rollup

**Reason**: Budget histories and the totals count paid calls without a price, so they no longer leave out rows without
`spend`.

**Migration**: Read "Counted rows on the rollup". An exact count no longer depends on a priced count from ADAS.
