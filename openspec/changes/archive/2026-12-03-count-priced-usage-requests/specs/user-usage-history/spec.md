# Spec Delta

## ADDED Requirements

### Requirement: Priced root-span counting

Each priced user request SHALL be counted once. Every figure except `tokens` SHALL come only from priced root spans:
rows whose `parent_deployment` is null and whose `total_price` is not null. Spend SHALL be the sum of their
chain-inclusive `total_price`, and `requests` their number. Child spans and root spans without a price SHALL
contribute neither. `tokens` follows Prompt token totals, and `latestRequestAt` the priced root spans.

#### Scenario: An application chain counts once

- **GIVEN** the user made one request to application `my-app` (root span, `total_price` 0.30), which called `gpt-4o`
  (child span, `parent_deployment` `my-app`, `total_price` 0.25)
- **WHEN** the history is returned
- **THEN** `totals` is `{ "spend": 0.3, "requests": 1 }` and `byModel` holds `my-app` with spend `0.3` and no `gpt-4o`
  entry

#### Scenario: A root span without a price is not counted

- **GIVEN** a root span whose `total_price` is null
- **WHEN** the history is returned
- **THEN** it adds `0` to `requests` and `0` to `spend`

#### Scenario: A failed call is not counted

- **GIVEN** DIAL Core writes analytics rows for failed calls (ai-dial-core#2320), and in the window the user made one
  priced request to `gpt-4o` (`total_price` 0.10) and two that failed: one answered `503` and one stream that broke
  after its headers and kept status `200`, both with a null `total_price`
- **WHEN** the history is returned
- **THEN** `totals` is `{ "spend": 0.1, "requests": 1 }` and the `gpt-4o` entry has `requests` `1`

#### Scenario: A refused call is not counted

- **GIVEN** spending limits in `enforce` refused a root call of the user (`budget_outcome` `exhausted` or `no_budget`,
  null `total_price`)
- **WHEN** the history is returned
- **THEN** that call adds nothing to `requests`, to `spend` or to any `daily`, `byModel` or `byClient` entry

#### Scenario: A call to a model without pricing is not counted

- **GIVEN** a successful root call to a model that has no pricing configured, so its `total_price` is null
- **WHEN** the history is returned
- **THEN** that call adds nothing to `requests` or `spend`

#### Scenario: Tokens of an application chain come from its model rows

- **GIVEN** the same request to `my-app`, whose own row reports no usage, and whose `gpt-4o` child row reports
  `prompt_tokens` 1200 and `cached_prompt_tokens` 800
- **WHEN** the history is returned with `tokens`
- **THEN** `totals` is still `{ "spend": 0.3, "requests": 1 }`, and `tokens` is
  `{ "prompt": 1200, "cached": 800, "cacheCreation": 0 }`


## MODIFIED Requirements

### Requirement: Daily series

`daily` SHALL have exactly one entry per UTC calendar date from the date of `period.from` to the date of `period.to`
inclusive. Entries SHALL be in ascending date order, with `date` formatted `YYYY-MM-DD`. A date without counted usage
SHALL appear with spend `0`, requests `0` and an empty `byModel`. Each entry's `byModel` SHALL use only the keys of the
top-level `byModel`, `other` and `unattributed` included, and SHALL omit keys that have zero spend and zero requests on
that date.

#### Scenario: Days without usage are zero-filled

- **GIVEN** a `week` window from Monday to Thursday, with usage only on Tuesday
- **WHEN** the history is returned
- **THEN** `daily` has four entries in date order, and Monday, Wednesday and Thursday each read
  `{ "spend": 0, "requests": 0, "byModel": {} }`

#### Scenario: A day with only failed calls is zero

- **GIVEN** a `week` window in which every root span of Wednesday failed or was refused, so none has a price
- **WHEN** the history is returned
- **THEN** Wednesday reads `{ "spend": 0, "requests": 0, "byModel": {} }`

#### Scenario: Empty usage

- **GIVEN** the caller has no priced root spans in the window
- **WHEN** the history is returned
- **THEN** `available` is `true`, `totals` is `{ "spend": 0, "requests": 0 }`, `byModel` is `[]`, and every `daily`
  entry is zero

#### Scenario: Daily keys in a root mode

- **GIVEN** a budget history in a root mode with 12 named roots and rows without a root
- **WHEN** the history is returned
- **THEN** every `daily[].byModel` key is one of the 10 listed roots, `other` or `unattributed`, and never a model
  name or one of the two folded roots

### Requirement: Model breakdown

`byModel` SHALL list at most 10 named entries ordered by spend descending, then requests descending, then name
ascending: the root deployments of the user's whole history; in budget scope the models the budget paid for (`model`)
or the roots the user called (`root`, `root_nested`). Only counted rows SHALL make an entry, so a deployment or root
whose calls in the window all lack a price SHALL NOT be listed. When more named entries have usage, or in a root mode a
real root is named `other` or `unattributed` (Reserved names in a root breakdown), one entry `deployment: "other"`
SHALL follow with the remainder of spend and requests, and in a root mode `unattributed` comes last. The entries SHALL
sum to `totals`, up to rounding.

#### Scenario: More than ten deployments are folded into other

- **GIVEN** 12 root deployments with usage in the window
- **WHEN** the history is returned
- **THEN** `byModel` has 11 entries: the 10 highest-spend deployments, then `other` with the summed spend and requests
  of the remaining two, and each `daily[].byModel` uses those same keys

#### Scenario: Ten or fewer deployments have no other entry

- **GIVEN** 3 root deployments with usage in the window
- **WHEN** the history is returned
- **THEN** `byModel` has exactly 3 entries and no `other`

#### Scenario: A deployment with only failed calls is not listed

- **GIVEN** 10 root deployments with priced calls in the window, and an 11th whose root spans all failed
- **WHEN** the history is returned
- **THEN** `byModel` has exactly the 10 priced deployments and no `other`

#### Scenario: Daily other is the day's remainder

- **GIVEN** 12 root deployments with usage, and a day on which only the two lowest-ranked deployments were used
- **WHEN** the history is returned
- **THEN** that day's `byModel` is `{ "other": <that day's spend> }`

#### Scenario: A budget in model mode names the serving model

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=model`, and the user called alias `pro-tier`, whose paid calls `gpt-4o` served
- **WHEN** the caller requests that budget's history
- **THEN** `byModel` has an entry `gpt-4o` and none for `pro-tier`

