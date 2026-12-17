# Tasks

Slicing: risk-first, then vertical. Group 1 proves the only new logic, the dates and the window, as pure helpers, and pins
the documents of a range. Group 2 makes the route answer a range end to end. Group 3 publishes the contract and the docs.
Each group lands its own tests.

Working rules:

- Read `apps/chat-api/AGENTS.md` first. Relative imports stay extensionless.
- A `period` request does not change. No existing file in `apps/chat-api/src/usage-history/tests/` is edited, except to add
  cases to `usage-period.spec.ts` and `user-usage-history.controller.integration.spec.ts`. No existing `*.golden.json` is
  touched.
- Nothing under `libs/chat-api-client` is edited by hand.
- No refactoring beside the change: it has to apply to a release branch without conflicts.
- Run tests with `NX_LOAD_DOT_ENV_FILES=false`, so that a local `apps/chat-api/.env.local` cannot break unrelated specs.
- This is a public repository. Cite upstream work only as `owner/repo#number`. No internal links, hostnames or names go
  into tracked files.
- Branch `feat/usage-history-range`. Nothing is pushed and no PR is opened without the user's go-ahead.

## 1. The range as a window (design.md D2, D3, D6)

- [x] 1.1 In `apps/chat-api/src/usage-history/usage-period.ts` add `UsageDateRange`, `USAGE_RANGE_MAX_DATES` and
      `resolveUsageRangeWindow(range, now)`, and build `resolveUsageDayWindow` on it. Add cases to
      `tests/usage-period.spec.ts`: a range inside one month; across a month end; across a year end; across
      `2028-02-29`; one that ends today, cut at the request time; one that ends today at exactly midnight, whose last date
      is listed; a past range, which ends at the next midnight and does not list that date; a single date, equal to the
      `today` window for the current date; 31 dates. A malformed date, `2026-02-30`, `from` after `to` and `to` after today
      throw a `RangeError`. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-period.spec.ts` passes, its existing cases unedited.
- [x] 1.2 Add `tests/usage-range.queries.spec.ts` and `tests/usage-range.queries.golden.json` as design.md D6 lists, for
      `2026-10-29` to `2026-11-04` at `2026-11-18T14:05:09.120Z`. Assert beside the golden comparison: every document, in
      every scope and breakdown mode and on both sources, is the month's document with only the two timestamp literals
      replaced (`1793232000000`, `1793836800000`); the own-rows predicate is the third conjunct, right after the window
      bounds; and `USAGE_RANGE_MAX_DATES` equals `DAILY_TOTALS_LIMIT`. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-range.queries.spec.ts apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts apps/chat-api/src/usage-history/tests/usage-hourly.queries.spec.ts apps/chat-api/src/usage-history/tests/usage-budget-instance.queries.spec.ts`
      passes, and
      `git diff --exit-code --diff-filter=a origin/development -- 'apps/chat-api/src/usage-history/tests/*.golden.json'` is
      clean (the filter leaves out the new file).

## 2. A range request end to end (design.md D1, D4, D5)

- [x] 2.1 Rename `dto/usage-sessions-date.validator.ts` to `dto/usage-date.validator.ts` and its exports to `isUsageDate` and
      `IsUsageDate`, the rule and the message unchanged, and update the import in `dto/get-user-usage-sessions-query.dto.ts`.
      Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/get-user-usage-sessions-query.dto.spec.ts`
      passes unedited, and `grep -rn "usage-sessions-date\|IsUsageSessionsDate" apps/chat-api/src` finds nothing.
- [x] 2.2 Add `dto/is-usage-range-end.validator.ts`, and `from` and `to` to `dto/get-user-usage-history-query.dto.ts` with an
      optional `period` (design.md D1). Add `tests/get-user-usage-history-query.dto.spec.ts`, modelled on the sessions one,
      with `Date` frozen at `2026-12-03T10:00:00.000Z`. Each case below runs without a budget, with `costObject` and
      `policy`, and with `budget`:
      accepted are each `period` alone, the last seven dates, one date, the earliest `from`, and 31 dates;
      rejected, with the property named, are nothing at all, the pair with `period`, one end with `period`, `from` alone,
      `to` alone, the malformed forms of the specification as `from` and as `to`, `2026-02-30`, a repeated date, `from`
      after `to`, `to` after today, `from` before the earliest bound, and 32 dates.
      Also cover: a range with `costObject` alone; the message of each range rule; only the date's own messages when one
      end is malformed; and the earliest bound on `2027-01-01`. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/get-user-usage-history-query.dto.spec.ts` passes.
- [x] 2.3 Add `types/usage-history-span.ts` and `types/usage-history-window-kind.ts`. Take a span in `usage-history.service.ts`,
      with one log subject for every line (design.md D4), and echo it in `usage-history.mapper.ts` (design.md D5). In
      `dto/user-usage-history-response.dto.ts` add `kind`, make `name` optional, and describe both forms of the window and
      the exclusive `to`. Correct the comment on `UsageSessionsWindowDto`. Build the span in
      `user-usage-history.controller.ts`. Verification: `npm run typecheck:affected` passes, and
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.mapper.spec.ts apps/chat-api/src/usage-history/tests/usage-history.service.availability.spec.ts apps/chat-api/src/usage-history/tests/usage-history.service.budget.spec.ts apps/chat-api/src/usage-history/tests/usage-history.service.totals.spec.ts apps/chat-api/src/usage-history/tests/usage-history.service.rollup.spec.ts apps/chat-api/src/usage-history/tests/usage-request-counting.spec.ts`
      passes with none of those files edited.
- [x] 2.4 Add `tests/usage-history.service.range.spec.ts` with a `date range` block inside `describe('UsageHistoryService', …)`
      and the outer setup of its sibling files. On the rollup and on the log, with `adasWithCalls`: the calls at the edges
      of the specification are in or out as it says; days without calls are zero-filled; `totals` equals the sum of
      `daily`; a budget named each way narrows the range. Also: every executed query has the range's bounds and then the
      own-rows predicate; a range makes as many ADAS calls as `month` for the same script; `period` is
      `{ kind, from, to }` for a range and has no `kind` for a period; `latestRequestAt` is present on the log and absent on
      the rollup; a failed query's `error` line names both dates and never the token. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.service.range.spec.ts` passes.
