# Spec Delta

## MODIFIED Requirements

### Requirement: Prompt token totals

When read, an available body SHALL include `tokens` `{ prompt, cached, cacheCreation }`: the window's sums of
`prompt_tokens`, `cached_prompt_tokens` and `cache_creation_tokens` over the caller's own rows with a
`deployment_price`, at any depth and whatever their `event_kind`; in budget scope, the budget's paid ones only. An
`embedding` row and a NULL counter SHALL add `0`. `prompt` includes `cached` and `cacheCreation`.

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
- **THEN** `tokens` is `{ "prompt": 0, "cached": 0, "cacheCreation": 0 }`, and the priced root spans that made them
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
- **THEN** `tokens.prompt` is `1200`

#### Scenario: No row in the window

- **GIVEN** ADAS answers the token totals query with one row whose sums are all null
- **WHEN** the history is returned
- **THEN** `tokens` is `{ "prompt": 0, "cached": 0, "cacheCreation": 0 }`

#### Scenario: The token totals stay confined to the caller's rows

- **WHEN** the token totals query is sent
- **THEN** its filter carries the own-rows comparison of `user_hash` with `caller.user_hash` as a top-level conjunct
  and holds no user identifier as a literal

### Requirement: Token totals need the token columns

The BFF SHALL send the token totals query only when the caller's schema of `dial_usage_log` lists `prompt_tokens`,
`cached_prompt_tokens`, `cache_creation_tokens`, `event_kind` and `deployment_price`, so that no query names a column a
`columns` allowlist hides. Otherwise `tokens` SHALL be absent, one `warn` line SHALL name the missing columns, and
every other field SHALL be unchanged.

#### Scenario: Token columns hidden by an allowlist

- **GIVEN** the caller's `*` grant on `dial_usage_log` has a `columns` allowlist without `cache_creation_tokens`, so
  the caller's schema does not list it
- **WHEN** the caller requests `period=week`
- **THEN** no token totals query is sent, the body has `available: true` and no `tokens` key, every other field is as
  it would be with the column visible, and one `warn` line names `cache_creation_tokens` and the period

#### Scenario: The model price hidden without a budget

- **GIVEN** the caller's `*` grant on `dial_usage_log` has a `columns` allowlist that lists the four token columns and
  `total_price` but not `deployment_price`
- **WHEN** the caller requests `period=month` without a budget
- **THEN** no token totals query is sent, the body has `available: true` and no `tokens` key, `totals`, `daily`,
  `byModel` and `byClient` are as they would be with the column visible, and one `warn` line names `deployment_price`
  and the period

#### Scenario: A failed schema read without a budget

- **GIVEN** no budget, and the schema read fails while the daily totals and ranking succeed
- **WHEN** the history is returned
- **THEN** `available` is `true`, `tokens` and `byClient` are absent, and the failure is logged at `warn`

### Requirement: Fixed server-side queries

Every ADAS query document SHALL be a constant defined in the BFF. Only the window bounds (typed timestamp literals),
for the per-day model and served-by queries the already-ranked deployment or root names, and for the sessions MCP
count the session ids the session page returned (typed string literals in an `in` list), and in budget scope the
validated `costObject` and `policy` (string literals) vary. The breakdown mode and the caller's schema only select
among the constant documents. The own-rows predicate is part of every document and SHALL NOT vary. Every document
except the sessions MCP count SHALL carry the priced-row condition, compared `ne` with a null literal: the price
column it sums, or `deployment_price` for the token totals. The BFF SHALL NOT build SQL, SHALL NOT use ADAS's SQL
endpoint, and SHALL NOT forward any other browser input into a query.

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
- **THEN** both select the same three sums, `sum(if(equals(event_kind, 'embedding'), 0, <counter>))` over
  `prompt_tokens`, `cached_prompt_tokens` and `cache_creation_tokens`; have no `group_by` and ask for one row; filter,
  after the window bounds, the own-rows predicate and the scope conjuncts, on exactly one priced-row condition on
  `deployment_price`; compare `event_kind` in no conjunct and carry no root-span predicate; and differ only in the
  scope conjuncts: none beside the own-rows predicate in user scope, the three budget predicates in budget scope

#### Scenario: The sessions documents price on deployment_price in both scopes

- **WHEN** the session page, totals and daily documents of a user-scope and a budget-scope sessions request are
  inspected
- **THEN** each filter holds, after the window bounds, the own-rows predicate and the scope conjuncts (none in user
  scope, the three budget predicates in budget scope), exactly one priced-row condition on `deployment_price`, and no
  root-span predicate; the MCP count holds `event_kind = 'mcp'`, `mcp_method = 'tools/call'` and the `in` list of
  session ids instead

### Requirement: Usage history narrowed to one budget

`GET /api/v1/user/usage/history` SHALL accept optional `costObject` and `policy` query parameters. When both are
present, every figure of an available response SHALL cover only the priced model calls that budget paid for: rows of
the window whose `budget_cost_object` equals `costObject`, whose `budget_policy` equals `policy`, whose
`budget_outcome` is `paid` and whose `deployment_price` is not null, at any depth of the call chain, with spend summed
from `deployment_price`. A paid row without a price, such as a call that failed after the budget check, SHALL count in
no figure, `tokens` included. The response SHALL then include `budget` with the requested `costObject` and `policy`
and the configured `breakdown`, and `requests` SHALL count those model calls. Without the parameters, the queries and
the response SHALL be unchanged and SHALL NOT include `budget`. The values SHALL reach DIAL Analytics only as string
literals of the fixed structured queries.

#### Scenario: Budget narrowing

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN` is unset
- **WHEN** a signed-in caller requests `period=month&costObject=engineering&policy=policies/company/pro` and DIAL
  Analytics lists the budget columns
- **THEN** every query filters the window by the three budget predicates and the priced-row condition on
  `deployment_price`, without the root-span predicate; every query except the token totals sums `deployment_price`;
  and the body includes `budget: { costObject: "engineering", policy: "policies/company/pro", breakdown: "model" }`

#### Scenario: A paid call that failed is not counted

- **GIVEN** a model call the budget's check marked `paid` whose upstream then answered `503`, so its row has outcome
  `paid` and a null `deployment_price`, and one paid call with `deployment_price` 0.25
- **WHEN** the caller requests that budget's history
- **THEN** `totals` is `{ "spend": 0.25, "requests": 1 }`

#### Scenario: No budget requested

- **WHEN** the caller requests only `period`
- **THEN** the queries keep the root-span predicate and `total_price`, and the body has no `budget`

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
- **THEN** every query filters on the own-rows comparison beside the window bounds, the three budget predicates and
  the priced-row condition on `deployment_price`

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