### Requirement: Client breakdown

`byClient` SHALL be present only when the caller's view of ADAS exposes the client-identity enrichment
(`usage_client_identity.client_type`). It SHALL list `{ client, spend, requests }` per client type, ordered by spend
descending, from the counted rows only. Priced root spans without an enrichment value SHALL be reported as client
`unknown`. When the enrichment is unavailable, `byClient` SHALL be absent, not an empty list.

#### Scenario: Enrichment available

- **GIVEN** ADAS exposes `usage_client_identity.client_type` to the caller
- **WHEN** the history is returned
- **THEN** `byClient` is present, and its client values are ADAS's own labels (for example `chat`, `claudecode`,
  `dialcli`, `other`) or `unknown`

#### Scenario: A client with only failed calls is not listed

- **GIVEN** ADAS exposes the enrichment, and every root span of client `dialcli` in the window failed
- **WHEN** the history is returned
- **THEN** `byClient` has no `dialcli` entry

#### Scenario: Enrichment missing

- **GIVEN** ADAS does not expose `usage_client_identity.client_type` to the caller
- **WHEN** the history is returned
- **THEN** the body has no `byClient` key and every other field is unchanged

#### Scenario: Enrichment lookup fails but the core queries succeed

- **GIVEN** the totals, daily and model queries succeed, and the client-identity check or client query fails
- **WHEN** the history is returned
- **THEN** `available` is `true`, `byClient` is absent, and the failure is logged at `warn`

### Requirement: Latest counted request

An available body SHALL include `latestRequestAt` when the window has a counted row: the latest `request_time` among
the rows its `totals` count, in the same scope, as ISO-8601 UTC with milliseconds. A row without a price is not counted
and SHALL NOT set it. It SHALL be absent when no row is counted. It is the time of the latest counted request, not an
ingest watermark: rows ingested later can move it. It SHALL add no ADAS call.

#### Scenario: Latest request across days

- **GIVEN** a `week` window whose daily totals report a latest request of `2026-11-02 18:20:01.500` on Monday and
  `2026-11-03 09:52:17.204` on Tuesday
- **WHEN** the history is returned
- **THEN** `latestRequestAt` is `"2026-11-03T09:52:17.204Z"`

#### Scenario: A later failed call does not move it

- **GIVEN** the caller's latest priced root span of the window was at `2026-11-03T09:52:17.204Z`, and a root span at
  `2026-11-03T09:58:00.000Z` failed with a null `total_price`
