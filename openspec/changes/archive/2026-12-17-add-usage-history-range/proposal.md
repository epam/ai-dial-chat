# Proposal

## Why

A client cannot show the signed-in user's last seven days of spend. `GET /api/v1/user/usage/history` reads only the
current UTC day, ISO week or month, so on 3 December neither `week` (from 30 November) nor `month` (from 1 December)
reaches 27 November. Later in a month the client could cut `daily` out of a `month` answer, but `totals`, `byModel`,
`byClient` and `tokens` would still cover the whole month.

## Problem

- The query DTO requires `period` (`today`, `week`, `month`) and takes an optional budget
  (`apps/chat-api/src/usage-history/dto/get-user-usage-history-query.dto.ts:32`). The global pipe forbids unknown
  parameters (`apps/chat-api/src/main.ts:173`), so `from` and `to` are a `400` today.
- The service always resolves a calendar window (`apps/chat-api/src/usage-history/usage-history.service.ts:150`,
  `resolveUsageWindow`). Everything after that line reads only the window: the query builders take an interval, and the
  mapper lists `window.dates`.
- The response names its window with a required `period.name`
  (`apps/chat-api/src/usage-history/usage-history.mapper.ts:835`), which has no value for a range.

## What Changes

- **Parameters.** The route takes `from` and `to`, both `YYYY-MM-DD` UTC dates and both inclusive. They are given
  together, and a request names exactly one of `period` and the pair. A budget (`budget`, or `costObject` with
  `policy`) works with either.
- **Window.** From `from` 00:00:00.000Z to the midnight after `to`, or to the request time when `to` is the current
  date. `daily` lists every date from `from` to `to`, zero-filled.
- **Bounds.** `from <= to`, `to` no later than the current UTC date, `from` no earlier than the first day of the
  previous UTC month, at most 31 dates. Anything else is a `400` before any DIAL Analytics call.
- **Response.** The same shape as for a period. `period` reads `{ "kind": "range", "from", "to" }`, without `name`.
- **Unchanged.** Every `period` request: its validation, its query documents, its body, its log lines.

## Solution

Follow the sessions route's `date` parameter (epam/ai-dial-chat#10313): the validators of
`apps/chat-api/src/usage-history/dto/get-user-usage-sessions-query.dto.ts:57`, and a window helper beside
`resolveUsageDayWindow` (`apps/chat-api/src/usage-history/usage-period.ts:100`). The controller passes a period or a
range to the service, which resolves one window and runs the existing steps, on the hourly rollup and on the usage log.
design.md has the details.

### Decisions

| Question | Decision | Rejected alternative |
| --- | --- | --- |
| **Earliest `from`** | The first day of the previous UTC month, the rule of `date` on the sessions route. Seven dates ending today always fit, on the 1st to the 6th too. | No bound but DIAL Analytics retention: the BFF cannot read the retention, so a range past it would answer zeros that look like real ones. |
| **Longest span** | 31 dates. Every per-day page already holds 31 days (31 rows, or 310 for ten names), so no page limit changes. Any whole month in bounds fits. | Up to the earliest bound (at most 62 dates). 620 per-day model rows would fit a page of 1000, but the limits are part of the fixed documents: raising them changes every `period` document, and varying them by window adds a second kind of document for no current need. |
| **Sessions route** | History only. Sessions keep `period` and `date`. | The same pair there: a session page holds the 100 latest sessions of its window and its day-bounds reads are planned per window, so a range needs its own bounds work, and no client asks for it. |
| **Echo of a range** | A new `period.kind` with the one value `range`, and no `name`. A `period` answer has no `kind`, so its body does not change. | `name: 'range'`: `name` is typed by the enum that also types the `period` parameter, so the value would be accepted there too, or `name` would need a new enum, which breaks typed comparisons with the old one. Reusing `week`: wrong. |
| **Older server** | It answers `400`, see below. The client falls back to `period=week`. | A capability flag or endpoint: a new contract for a one-time transition. |

### What a server without this change answers

