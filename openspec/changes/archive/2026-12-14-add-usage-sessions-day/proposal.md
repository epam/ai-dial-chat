# Proposal

## Why

A client that shows the signed-in user's activity calendar or daily chart cannot open one day's sessions. The usage
history and the sessions route key their `daily[]` series by UTC date, but `GET /api/v1/user/usage/sessions` lists
sessions only for the current UTC day, ISO week or month. To show the sessions of last Tuesday a client has to load the
whole week or month, and that list holds only the 100 latest sessions of the window, so a busy day can be missing from
it, and the figures of each listed session cover the whole window, not the day.

## Problem

- The query DTO takes a required `period` (`today`, `week`, `month`) and an optional budget pair
  (`apps/chat-api/src/usage-history/dto/get-user-usage-sessions-query.dto.ts:32`). The global `ValidationPipe` runs
  with `forbidNonWhitelisted: true` (`apps/chat-api/src/main.ts:168`), so any other parameter is a `400` today.
- The service always resolves a calendar window from `period`
  (`apps/chat-api/src/usage-history/usage-sessions.service.ts:101`, `resolveUsageWindow` in
  `apps/chat-api/src/usage-history/usage-period.ts:46`). The S1–S5 builders already take a `UsageInterval`
  (`apps/chat-api/src/usage-history/queries/usage-history.queries.ts:883`, `:969`), so the queries need no change, only
  a different window.
- The page keeps the 100 latest sessions of the window (`SESSION_PAGE_SIZE`, `usage-history.queries.ts:805`). A dense
  month can make the whole route `unavailable` because its day-bounds reads do not fit
  (`usage-sessions.service.ts:181`), while one day always fits a single S5 range unless that day alone has 1000 or more
  sessions.
- The response echoes the window as `period: { name, from, to }` through `UsageHistoryWindowDto`
  (`apps/chat-api/src/usage-history/dto/user-usage-sessions-response.dto.ts:274`), the history's own schema, whose
  `name` is a required `UsageHistoryPeriod`.

## What Changes

- **Parameter.** `GET /api/v1/user/usage/sessions` takes an optional `date=YYYY-MM-DD`, a UTC calendar date. A request
  names exactly one of `period` and `date`: both, or neither, is a `400`. `date` works with or without the budget pair.
  It is a `400`, in the route's usual validation error shape and before any ADAS call, when it is malformed, not a real
  calendar date, after the current UTC date, or before the first day of the previous UTC month.
- **Window.** A new `resolveUsageDayWindow(date, now)` beside `resolveUsageWindow` in
  `apps/chat-api/src/usage-history/usage-period.ts` gives `[date 00:00:00.000Z, next midnight)`, or
  `[today 00:00:00.000Z, now)` for the current date, with one `daily` date. Every S query of the request uses it.
- **Semantics.** A session belongs to the day when it has at least one counted row that UTC day, as the daily session
  counts already define. Every figure of a listed session (`firstRequestAt`, `lastRequestAt`, `turns`, `requests`,
  `spend`, the token sums, `mcpCalls`) is that day's only, so the list, `withoutSession` and `totals` add up to the day,
  and `totals.sessions` equals the single `daily` entry's `sessions`. The field descriptions say so.
- **Same shape.** The body keeps every field and rule of a period response (`totals`, `withoutSession`, one `daily`
  entry, `sessions`, the 100-session page and `truncated`). Only `period` changes: it becomes the sessions route's own
  `UsageSessionsWindowDto`, `{ name, from, to }` for a period and `{ date, from, to }` for a day.
- **Contract.** `period` becomes an optional query parameter in OpenAPI, `date` is added as a pattern-checked string,
  and the generated `getUserUsageSessions` takes both as optional. The history's `UsageHistoryWindowDto` and every
  history and totals schema stay byte-identical.

## Solution

Follow the existing sessions route end to end: the DTO's budget validation
(`get-user-usage-sessions-query.dto.ts`), the custom-decorator pattern of `IsIanaTimezone`
(`apps/chat-api/src/scheduled-tasks/dto/timezone.validator.ts:35`) for the calendar-date and bounds check, the window
helpers of `usage-period.ts`, and `buildAvailableSessions` (`apps/chat-api/src/usage-history/usage-sessions.mapper.ts:435`)
for the response. The controller passes either the period or the date to the service, which resolves one `UsageWindow`
and runs the existing three steps unchanged. design.md has the decisions.

