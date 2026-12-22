# Proposal

## Why

`GET /api/v1/user/usage/sessions` lists at most the 100 sessions with the latest request and sets `truncated: true`
when the window has more. The totals, `withoutSession` and `daily` already cover the whole window, but a client cannot
reach a session outside that first page, and its own search and sort see only those 100. A client whose month has more
sessions than one page cannot show the sessions of that month's first days at all.

## Problem

- The page size is a constant: `SESSION_PAGE_SIZE = 100` and `SESSION_PAGE_LIMIT = 101`
  (`apps/chat-api/src/usage-history/queries/usage-history.queries.ts:1310`). Both page documents ask for offset `0`
  with that limit and always sort by the latest request, then the id (`buildSessionPageQuery`, `:1467`;
  `buildDailySessionPageQuery`, `:1755`).
- The query DTO takes only the window and the budget and says so: "there is no search, sort or offset input"
  (`apps/chat-api/src/usage-history/dto/get-user-usage-sessions-query.dto.ts:23`). The global validation pipe rejects
  any other parameter with `400`.
- The mapper re-sorts the page by latest request, then id, and cuts it to 100 (`byLatestThenId`,
  `apps/chat-api/src/usage-history/usage-sessions.mapper.ts:123`; `mapSessionPage`, `:135`). The response has no way
  to say where the next page starts.
- Every request reads the source's schema and then the page, the totals, the daily series and the day bounds
  (`apps/chat-api/src/usage-history/usage-sessions.service.ts:165`, `:191`, `:338`): up to eleven ADAS calls in four
  steps. Asking again for the same window to reach one more page would repeat all of them.
- The MCP count takes at most `SESSION_MCP_LIMIT = SESSION_PAGE_SIZE` ids (`queries/usage-history.queries.ts:1316`).

## What Changes

- **Paging over the whole window, on both sources.** New optional query parameters `cursor` and `limit`. `limit` is
  1 to 200 and defaults to 100. A response with more sessions after its page carries `nextCursor`, an opaque string.
  The client sends it back as `cursor` with the same window, budget and sort to get the next page. A request without
  `cursor` and `limit` behaves as today.
- **A keyset cursor, not an offset (decision 1).** The next page is the sessions that sort after the last one listed,
  found with a `having` condition on the sort key and the session id. It is not found by skipping a number of rows.
  The cursor also keeps the end of the first page's window, so every later page reads the same window.
- **Sort over the whole window.** New optional parameter `sort`: `latest_desc` (today's order and the default),
  `latest_asc`, `spend_desc`, `spend_asc`, `requests_desc` and `requests_asc`. Sessions with equal keys are ordered by
  session id, ascending, in every sort.
- **Window figures once per window (decision 2).** The first page (no `cursor`) returns `totals`, `withoutSession` and
  `daily` as today. A later page leaves them out and returns `period`, `currency`, `budget`, `sessions`, `truncated`
  and `nextCursor`.
- **A later page is one call, plus the optional MCP count (decision 3).** It skips the schema read, because the cursor
  names the source and the optional fields of the first page. It sends one page query and, when the first page read
  the MCP count, one MCP count for the listed ids. Both run behind the existing limit of 4 calls in flight.
- **Validation.** A malformed cursor, a cursor of another window, budget or sort, a `limit` outside 1 to 200 and an
  unknown `sort` are each a `400` with a reason, in the global validation error shape, before any ADAS call.
- **`truncated` keeps its meaning.** It is `true` exactly when the window has more sessions after this page, so a
  client that does not page reads it as today. `nextCursor` is present when `truncated` is `true`, unless the last session's id is too long for a cursor (design D6).
- **OpenAPI and the generated client.** Three optional parameters and an optional `nextCursor`. `openapi:check` passes
  on the regenerated client.
- **Docs and specs.** `user-usage-history` deltas, the chat-api README (the parameters, the cost of a page, what the
  cursor covers), and the Swagger descriptions.

### Decisions

| Question | Decision | Rejected alternatives |
| --- | --- | --- |
| **1. How to find the next page** | A keyset cursor over the sort key and the session id, as a `having` condition on the select aliases. ADAS supports `having` in aggregate mode with explicit aliases and the `gt`/`le` operators (epam/ai-dial-analytics structured-query spec, "SQL translation"). The cursor also keeps the window end of the first page. A session that the sort places before the cursor is never listed again. New sessions do not move the others between pages. | **Offset in a cursor.** Simpler, and costs the same, since ClickHouse aggregates the whole window either way. But a session whose key changes, or a new one, moves every session after it by one place, so the next page repeats or skips one. **ADAS cursor pages.** `POST /v1/queries/execute` rejects a `cursor` page with `400`; ADAS keeps keyset scans for its own pipelines. |
| **2. Totals on later pages** | Only on the first page. A later page leaves out `totals`, `withoutSession` and `daily`. Every one of those fields is already optional in the flattened response schema, so the generated types do not change. | Repeat them on every page. That costs the totals, daily and day-bounds reads again on every page and can show different totals within one walk through the window. |
| **3. Schema read on later pages** | Skipped. The cursor names the source (`rollup` or `log`) and whether the first page had the token sums and the MCP count. A later page never changes source or fields. When it fails, the client starts again without a cursor. | Read the schema on every page. That adds one call per page, and a page could change source in the middle of a walk. |
| **4. `duration` sort** | Not in this change. The ADAS function catalog has no timestamp difference and no epoch conversion, because `minus` takes numeric operands only. For the same reason the BFF already adds up the day spans itself (`queries/usage-history.queries.ts:1546`). Adding `duration_asc` and `duration_desc` later is additive and needs an ADAS function first. | Sorting by duration in the BFF would need every session of the window, which is the problem this change removes. |
| **5. `q` title filter** | Not in this change. Neither `dial_usage_log` nor `user_sessions_daily` holds a session title. The title is the client's own (a chat conversation name, a coding agent's session label), so the BFF has nothing to match. With paging, a client can walk the whole window and match titles itself. | Matching the session id with `ico`. It is cheap, but no client searches by id. |
| **6. Largest `limit`** | 200. A 250-session window takes two pages, and the MCP `in` list and the response stay small. ADAS allows up to 1000 rows per page. | 1000: one ADAS page, but a 1000-id `in` list and a large body. |