- **WHEN** the history is returned
- **THEN** `latestRequestAt` is `"2026-11-03T09:52:17.204Z"`

#### Scenario: Empty window

- **GIVEN** the caller has no counted row in the window, for example because every call in it failed
- **WHEN** the history is returned
- **THEN** `available` is `true` and the body has no `latestRequestAt` key

#### Scenario: Budget scope

- **GIVEN** a budget whose latest paid model call with a price in the window was at `2026-11-03T09:41:05.000Z`, and a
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

### Requirement: Usage history narrowed to one budget

`GET /api/v1/user/usage/history` SHALL accept optional `costObject` and `policy` query parameters. When both are
present, every figure of an available response SHALL cover only the priced model calls that budget paid for: rows of
the window whose `budget_cost_object` equals `costObject`, whose `budget_policy` equals `policy`, whose
`budget_outcome` is `paid` and whose `deployment_price` is not null, at any depth of the call chain, with spend summed
from `deployment_price`. A paid row without a price, such as a call that failed after the budget check, SHALL count in
no figure except `tokens`. The response SHALL then include `budget` with the requested `costObject` and `policy` and
the configured `breakdown`, and `requests` SHALL count those model calls. Without the parameters, the queries and the
response SHALL be unchanged and SHALL NOT include `budget`. The values SHALL reach DIAL Analytics only as string
literals of the fixed structured queries.

