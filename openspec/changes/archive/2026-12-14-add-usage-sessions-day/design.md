# Design

## Context

See proposal.md (Why, Problem) for the motivation and the specs delta (`specs/user-usage-history/spec.md`) for the
behavior. This is the state on `origin/development` at `e509eb8bb` (it contains `223782113`); nothing under
`apps/chat-api/src/usage-history/` changed since `1.4.5`.

- **DTO** (`dto/get-user-usage-sessions-query.dto.ts`): `period!` with `@IsEnum(UsageHistoryPeriod)`, then
  `costObject?` and `policy?`, each `@ValidateIf(hasBudget)`, so one alone is a `400`. The global pipe
  (`apps/chat-api/src/main.ts`) runs with `whitelist`, `forbidNonWhitelisted` and `transform`, and its
  `exceptionFactory` answers `BadRequestException(messages[])`, i.e. `{ statusCode: 400, message: [...], error:
  "Bad Request" }`. A repeated query key arrives as an array.
- **Custom validators** follow `apps/chat-api/src/scheduled-tasks/dto/timezone.validator.ts`: a pure `is…` predicate
  plus a `registerDecorator` wrapper with a `defaultMessage`. DTO unit specs use `plainToInstance` + `validate`
  (`apps/chat-api/src/scheduled-tasks/tests/create-scheduled-task.dto.spec.ts`).
- **Window** (`usage-period.ts`): `UsageInterval { from, to }` and `UsageWindow { …, dates }`. `resolveUsageWindow`
  is the only producer of a `UsageWindow` for this route. `startOfUtcDay`, `DAY_MS` and `toUtcDate` are there.
- **Service** (`usage-sessions.service.ts`): `getUsageSessions(accessToken, period, budget?)`, subject
  `Usage sessions (${period})` in every log line, window from `resolveUsageWindow(period, new Date())`. Every later step
  (S1–S3, the S5 plan, S4, S5) reads only `window`. `planSessionDayBounds` (mapper) packs dates and clips each range to
  the window, so a one-date window gives one range with the window's own bounds.
- **Mapper** (`usage-sessions.mapper.ts`): `UsageSessionsSources.period` feeds only `period.name` in
  `buildAvailableSessions`. `parseWindowInstant` rejects an instant outside `[from, to)`, and `mapSessionDaily` /
  `mapSessionDayBounds` reject a day outside `window.dates`.
- **Response DTO**: `period?: UsageHistoryWindowDto`, the history's class, whose `name` is a required
  `UsageHistoryPeriod` and whose `from`/`to` descriptions speak of calendar periods only.
- **Generated client**: `GetUserUsageSessionsRequest { period: UsageHistoryPeriod; costObject?; policy? }`, with a
  `RequiredError` guard on `period`. The package is `private`; `apps/chat` has no caller of this operation.
- **Goldens**: `tests/usage-sessions.queries.golden.json` has `user` and `budget` sections for the month of
  `2026-11-18T14:05:09.120Z`; `tests/usage-sessions.queries.spec.ts` compares every builder's output with them.

## Goals / Non-Goals

**Goals:**

- One more way to name the window; everything after the window is resolved stays as it is: same documents, same
  steps, same mapping, same all-or-nothing rule.
- Every existing query document, every period response and every history/totals schema stays byte-identical.

**Non-Goals:**

- Re-planning S5 or the page for a day: one date already fits a single range and the existing bounds.
- Sharing `date` with the history or totals routes.

## Decisions

### D1. `date` is a second, mutually exclusive way to name the window

- `period` becomes `@ApiPropertyOptional` with `@ValidateIf((q) => q.period !== undefined || q.date === undefined)`
  and the same `@IsEnum(UsageHistoryPeriod)`: it is validated when present, and also when `date` is absent, so a
  request with neither keeps today's `period` message.
- `date?: string`, `@ValidateIf((q) => q.date !== undefined)`, then:
  - `@Matches(USAGE_DATE_PATTERN)` (`/^\d{4}-\d{2}-\d{2}$/`), the allowlist regex the chat-api rules ask for, since
    the value reaches a log line. A repeated key is an array and fails it.
  - `@IsUsageSessionsDate()`: a real calendar date inside the bounds of D2 (message
    `date must be a UTC date from <earliest> through <latest>`).
  - `@IsNotCombinedWith('period')`: fails when `period` is also present (message
    `date cannot be combined with period`).
- Both decorators live in a new `dto/usage-sessions-date.validator.ts`, modelled on `timezone.validator.ts`. The
  date predicate delegates to the pure helpers of D3, so the rule has one implementation.