### Alternatives considered

| Option | Verdict |
| --- | --- |
| **`date` alone, mutually exclusive with `period`** | **Picked.** One request, one window; the echo says which was asked. |
| `date` that requires `period=month` (or `period` absent or `month`) | Rejected: the period adds nothing to a one-day window, and "month" would wrongly suggest month figures. |
| `from`/`to` instants for any range | Rejected: a client's calendar day is a UTC date; free ranges widen what the route must bound (31 daily rows, 5 S5 ranges) for no current consumer. |
| Client-side filter of a `week`/`month` response | Rejected: the page holds the 100 latest sessions of the window and whole-window figures, so a day's list is incomplete and its figures wrong. |
| Whole-session figures for each session active that day | Rejected: the list would not add up to the day's figures a client already shows, and every session would need a second, unbounded read outside the day. |
| A `day` member of `UsageHistoryPeriod` | Rejected: that named enum types the history and totals `period` too, so it would change their OpenAPI and accept `period=day` there. |

## Non-goals

- Any change to `GET /api/v1/user/usage/history` or `GET /api/v1/user/usage/totals`, their DTOs, schemas or enums.
- Days further back than the previous UTC month, ranges of days, or a time zone other than UTC.
- Whole-session figures, a session detail route, search, sort or offset.
- A frontend caller: `apps/chat` does not call the route today, and the first UI consumer adds its own server-api
  wrapper. No user-visible string, i18n key, RTL or accessibility surface is added.

## Acceptance criteria

- `?date=2026-12-09` returns `200` with `period: { date: "2026-12-09", from: "2026-12-09T00:00:00.000Z",
  to: "2026-12-10T00:00:00.000Z" }`, one `daily` entry for that date, and every figure from that day's rows only; the
  current date ends the window at the request instant.
- A malformed, impossible (`2026-02-30`), future or too old `date`, `date` with `period`, neither, or a repeated
  `date` is a `400` with no ADAS call; `date` with the budget pair narrows to that budget as a period does.
- The day's S1–S5 documents differ from a period's only in the timestamp literals: a new golden case in
  `apps/chat-api/src/usage-history/tests/usage-sessions.queries.golden.json` pins them, and the existing period goldens
  are unchanged.
- A day request makes at most six ADAS calls in three steps (one S5 range).
- `npm run openapi:check` passes, the regenerated client has `period?` and `date?` on `getUserUsageSessions`, and the
  history and totals schemas are byte-identical. chat-api lint, test and typecheck pass through `nx`, and
  `npm run validate:specs` and `npm run validate:docs` pass.

## Compatibility and rollback

Additive for every existing caller: a request with `period` behaves and answers exactly as today, except that the
`period` echo is typed by `UsageSessionsWindowDto` (same JSON, `name` now optional in the schema). The generated
client (`private`, consumed only inside this repository, with no caller of this operation) sees `period` become
optional. Rollback: revert the commit and rerun `npm run openapi`; no configuration, environment variable or ADAS
change is involved.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-usage-history`: the sessions route's parameters (`date` beside `period`, its bounds), its window (one UTC day),
  its response's `period` echo, its OpenAPI and generated-client contract, its log subject, and a new requirement for
  the figures and bounded work of one day.

## Impact

- **Code (`apps/chat-api/src/usage-history/`):** `dto/get-user-usage-sessions-query.dto.ts`, a new
  `dto/usage-sessions-date.validator.ts`, `dto/user-usage-sessions-response.dto.ts` (`UsageSessionsWindowDto`, field
  descriptions), `usage-period.ts`, `usage-sessions.service.ts`, `usage-sessions.mapper.ts`,
  `user-usage-sessions.controller.ts`, and their tests, including the queries golden file and
  `apps/chat-api/src/openapi/tests/user-usage-sessions-response.schema.spec.ts`.
- **Generated client:** `libs/chat-api-client` regenerated by `npm run openapi`; no hand edit.
- **Docs:** `apps/chat-api/README.md` ("Usage history (DIAL Analytics)", Sessions paragraph), the sessions row of
  `docs/architecture.md`.
- **Not affected:** `apps/chat`, `libs/*` other than the generated client, ADAS, DIAL Core, environment and feature
  flags. No new dependency.