`400`, checked by running today's query DTO through the route's validation pipe:

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "message": [
    "property from should not exist",
    "property to should not exist",
    "period must be one of the following values: today, week, month"
  ]
}
```

- A `400` about a budget names only `budget`, `costObject` or `policy`, and only for a malformed one (empty, too long,
  repeated, or a wrong combination). A well-formed budget the user does not have answers `200` with zeros.
- So a client that sends a well-formed budget and a range inside the bounds can read a `400` as "no ranges here". It does
  not have to parse the messages.
- One exception: around UTC midnight a client whose clock is ahead can send a `to` the server still calls tomorrow. The
  fallback is right for that answer too, as long as the client does not remember it for good.

### Alternatives considered

| Option | Verdict |
| --- | --- |
| **`from` and `to` dates, exclusive with `period`** | **Picked.** One request, one window, whole UTC dates as `daily` already has them. |
| A `last7days` member of the `period` enum | Rejected: the spend totals route and the sessions route share that enum, and the next span needs another member. |
| `from` and `to` instants | Rejected: `daily` is keyed by UTC date, and the rollup counts whole hours, so a range inside an hour would be wrong on it. |
| The client adds up a `month` answer and more requests | Rejected: the previous month cannot be requested at all, and ranked top-10 lists of two windows cannot be merged. |

## Non-goals

- Any change to DIAL Core or DIAL Analytics, to `GET /api/v1/user/usage/totals`, or to what
  `GET /api/v1/user/usage/sessions` accepts and answers.
- A comparison with the previous range, time zones other than UTC, more than 31 dates.
- "Last 30 days" on every day: 30 dates ending on 1 March of a common year start on 31 January, before the earliest
  `from`. Every other day fits.
- A frontend caller. `apps/chat` does not call the route, and no user-visible string, i18n key, loading surface, RTL or
  accessibility surface is added.

## Acceptance criteria

- At `2026-12-03T10:00:00.000Z`, `?from=2026-11-27&to=2026-12-03` answers `200` with
  `period: { "kind": "range", "from": "2026-11-27T00:00:00.000Z", "to": "2026-12-03T10:00:00.000Z" }` and seven `daily`
  entries, and every figure covers exactly that window, on the rollup and on the log.
- Each invalid form is a `400` with no DIAL Analytics call, with and without a budget: the pair with `period`, only one of
  the two, neither, a malformed, impossible or repeated date, `from` after `to`, `to` after today, `from` before the
  earliest bound, 32 dates.
- A range's query documents differ from a period's only in the two timestamp literals, and hold the own-rows predicate
  right after the window bounds.
- The existing golden files and every existing spec of `apps/chat-api/src/usage-history/tests/` pass without an edit.
- `npm run openapi:check`, `npm run validate:specs` and `npm run validate:docs` pass, as do chat-api lint, test and
  typecheck through `nx`.

## Compatibility and rollback

Not breaking on the wire: the parameters are new, and a `period` request gets the same bytes. In the generated types
`period` becomes an optional parameter and `UsageHistoryWindowDto.name` an optional field, so typed code that reads
`period.name` has to allow for its absence. The generated client is private to this repository and has no caller of the
operation. Rollback: revert the commit and run `npm run openapi`. There is no configuration, environment variable or
data migration.

To reach a patch release of the current minor version, the commit is cherry-picked to `release-1.4` after the merge. The
usage history sources there are the same as on `development`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-usage-history`: the history route's parameters (a date range beside `period`), its window, its daily series, the
  `period` echo of its response, its OpenAPI and generated client contract, its log subject, and the list of its service
  specs. The contracts of the other usage routes only stop stating that the history's contract is unchanged.

## Impact

- **Code (`apps/chat-api/src/usage-history/`):** the query and response DTOs of the history, a new range validator, the
  date validator the sessions route already has (renamed, since both routes use it), `usage-period.ts`, the history
  service, mapper and controller, and their tests.
- **Generated client:** `libs/chat-api-client`, regenerated by `npm run openapi`, never edited by hand.
- **Docs:** `apps/chat-api/README.md` ("Usage history (DIAL Analytics)") and the history row of `docs/architecture.md`.
- **DIAL Analytics load:** the same number of calls in the same steps, over at most 31 days.
- **Not affected:** `apps/chat`, the hand-written libs, feature flags, environment variables, dependencies.