- The budget pair is untouched and orthogonal: `hasBudget` reads only `costObject`/`policy`.

Alternatives:

- `date` requires `period` absent or `month`: the period adds nothing to a one-day window, and two spellings of one
  request double the test matrix.
- A service-side check throwing `BadRequestException`: it would answer the same shape, but outside the DTO the OpenAPI
  document and the DTO spec could not show the rule, and the controller would carry validation.

### D2. Bounds: from the first day of the previous UTC month through the current UTC date

- **Latest:** the current UTC date at validation time. A future date has no rows and is a client bug.
- **Earliest:** the 1st of the previous UTC month (on `2026-12-09`, `2026-11-01`; on `2027-01-01`, `2026-12-01`).
  - It covers every date a `week` or `month` history or sessions response can list: an ISO week starts at most six
    days back, so its Monday is never before the previous month's 1st.
  - It survives the rollover: a calendar loaded on 30 November keeps working after midnight on 1 December for every
    date it shows, where "current month or week only" would turn its older cells into `400`s.
  - It reaches no further back than the BFF's usage routes already query: the totals route's comparison window starts
    on the previous month's 1st (`resolveUsageComparison`).
- One day's documents are bounded whatever the date (D6), so the bound is a product rule, not a cost guard.

Alternatives:

- Exactly the dates of the current `week` ∪ `month` windows: the tightest reading of "what the history allows", but
  it breaks open calendars at every month or week rollover.
- No lower bound, or a fixed N days: the BFF does not know ADAS's retention (no setting reads it), so any number would
  be invented; a date ADAS has dropped would silently answer an empty day.

### D3. Window helpers in `usage-period.ts`

- `parseUtcDate(value: string): number | undefined`: the UTC midnight of a `YYYY-MM-DD` that round-trips through
  `Date.UTC(y, m - 1, d)` (so `2026-02-30` and `2026-13-01` are `undefined`); never `Date.parse`, whose handling of
  out-of-range days is engine-specific.
- `resolveUsageDateBounds(now): { earliest: string; latest: string }`, both `YYYY-MM-DD`, so the check is a string
  comparison (`earliest ≤ date ≤ latest`).
- `resolveUsageDayWindow(date, now): UsageWindow`:
  - `from` = the date's midnight; `to` = `min(from + DAY_MS, now)`; `dates` = `[date]`.
  - It throws a `RangeError` for a malformed date or one after `now`'s date. That is unreachable after D1 and keeps
    the helper total over its input.
  - For the current date it equals `resolveUsageWindow(Today, now)`, which a test pins.
- `UsageWindow.dates`' comment changes from "through the date of `to`" to "the dates the response's `daily` lists": a
  past day ends at the next midnight, whose date is not listed.

The DTO validates against its own `new Date()` and the service resolves the window from another. A request validated
at 23:59:59.999 for the current date and resolved after midnight gets the whole of that (now past) day: still inside
the bounds, never an error.

### D4. Controller and service take a `UsageSessionsSpan`

- `types/usage-sessions-span.ts`: `type UsageSessionsSpan = { period: UsageHistoryPeriod } | { date: string }` (a
  union of shapes, so `type`, not an enum).
- The controller builds it from the validated DTO: `{ date }` when `date` is set, otherwise `{ period }`. With neither
  (unreachable after D1) it throws `BadRequestException`, so no cast is needed.
- `UsageSessionsService.getUsageSessions(accessToken, span, budget?)`:
  - `window` = `'date' in span ? resolveUsageDayWindow(span.date, now) : resolveUsageWindow(span.period, now)`;
  - subject `Usage sessions (${label})`, where the label is the period or the date, so every existing log line keeps
    its text for a period request and names the date for a day.
  - Nothing after the window changes.
- `UsageSessionsSources.period` becomes `span`.

Rejected: resolving the window in the controller. The service owns "now" for every usage route, and the tests freeze
it there.

### D5. The `period` echo: a sessions-only `UsageSessionsWindowDto`

