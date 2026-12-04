# Design

## Context

See proposal.md (Why, Problem, Decisions) for the motivation and the product decisions, and the specs delta for the
behavior. This section lists only the state the design builds on: `origin/development` at `c6353de`, which includes
epam/ai-dial-chat#10155 (`9120a3e`), #10162 (`611aee4`) and #10145.

- **Queries.** `apps/chat-api/src/usage-history/queries/usage-history.queries.ts` holds every ADAS document.
  - `windowFilter(window, scope, ...extra)` emits the window bounds, `OWN_ROWS_PREDICATE`, the scope conjuncts, then
    the extras.
  - `countedScope(budget)` is the root-span predicate (user scope) or the three budget predicates, then `isNotNull`
    of the summed price column (#10162 D1). `PAID_SCOPE` and `tokenScope` are its siblings.
  - The local wire types allow `eq`, `ne`, `ge`, `lt` and `in`. `FnExpr` has no `distinct`, and `UsageExpr` has no
    integer literal.
  - `CLIENT_TYPE_FIELD` reads the enrichment through `dial_usage_log` as `usage_client_identity.client_type`, and Q4
    groups on its alias.
- **ADAS plumbing.** `usage-analytics.ts` has `readUsageSchema`, `runUsageQuery`, `discoverUsageSchema` (private
  `schemaFieldNames`), `reportSchemaFailure` and `reportQueryFailure`, which return `UsageHistoryUnavailableReason`.
- **Mapper.** `usage-history.mapper.ts` exports `readRows`, `parseSpend`, `parseUsage`, `toRoundedSpend`,
  `USAGE_CURRENCY`, `UNKNOWN_CLIENT` and `UsageHistoryMappingError`. `parseRequests`, `parseTokenCount`, `parseDay`
  and `parseLatestRequest` (`LATEST_REQUEST_PATTERN`, truncation to milliseconds, day check) are private.
- **Golden file.** `tests/usage-history.queries.golden.json` pins the history documents byte for byte.
- **ADAS** (`epam/ai-dial-analytics` `development` `92b1ab4`):
  - `FnExpr` is `(name, distinct, args)`. `count`, `sum` and `avg` accept `distinct`.
  - `min` and `max` take any column. `if(condition, then, else)` takes an `equals` condition and widens numeric
    branches. `not_empty(text)` is false for `''` and NULL. All of them are in the catalog since the repository's
    first public commit (0.23).
  - An enrichment is `LEFT JOIN`ed when a query names one of its columns. Under `join_use_nulls = 0`, an unmatched
    row reads the column's type default (`''`), not NULL. So `IS NOT NULL` is true on a row the enrichment has not
    reached, and `ne ''` is false on it.
  - Offset pages hold at most 1000 rows. A global aggregate answers one row.
  - The `sessions_rollup` pipeline filters `length(usage_client_identity.client_session_id) > 0`, groups by that id,
    and takes `max` of `client_session_source` and `client_type`, `count(distinct trace_id)` for turns, and
    `sum(deployment_price)` for cost, over every hop.
- **DIAL Core** (`release-0.51`):
  - `deployment_price` is written only when `ModelCostCalculator` returns a positive cost for the called
    deployment (`RateLimiter.increase`). So an application, router, route or MCP row, a failed or refused call and a
    call to an unpriced model have none.
  - `chat.id` is read with `ProxyContext.getRequestHeader`, which falls back to the headers stored in the
    per-request key. `ApiKeyData` stores only the job-title header and `X-CONVERSATION-ID`. So every hop of a chat chain
    carries the conversation id, while the harness headers (`x-claude-code-session-id`, `thread-id`,
    `x-session-id`) reach only the hop the harness called.
- **epam/ai-dial-analytics#12** is open (checked 2026-12-03). Messages and Responses rows have `event_kind = ''`.

## Goals / Non-Goals

**Goals:**

- One new route that reuses the shared ADAS plumbing, the window helper, the money parser and the own-rows filter
  order, with no byte change to any history or totals document, DTO schema, log line or generated method.
- Every figure from constant documents, at most five calls, three steps, bounded pages.

**Non-Goals:**

- Q7 (history token totals) and its `llm_call` gap. That is a follow-up (tasks.md, "Follow-ups").
- A shared "session" abstraction for a future per-turn route. The mapper is written for this page only.

## Decisions

### D1. Layout: a third controller and service beside history and totals

- New files in `apps/chat-api/src/usage-history/`:
  - `user-usage-sessions.controller.ts` (`UserUsageSessionsController`, `@Controller({ path: 'user', version: '1' })`,
    `@Get('usage/sessions')`, `@Header('Cache-Control', 'private, no-store')`);
  - `usage-sessions.service.ts` (`UsageSessionsService`);
  - `usage-sessions.mapper.ts`;
  - `dto/get-user-usage-sessions-query.dto.ts` and `dto/user-usage-sessions-response.dto.ts`;
  - `types/usage-sessions-unavailable-reason.ts`.
- `usage-history.module.ts` registers the controller and the service.
- The model is the totals route (spend-totals D1). The history service already orchestrates three steps and up to
  eight documents, so a method on it would grow it further and mix two response shapes.
- The controller reads `req.user.at` and the validated DTO, and builds the budget as the history controller does.
- Authorization: the global session guard, as on every `user/usage/*` route. No role is required: the own-rows
  predicate confines every query, and the caller's ADAS grants decide what is readable.

Rejected: `GET /user/usage/history?groupBy=session`. The history's spec takes no input that shapes a query, and the
two bodies share nothing but `period`.

### D2. The session scope and the four builders

In `queries/usage-history.queries.ts`, beside `buildTokenTotalsQuery`, for the same reason as spend-totals D3: the
private helpers stay private, and one file lists every document.

- New constants:
  - `SESSION_ID_FIELD`, `SESSION_SOURCE_FIELD` (`usage_client_identity.client_session_id`, `…client_session_source`);
  - `TRACE_ID_FIELD`;
  - `SESSION_FIELDS = [SESSION_ID_FIELD, SESSION_SOURCE_FIELD, CLIENT_TYPE_FIELD, TRACE_ID_FIELD]`;
  - `SESSION_TOKEN_FIELDS = [PROMPT_TOKENS_FIELD, CACHED_PROMPT_TOKENS_FIELD, EVENT_KIND_FIELD]`;
  - `MCP_EVENT_KIND = 'mcp'`, `EMBEDDING_EVENT_KIND = 'embedding'`;
  - `SESSION_PAGE_SIZE = 100`, `SESSION_PAGE_LIMIT = SESSION_PAGE_SIZE + 1`, `SESSION_TOTALS_LIMIT = 2`,
    `SESSION_DAILY_LIMIT = DAILY_TOTALS_LIMIT`, `SESSION_MCP_LIMIT = SESSION_PAGE_SIZE`;
  - the aliases `usage_session_id`, `usage_session_source`, `usage_first_request`, `usage_latest_request_rank`,
    `usage_turns`, `usage_sessions`, `usage_has_session` and `usage_mcp_calls`. `usage_client`, `usage_latest_request`,
    `usage_requests`, `usage_spend`, `usage_prompt_tokens`, `usage_cached_tokens` and `usage_day` are reused.
- `sessionScope(budget)`: the three budget predicates or nothing, then `isNotNull('deployment_price')`. It has no
  root-span predicate in either scope, because a session is counted over its model rows at any depth, as the rollup
  does. The price column is `deployment_price` in both scopes.
- `HAS_SESSION_ID = { op: 'ne', args: [field(SESSION_ID_FIELD), stringValue('')] }`. It is `ne ''`, not
  `IS NOT NULL`: an unmatched enrichment reads `''` (Context), so `IS NOT NULL` would admit every row the enrichment
  has not reached. It also excludes the real empty id. No new comparison operator is needed.
- Builders, each `entity: dial_usage_log`, `mode: aggregate`:

  | Doc | Builder | Filter after the bounds and own rows | Group / sort / page |
  | --- | --- | --- | --- |
  | S1 page | `buildSessionPageQuery(window, budget, { tokens })` | `sessionScope`, `HAS_SESSION_ID` | `usage_session_id`; `usage_latest_request_rank` desc, `usage_session_id` asc; 101 |
  | S2 totals | `buildSessionTotalsQuery(window, budget)` | `sessionScope` | `usage_has_session`; `usage_has_session` asc; 2 |
  | S3 daily | `buildSessionDailyQuery(window, budget)` | `sessionScope`, `HAS_SESSION_ID` | `usage_day`; `usage_day` asc; 31 |
  | S4 MCP | `buildSessionMcpCallsQuery(window, sessionIds)` | `event_kind = 'mcp'`, `SESSION_ID_FIELD in [...]` | `usage_session_id`; `usage_session_id` asc; 100 |

- S1 `select`:
  - the session id;
  - `max(source)`, `max(client_type)`;
  - `to_string(min(request_time))`, `to_string(max(request_time))`, and the raw `max(request_time)` as a sort-only
    rank, as Q2's `usage_spend_rank` is. Sorting the text would also work for `DateTime64(3)`, but would depend on a
    rendering detail;
  - `count(distinct trace_id)`, `count()`, `to_string(sum(deployment_price))`;
  - with `tokens: true`, the two token sums of D4.

  The full user-scope document without tokens is in the specs delta ("The session page document").
- S2 `select`: `not_empty(session id)` as `usage_has_session`, `count(distinct session id)`,
  `count(distinct trace_id)`, `count()` and the spend text. See D5.
- S3 `select`: `DAY_SELECT` and `count(distinct session id)`.
- S4 `select`: the session id and `count()` as `usage_mcp_calls`.
  - S4 is the one sessions document without a price conjunct, because MCP rows carry no price. It also has no budget
    conjunct, because they carry no budget (proposal, Decisions).
  - It throws for 0 or more than 100 ids, as Q3 does for its names. The ids are the ones S1 returned, sent only as
    string literals.
- Wire types: `FnExpr` gains `distinct?: true`. The key is omitted when it is false, so every existing document stays
  byte-identical. `UsageExpr` gains `IntegerValue { type: 'value'; value_type: 'integer'; value: string }`, used only
  by D4's `0`. Helpers `countDistinct(name)` and `integerValue(n)` sit next to `fn` and `stringValue`.

Rejected: grouping S1 by `(client_session_id, client_session_source)`. The same id can arrive through `chat_id` on
one hop and through a native header on another. It would then be listed twice, and the Sessions tab of ADAS would show
it once.

### D3. Discovery of the session columns

`usage-analytics.ts` gains `discoverSessionSchema(schema): SessionSchemaDiscovery`, built on `schemaFieldNames`:

```ts
interface SessionSchemaDiscovery {
  missingSessionColumns: string[]; // SESSION_FIELDS not listed
  budgetColumns: boolean;          // BUDGET_FIELDS all listed
  missingTokenColumns: string[];   // SESSION_TOKEN_FIELDS not listed
  hasEventKind: boolean;
}
```

`discoverUsageSchema`, `SchemaDiscovery` and the history service do not change. A separate function keeps the history
service's discovery fallback object (which lists every field of `SchemaDiscovery`) untouched. The session columns are
also checked as names, not as one boolean, so the `warn` line can name what an operator must add.

`trace_id` is among the required columns: a `columns` allowlist that hides it would make S1 fail with `400`. Step 2
would read that `400` as an ADAS without caller values (`forbidden` with `OWN_ROWS_HINT`), which is the wrong
diagnosis.

### D4. Prompt tokens leave embedding rows out

The token sums are columns of S1, so they add no call:

- `sum(if(equals(event_kind, 'embedding'), 0, prompt_tokens))` as `usage_prompt_tokens`;
- the same over `cached_prompt_tokens` as `usage_cached_tokens`.

Over S1's rows, which are priced, this is every model call except embeddings. It includes Messages and Responses
(`''`), so the harness cache hit rate is right whatever #12's status. It excludes application rows, which have no
price, so an application's self-reported usage is not added twice (it is in the history's Q7). Embedding rows are left
out because their prompt tokens can be large and are never cached, which would sink the hit rate. They are still
counted in `requests` and `spend`.

