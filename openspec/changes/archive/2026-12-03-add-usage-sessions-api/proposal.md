# Proposal

## Why

Clients of the usage routes want to show the signed-in user's own sessions: a chat conversation or a coding-agent
(harness) session, when it ran, how many turns and model calls it took, what it cost, how well it used the prompt
cache and how many MCP tool calls it made through DIAL. The history (`GET /api/v1/user/usage/history`) and totals
(`GET /api/v1/user/usage/totals`) routes group by day, deployment and client, never by session, and nothing else in
the BFF reads a session id.

DIAL Analytics (ADAS) now has the data. The recommended catalog's `usage_client_identity` enrichment gives each
`dial_usage_log` row a `client_session_id` (the chat conversation id, else the Claude Code, Codex or OpenCode session
header) and a `client_session_source`. It is read through `dial_usage_log` under that table's grants, exactly as the
history already reads `usage_client_identity.client_type` (`CLIENT_TYPE_FIELD`,
`apps/chat-api/src/usage-history/queries/usage-history.queries.ts:55`).

## Problem

- No route lists sessions, so a client cannot answer "what did my last Claude Code session cost?" or "how many
  sessions did I run this week, and on which day the most?".
- The ADAS `sessions` rollup table is no substitute. It has no budget column, needs its own grant, has admin-only
  columns, lags up to 15 minutes, sums tokens over every hop, and is disabled by an `OVERWRITE` catalog import until it
  is re-armed.
- `event_kind` does not mark every model call. ADAS gives `llm_call` only to `/chat/completions` rows. Anthropic
  Messages (Claude Code) and OpenAI Responses (Codex) rows get `''` (epam/ai-dial-analytics#12, open on 2026-12-03).
  A session list that keeps only `event_kind = 'llm_call'` drops exactly the harness sessions.

## What Changes

- **New route** `GET /api/v1/user/usage/sessions?period=today|week|month`, with the optional `costObject` and
  `policy` validated exactly as on the history route. It is `private, no-store`, uses the same UTC windows
  (`resolveUsageWindow`) and the same `available: false` reasons, and never returns a partial body.
  - Model: the totals route (`apps/chat-api/src/usage-history/usage-totals.service.ts:35`,
    `user-usage-totals.controller.ts`). It reuses the shared ADAS plumbing in `usage-analytics.ts`
    (`discoverUsageSchema`, `reportQueryFailure`, `usage-analytics.ts:89`, `:182`) and the private query helpers of
    `usage-history.queries.ts` (`windowFilter`, `usage-history.queries.ts:312`).
- **Rows.** The route reads the caller's own rows of the window that have a price (`deployment_price IS NOT NULL`,
  the priced-row rule of `countedScope`, `usage-history.queries.ts:341`) and a non-empty
  `usage_client_identity.client_session_id`, at any depth of the call chain. With a budget it also applies that
  budget's three predicates. Without one it sums `deployment_price`, as the ADAS rollup does, so a session's spend
  and requests differ from the history's root-span figures. The price, not `event_kind`, marks a model call, so
  Messages and Responses rows are kept whatever #12's status.
- **Per session** (one page, the 100 latest): `id`, `source`, `client`, `firstRequestAt`, `lastRequestAt`, `turns`
  (distinct `trace_id`), `requests`, `spend`, optional `promptTokens` and `cachedPromptTokens`, and optional
  `mcpCalls`. Sorted by `lastRequestAt` descending, then `id`. `truncated` says whether more sessions exist.
- **Across the window:** `totals { sessions, turns, requests, spend }`, `withoutSession { requests, spend }` for the
  priced rows that have no session id, and a zero-filled `daily [{ date, sessions }]`. They always cover every
  session, not only the page.
- **Unsupported:** without `usage_client_identity.client_session_id` (or the other columns the route reads) in the
  caller's schema, the answer is `available: false` with the new reason `sessions_unsupported`, and no query runs.
- **Bounded work:** the schema read; then the page, the window totals and the daily series together; then the
  optional MCP count. That is at most five ADAS calls in three steps, each with a bounded page.
- **Docs:** spec requirements, DTO descriptions, the regenerated `libs/chat-api-client`, the `apps/chat-api/README.md`
  section "Usage history (DIAL Analytics)" and the route table of `docs/architecture.md`.

### Decisions (recommendation first)

- **Source table: `dial_usage_log` in both scopes.** It is the only source that can narrow to a budget, it needs no
  new grant, and it adds no rollup lag. Alternative: the `sessions` rollup for the unnarrowed list. It is cheaper per
  call, but it needs its own `*` grant with a rows policy, lags up to 15 minutes, sums tokens over every hop and goes
  stale after an `OVERWRITE` import. It would also give the two scopes two different session definitions. Rejected.
- **What a session is (the consumer's D14): `client_session_id`, with `source`.** A session is every counted row of
  the window with one `client_session_id`. `source` and `client` are the largest values over its rows, as the rollup
  takes them, so a chat conversation (`chat_id`) and a harness session (`x-claude-code-session-id`, `thread-id`,
  `x-session-id`) can be told apart. DIAL Core's `session.id` replaces it only after ADAS maps that field (an open
  ADAS request).
