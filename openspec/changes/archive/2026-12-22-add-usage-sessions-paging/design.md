# Design

## Context

See proposal.md (Why, Problem) for the motivation. This section adds only what shapes the approach.

- **Sessions route today.** A request chooses its source from the caller's schema of `user_sessions_daily`
  (`chooseSessionSource`, `apps/chat-api/src/usage-history/usage-analytics.ts:432`). It then reads either the rollup
  (R1 page, R2 totals, R3 (day, session) bounds, then R5 MCP sum, with R4 and the planned ranges only after a full R3)
  or the log (schema read, then S1 page, S2 totals and S3 daily, then S4 MCP count and the S5 ranges). Every call goes
  through one `AnalyticsCallLimiter` of 4 per request (`usage-sessions.service.ts:154`). Page one is at most eleven
  calls in four steps ("Usage sessions bounded calls").
- **Page documents.** S1 and R1 group by the session id alias `usage_session_id`, sort by
  `usage_latest_request_rank` (raw `max` of the request time) descending, then by the id ascending, and ask for 101 rows
  at offset 0. The mapper re-sorts and cuts to 100 (`usage-sessions.mapper.ts:123`, `:135`). The response's
  `lastRequestAt` comes from `usage_latest_request`, the text of the same `max`, read to the millisecond
  (`parseRequestTime`, `usage-history.mapper.ts:167`). A fraction longer than three digits is cut.
- **What ADAS offers** (epam/ai-dial-analytics, `openspec/specs/structured-query/spec.md` on its default branch):
  - `POST /v1/queries/execute` rejects a `cursor` page with `400` ("Cursor pagination is rejected"). Offset pages allow
    up to 1000 rows.
  - The filter grammar has `lt`, `gt`, `le`, `ge`, `and`, `or` and `not`.
  - Aggregate mode takes a `having` filter. `having` resolves a name to the entity column unless the caller supplied
    that name as an explicit `as` alias, and every alias of the sessions documents is explicit (`usage_*`).
  - Value literals include `string`, `integer`, `long`, `decimal` and `timestamp`.
  - The function catalog has `minus` over numeric operands only, and no timestamp difference or epoch conversion.
    This is why the BFF already adds up day spans itself (`queries/usage-history.queries.ts:1546`), and why a
    `duration` sort is out (proposal, decision 4).
- **No title anywhere.** Neither entity has a session title column, so `q` is out (proposal, decision 5).
- **The flattened response schema.** Every field but `available` is optional in `UserUsageSessionsResponseDto`
  (`dto/user-usage-sessions-response.dto.ts:313`). A later page can leave out `totals`, `withoutSession` and `daily`
  without changing a generated type.
- **Test evaluator.** `tests/usage-query-evaluator.ts:13` runs documents over in-memory rows. It ignores `sort`, cuts at
  `page.limit`, and knows only `eq`, `ne`, `ge`, `lt`, `and` and `or`. Paging tests need it to sort, to apply `having`
  and to know `gt` and `le`.

## Goals / Non-Goals

**Goals:**

- Page one, without the new parameters, sends today's documents byte for byte.
- A walk through a window that does not change lists every session exactly once, in order, for every sort and on both
  sources.
- A later page costs one page query, plus the MCP count when page one read it. It reads no schema, totals, daily
  series or day bounds.
- One request instant per request: the window, the cursor check and the documents use the same `now`.

**Non-Goals:**

- Exact stability while the window is still filling. Decision D3 states what a walk guarantees then.
- A server-side session store or cache. The cursor carries everything a later page needs.
- Any change to the counting rules, the day bounds, the totals or the MCP semantics.

## Decisions

### D1. Keyset `having` over explicit aliases

A later page sends the first page's document for the same sort with one more clause, `having`, that keeps the
sessions after the cursor in the sort order. The page still asks for offset `0` and `limit + 1` rows:

- descending: `key < k  or  (key = k  and  usage_session_id > id)`
- ascending: `key > k  or  (key = k  and  usage_session_id > id)`

The id tie-breaker is ascending in every sort, as today's `sort` already puts it (`{ usage_session_id, asc }`).

The sort keys and what `having` compares:

| Sort | `sort` field (unchanged order on page one) | `having` operand | Literal |
| --- | --- | --- | --- |
| `latest_*` | `usage_latest_request_rank` | `usage_latest_request`, the text of `max` of the request time | `string`: the exact cell text of the last listed row |
| `spend_*` | `usage_spend_rank` (new, numeric) | `usage_spend_rank` | `decimal`: the exact `usage_spend` text of the last listed row, `0` when it is NULL |
| `requests_*` | `usage_requests` | `usage_requests` | `long`: the last listed row's count |