- [x] 2.5 Add cases to `tests/user-usage-history.controller.integration.spec.ts`: a range reaches ADAS only as the two
      timestamp literals, and answers `200` with `private, no-store`; it works with each way to name a budget; each rejected
      form of task 2.2 is a `400` with no upstream call; one body is checked whole against the global error shape; and a
      rejected range and a rejected budget name different parameters. The totals route still refuses `from`, which its spec
      already covers. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/user-usage-history.controller.integration.spec.ts apps/chat-api/src/usage-history/tests/user-usage-totals.controller.integration.spec.ts`
      passes.
- [x] 2.6 Run `npm run verify:changed` for the slice. Verification: it passes, or a failure that also exists on
      `origin/development` is named as such.
      (2026-12-17: run after task 3.1, which updates the schema specs the new contract breaks. The affected tests pass.
      Typecheck and lint pass for every affected project except `@epam/chat`, which this change does not touch: the installed
      `@epam/ai-dial-ui-kit` is 0.17.7 where the repository asks for `^0.17.8`, so its `UserMenu` exports are missing and the
      lint that depends on the typecheck is skipped. CI has to confirm both with a clean install.)

## 3. Contract and docs (design.md D7, D8)

- [x] 3.1 In `user-usage-history.controller.ts` update the operation's summary and description and the `400` description for
      the range, its bounds and the exclusivity. Update
      `apps/chat-api/src/openapi/tests/user-usage-history-response.schema.spec.ts` (optional `period`, `from`, `to` with the
      pattern and no `format`; `UsageHistoryWindowKind`; the window's required fields) and the one assertion on
      `UsageHistoryWindowDto` in `user-usage-sessions-response.schema.spec.ts`. Run `npm run openapi`. Verification:
      `npm run test:file --` with these two files and `user-usage-totals-response.schema.spec.ts` passes, as do
      `npm run openapi:check` and `npm exec nx run-many -- -t build,lint -p chat-api-client`; the diff of
      `libs/chat-api-client/openapi.json` touches only `getUserUsageHistory`, `UsageHistoryWindowDto` and
      `UsageHistoryWindowKind`.
- [x] 3.2 In `apps/chat-api/README.md`, "Usage history (DIAL Analytics)", add a "Date range" paragraph: the parameters, the
      bounds and why they are those, an inclusive `to` parameter and an exclusive `period.to`, `period.kind`, the same
      number of ADAS calls, and what an older chat-api answers and how a client falls back. Update the route's first
      sentence, the history row of `docs/architecture.md`, and the Purpose of `openspec/specs/user-usage-history/spec.md`,
      which names only the current day, week and month and which a delta cannot change. Verification:
      `npm run validate:docs` and `npm run validate:specs` pass.

## 4. Integration checks

- [x] 4.1 Through Nx: `npm exec nx run-many -- -t lint,test,typecheck -p chat-api`. Verification: all three pass.
- [x] 4.2 Run `openspec validate add-usage-history-range --strict` and `npm run spec:impact`, and repeat the golden-file check
      of task 1.2. Verification: all pass, and every spec `spec:impact` lists is covered by this change's delta or
      explained in the PR description.
      (`spec:impact` reads only commits, so its logic was run over the working tree. Besides `user-usage-history` it lists
      specs that cite only the shared README, `docs/architecture.md` or the generated client, whose changed parts are those of
      the usage history. Searching the specs by name adds `request-latency-attribution`, which still holds.)
- [x] 4.3 Run `npm run verify:full` once. Verification: it passes, or a failure that also exists on `origin/development` is
      named as such. Report that no live DIAL Analytics was checked.
      (2026-12-17: its three steps were run one by one. Everything passes except the `@epam/chat` typecheck of task 2.6, with
      the lint it blocks, and one test of `@epam/ai-dial-conversation-input`, "renders the overlay content in the desktop
      flyout on keyboard open". This change does not touch or affect that project. No live DIAL Analytics was checked.)

## 5. Review fixes

- [x] 5.1 Reject more than 31 dates in `resolveUsageRangeWindow` too, and cover it in `tests/usage-period.spec.ts`.
- [x] 5.2 Cut the rows at `page.limit` in `tests/usage-query-evaluator.ts`, so that a service test can see a cut page, and add
      a history of 31 dates with more than ten models and clients to `tests/usage-history.service.range.spec.ts`.
- [x] 5.3 Say in the README that `budget` needs `1.4.15`, and reword the scenarios that compared `getUserUsageHistory` with its
      previous version. Verification for the group: the specs of `apps/chat-api/src/usage-history/tests/` pass, as do
      `npm run validate:docs` and `npm run validate:specs`.

## Workflow follow-up

- Archive the change after review and merge, and check that `openspec/specs/user-usage-history/spec.md` then holds the
  added and modified requirements.
- The cherry-pick to `release-1.4` and the patch release are separate steps after the merge, each on the user's go-ahead
  (design.md, Migration Plan).
- A client that shows "Last 7 days" is a change of its own.