- The `0` branch is an integer literal. `if` widens it against the `Nullable(UInt32)` column. `sum` skips NULL, and
  the mapper reads a NULL sum as `0` (`parseTokenCount`).
- S1 names the token columns only when `missingTokenColumns` is empty. Otherwise S1 is sent without them: a constant
  second variant, so no query names a hidden column. One `warn` names the missing columns.
- Rejected: an `event_kind` filter in S1 (`ne 'embedding'`). It would drop embedding spend from the session.
  Rejected: tokens over every priced row, embeddings included. It is simpler, but it makes the hit rate wrong for
  RAG chats.
- Rejected: a separate optional token query, as Q7. It needs a sixth call, and with the `in` list of the page it would
  have to wait for S1, adding a fourth step.

### D5. Window totals and the rows without a session id in one query

S2 groups the session scope by `not_empty(session id)`, so one call answers two rows:

- The `true` row gives `totals`: `sessions` (distinct ids), `turns`, `requests`, `spend`.
- The `false` row gives `withoutSession`: `requests` and `spend`. Its distinct counts are ignored, because the `''`
  value would count as one session.
- A missing row reads as zero.

The rows without a session id include the rows the enrichment has not reached yet. A row that is about a minute old
moves from `withoutSession` to a session once the enrichment runs. The README says so.

