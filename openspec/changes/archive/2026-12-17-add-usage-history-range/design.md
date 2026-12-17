# Design

## Context

See proposal.md for the motivation and the product decisions, and `specs/user-usage-history/spec.md` in this change for
the behavior. This is the state at `05a127c97`, which has the hourly rollup (epam/ai-dial-chat#10332), failed calls in
`requests` (epam/ai-dial-chat#10338) and the `budget` filter (epam/ai-dial-chat#10345).

- **Query DTO.** `GetUserUsageHistoryQueryDto` has a required `period`. `GetUserUsageSessionsQueryDto` already has the
  pattern this change needs: `period` validated when present or when `date` is absent, and `date` with `Matches`,
  `IsUsageSessionsDate` and `IsNotCombinedWith('period')`.
- **Windows** (`usage-period.ts`). `UsageWindow` is `{ from, to, dates }`, half-open. `resolveUsageDateBounds` gives the
  dates a sessions request may name. `resolveUsageDayWindow` gives one date's window.
- **Service** (`usage-history.service.ts`). `period` is used twice: to resolve the window, and in the text of the log
  lines. The query builders take a `UsageInterval` and a source.
- **Mapper** (`usage-history.mapper.ts`). `sources.period` is only echoed. Every day cell must be one of `window.dates`,
  so a row outside the window is already an unexpected response.
- **Page limits** (`queries/usage-history.queries.ts`). `DAILY_TOTALS_LIMIT` is 31, and the per-day model and client
  limits are 310. They are written into the documents, so the golden files pin them.
- **Filter order.** Every filter holds the window's lower bound, its upper bound, then the own-rows predicate, then the
  scope. The own rows are therefore the first conjunct after the window, not the first of all.

## Goals / Non-Goals

**Goals:**

- A second way to name the window. After the window is resolved, nothing knows whether it was a period or a range.
- Proof that a `period` request did not move: the existing golden files and specs of the domain pass without an edit.
- A small diff, since the commit is also cherry-picked to a release branch.

**Non-Goals:**

- New query documents, page limits, DIAL Analytics calls or columns.
- One span type shared by the history and the sessions routes.

## Decisions

### D1. Parameters and validation

| Parameter | Validated when | Rules |
| --- | --- | --- |
| `period` | present, or both `from` and `to` absent | `IsEnum(UsageHistoryPeriod)`, as today |
| `from` | `from` or `to` is present | `IsString`, `Matches(USAGE_DATE_PATTERN)`, `IsUsageDate`, `IsNotCombinedWith('period')` |
| `to` | `from` or `to` is present | the same, and `IsUsageRangeEnd('from')` |

- One end alone is rejected because the other is then validated and is not a string, as `costObject` and `policy` do it.
  A request with nothing keeps today's message about `period`. A repeated parameter arrives as an array and fails
  `IsString`.
- `IsUsageRangeEnd(start)` is a new decorator in `dto/is-usage-range-end.validator.ts`, modelled on
  `dto/is-not-combined-with.validator.ts`. It fails with `to must not be before from`, or with
  `from and to must span at most 31 dates`. When either end is not a calendar date it passes, so the only messages are
  the ones about that date.
- `IsUsageSessionsDate` becomes `IsUsageDate`, and its file `dto/usage-sessions-date.validator.ts` becomes
  `dto/usage-date.validator.ts`, because two routes now use it. `IsNotCombinedWith` got its own file for the same reason
  in epam/ai-dial-chat#10345. The rule and the message stay as they are, and no spec imports the old names.
- Budget validation does not change and does not look at `from` or `to`.

Rejected: checks in the service that throw `BadRequestException`. The OpenAPI document and the DTO spec could not show
them, and the route would validate in two places.

### D2. Bounds and span

- `from` and `to` each have to be inside `resolveUsageDateBounds(now)`. With `from <= to` this gives the two bounds of the
  specification with no new rule.
- `USAGE_RANGE_MAX_DATES = 31` lives in `usage-period.ts`. A test asserts that it equals `DAILY_TOTALS_LIMIT`, so raising
  one without the other fails instead of cutting a page silently.
- The span is counted from two UTC midnights, which are always a whole number of days apart.

The proposal compares the alternatives.

### D3. `resolveUsageRangeWindow` in `usage-period.ts`

- `UsageDateRange` is `{ from: string; to: string }`, both `YYYY-MM-DD` and inclusive.
- `resolveUsageRangeWindow(range, now)` returns `from` as the midnight of `range.from`, `to` as the earlier of the midnight
  after `range.to` and `now`, and every date between the two ends in `dates`.
- It throws a `RangeError` for a malformed date, `from` after `to`, `to` after the date of `now`, or more than 31 dates,
  which would otherwise lose their last days to the page limits with no error. Validation already rejects those.
- `resolveUsageDayWindow(date, now)` becomes the range of that one date, so the cut at `now` has one implementation. Its
  existing tests stay as they are.

Validation and the service each read the clock. A range validated just before midnight and resolved just after it gets
its last date in full, which is correct, and no date can move out of the bounds that were already checked.

### D4. The service takes a period or a range

- `types/usage-history-span.ts`: `UsageHistorySpan = UsageHistoryPeriod | UsageDateRange`.
- `getUsageHistory(accessToken, span, budgetRequest?)` resolves the window from the span, and builds the log subject once:
  `Usage history (month)`, or `Usage history (2026-11-27..2026-12-03)`. The log lines that write `period` inline use the
  subject instead, so their text for a period does not change. The dates are validated against a pattern before they reach
  a log line.
- The controller builds the span from the DTO. When neither form is present, which validation makes impossible, it throws
  `BadRequestException`, as `toSpan` of the sessions controller does, so no cast is needed.

Rejected: `{ period } | { from, to }`, the shape of `UsageSessionsSpan`. It would rewrite the calls in five service specs,
and those specs passing unedited is the proof that a period request did not change.

### D5. The `period` echo

- `UsageHistoryWindowDto` gets `kind?: UsageHistoryWindowKind`, a string enum with the one member `Range = 'range'`
  (`types/usage-history-window-kind.ts`, a named OpenAPI enum), and `name` becomes optional.
- The mapper writes `{ name, from, to }` for a period, in today's key order, and `{ kind, from, to }` for a range.
- `sources.period` keeps its name and takes a `UsageHistorySpan`, for the reason in D4.
- A range does not echo its two dates: they are the first and the last `date` of `daily`.
- The descriptions say that the parameter `to` is inclusive and `period.to` exclusive, since the two share a name.
- The comment on `UsageSessionsWindowDto` says that the history keeps a required `name`. It is corrected; the schema is
  not touched.

A client tells the cases apart by `period.kind === 'range'`. Code that compares `period.name` with the enum still
compiles.

### D6. Documents and golden files

- No builder changes. The documents of a range are the builders' output for another interval.
- A new file pair, `tests/usage-range.queries.spec.ts` and `tests/usage-range.queries.golden.json`, so that
  `git diff --exit-code` on the existing golden files proves they did not move. It holds one document of each query for the
  range `2026-10-29` to `2026-11-04`, per source:
  - the whole history: Q1 daily totals, Q2 ranking, Q3 per-day models, Q4 client split, Q7 token totals, Q8 per-day
    clients, and on the rollup Q5 rows without a root;
  - a `root_nested` budget: Q5, and Q6 (the models behind each root).
- The same spec builds every document for every scope (the whole history, and a budget named both ways in each breakdown
  mode) on both sources. It asserts that each is the month's document with two timestamp literals replaced, and that the
  own-rows predicate is the third conjunct.

### D7. OpenAPI and the generated client

- `from` and `to` are strings with a `pattern` and an example, and no `format`: the generator turns `format: date` into a
  JavaScript `Date`, which shifts a locally built midnight to another UTC day.
- The DTO order is `period`, `from`, `to`, `costObject`, `policy`, `budget`.
- `apps/chat-api/src/openapi/tests/user-usage-history-response.schema.spec.ts` asserts a required `period`, and
  `user-usage-sessions-response.schema.spec.ts` asserts a required `UsageHistoryWindowDto.name`. Both assertions describe
  the contract this change alters, so they are the only existing ones to edit.
- The main spec had scenarios of earlier changes that say `getUserUsageHistory` was unchanged by them ("Usage sessions
  OpenAPI and generated client contract", "Generated client types the daily groups", "Spend totals OpenAPI and generated
  client contract"). They compared the client before and after those changes, so a later change makes them false. The
  delta rewords them to what always holds.

### D8. Telling an older server apart

The proposal shows the answer of a server without ranges. The README tells clients to fall back to `period` on a `400`,
and not to keep that decision beyond the page. The version of `GET /api/health` is no substitute: a deployment can set it
to any text.

### D9. Authorization, caching, flags

Unchanged: the global session guard, no role, `Cache-Control: private, no-store`, no server cache, no feature flag, no
environment variable, no metric.

## Risks / Trade-offs

- [A range over two calendar months reads more rows than `week`] → At most 31 days, the size of a full month that
  `period=month` already reads on its last day. The timeout and the limit of four calls in flight apply as before.
- [`to` means two things] The parameter is inclusive, the field exclusive. → Both descriptions and the README say so, and
  the example in the specification shows a past range.
- [A client builds dates in its own time zone] A client west of UTC can send a `from` one day early, and one east of UTC a
  `to` after today, which is a `400`. → The description says the dates are UTC, as those in `daily` are.
- [Rollup hours written before a column existed] A range reaches the previous month, where old rows may have no root or no
  assignment. → The documented limits of those columns apply, as they do to `period=month`.
- [No live DIAL Analytics was checked] → The documents differ from today's only in two timestamps.

## Migration Plan

1. Merge to `development`. No configuration change is needed.
2. Cherry-pick the commit to `release-1.4` and regenerate the client there with `npm run openapi`, since its
   `libs/chat-api-client` differs from `development` in other operations. The sources of the usage history are the same on
   both branches.
3. Clients use ranges once a release with the commit is deployed, and fall back to `period` on a `400`.

Rollback: revert the commit and regenerate the client. Clients then get the `400` of D8.
