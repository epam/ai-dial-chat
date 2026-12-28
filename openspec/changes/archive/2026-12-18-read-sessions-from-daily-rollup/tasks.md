# Tasks

Slicing: risk-first, then vertical. Group 1 proves on dev what the design assumes about ADAS before any code. Group 2
moves the log path to the one counting rule (decision 1), so both sources can then be compared. Group 3 adds the rollup
documents and their test tools, group 4 switches the route over with its failure rules, and group 5 is the history's root
client, its own commit. Each group lands its own tests and docs. Group 6 is the integration check only.

Working rules:

- Read `apps/chat-api/AGENTS.md` first. Relative imports stay extensionless.
- The existing history goldens (`usage-history`, `usage-hourly`, `usage-combined`, `usage-range`, and the history sections
  of `usage-budget-instance` `.queries.golden.json`) stay byte for byte. `usage-sessions.queries.golden.json` and the
  `sessions` section of `usage-budget-instance.queries.golden.json` change only by design.md D4.
- No DTO field, parameter, controller or unavailable reason changes; DTO descriptions may.
- Run tests with `NX_LOAD_DOT_ENV_FILES=false`, so that a local `apps/chat-api/.env.local` cannot break unrelated specs.
- This is a public repository. Cite upstream work only as `owner/repo#number`. No internal links, hostnames, names or
  measured prod figures go into tracked files, and nothing names the local planning folder.
- Branch `feat/read-sessions-from-daily-rollup`, from `origin/development` at `df301717e`. Nothing is pushed and no PR is
  opened without the user's go-ahead.

## 1. Facts on dev (design.md Context, D4, Risks)

Each task records its answer in a local, untracked note, not in the repository. A failing check stops the work and is
reported before any code.

- [ ] 1.1 With two users' tokens on dev, send a structured query without a user filter to `user_usage_hourly` and to
      `user_sessions_daily`, and confirm that each returns only the caller's rows (open since epam/ai-dial-chat#10332, task
      1.2, and #10376). With only one token, record that it was not checked. Verification: the note gives, per table and
      token, the `user_hash` values returned, or says "not checked".
- [ ] 1.2 On dev, run the R1 and R2 documents of design.md D2 for one user through `POST /v1/queries/execute`, and confirm
      that `array_length(groupUniqArrayArray(trace_ids))` is accepted and equals `count(DISTINCT trace_id)` over the same
      calls on `dial_usage_log`. Verification: the note has both counts for one month.
- [ ] 1.3 On dev, run the log page document of the spec ("Usage sessions fixed queries") with its token columns, and
      confirm that ADAS accepts the boolean literal, the `starts_with` comparison and the nested `if` of design.md D4. If
      it refuses any of them, stop and take decision 1 again with the user. Verification: the note has the answer status of
      each.
- [ ] 1.4 On dev, count the caller's priced rows of the previous and the current month with no budget outcome whose
      `event_kind` is neither `llm_call` nor `embedding` (design.md D5, decision 3). Verification: the note has the count
      and the share of the month's spend.
- [ ] 1.5 On dev, read `listEntities` for `supports_final` on `user_sessions_daily`, confirm that its schema lists the
      `heavy` `trace_ids`, and look for a session's calls under both `''` and its id on one day (design.md Risks).
      Verification: the note has the three answers; a stale `''` row is reported upstream.

## 2. One counting rule on the log (design.md D4)

- [x] 2.1 In `apps/chat-api/src/usage-history/queries/usage-history.queries.ts` add the boolean value type to `UsageExpr`,
      the model-call condition of design.md D4 for the log's user scope, and the priced test inside the S1 token sums. Use
      them in S1, S2, S3 and S5; in budget scope drop the price conjunct. Add `event_kind`, `success`, `deployment` and
      `budget_outcome` to the log's user-scope session columns. Update the header comment and `pricedModelScope`'s comment.
      Update `tests/usage-sessions.queries.golden.json` and its `_comment`, and `tests/usage-sessions.queries.spec.ts`.
      Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.queries.spec.ts apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts`
      passes, and `git diff origin/development -- 'apps/chat-api/src/usage-history/tests/*.golden.json'` shows only the
      sessions golden and the `sessions` section of `usage-budget-instance.queries.golden.json`.
- [x] 2.2 In `apps/chat-api/src/usage-history/usage-analytics.ts` require those columns in user scope only
      (`discoverSessionSchema`), so a budget request without them keeps today's optional-field rules. Cover the scenarios
      "success hidden by an allowlist", "event_kind hidden" (both scopes) and the budget columns in
      `tests/usage-sessions.service.spec.ts`. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.service.spec.ts` passes.
