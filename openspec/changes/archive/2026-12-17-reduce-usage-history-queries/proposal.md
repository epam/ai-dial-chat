# Proposal

## Why

A usage history read from the hourly rollup makes up to nine DIAL Analytics calls in three steps, one after another. On
dev every one of its queries took about as long as the smallest possible rollup query, so the time is spent on round
trips and not on scans. Reading the same rows with fewer calls is therefore the way to make it faster and to take fewer
of DIAL Analytics' shared connections.

## Problem

- After the schema read, the history sends four queries together
  (`apps/chat-api/src/usage-history/usage-history.service.ts:256`: daily totals and ranking, beside the client split and
  the token totals). It then waits for the ranking and the client split to name their top ten, and sends up to four more
  (`:271`: per-day top groups, per-day rows without a root, served models; and the per-day client split).
- On the rollup, spend and requests are plain sums, so all of these figures add up from two sets of rows: by day and
  group, and by day and client type. The mapper already adds money exactly, as `BigInt` picodollars.
- The sessions route sends up to six queries at once (`apps/chat-api/src/usage-history/usage-sessions.service.ts:249` with
  the MCP count), while the history and the totals keep at most four calls in flight
  (`apps/chat-api/src/usage-history/usage-analytics.ts:370`, `createAnalyticsCallLimiter`).

## What Changes

- **Days and groups in one query.** On the rollup, one query by UTC day and group (the root, or the deployment for a
  budget in `model`) replaces the daily totals, the ranking, the per-day top groups and the per-day rows without a root.
- **Clients in one query.** One query by UTC day and client type replaces the client split and its per-day split. It stays
  optional: if it fails, only `byClient` and `daily[].byClient` are left out.
- **Served models in the same step.** In `root_nested` the (root, model) pairs are read without the list of top roots, so
  they do not wait for the ranking. The BFF keeps the listed roots.
- **Token totals.** They keep their own query.
- **A full page is never used.** A combined answer that fills its page of 1000 rows is discarded, and today's separate
  queries answer for that part of the request. `byClient` lists at most 100 client types, as today.
- **Sessions.** Every DIAL Analytics call of the sessions route goes through a per-request limiter of four.

| Request on the rollup | Calls and steps today | Calls and steps after |
| --- | --- | --- |
| Whole history | 7, or 8 with rows without a root, in 3 | 4 in 2 |
| Budget, `model` | 7 in 3 | 4 in 2 |
| Budget, `root` | 7 or 8 in 3 | 4 in 2 |
| Budget, `root_nested` | 8 or 9 in 3 | 5 in 2 |

A caller whose schema hides the client type or a token column makes one call less for each. Responses do not change: same
DTOs, order and rounding, for a `period` and for a range.

## Solution

Add three fixed documents beside the existing builders in
`apps/chat-api/src/usage-history/queries/usage-history.queries.ts`, read from `HOURLY_SOURCE` only. The mapper derives from
their rows the same intermediate figures it reads today, and the code that ranks, folds, rounds and builds the body stays
the one both paths use. The sessions service follows the history service
(`apps/chat-api/src/usage-history/usage-history.service.ts:162`) and creates one limiter per request. design.md has the
details.

### Decisions

| Question | Decision | Rejected alternative |
| --- | --- | --- |
| **Token totals inside the day query, in budget scope** | No. A token column hidden from the caller must never touch the query the history depends on, and the token totals count only rows with a price, which the day query does not. | Moving them there saves one more call but no step, so it saves no waiting. |
| **The schema read** | One per request, as today. It costs the same as any other round trip. | A short cache per caller would save a step, but a changed grant would show late, and the routes keep no state between requests. |
| **A full page** | Discard it and read that part with today's queries. | Reading further pages: the rollup can change between two pages, and the figures would then be wrong without a sign of it. |
| **Served models when the pairs do not fit** | Today's query for the listed roots, once the ranking is known. | Cutting the list: a root would silently lose models. |

### Alternatives considered

| Option | Verdict |
| --- | --- |
| **Two combined queries, today's queries as the fallback** | **Picked.** Fewest calls without new state, and the log path is untouched. |
| Leave the history as it is, and only limit the sessions route | Rejected: the conservative baseline. It keeps the extra step and twice the calls. |
| One query by day, group, client and model | Rejected: the product of all keys no longer fits a page for an active user, so it would mostly fall back. |
| Cache figures in the BFF | Rejected: out of scope, and the routes answer `no-store`. |

## Non-goals

- The log path's queries, the totals route, and the sessions documents.
- One history for several budgets, sessions from a rollup, and any cache of figures.
- Any change to the response, the parameters or the types of the generated client.
- A frontend change. `apps/chat` does not call these routes, and no user-visible string, i18n key, loading surface, RTL or
  accessibility surface is added.

## Acceptance criteria

- The same rollup rows give an equal body through the combined and through the separate queries, for a month and for a
  range across a month boundary, for the whole history and for a budget in `model`, `root` and `root_nested`.
- A combined answer of 1000 rows falls back and one of 999 does not. No body is built from a full combined page.
- A whole history makes four calls in two steps, and a `root_nested` one five in two.
- The sessions route never has more than four calls in flight, and a waiting call's timeout starts when it is sent.
- Every existing `*.golden.json` in `apps/chat-api/src/usage-history/tests/` is byte-identical, the log, sessions and range
  ones included. The combined documents have a golden file of their own.
- The OpenAPI document changes only in the description of `servedBy`, whose sum can now also be slightly below its root.

## Compatibility and rollback

Not breaking: the contract, the configuration and the required DIAL Analytics grants are unchanged. On an environment
without the rollup, only the sessions limit has an effect. Rollback: revert the commit.

To reach a patch release of the current minor version, the commit is cherry-picked to `release-1.4` after the merge. The
usage history sources there are the same as on `development`, apart from three test files.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-usage-history`: the rollup documents and the number and order of the calls of a history, what a full page does, the
  failure rules of the new queries, and the sessions route's limit of calls in flight.

## Impact

- **Code (`apps/chat-api/src/usage-history/`):** `queries/usage-history.queries.ts`, `usage-history.mapper.ts`,
  `usage-history.service.ts`, `usage-sessions.service.ts`, and their tests.
- **Docs:** `apps/chat-api/README.md`, where it lists the queries and the calls of the history and sessions routes, and the
  sessions row of `docs/architecture.md`.
- **DIAL Analytics load:** about half the calls per history on the rollup. The sessions route sends the same calls, at most
  four at once.
- **Not affected:** `libs/*`, `apps/chat`, dependencies, feature flags, environment variables.