Why the text for `latest`: the cursor must name the key exactly. A timestamp literal carries epoch milliseconds, and
`parseRequestTime` cuts any longer fraction, so two sessions within one millisecond could fall on the wrong side of
the cursor. The text has the form `YYYY-MM-DD HH:MM:SS[.fraction]`, and its date and time of day have a fixed width,
so ordering the text gives the same order as the raw value, even with fractions of different lengths
(`'…00.5' > '…00.456'`). The cursor stores the exact text ADAS returned and compares like with like. Task 1.2 confirms
the format on dev for `request_time` and `last_request_at`.

Why a new spend rank: `usage_spend` is decimal text, and decimal text does not sort numerically (`"10.5"` before
`"9.1"`). That is the same reason the history route has `SPEND_RANK_ALIAS` (`queries/usage-history.queries.ts:104`).
The rank is selected only by the `spend_*` documents, so the other goldens do not change:

- log: `sum(if(not_empty(to_string(deployment_price)), deployment_price, 0))`. A session whose rows are all unpriced
  (failed calls only) then ranks `0`, not NULL. A NULL rank would fail every `having` comparison and drop the session
  out of the walk. The same `if`/`not_empty(to_string(...))` pattern already sums tokens (`pricedTokenSum`,
  `queries/usage-history.queries.ts:1435`).
- rollup: the same expression over `spend`. The catalog declares `spend` nullable ("NULL when no call was priced"),
  so a plain `sum(spend)` would drop a session of unpriced calls out of the walk just as on the log.

The mapper still re-sorts the page defensively, now by the requested order with exact keys: the text for `latest`, the
picodollar bigint for `spend`, and the number for `requests`, then the id. It cuts at `limit`, and the last listed row
gives the cursor's key and id.

*Alternatives.* An offset in the cursor: the same ADAS cost, since `having` filters groups after ClickHouse has
aggregated the whole window anyway. But any change in front of the cursor shifts every later row by one place, so a
walk repeats or skips sessions. ADAS cursor pages are refused on this endpoint. A timestamp literal for `latest` loses
the sub-millisecond part (above).

### D2. The cursor

An opaque base64url string (no padding) of a compact JSON object, version `1`:

| Key | Meaning |
| --- | --- |
| `v` | Format version, `1`. Any other value is a malformed cursor. |
| `h` | Scope hash: the first 16 bytes, base64url, of SHA-256 over the canonical JSON of the span (`period` name or `date`), the window's `from` in epoch milliseconds, the budget as the request named it (`{costObject, policy}` or `{budget}`, or none), and `sort`. |
| `to` | The first page's window end, epoch milliseconds. Every later page reads `[from, to)`. |
| `src` | `rollup` or `log`: the source page one read. |
| `tok`, `mcp` | Whether page one had the token sums and read the MCP count. |
| `k` | The last listed row's key text, by D1. |
| `id` | The last listed row's session id. |

`limit` is not in the scope, so a client may change the page size during a walk. A keyset does not depend on it.

**Validation, in two layers, both before any ADAS call and before the `not_configured` check.** A 400 is about the
request, not about ADAS.

1. The DTO validator `IsUsageSessionsCursor`, beside `usage-date.validator.ts`, checks the shape. The cursor must
   match `^[A-Za-z0-9_-]{1,8192}$`, decode to JSON with exactly these keys, have `v = 1`, a 22-character `h`, a safe
   integer `to`, `src` from the enum, boolean `tok` and `mcp`, a non-empty `id` (the cursor length is its only cap), and a `k` that parses
   for its sort. The sort is checked in layer 2, because the validator does not know it. Each failure is the message
   `cursor must be a value of nextCursor from this route`.
2. A pure function in the new cursor module checks the scope. It takes the decoded cursor, the request's span, budget,
   sort and the window resolved at the one request instant. A different hash gives the message `cursor belongs to
   another window, budget or sort`. A `to` before `window.from` gives the same message, and so does a
   `k` that does not parse for the requested sort (latest: the timestamp text pattern; spend: the money pattern;
   requests: digits). The service calls the function first, at the request instant it also resolves the window and
   builds the documents with, before the configuration check, and throws `BadRequestException` with the message
   array. The body is then the global validation shape `{ statusCode: 400, message: [...], error: "Bad Request" }`.

A `to` after the request instant is not refused: with several replicas, the one that served the first page may run a
little ahead. A later page reads up to `min(to, now)`; no row exists after `now`, so nothing is lost.