- [x] 2.3 Extend `tests/usage-query-evaluator.ts` with `or` over a nested `and`, boolean cells and literals,
      `starts_with`, `not_empty` and `min`, each with a case in `tests/usage-query-evaluator.spec.ts`, and still throwing on
      anything else. Then add log-path cases to a new `tests/usage-sessions-sources.spec.ts` that run the real service over
      evaluated log rows: failed and refused calls count; application rows, failed application calls, MCP, route and
      `count_tokens` rows do not; a failed call adds no tokens; a priced Messages row with `event_kind` `''` counts.
      Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-query-evaluator.spec.ts apps/chat-api/src/usage-history/tests/usage-sessions-sources.spec.ts`
      passes.
- [x] 2.4 In `apps/chat-api/README.md` update the sessions paragraph ("A row counts when it has a `deployment_price`") to
      the new rule, the "budget's sessions still count only priced calls" sentence, the log table's sessions row and the
      "Every feature" list (`success`). Update descriptions in `dto/user-usage-sessions-response.dto.ts` that say "priced",
      then run `npm run openapi` and `npm run openapi:check`. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-analytics-columns.spec.ts` passes, and
      `npm run validate:docs` passes.

## 3. Rollup documents and test tools (design.md D2, D3, D8)

- [x] 3.1 In `apps/chat-api/src/usage-history/queries/usage-history.queries.ts` add `USAGE_SESSIONS_DAILY_ENTITY`, its
      column constants, `sessionsDailyFields(budget)`, the optional token and MCP column lists, and the builders R1–R5 of
      design.md D2, reading the entity themselves. Pass the no-assignment condition into `budgetPredicates`
      (`budget_assignment = ''` here), leaving the hourly documents unchanged. Correct the comment on
      `HOURLY_SOURCE.noAssignment` (#134 stores `''`). Describe R1–R5 in the header comment. Add
      `tests/usage-sessions-daily.queries.spec.ts` and `tests/usage-sessions-daily.queries.golden.json`: R1 with and without
      tokens, R2–R5, for a month and for `date=2026-11-17` at `2026-11-18T14:05:09.120Z`, in user scope and for a budget by
      policy and by instance. Assert beside the goldens: the own-rows predicate is the first conjunct; a date differs from
      the month only in the timestamps; no document names a log column; each names only `sessionsDailyFields` and the
      optional columns. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions-daily.queries.spec.ts apps/chat-api/src/usage-history/tests/usage-hourly.queries.spec.ts apps/chat-api/src/usage-history/tests/usage-combined.queries.spec.ts apps/chat-api/src/usage-history/tests/usage-budget-instance.queries.spec.ts`
      passes, and the history goldens are unchanged.
- [x] 3.2 Extend `tests/usage-query-evaluator.ts` with array cells, `array_length` and `groupUniqArrayArray`, with cases.
      In `tests/usage-history-service.fixtures.ts` add a grouping of calls into `user_sessions_daily` rows by the pipeline's
      key and rules (design.md Context), the kinds of R1–R5 in `queryKind`, and a wrapper that answers R3 with 1000 rows.
      Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-query-evaluator.spec.ts apps/chat-api/src/usage-history/tests/usage-sessions.service.spec.ts`
      passes with no service code changed.
- [x] 3.3 In `apps/chat-api/src/usage-history/usage-sessions.mapper.ts` add the mapping of R3 rows to the daily series and
      the durations (reusing `mapSessionDayBounds`' row checks) that reports a full page instead of throwing. Cover it in
      `tests/usage-sessions.mapper.spec.ts`: dates without rows, a session on two dates, a malformed row, 999 and 1000 rows.
      Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.mapper.spec.ts` passes.

## 4. The sessions route on the rollup (design.md D1, D3, D5, D6, D9)

- [x] 4.1 In `apps/chat-api/src/usage-history/usage-analytics.ts` add `readSessionsDailySchema` (with the expected `404`)
      and `chooseSessionSource` with the decisions and log lines of design.md D1. In
      `apps/chat-api/src/usage-history/usage-sessions.service.ts` read it first through the limiter; on the log path keep
      today's flow; on the rollup path send R1, R2 and R3 together, then R5 (and R4 after a full R3), then the planned
      ranges, with the failure rules of design.md D6 and the entity named in every hint. Update the class and step comments.
      Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.service.spec.ts` passes, with existing
      cases edited only to script the rollup schema read as `404`.
- [x] 4.2 In `tests/usage-sessions-sources.spec.ts` run one list of calls through both sources and compare the bodies
      (spec "Same sessions on both sources"): a session over two days and two budgets, a session with only MCP calls, calls
      without a session, a budget without an assignment, a budget whose policy changed, failed and refused calls, for a
      month and a date, in user scope and for each budget form. Separately pin the differences: wider times, the root client,
      and a priced Messages row with `event_kind` `''` (spec "Priced calls outside the rollup's model calls"). Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions-sources.spec.ts` passes.
- [x] 4.3 In `tests/usage-sessions.service.spec.ts` (or a new `tests/usage-sessions.service.rollup.spec.ts` if it grows
      past the per-concern rule) cover the source choice and failures: missing table (`404`, no `warn`), a hidden required
      column, a hidden token or MCP column, `401`/`403` and `503` to the rollup schema read, `400` to R1, R2 and R3
      (`forbidden`) and to R4 or a range (`unavailable`), a failed R5, a full R3 and its call order, and at most 4 calls in
      flight. Update `tests/user-usage-sessions.controller.integration.spec.ts` and
      `tests/user-usage-sessions.timing.integration.spec.ts` where they count calls. Verification: `npm run test:file --`
      with the three specs passes.
- [x] 4.4 In `apps/chat-api/README.md` add the `user_sessions_daily` prerequisite (import, pipeline order, grant once
      caught up, `sensitive` with an allowlist for budgets, the 5-minute lag), the "Columns each feature reads in
      `user_sessions_daily`" table, the source and the design.md D5 differences in the sessions paragraph, and the calls of
      the sessions route. Correct the `budget_assignment` notes that call it open (epam/ai-dial-analytics#133): the
      one-budget-instance limits, prerequisite 11 and the note under the hourly table, and the `hourlyGrantHint` text in
      `usage-analytics.ts` and the comment in `tests/usage-history-service.fixtures.ts`. Extend
      `tests/usage-analytics-columns.spec.ts` to check the new table against R1–R5. Check `docs/architecture.md` for a
      sentence naming the sessions source and update it if there is one. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-analytics-columns.spec.ts apps/chat-api/src/usage-history/tests/usage-analytics.spec.ts`
      passes, and `npm run validate:docs` passes.
- [x] 4.5 Run `npm run verify:changed` for the slice. Verification: it passes.

## 5. Root client in the history (design.md D7, own commit)

- [x] 5.1 In `apps/chat-api/src/usage-history/queries/usage-history.queries.ts` add `ROOT_CLIENT_TYPE_FIELD` and
      `HOURLY_ROOT_CLIENT_SOURCE`. In `usage-analytics.ts` let `discoverHourlySchema` report `rootClientColumn` and
      `chooseUsageSource` return the new descriptor when it is listed; in `usage-history.service.ts` treat `byClient` as
      available when either client column is listed. Add `tests/usage-root-client.queries.spec.ts` and
      `tests/usage-root-client.queries.golden.json` (H2, Q4 and Q8 by `root_client_type`, user scope and a budget), and
      cases in the `rollup figures` block of `tests/usage-history.service.rollup.spec.ts` (the per-concern table of the
      spec keeps `usage-request-counting.spec.ts` for cases run through both services): a nested call counts under the
      root's client; without the column the documents equal today's goldens; with only the root column
      `byClient` is present. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-root-client.queries.spec.ts apps/chat-api/src/usage-history/tests/usage-history.service.rollup.spec.ts apps/chat-api/src/usage-history/tests/usage-request-counting.spec.ts apps/chat-api/src/usage-history/tests/usage-combined.queries.spec.ts`
      passes, and the existing goldens are unchanged.
- [x] 5.2 In `apps/chat-api/README.md` update "`byClient` on the rollup" and the hourly columns table (`root_client_type`
      as an optional column). Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-analytics-columns.spec.ts`
      and `npm run validate:docs` pass.

## 6. Integration

- [ ] 6.1 Run `chat-api` lint, test and typecheck through `nx` (`npm exec nx run-many -t lint test typecheck -p chat-api`),
      then `npm run validate:specs` and `npm run verify:full` once. Verification: all pass; any that was not run is named
      in the final report.
- [ ] 6.2 On an environment that has `user_sessions_daily` granted, read one user's month of sessions on both sources (the
      log path by a token without the grant, or before granting it), compare the bodies field by field, and record the
      timings and the differences, each explained by design.md D5, in the local note only. Verification: the note has
      both timings and no unexplained difference; anything not run is named in the final report.

## Workflow follow-up

- Ask DIAL Analytics to count every priced call in `model_calls` and `trace_ids` of `user_sessions_daily` (design.md
  Open Questions), with the counts of task 1.4.
- Push, the pull request and any cherry-pick to a release branch each wait for the user's explicit go-ahead.
- Archive the change after review.