## Non-goals

- The portal's "Load more" on a budget's Sessions tab. The portal adds it after this release.
- `duration` sort and the `q` filter (decisions 4 and 5).
- Any change to the history and totals routes, to which calls a session counts, or to the first page's queries for
  the default sort and limit. Their goldens stay byte for byte.
- Signing the cursor. It holds no authority: every value in it is validated and sent to ADAS only as a typed literal,
  and every query keeps the own-rows predicate.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-usage-history`: the sessions route takes `cursor`, `limit` and `sort`. It returns `nextCursor`, and a later page
  leaves out the window figures. Its page documents vary by sort and carry a keyset `having` on later pages. A later
  page reads no schema and makes at most two calls. The window, read source, unavailable states, OpenAPI contract and
  same-sources requirements change to match.

## Impact

- **Code (apps/chat-api only):** `usage-history/dto/get-user-usage-sessions-query.dto.ts` (three parameters, a cursor
  validator beside `usage-date.validator.ts`), a new `usage-history/types/usage-sessions-sort.ts` enum, a cursor module
  in `usage-history/`, the page and MCP builders in `queries/usage-history.queries.ts`, `usage-sessions.mapper.ts` (sort
  order, cursor, the later-page body), `usage-sessions.service.ts` (the later-page path),
  `dto/user-usage-sessions-response.dto.ts` (`nextCursor`, descriptions), the controller's Swagger text, and the test
  evaluator `tests/usage-query-evaluator.ts`, which must learn `sort`, `having`, `gt` and `le`.
- **Generated client:** `libs/chat-api-client` regenerated. Adding optional request properties and an optional
  response field is not a breaking change. No hand-authored lib and no `apps/chat` code changes. The route has no
  frontend caller.
- **API compatibility:** additive. A request without the new parameters gets today's body, with one added field:
  `nextCursor`, only when `truncated` is `true`. The `400` for an unknown parameter still covers `offset` and `search`.
- **Rollback:** revert the commit. Cursors a client still holds then get a `400` for an unknown parameter, and the
  client falls back to the first page.
- **i18n, UI, a11y, RTL, loading skeletons:** none. The change adds no user-visible string and no UI surface.
- **Upstream:** none needed for this scope. A `duration` sort later needs an ADAS timestamp-difference function.

## Acceptance criteria

- With no `cursor`, `limit` or `sort`, every ADAS document is byte-identical to today's and the body differs only by
  `nextCursor` when `truncated` is `true` (the existing goldens pass unchanged).
- Goldens exist for the page documents of every sort, first and later page, on both sources and in both budget forms.
- Walking a 250-session window page by page lists every session exactly once and in order, for every sort and on both
  sources. The same calls on the two sources give the same pages, apart from the differences "Same sessions on both
  sources" allows.
- A later page makes one ADAS call, or two with the MCP count, and no schema, totals, daily or day-bounds read.
- A malformed cursor, a cursor of another window, budget or sort, an out-of-range `limit` and an unknown `sort` each
  return `400` with a reason and make no ADAS call.
- `chat-api` and `chat-api-client` lint, test and typecheck pass through `nx`, as do `openapi:check`,
  `validate:docs` and `validate:specs`.