A month or week that rolls over between two pages changes `from`, so the hash differs and the client starts again.
A past `date` keeps its window, so its cursor stays valid until that date leaves the accepted range.

**No signature.** The cursor carries no authority. Every value is validated and reaches ADAS only as a typed literal
(ADAS matches inlined string literals literally, structured-query "Inlined string literals are always matched
literally"). Every document keeps the own-rows predicate, and ADAS's row policies apply to the caller's token. A forged
cursor can only show the caller its own sessions in another order or window. Base64url is not encryption: the cursor
holds one of the caller's own session ids and a key value, both of which the caller's previous response already held.
The cursor is never logged.

### D3. What a walk guarantees

- **A window that no longer changes.** A past `date`, or a period whose remaining calls are already ingested, gives
  every session exactly once, in order. The tests cover this case (D8).
- **The log while calls arrive.** Later pages read `request_time < to`, with the first page's `to`, so new calls do not
  change any key. Only calls ingested late with an older `request_time` can still change a key.
- **The rollup while calls arrive.** The rollup has one row per day and cannot be cut inside a day: `day < to` takes the
  current day's row whole, with every refresh of it (up to 5 minutes behind). A later page therefore checks the
  session times it reads against the request instant, not against the pinned end, and the figures of such a session
  can include calls after `period.to`. A session active after page one can change its key during the walk:
  - In a descending sort its key only grows, so it moves in front of the cursor. If it was not listed yet, the walk
    skips it. It is never listed twice.
  - In an ascending sort it moves behind the cursor and can be listed twice. The README tells clients to key sessions
    by `id`.
- **New sessions** take their place by key and never move other sessions across a page boundary.

An offset would add, to all of the above, a shift of every later row whenever anything in front of the cursor changes.

### D4. A later page

`getUsageSessions` gets one more input, the validated cursor, or none. With a cursor it goes down a third path,
`getLaterSessionsPage`, which does the following:

1. Builds the window from the request's span with `to` replaced by the cursor's `to`. `period.to` in the body is that
   value. On the rollup the mapper checks the session times against the request instant instead (D3).
2. Skips `chooseSessionSource` and the log's schema read. It builds the page document for `src`, the sort, `tok` and
   the cursor's `having`, and sends it through the request's limiter.
3. When `mcp` is set and the page lists sessions, sends the MCP count for those ids (S4 or R5, by `src`) over the same
   window. It stays optional: a failure drops `mcpCalls` with one `warn`, as today.
4. Returns `available`, `period`, `budget` (when named), `currency`, `sessions`, `truncated` and `nextCursor`. It does
   not return `totals`, `withoutSession` or `daily`.

That is one call, or two in two steps. Failures map through `reportQueryFailure` with `ownRowsAccepted = true`. A `400`
on a later page is `unavailable`, not `forbidden`: page one already ran the own-rows filter for this scope, and the new
part of the document is the `having`, so a `400` most likely points at it. Telling the operator to look for an own-rows
problem would mislead them. A rollup page whose grant has since gone (`404`) stays `forbidden`, and the client starts
again without a cursor, where the source choice runs again.

Page one with `sort` or `limit` keeps today's steps. Only the page document changes, by sort and by `limit + 1`. The
MCP count takes up to `limit` ids and asks for `limit` rows, so the default document keeps its 100 and its golden. The
builders take the limit as an argument in place of `SESSION_MCP_LIMIT` and check `1..limit` ids, with `limit` at most
`SESSION_PAGE_MAX = 200`.

### D5. Page size and constants

- `SESSION_PAGE_SIZE = 100` stays the default. `SESSION_PAGE_MAX = 200` is new. The page builders take
  `{ tokens, sort, limit, after? }` in place of `{ tokens }`, with the defaults `latest_desc`, `100` and no `after`,
  which give today's document. `SESSION_PAGE_LIMIT` is removed, because the limit is `limit + 1`.
- The DTO's `limit` is an integer 1 to 200: a digit string becomes a number, and one validator checks it, so every
  rejected value answers one message. A repeated
  `limit`, `cursor` or `sort` is a `400`, as a repeated `period` is today. `sort` is `@IsEnum(UsageSessionsSort)` with
  the enum name `UsageSessionsSort` in OpenAPI.

### D6. `truncated` and `nextCursor`

`truncated` is `true` exactly when ADAS returned more than `limit` rows. `nextCursor` is set then, from the
last listed row. On page one without parameters this is today's `truncated`, so a client that does not page reads it as
before.
The one exception is a last listed session whose id is too long for a cursor: one whose cursor would pass 8192
characters, about 6000 bytes of the id's UTF-8, fewer where JSON escapes a character. Session ids are the clients' own
and have no cap. The page then has no `nextCursor` and logs one `warn` that names no id, rather than hand out a cursor
the route would refuse.

### D7. Observability

No new log level or metric. Each later page logs one `debug` line with the span, the source, the sort and the limit. It
never includes the cursor, a key or an id. Unavailable outcomes of a later page keep the route's one-line rule ("Usage
sessions exposure and observability"), and their subject names the span and `page` so they can be told apart from page
one.

### D8. Tests

- **Goldens.** New `usage-sessions-paging.queries.golden.json` holds, for both sources and for user scope, a cost
  object with a policy, and a budget instance, the page documents of each sort on page one and on a later page
  (`after` set). The existing `usage-sessions.queries.golden.json`, `usage-sessions-daily.queries.golden.json` and the
  sessions section of `usage-budget-instance.queries.golden.json` stay byte for byte.
- **Evaluator.** `usage-query-evaluator.ts` learns `sort` (with the id as the stable last key), `having` over select
  aliases, `gt`, `le` and the `decimal`/`long` literals. It cuts at `page.limit` after sorting. Its own spec gains cases
  for each.
- **Walks.** In `usage-sessions-sources.spec.ts`, the same 250 sessions on both sources: for every sort, walking with
  `limit` 100 (and once with 37) lists each id exactly once, in the sort's order, with ties broken by id. The two
  sources give the same pages, apart from what "Same sessions on both sources" allows. Sessions with equal keys sit on
  a page boundary. A session with only unpriced rows is included in the spend walks.
- **Cursor.** Unit tests of the encoder, the validator and the scope check: a round trip, every malformed shape, every
  mismatch (another period, date, month start, budget form or value, sort), `to` out of range, and a key that does not
  parse for the sort.
- **Controller integration.** `400` bodies for each invalid input with no ADAS call. The default request's body
  unchanged. A later page on each source makes exactly the calls of D4 and leaves out the window figures.
- **Timing.** `user-usage-sessions.timing.integration.spec.ts` adds a later page: two steps when `mcp` is set, one when
  it is not.

### D9. Documentation

- `apps/chat-api/README.md`, "Sessions" and "Two sources": the parameters, the sorts, the cost of a later page, what the
  cursor covers (window, budget, sort, the pinned end), D3's guarantees, why there is no `duration` sort and no title
  search, and that the cursor is opaque but not secret.
- Swagger: the DTO and controller descriptions, the `400` list and `nextCursor`.
- `openspec/specs/user-usage-history/spec.md` through this change's delta. No `docs/` design doc covers this route's
  contract, so `docs/architecture.md` does not change.

### D10. Authorization, caching, flags

These are unchanged: session authentication, the own-rows predicate on every document, `Cache-Control: private,
no-store`, no feature flag and no environment variable. Anyone who can call the route today can page it.

## Risks / Trade-offs

- [ADAS refuses `having` on a `to_string` alias, a string `lt`/`gt`, or the decimal comparison] → Task 1.1 sends each
  later-page document to ADAS on dev before any code. If the text comparison is refused, fall back to a `timestamp`
  literal on the raw rank and widen the key to the next millisecond. Record that in this design before going on.
- [A timestamp column's text is not in the `YYYY-MM-DD HH:MM:SS[.fraction]` form] → The mapper already rejects any other
  form (`parseRequestTime`) as `unavailable`. Within that form, the date and the time of day have a fixed width, so the
  text sorts as the instant whatever the length of the fraction. Task 1.2 confirms the form on dev.
- [`sum(if(..., deployment_price, 0))` mixes a decimal and an integer] → ClickHouse finds a common decimal type. Task 1.1
  confirms it on dev. If it is refused, the `0` becomes a `decimal` literal.
- [Rollup rows of the current day change during a walk] → D3 states the guarantee, and the README tells clients to key
  sessions by id. Descending sorts never list a session twice.
- [A later page is up to two calls, not one] → The MCP count is optional and needs the page's ids. Folding it into the
  page would change which rows the page counts, because the page leaves out MCP-only rows by design. The proposal
  states the two-call figure.
- [Each page aggregates the whole window again] → It costs the same as page one's page query. Totals, daily and day
  bounds are not repeated. The dev timing run (task 7.3) records the figure locally.

## Migration Plan

Additive. Deploy chat-api with the regenerated client in the same commit. No data, environment or ADAS change. Rollback
is a revert: cursors that clients still hold become unknown parameters (`400`), and a client starts again without one.
The portal adopts paging in a later release.