The `usage_has_session` cell is ADAS's rendering of a boolean expression. ClickHouse `notEmpty` returns `UInt8`, and
ADAS types it `boolean`. The mapper accepts `true`/`false` and `1`/`0`. Any other value, two rows with the same key,
or more than two rows is an unexpected response (`unavailable`).

Rejected: two global aggregates, one with `ne ''` and one with `eq ''`. They give the same figures for one more call,
six in all, which is over the bound. Rejected: conditional sums in one row (`sum(if(not_empty(id), price, 0))`). The
distinct session count would need a `case` with a null branch, which is three expressions for what a group key does.

### D6. Service flow

`UsageSessionsService.getUsageSessions(accessToken, period, budgetRequest?)`, subject `Usage sessions (${period})`:

1. Not configured → `debug` and `not_configured`, no call. `window = resolveUsageWindow(period, new Date())`.
2. **Step 1.** `await readUsageSchema`, then `discoverSessionSchema`. The order of the checks:
   - a failed read → `reportSchemaFailure`;
   - `missingSessionColumns` non-empty → one `warn` naming them and the recommended catalog's
     `usage_client_identity`, then `sessions_unsupported`;
   - with a budget, `!budgetColumns` → one `warn` as in the history, then `budget_unsupported`.

   Every query names an enrichment field, so the queries cannot race the read as the history's unscoped queries do.