- **Which rows are model rows: the priced ones.** DIAL Core sets `deployment_price` only on a call whose own cost is
  positive, so it marks model calls at any depth: chat completions, Messages, Responses and embeddings. Application,
  router, MCP and route rows, failed and refused calls, `count_tokens` and rating calls have no price. Alternative:
  exclude `embedding`, `mcp` and `route` by `event_kind`. That still admits application and router rows (also
  `llm_call`) and every `''` row, so it needs the price test anyway, and it would drop the cost of embedding calls that
  the history and the rollup count. Rejected. The tokens leave embedding rows out (design D4).
- **#10155's token totals: left to a follow-up.** The history's token query (Q7) has the same `llm_call` gap. This
  change must not alter history documents, and #12 would fix Q7 at the source for new rows. `tasks.md` records the
  follow-up.
- **MCP calls: count the caller's own MCP rows per listed session, regardless of budget.** MCP rows carry the session
  id but no budget, so with a budget a session shows tool calls that no budget paid for. The DTO and README say so.
  Alternatives: omit `mcpCalls` with a budget (loses the figure exactly when a package view wants it), or a per-tool
  split by `mcp_tool_call_name` (bounded but larger, and no consumer asked for it). Both rejected.
- **Search and paging: none.** A client filters the page, and `truncated` says it is partial. Alternative: `offset`,
  which needs a stable sort across requests while new calls arrive, and repeats the window totals on every page.
  Rejected for now; it can be added later without breaking the shape.
- **Duration: none.** The route returns the two instants, and clients compute the elapsed time. Alternative: a
  `durationMs` field. ADAS cannot subtract timestamps, so the BFF would compute it from the same two instants.
  Rejected as redundant.
- **Release: `development` only.** It can be cherry-picked into `release-1.4` only after epam/ai-dial-chat#10162,
  whose priced-row conjunct and `ne` comparison it builds on. `release-1.4` has #10155 but not #10162, and #10162
  itself waits for a DIAL Core release with epam/ai-dial-core#2320.

## Capabilities

### New Capabilities

None. The route belongs to the usage-history domain, as the totals route does.

### Modified Capabilities

- `user-usage-history`: new requirements for the sessions route: endpoint, parameters, session rows and definition,
  the page and truncation, the per-session figures, prompt tokens, MCP calls, window totals and the daily series, the
  column prerequisite and `sessions_unsupported`, unavailable states, fixed queries, bounded work, no cache, OpenAPI,
  and exposure. "Fixed server-side queries" is modified to name the documents of this route and their one exception
  (the MCP count has no price column to test).
- `request-latency-attribution`: "Overlap-safe DIAL Analytics attribution" gains a scenario for the sessions route,
  as it did for the totals route.

## Non-goals

- A per-completion tool-call count (no ADAS column), harness-local tools, a live "active" flag, per-turn session
  details, manager or other users' sessions.
- Any change to the history or totals routes: their fields, call counts, documents and generated methods.
- Any ADAS or DIAL Core change. Any `apps/chat` or `libs/*` change: no UI consumer exists, and the first one adds its
  own server-api wrapper.

## Acceptance criteria

- The route answers `200` with the available body or `{ "available": false, "reason": … }` for every authenticated
  request with a valid `period`, `400` for invalid parameters before any ADAS call, and `401` without a session.
- Every query carries the own-rows predicate right after the window bounds, holds no SQL and no user identifier, and
  is one of the fixed documents of the spec. Golden documents pin each one in user and budget scope.
- A schema without the session columns answers `sessions_unsupported` with no query, and a budget request on a schema
  without the budget columns answers `budget_unsupported`.
- A request makes at most five ADAS calls in three steps. A failed MCP count leaves the list available without
  `mcpCalls`.
- No query selects an email, display name or payload column.
- The history and totals golden documents, specs and generated methods are unchanged. `chat-api` lint, test and
  typecheck pass through `nx`, and so do `npm run openapi:check`, `npm run validate:specs` and
  `npm run validate:docs`.
- The implementation report says whether a live ADAS with the recommended catalog was checked.

## Impact

- Code: new `apps/chat-api/src/usage-history/usage-sessions.service.ts`, `usage-sessions.mapper.ts`,
  `user-usage-sessions.controller.ts`, `dto/get-user-usage-sessions-query.dto.ts`,
  `dto/user-usage-sessions-response.dto.ts` and `types/usage-sessions-unavailable-reason.ts`. Additions to
  `queries/usage-history.queries.ts` (four builders, an optional `distinct` on the local `FnExpr` wire type),
  `usage-analytics.ts` (session-column discovery) and `usage-history.mapper.ts` (an exported request-time parser).
  `usage-history.module.ts` registers the controller and service.
- API: one new operation, `getUserUsageSessions`, in `libs/chat-api-client`. The history and totals schemas stay
  byte-identical, because the new reason is its own named enum (design D7).
- ADAS: no new grant. With a `columns` allowlist on the `*` grant of `dial_usage_log`, it must list `trace_id`,
  `deployment_price`, `event_kind`, `prompt_tokens`, `cached_prompt_tokens` and the three `usage_client_identity`
  fields the route reads.
- i18n, RTL, accessibility: none. There is no UI.
- Scope: no shared lib, provider or context is touched.

## Rollback / compatibility

Additive and not breaking: one new route, one new enum schema, one new response schema. Reverting the commit and
running `npm run openapi` removes them. No configuration, environment variable, migration or ADAS change is needed. A
deployment without the recommended catalog answers `sessions_unsupported`.