#### Scenario: Budget narrowing

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN` is unset
- **WHEN** a signed-in caller requests `period=month&costObject=engineering&policy=policies/company/pro` and DIAL
  Analytics lists the budget columns
- **THEN** every query except the token totals filters the window by the three budget predicates and the priced-row
  condition on `deployment_price`, without the root-span predicate, and sums `deployment_price`; the token totals keep
  the three budget predicates only; and the body includes
  `budget: { costObject: "engineering", policy: "policies/company/pro", breakdown: "model" }`

#### Scenario: A paid call that failed is not counted

- **GIVEN** a model call the budget's check marked `paid` whose upstream then answered `503`, so its row has outcome
  `paid` and a null `deployment_price`, and one paid call with `deployment_price` 0.25
- **WHEN** the caller requests that budget's history
- **THEN** `totals` is `{ "spend": 0.25, "requests": 1 }`

#### Scenario: No budget requested

- **WHEN** the caller requests only `period`
- **THEN** the queries keep the root-span predicate and `total_price`, and the body has no `budget`

### Requirement: Fixed server-side queries

Every ADAS query document SHALL be a constant defined in the BFF. Only the window bounds (typed timestamp literals),
for the per-day model and served-by queries the already-ranked deployment or root names (typed string literals in an
`in` list), and in budget scope the validated `costObject` and `policy` (string literals) vary. The breakdown mode
only selects among the constant documents. The own-rows predicate is part of every document and SHALL NOT vary. Every
document except the token totals SHALL carry the priced-row condition: the price column it sums compared `ne` with a
null literal. The BFF SHALL NOT build SQL, SHALL NOT use ADAS's SQL endpoint, and SHALL NOT forward any other browser
input into a query.

#### Scenario: Only bound values vary

- **WHEN** two requests for different periods are compared
- **THEN** their ADAS query documents differ only in the timestamp literal values

#### Scenario: Two users send identical documents

- **GIVEN** two different users request the same period at the same instant
- **WHEN** their ADAS query documents are compared
- **THEN** they are identical, because the caller is identified by ADAS from each request's token, not by the document

#### Scenario: The priced-row condition follows the scope

- **WHEN** the daily totals, model ranking, per-day model, client split, per-day without a root and served-by
  documents of a user-scope and a budget-scope request are inspected
- **THEN** each filter holds, after the window bounds, the own-rows predicate and the scope conjuncts, exactly one
  `{ "op": "ne", "args": [{ "type": "field", "name": <price> }, { "type": "value", "value_type": "null", "value": null }] }`
  whose `<price>` is `total_price` in user scope and `deployment_price` in budget scope, followed by any `in` list or
  root-null comparison

#### Scenario: Rows without a root are read by a constant query

- **GIVEN** a root mode
- **WHEN** the BFF reads the per-day spend of rows without a root
- **THEN** its document compares `root_deployment` with a null literal and holds no name, and no query uses a
  function to replace a null root

#### Scenario: Only root modes name the root column

- **WHEN** the documents of `model` and of a root mode are compared for the same budget and period
- **THEN** only the root mode's documents name `root_deployment`, and the daily totals, client split and token totals
  documents are identical in both

#### Scenario: The latest counted request is a constant column of the daily totals

- **WHEN** the daily totals documents of two requests for different periods, scopes or breakdown modes are compared
- **THEN** each selects the same `to_string(max(request_time))` column beside the day, spend and request columns, and
  they differ only as the daily totals documents did before that column existed

#### Scenario: The token totals document is constant

- **WHEN** the token totals documents of a user-scope and a budget-scope request for the same period are compared
- **THEN** both select the same three token sums, compare `event_kind` with the string literal `llm_call`, have no
  `group_by` and ask for one row, carry no priced-row condition, and differ only in the scope conjuncts: none beside
  the own-rows predicate in user scope, the three budget predicates in budget scope

### Requirement: Own-rows predicate in every usage query

Every structured query the BFF sends to ADAS SHALL carry, as a top-level conjunct of its `filter`, the comparison of
the field `user_hash` with the `param` `caller.user_hash`, in user and budget scope alike, including the per-day model
query and the client split. The predicate SHALL apply to the `dial_usage_log` rows; joined enrichment fields SHALL
NOT replace or loosen it. The BFF SHALL NOT send a usage query without it.

#### Scenario: User scope

- **WHEN** a caller requests `period=week` with no budget
- **THEN** the daily totals, model ranking, per-day model and client split queries each filter on
  `{"op": "eq", "args": [{"type": "field", "name": "user_hash"}, {"type": "param", "name": "caller.user_hash"}]}`
  beside the window bounds, the root-span condition and the priced-row condition on `total_price`

#### Scenario: Budget scope

- **WHEN** a caller requests `period=month&costObject=engineering&policy=policies/company/pro`
- **THEN** every query filters on the own-rows comparison beside the window bounds and the three budget predicates,
  and every query except the token totals also on the priced-row condition on `deployment_price`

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

### Requirement: Spend across all budgets

Each window's figures SHALL cover the caller's priced model calls that any budget paid for: rows of the window whose
`budget_outcome` is `paid` and whose `deployment_price` is not null, whatever their cost object and policy, at any
depth of a call chain. `spend` SHALL be the sum of their `deployment_price`. `requests` SHALL be their number. Rows
without an outcome, with another outcome, or paid but without a price SHALL count neither.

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

- **GIVEN** in the window a model row whose `budget_outcome` is not `paid`, and a row written before DIAL Core logged
  the charged budget (no outcome)
- **WHEN** the totals are returned
- **THEN** neither adds to `spend` or `requests`

#### Scenario: A paid call without a price is not counted

- **GIVEN** in the current window one paid call with `deployment_price` 0.10, and one paid call whose upstream failed
  after the budget check, so its row has outcome `paid` and a null `deployment_price`
- **WHEN** the totals are returned
- **THEN** `current` has spend `0.1` and requests `1`, and `previous` follows the same rule

### Requirement: Spend totals fixed queries

The route SHALL send one fixed aggregate document per window. Its filter SHALL be the window bounds, the own-rows
predicate, `budget_outcome = 'paid'` and `deployment_price IS NOT NULL` (`ne` against a null literal), with no cost
object, policy or root-span condition. It SHALL select the exact decimal text of `sum(deployment_price)` and
`count()`, group by nothing and ask for one row. Only the window's timestamp literals SHALL vary.

#### Scenario: The document of a window

- **GIVEN** the window `2026-10-01T00:00:00.000Z` to `2026-10-20T14:05:09.120Z`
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
      { "op": "eq", "args": [{ "type": "field", "name": "budget_outcome" }, { "type": "value", "value_type": "string", "value": "paid" }] },
      { "op": "ne", "args": [{ "type": "field", "name": "deployment_price" }, { "type": "value", "value_type": "null", "value": null }] }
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

## REMOVED Requirements

### Requirement: Root-span counting

**Reason**: DIAL Core now writes analytics rows for failed and refused calls (epam/ai-dial-core#2320). They have no
price, and the scenario "A root span without a price counts as a request" would count them. A MODIFIED block cannot
drop that scenario, so the requirement is replaced as a whole by "Priced root-span counting". That requirement keeps
the other two scenarios unchanged.
**Migration**: Read "Priced root-span counting". `requests` counts root spans with a `total_price`. A root span
without one (a failed call, a refused call, or a call to a model without pricing) adds nothing to any figure except
`tokens`.