3. **Step 2.** `Promise.all` of S1, S2 and S3. They are all first queries, so `reportQueryFailure(…, false)`
   applies, and a `400` to any of them is `forbidden`. They are mapped inside the same `try`, and any mapping error is
   `unavailable` at `error`.
4. **Step 3.** `queryMcpCalls(ids)` runs only when `hasEventKind` and the page is not empty. It never rejects, like
   `queryTokenTotals`. A query failure (any status, `400` included, a timeout or a network error) or a
   `UsageHistoryMappingError` logs one `warn` and returns `undefined`. The body then has no `mcpCalls`.
5. `buildAvailableSessions(...)` places the mapped figures. With `hasEventKind` false, one `warn` names `event_kind`
   and that `mcpCalls` is omitted.

Call count: 1 + 3 + 1 = 5 in three steps, or 4 in two steps without `event_kind` or with an empty page.

The reasons from the shared reporters are `UsageHistoryUnavailableReason`. They are converted to D7's enum by one
exhaustive `switch` (`toSessionsReason`), so the shared reporters keep their signature.

### D7. A named reason enum of its own

`types/usage-sessions-unavailable-reason.ts`: `UsageSessionsUnavailableReason` with `NotConfigured`, `Unavailable`,
`Forbidden`, `BudgetUnsupported` (the same values) and `SessionsUnsupported = 'sessions_unsupported'`.

