# Proposal

## Why

A client that charts the signed-in user's spend per day split by harness (chat, Claude Code, Codex, OpenCode, …),
or shades a calendar by how long the user spent in sessions each day, cannot do it from one request today. The usage
history (`GET /api/v1/user/usage/history`) gives the client split only as window totals, and the sessions route
(`GET /api/v1/user/usage/sessions`) gives only a count of sessions per day. The client has to send one history request
per client type, or add up the first and last request of the 100 sessions the sessions page lists, which misses the
older sessions of a busy day.

## Problem

- `byClient` (`UsageHistoryClientEntryDto`: `client`, `spend`, `requests`) comes from Q4 `buildClientSplitQuery`
  (`apps/chat-api/src/usage-history/queries/usage-history.queries.ts:539`) and has no day dimension.
  `UsageHistoryDailyEntryDto` has a per-day split by model only (`byModel`,
  `apps/chat-api/src/usage-history/dto/user-usage-history-response.dto.ts:145`, from Q3 `buildDailyTopModelsQuery`,
  `usage-history.queries.ts:474`, #10105).
- `UsageSessionsDailyEntryDto` (`apps/chat-api/src/usage-history/dto/user-usage-sessions-response.dto.ts:98`) has
  only `date` and `sessions`, from S3 `buildSessionDailyQuery` (`usage-history.queries.ts:877`, #10172). It says
  nothing about time spent.

## What Changes

- **History: `daily[].byClient`.** Each daily entry gets that UTC day's spend per client type, keyed by the client
  names of the top-level `byClient`. The rules are those of `daily[].byModel`: a key with no spend and no requests
  that day is left out, so a day without usage has `{}`. It counts the same rows as Q4 (priced rows, and the budget's
  paid rows in budget scope). A new constant document, Q8 `buildDailyClientSplitQuery`, splits the 10 top-ranked
  client types per day, as Q3 does for models. Every other client type is folded into `other`, the day's remainder of
  the daily totals, so the page stays at 310 rows. The client split stays optional: `daily[].byClient` is on every
  day exactly when the top-level `byClient` is in the body, and both are left out together when either client query
  fails. This follows the model split (`selectTopDeployments`, `apps/chat-api/src/usage-history/usage-history.mapper.ts:327`)
  and the daily remainder (`remainder`, `usage-history.mapper.ts:93`).
- **Sessions: `daily[].durationMs`.** Each daily entry gets the time in sessions that UTC day: the sum, over the
  sessions S3 counts on that day, of the time from each session's first to its last counted request on that day. It
  uses S3's rows and predicates (a non-empty `client_session_id`, priced rows, budget scope), so `sessions` and
  `durationMs` describe the same set. It covers every session of the day, not only the 100 listed. ADAS cannot
  subtract two timestamps and has no nested aggregate, so a new constant document, S5 `buildSessionDayBoundsQuery`,
  returns each (day, session) pair's first and last instant, and the mapper adds them up. S5 is read after S3, one
  query per range of whole UTC days packed from S3's per-day counts, each below 1000 pairs and read whole (never by
  offset): none without sessions, at most 5. `durationMs` is required, like the rest of the body,
  which stays all or nothing.
- **Contract.** Both fields are additive. They are documented with `@ApiProperty` on the DTOs, so the regenerated
  `@epam/ai-dial-chat-api-client` exposes them. No route, query parameter, reason or status code changes. An older
  client ignores them.

## Solution

Model the history change on Q3 and the daily `other` remainder of `buildAvailableHistory`
(`usage-history.mapper.ts:620`). Model the sessions change on S3 and on `mapSessionPage`, which already reads
`min`/`max` of `request_time` through `to_string` and `parseRequestTime` (`usage-history.mapper.ts:155`). Q8 runs
after Q4 in the history's step 3, beside Q3, so the history still takes three steps. S5's ranges, planned from S3, run
in the sessions route's step 3 beside S4, so that route still takes three steps.

### Alternatives considered

| Option | Verdict |
| --- | --- |
| **Q8 over every client type, no `in` and no cap** (31 × up to 100 client rows) | Rejected: it can pass ADAS's 1000-row page limit, and a cut page would silently drop days. |
| **Q8 with every top-level client listed** (no `other`) | Rejected for the same reason: Q4 lists up to 100 client types. |
| **Top 10 + `other` (chosen)** | Bounded at 310 rows, the same as Q3. Clients already read `other` in `byModel`, and the enrichment's own `other` label folds into it naturally. |
| **ADAS change: `date_diff`, or `minus` over timestamps, plus a nested aggregate** | Rejected for now. `minus` checks that both operands are numeric (`ExprTranslator.arithmetic`, epam/ai-dial-analytics at `e19b3ce`), the catalog has no epoch or diff function, and a structured query aggregates only one level deep. A server-side sum would need both changes, which is not a small request. It is recorded as a follow-up for when the per-pair read becomes too costly. |
| **ADAS `sessions_rollup`** | Rejected: it groups by session without a day, has no budget column, needs its own grant and lags up to 15 minutes (see the sessions change's design). |
| **Sum the durations of the 100 listed sessions** | Rejected: it misses older sessions on busy days, which is the problem this change exists to fix. |
| **S5 bounds per (day, session), offset pages over the window** | Rejected in review: each page is a separate snapshot, so a pair ingested between two parallel reads shifts later offsets and is read twice or skipped. |
| **S5 bounds per (day, session), one read per range of whole days (chosen)** | Exact, uses only functions S1 already uses, plans the ranges in advance from S3's per-day counts, and no read depends on another's offset. The cost is one GROUP BY per range. That cost is capped, and a live check on a busy month is left as an open item. |

## Non-goals

- Changing `byModel`, Q3, `byClient`'s window entries, Q4, or S1–S4 in any way.
- A per-day split by client on the sessions route, or a per-session duration other than the one `firstRequestAt` and
  `lastRequestAt` already give.
- Idle-gap detection (a session's "time" is its first-to-last span on a day, including pauses).
- A UI consumer. `apps/chat` keeps calling neither field. The first UI consumer adds its own wrapper.
- A cherry-pick to `release-1.4`. That is a separate decision after the merge.
- Any ADAS change.

## Acceptance criteria

- With the enrichment exposed, every `daily[]` entry of the history has `byClient`. Its keys come from the 10
  top-ranked top-level `byClient` names plus `other` when more than 10 client types have usage. It omits zero keys,
  and its values add up to that day's `spend` (up to rounding). Without the enrichment, or when Q4 or Q8 fails, neither
  `byClient` nor any `daily[].byClient` is present, and the history stays `available: true`.
- Every `daily[]` entry of the sessions route has `durationMs`, an integer ≥ 0. A session active across midnight adds
  its pre-midnight span to the first day and its post-midnight span to the second. A day without sessions reads `0`.
  A failed, full or malformed S5 read makes the body `{ available: false, reason: "unavailable" }`, and so does a
  date with 1000 or more sessions or a window that needs more than 5 ranges.
- The golden query files hold Q8 and S5 in user and budget scope, and every existing document is byte-identical.
- `npm run openapi:check` passes. The generated client types `UsageHistoryDailyEntryDto.byClient?:
  { [key: string]: number }` and `UsageSessionsDailyEntryDto.durationMs: number`.
- `chat-api` lint, test and typecheck pass. `npm run validate:specs` and `npm run validate:docs` pass.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `user-usage-history`: the daily series of the history gains a per-client split. The client breakdown, the bounded
  work, the fixed queries and the OpenAPI contract say how it is read. The sessions daily series gains the time in
  sessions, and the sessions fixed queries, bounded work, unavailable states and OpenAPI contract cover S5.

## Impact

- **Code (`apps/chat-api` only):** `src/usage-history/queries/usage-history.queries.ts` (Q8, S5, their constants),
  `usage-history.mapper.ts`, `usage-history.service.ts`, `usage-sessions.mapper.ts`, `usage-sessions.service.ts`, both
  response DTOs, the tests beside them and the two golden files.
- **API:** additive response fields on `getUserUsageHistory` and `getUserUsageSessions`. `libs/chat-api-client` is
  regenerated (`openapi.json` and the two model files). No hand edit.
- **ADAS load:** one more history call (Q8, ≤ 310 rows) when the enrichment is exposed. Zero to five more sessions
  calls (S5, ≤ 1000 rows each), sized by the window's (day, session) count.
- **Libs, frontend, i18n, RTL, feature flags, cache:** none. No new user-visible string, no lib touched, no flag, and
  both routes stay `private, no-store` with no server cache.
- **Docs:** the chat-api README's usage history and sessions notes, and the `user-usage-history` spec.
- **Compatibility and rollback:** not breaking. Both fields are new, and older generated clients ignore them. Revert
  the commit and rerun `npm run openapi` to roll back. No configuration, environment variable or ADAS change is
  needed.