- New class in `dto/user-usage-sessions-response.dto.ts`:
  - `name?: UsageHistoryPeriod` (`enumName: 'UsageHistoryPeriod'`, so it references the existing enum schema),
    present exactly for a `period` request;
  - `date?: string` (pattern, example `2026-12-09`), present exactly for a `date` request;
  - required `from` and `to`, described for both cases (a past date's `to` is the next midnight).
- `UserUsageSessionsResponseDto.period` points to it. `UsageHistoryWindowDto` keeps its text and stays the history's.
- `buildAvailableSessions` writes `{ name }` or `{ date }`, then `from` and `to`. A period response's JSON is
  unchanged.

Alternatives:

- Reuse `UsageHistoryWindowDto` with `name` made optional: changes the history's schema.
- A `day` member of `UsageHistoryPeriod`, or a new enum for `name`: either changes a named schema the history and
  totals share, or makes clients compare `name` against a value whose date sits elsewhere.
- Omit `period` for a day and add a top-level `date`: the body would no longer always say its window.

### D6. Day-only figures follow from the window; bounded work is unchanged

- Every S query filters `request_time` by the window, so each listed session's `firstRequestAt`, `lastRequestAt`,
  `turns`, `requests`, `spend`, token sums (S1) and `mcpCalls` (S4) are the day's, as a period already clips a
  session that started before it. No query, constant or limit changes.
- S1, S3 and S5 share one filter, so for an untruncated day `totals.sessions` = the `daily` entry's `sessions` = the
  listed count, and `durationMs` = Σ (`lastRequestAt` − `firstRequestAt`) over the listed sessions: S5 per-pair bounds
  and S1 per-session bounds are the same `min`/`max` over the same rows.
- S3 answers one row, so `planSessionDayBounds` gives one range (or none) unless that date has ≥ 1000 sessions, where
  the existing `unavailable` path applies. Calls: 1 + 3 + 1 + 1 = 6 at most, in the existing three steps.
- DTO descriptions that say "of the window" gain "(the requested date with `date`)" where a reader could take them for
  whole-session figures: `firstRequestAt`, `lastRequestAt`, the session `turns`/`requests`/`spend`, `mcpCalls`,
  `daily`, and `UserUsageSessionsResponseDto.period`.

### D7. OpenAPI and the generated client

- `date` is documented as `type: string` with `pattern` and an example, **without** `format: 'date'`: the
  typescript-fetch generator maps `format: date` to a JS `Date` and serializes it with `toISOString()`, which shifts a
  locally built midnight to the previous UTC day east of Greenwich. A plain string keeps the client's UTC date exact.
- Property order (`period`, `date`, `costObject`, `policy`) fixes the parameter order in OpenAPI.
- `@ApiOperation` summary/description and the `400` `@ApiResponse` text add the date mode, its bounds and the
  exclusivity; operationId and tag stay.
- `npm run openapi` regenerates `libs/chat-api-client`: `GetUserUsageSessionsRequest` gets `period?` and `date?`, the
  `period` guard disappears, and `UsageSessionsWindowDto` appears. `apps/chat-api/src/openapi/tests/user-usage-sessions-response.schema.spec.ts`
  asserts the parameters and the new `$ref`; the history and totals schema specs pass unchanged, which proves their
  schemas did not move.

### D8. Goldens

- A new top-level `day` section in `tests/usage-sessions.queries.golden.json`, with `user` and `budget` documents
  (`sessionPage`, `sessionPageWithTokens`, `sessionTotals`, `sessionDaily`, `sessionDayBounds`) for
  `resolveUsageDayWindow('2026-11-17', NOW)` at the file's instant, plus `sessionMcpCalls` in user scope. The
  `user` and `budget` sections stay byte-identical (checked with `git diff` on the file).
- One more assertion builds each day document from the month document by replacing only the two timestamp literals,
  which is the spec's "differ only in the timestamp literals".

### D9. Authorization, caching, flags

Unchanged: the global session guard, no role (the own-rows predicate confines every query), `private, no-store`, no
server cache, no feature flag, no environment variable.

## Risks / Trade-offs

- **[The bound is a product choice]** Previous-month-1st is broader than "current week or month" and narrower than
  ADAS retention. → One helper (`resolveUsageDateBounds`) and one spec requirement; changing it later touches neither
  the queries nor the shape.
- **[Midnight between validation and window]** See D3: a current-date request validated before midnight gets the full
  past day. → Documented; no error path.
- **[`period.name` optional in the generated type]** A future TS caller must narrow `period.name`. → No caller exists;
  the package is private; a period response still always has `name`.
- **[A date with ≥ 1000 sessions]** The day is `unavailable`, as it is in a period today. → Existing `error` line;
  out of scope.
- **[No live ADAS check]** The documents are byte-identical to period documents apart from timestamps, which ADAS
  already accepts for any range. → Golden test; no new ADAS feature is used.

## Migration Plan

Deploy chat-api. No configuration, environment variable or ADAS change. Rollback: revert the commit and rerun
`npm run openapi`. Release: `development` only; a cherry-pick to `release-1.4` is a separate decision after merge
(the route there is the same code, so it would apply cleanly).

## Open Questions

None that change the specs or the tasks. The earliest-date rule (D2) is the one decision a reviewer may want to move;
moving it changes one helper and the scenarios that name the bound.