- Why not add the member to `UsageHistoryUnavailableReason`: that named schema types the `reason` of the history and
  totals responses. A new member would change both routes' OpenAPI documents and generated types for a value they
  never return. The proposal's "must not change" covers them.
- Cost: four values are written twice in source, and there is one conversion `switch`. `npm run validate:lib-duplicates`
  checks only `apps/*` against `libs/*`, so it is not affected.
- Rejected: a `string` `reason` without an enum. The repository rule is named enum schemas for reasons (history D7).

### D8. Mapper: `usage-sessions.mapper.ts`

- Shared parsers become exports of `usage-history.mapper.ts`, with unchanged bodies:
  - `parseRequests` is exported as the count parser;
  - `parseTokenCount`;
  - `parseDay`;
  - `parseRequestTime(cell): Date`, the body of `parseLatestRequest` without the day check.

  `parseLatestRequest` becomes `parseRequestTime` plus that check. The history mapper spec must pass unchanged, and it
  proves the move.
- `mapSessionPage(body, window)`:
  - `readRows`. More than 101 rows is unexpected.
  - Each row:
    - the id must be a non-empty string;
    - the source must be a non-empty string;
    - the client is a string, or empty or null for `unknown` (as `mapClientSplit`);
    - each instant goes through `parseRequestTime`, must lie in `[from, to)` after truncation, and must satisfy
      `first ≤ last`;
    - turns and requests go through `parseRequests`, spend through `parseSpend`, tokens through `parseTokenCount`
      when present.
  - A duplicate id is unexpected.
  - The rows are re-sorted by `lastRequestAt` desc, then `id` asc (a defensive copy of ADAS's order, as
    `rankDeployments` does). `truncated = rows.length > 100`, and the first 100 are kept.
- `mapSessionTotals(body)`: D5.
- `mapSessionDaily(body, window)`: `parseDay` against `window.dates`, a duplicate day is unexpected, zero-filled in
  date order.
- `mapMcpCalls(body, ids)`: at most 100 rows. Each id must be one of the page's and appear once, and each count goes
  through `parseRequests`. Ids absent from the rows read `0`. Any violation throws, and D6 turns that into an omitted
  `mcpCalls`.
- `buildAvailableSessions` rounds every spend once with `toRoundedSpend` and writes instants with `toISOString()`.
- Not validated, on purpose (freshness D5 non-goal): `turns ≤ requests`, `cached ≤ prompt`, and that the page sums
  to at most the totals. S1, S2 and S3 run at slightly different instants, so rows ingested between them can make a
  page figure exceed the totals by those rows.

### D9. DTOs and OpenAPI

- `GetUserUsageSessionsQueryDto`: `period` (`enumName: 'UsageHistoryPeriod'`), and `costObject`/`policy` with the
  validators of `GetUserUsageHistoryQueryDto`, the same `ValidateIf` and the exported `BUDGET_KEY_MAX_LENGTH`. Its
  descriptions say "sessions". The history DTO is not reused, because its descriptions say "narrow the history".
- `UserUsageSessionsResponseDto`: `available` (required), and the optional `reason`
  (`enumName: 'UsageSessionsUnavailableReason'`), `period` (the existing `UsageHistoryWindowDto`, same shape),
  `budget` (`UsageSessionsBudgetDto { costObject, policy }`, without the history's `breakdown`), `currency`,
  `totals` (`UsageSessionsTotalsDto`), `withoutSession` (`UsageSessionsUnattributedDto`), `daily`
  (`UsageSessionsDailyEntryDto[]`), `sessions` (`UsageSessionEntryDto[]`) and `truncated`. It is one flattened
  schema, as the other two responses (history D7).
- Counts are `@ApiProperty({ type: 'integer', minimum: 0 })`, instants `format: 'date-time'`. `source` and `client`
  are `string` with the ADAS labels in the description, not enums, because ADAS adds labels without a BFF release.
- The descriptions state:
  - the scope: priced model calls at any depth with a session id, or a budget's paid ones;
  - that `requests` and `spend` differ from the history's root-span figures;
  - that `turns` counts traces with a counted row;
  - that MCP calls are not narrowed to the budget;
  - that the token sums exclude embedding calls, and that the rate `cachedPromptTokens ÷ promptTokens` is a lower
    bound when a provider reports no cache counters;
  - the lag (ingest plus about a minute of enrichment), and that `withoutSession` includes rows the enrichment has not
    reached.
- The handler is `getUserUsageSessions`, which `operationIdFactory` turns into `UserApi.getUserUsageSessions`.
  `@ApiResponse` covers `200`, `400` and `401`.
- `npm run openapi` regenerates `libs/chat-api-client`. The diff must only add: no line of the history or totals
  schemas changes.

### D10. Golden documents and tests

- A new `tests/usage-sessions.queries.golden.json` holds S1 (with and without tokens), S2, S3 and S4, in user scope
  and in budget scope. Its instant is the existing golden file's `2026-11-18T14:05:09.120Z` month, so the two files
  read alike. The history golden file is not touched, and a test asserts it is byte-identical.
- The test files mirror the sources: `usage-sessions.queries.spec.ts`, `usage-sessions.mapper.spec.ts`,
  `usage-sessions.service.spec.ts`, `user-usage-sessions.controller.integration.spec.ts` and
  `user-usage-sessions.timing.integration.spec.ts`, plus additions to `usage-analytics.spec.ts`. tasks.md lists the
  cases.
- The OpenAPI schema test, `apps/chat-api/src/openapi/tests/user-usage-sessions-response.schema.spec.ts` (modeled on
  `user-usage-totals-response.schema.spec.ts`), asserts the operation, its parameters, the response schema, the two
  enum schemas, and that `UsageHistoryUnavailableReason` still lists exactly its four values.
- `200` with `available: false`, not a `502`/`503`, follows the history and totals contract (history D6, D7), against
  the generic preference of the `api-design` skill. One status lets a client render "not available here" without
  treating a missing catalog as an outage.

### D11. Docs

- `apps/chat-api/README.md`, "Usage history (DIAL Analytics)":
  - a **Sessions** paragraph: the route, the rows and session definition, the difference from the history, the page
    and `truncated`, `withoutSession`, the MCP and token rules, the cost (five ADAS calls in three steps), and the lag;
  - prerequisite 10: the recommended catalog's `usage_client_identity` with `usage-client-identity-live` armed, and,
    with a `columns` allowlist on `*`, `trace_id`, `deployment_price`, `event_kind`, `prompt_tokens`,
    `cached_prompt_tokens` and the three enrichment fields;
  - the `ANALYTICS_URL` and `ANALYTICS_TIMEOUT_MS` rows of the environment table name all three routes.
  `mcp_tool_call_name` is not listed: the recommended count does not read it.
- `docs/architecture.md`: one route-table row for `GET /api/v1/user/usage/sessions`.
- The main spec's Purpose of `user-usage-history` gains the sessions route, as a direct edit (tasks.md, 1.7).

## Risks / Trade-offs

- [A harness session's calls made by an application have no session id] Core copies only `X-CONVERSATION-ID` into
  the per-request key (Context). So the model rows below an application a harness called carry no harness id, and if
  only those rows are priced, the session is not listed. → `withoutSession` shows their requests and spend. The README
  names the case. It is fixed upstream only when Core propagates the harness header or ADAS maps `session.id`.
- [No pricing, no sessions] A session counts only priced rows. On an installation without `pricing` the list is empty
  and `totals` is zero, as the history counts no requests there (#10162). → Stated in the spec, the DTO and the
  README.
- [Enrichment lag] Rows appear in a session about a minute after ingest, which itself lags the call by minutes. →
  Documented. `withoutSession` holds them in the meantime.
- [Not checked against a live ADAS with the catalog] The boolean group key's cell type, `count` with `distinct` over
  an enrichment field, and `if(equals(...))` inside `sum` come from ADAS's spec and source, not from a run. → The
  mapper accepts both boolean renderings, and every failure is a typed `unavailable`. The implementation report says
  whether a live ADAS was used.
- [MCP rows' session id] An MCP call through DIAL carries a session id only when the client sent one on that call. If
  it did not, the session reads `mcpCalls: 0`. → The DTO says "MCP calls through DIAL that carried the session id".
- [Budget sessions show unpaid tool calls] → Chosen (proposal, Decisions) and stated in the DTO and README.
- [Query cost] S1 groups every session of a month for one user, under ADAS's 20-second limit and the BFF's
  `ANALYTICS_TIMEOUT_MS`. The own-rows predicate and the window keep it to one user's rows. A timeout is
  `unavailable`, never partial. A measured slow ADAS would justify the rollup alternative later.
- [Figures differ from ADAS's Sessions tab] The tab sums tokens over every hop and lags up to 15 minutes. This route
  sums tokens over priced non-embedding rows. → The README says which to trust for what.

## Migration Plan

Deploy chat-api. No configuration, environment variable, migration or ADAS change is needed. Without the recommended
catalog the route answers `sessions_unsupported`. Rollback: revert the commit and rerun `npm run openapi`. The other
routes are unaffected, because their documents, schemas and services do not change.

Release: `development` only. `release-1.4` lacks #10162, whose `ne` operator, `isNotNull` and priced rule this change
builds on. A cherry-pick would have to follow #10162 there, which itself waits for a DIAL Core release with #2320. It
needs its own go-ahead.

## Open Questions

- Whether a consumer later wants the per-tool split (`mcp_tool_call_name`) or `offset` paging. Both are additive:
  an optional field, and an optional parameter with the same body shape.

## Revised after review

A strict review of the implementation changed these points before merge. The main spec carries the result; the
delta spec in this folder keeps the text as proposed.

- **MCP tool calls, not MCP traffic (D2, D6).** `event_kind = 'mcp'` marks every MCP hop. That includes
  `initialize`, `notifications/initialized`, `tools/list` and `ping`, so one tool call read as four or five. S4 now
  also compares `mcp_method` (the JSON-RPC `method` ADAS reads from the request body) with `tools/call`. It is sent
  only when the schema lists `event_kind` and `mcp_method` (`SESSION_MCP_FIELDS`). A call whose method ADAS could not
  read is not counted.
- **`deployment_price` is a session column (D3).** S1–S3 name it, so a `columns` allowlist that hid it made ADAS
  answer `400`, which step 2 read as `forbidden` with the own-rows hint. That is the misdiagnosis D3 avoided for
  `trace_id`. It is now in `SESSION_FIELDS`, and a hidden one answers `sessions_unsupported`.
- **One warning for the omitted optional fields (D6).** The token sums and the MCP count both read `event_kind`. A
  single `warn` line now names the omitted fields and each missing column once, instead of one line per field.
- **No duplicated parsers (D8).** The sessions mapper uses the history mapper's `parseName` and a shared
  `parseClientName`, which `mapClientSplit` now uses too. `parseLatestRequest` checks the date of the parsed instant
  instead of running the pattern twice.
- **Required arguments.** `buildSessionPageQuery` and `mapSessionPage` take the token flag without a default, so a
  forgotten argument fails to compile instead of dropping the token sums. The service takes `budget` directly.
- **`UsageSessionsWithoutSessionDto` (D9).** It was named `UsageSessionsUnattributedDto`, but "unattributed" already
  means "paid rows without a root" in this domain, and the name ships in the generated client.
- **Test.** The service spec drives a truncated page of 101 rows and checks that S4 carries exactly the 100 listed ids.
