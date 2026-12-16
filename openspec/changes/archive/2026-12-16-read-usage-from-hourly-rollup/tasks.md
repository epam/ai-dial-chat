# Tasks

Slicing: risk first, then vertical. Group 1 checks on dev what the design assumes about `user_usage_hourly` before any
code depends on it. Groups 2–3 take the smallest route, the totals, to the rollup end to end: shared plumbing,
documents, service, tests and README. Groups 4–5 do the same for the history route. Group 6 records ADAS's answers,
which can change two constants or one requirement. Group 7 is for integration checks only.

Commands follow the `lean-verification` skill. Each task's red/green loop is
`npm run test:file -- <workspace-relative-path>`. Run `npm run verify:changed` once per finished group and
`npm run verify:full` once at the end. Run Nx tests with `NX_LOAD_DOT_ENV_FILES=false`. Before the first code task,
read `apps/chat-api/AGENTS.md` and `.claude/rules/nestjs-best-practices.md`.

Constraints for every task:

- Relative imports stay extensionless. Tests stay in `apps/chat-api/src/usage-history/tests/`.
- `tests/usage-history.queries.golden.json` and `tests/usage-sessions.queries.golden.json` stay byte-identical: every
  `dial_usage_log` document is unchanged. Rollup documents go in a new `tests/usage-hourly.queries.golden.json`.
- The own-rows predicate stays right after the window bounds in every filter, on both sources.
- The sessions route and S1–S5 are not touched.
- Nothing under `libs/chat-api-client` is edited by hand.
- This is a public repository. Cite upstream work only as `owner/repo#number`. No internal links, hostnames, names or
  measured prod figures go into tracked files.
- Branch `feat/read-usage-from-hourly-rollup`. Nothing is pushed and no PR is opened without the user's go-ahead.

## 1. Preconditions on dev (design.md Context, Risks)

Each check is recorded in the PR draft (local) with its date. If a check fails, stop and report before group 2.

- [x] 1.1 Confirm the entity names: `GET /v1/queries/entities` with a dev user token lists `user_usage_hourly` (and
      `sessions`), and `GET /v1/queries/entities/schema/user_usage_hourly` lists the columns of design.md Context.
      Verification: both answers saved locally, and the column list matches the "Rollup columns" requirement or the
      differences are reported.
- [ ] 1.2 Confirm caller confinement: the rollup T1 document of the spec's "Fixed rollup documents" scenario, sent
      with two different users' tokens, returns each user's own figure, and the caller's role holds the row policy
      `user_hash = caller.user_hash()` on `user_usage_hourly` (and on `sessions`, for the later change). Verification:
      two different non-empty answers, and the grant shown in the ADAS role.
- [x] 1.3 Confirm `FINAL` reads: `listEntities` reports `supports_final: true` for `user_usage_hourly`, or the rollup
      Q1 sum equals the log Q1 sum (summing `deployment_price`) for one user and one closed past day. Verification:
      the values recorded. Otherwise add `final` to the rollup documents only (design.md Risks) before group 3.
- [x] 1.4 Confirm how the rollup stores a missing root and an unknown client: NULL or `''` (a rollup Q2 grouped by
      `root_deployment` and a Q4 grouped by `client_type`). Verification: the observed values recorded. If `''`,
      note the descriptor change for task 4.2.
- [x] 1.5 Confirm the structured function and field: `to_string(date_trunc('day', field hour))` and the window
      comparisons on `hour` run without `400`. Verification: the rollup Q1 of a user returns day cells that match
      `DAY_PATTERN` in `apps/chat-api/src/usage-history/usage-history.mapper.ts`.

## 2. Shared plumbing: call limiter and rollup discovery (design.md D7, D8)

- [x] 2.1 Add `createAnalyticsCallLimiter(limit)` and `ANALYTICS_REQUEST_CONCURRENCY = 4` to
      `apps/chat-api/src/usage-history/usage-analytics.ts`: FIFO order, a slot released in `finally`, no new
      dependency. Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-analytics.spec.ts`
      with new cases. A fifth call waits until one of four resolves or rejects. Order is FIFO. A rejected call frees
      its slot. Two limiters do not share slots.
- [x] 2.2 Add `readHourlySchema` and `discoverHourlySchema(schema, required)` to `usage-analytics.ts`, with
      `USAGE_HOURLY_ENTITY`, the rollup column constants, `HOURLY_TOTALS_FIELDS` and `hourlyHistoryFields(budget)`
      (the required columns of each route and scope) in `queries/usage-history.queries.ts`. Verification: `usage-analytics.spec.ts` cases for each need.
      Every required column is listed, or the missing ones are reported in order. `client_type` and the three token
      columns are reported as optional. A `404` from the schema read surfaces as `NotFoundException`.

- [x] 2.3 Let a DIAL Analytics call name its expected statuses (design.md D11): `EXPECTED_STATUS_HEADER`
      (`X-Chat-Expected-Status`) in `apps/chat-api/src/dial/dial-analytics-client.service.ts`. The fetch wrapper reads
      and removes it, and logs a named non-2xx status at `debug`. `readHourlySchema` sends `404`. Update the transport
      paragraph of `apps/chat-api/README.md`. Verification:
      `npm run test:file -- apps/chat-api/src/dial/tests/dial-analytics-client.service.spec.ts` with cases for a named
      `404` at `debug`, an unnamed `503` at `warn` on the same call, no header reaching the fake ADAS, and the same
      exception as without the marker. `usage-analytics.spec.ts` checks that `readHourlySchema` sends the marker.

## 3. Totals route on the rollup (design.md D1, D2, D6, D7)

- [x] 3.1 Introduce `UsageSource` with `LOG_SOURCE` and `HOURLY_SOURCE` in `queries/usage-history.queries.ts`, and
      make `buildPaidSpendTotalsQuery(window, source)` read its entity, window field, conjuncts, spend and request
      expressions from it. Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.queries.spec.ts`
      (the log T1 unchanged) and the new `tests/usage-hourly.queries.spec.ts` (the rollup T1 equals the JSON of the
      spec's "The totals document of a window" scenario and `tests/usage-hourly.queries.golden.json`).
- [x] 3.2 In `apps/chat-api/src/usage-history/usage-totals.service.ts`, read the rollup schema first (through a
      per-request limiter) and pick the source by the D1 table. On the rollup, send both window queries on
      `HOURLY_SOURCE` without reading the `dial_usage_log` schema. On `404` or missing columns, run today's flow
      unchanged. Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-totals.service.spec.ts`
      with cases for the rollup (3 calls, 2 steps, no `budget_policy` needed), `404` → log (4 calls, 3 steps, documents
      equal to the log golden), a missing `calls` → log with one `warn` naming it, `403` → `forbidden`, `503` and a
      timeout → `unavailable` with no log query, and the previous window's hour boundary. Each case also checks the
      one `debug` source line.
- [x] 3.3 Update the fake ADAS of
      `apps/chat-api/src/usage-history/tests/user-usage-totals.controller.integration.spec.ts` and
      `user-usage-totals.timing.integration.spec.ts` to answer the rollup schema read (`404` by default, so the
      existing cases still describe the log path), and add one rollup case to each. Verification: both files pass
      with `npm run test:file`, and the response body of the rollup case matches the totals DTO unchanged.
- [x] 3.4 Document the rollup in `apps/chat-api/README.md` (design.md D9). Add an ADAS prerequisite for the catalog
      import, the `get`/`read` grant on `user_usage_hourly` with own-rows `rows`, `sensitive` and the allowlist for
      budget histories, `SYNC_SENSITIVE_COLUMNS`, and the same grants on both tables. Add a "Columns each feature reads
      (`user_usage_hourly`)" table with the "Every usage query" and "Totals route" rows. Extend
      `tests/usage-analytics-columns.spec.ts` to check that table against the rollup documents. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-analytics-columns.spec.ts` and
      `npm run validate:docs`.
- [x] 3.5 Run `npm run verify:changed` for the slice. Verification: it passes.

## 4. History documents on the rollup (design.md D2, D3, D4)

- [x] 4.1 Add `groupingOf(budget, source)` and make `groupField`, `isRootBreakdown`, `isRootNestedBreakdown` and
      the Q3/Q5/Q6 guards in `queries/usage-history.queries.ts` take the source (default `LOG_SOURCE`) beside the
      budget. Verification: `usage-history.queries.spec.ts` passes with `usage-history.queries.golden.json`
      and `usage-sessions.queries.golden.json` byte-identical (`git diff --exit-code` on both).
- [x] 4.2 Give Q1–Q8 a `source` parameter, and fill in `HOURLY_SOURCE`: `hour`, `sum(spend)`, `sum(requests)` in user
      scope and `sum(calls)` in budget scope (`HOURLY_USER_REQUESTS_FIELD`, `HOURLY_PAID_CALLS_FIELD`), `client_type`,
      no priced-row conjunct, no root-span predicate, no latest-request column, and plain token sums. Apply the
      result of task 1.4 to Q5 and Q8. Verification: `usage-history.queries.spec.ts` with the log goldens unchanged
      and, in `usage-hourly.queries.spec.ts`, new entries in `usage-hourly.queries.golden.json` for Q1–Q8: user scope (root grouping, Q5 included),
      budget `model`, `root` and `root_nested`. A test asserts that no rollup document names `request_time`,
      `parent_deployment`, `total_price`, `deployment_price`, `event_kind` or a `usage_client_identity.*` field.

- [x] 4.3 Count only rows with `spend` in budget scope, the totals and the token totals on the rollup (design.md D3,
      decided after task 7.3): replace the `pricedRows` flag with a `paidSpendField IS NOT NULL` conjunct on both
      sources. The whole history's other documents carry none. Update the README note and the `requests` description of
      the history DTO. Verification: `usage-hourly.queries.spec.ts` with the
      updated `usage-hourly.queries.golden.json`, `usage-totals.service.spec.ts`, and both log goldens byte-identical.

## 5. History service and mapper on the rollup (design.md D1, D4, D5, D7)

- [x] 5.1 In `apps/chat-api/src/usage-history/usage-history.mapper.ts`, make `rankDeployments`,
      `selectTopDeployments`, `needsUnattributedQuery` and `buildAvailableHistory` take the request's grouping and
      source. Read `latestRequestAt` only from log daily totals. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.mapper.spec.ts` with new cases: user
      scope on the rollup lists `unattributed` for null roots and folds reserved names, rollup daily totals without a
      latest column give no `latestRequestAt`, and every existing case passes unchanged.
- [x] 5.2 In `apps/chat-api/src/usage-history/usage-history.service.ts`, read the rollup schema first through a
      per-request limiter. Resolve source and grouping by D1/D4. On the rollup, run Steps 2–3 on `HOURLY_SOURCE`, with
      `byClient` and `tokens` gated on the rollup's optional columns. On `404` or missing required columns, run
      today's flow unchanged. Route every ADAS call through the limiter. Add the rollup schemas and helpers to
      `tests/usage-history-service.fixtures.ts` (each export with a declared return type). Verification: new
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.service.rollup.spec.ts` with blocks
      `read source` (rollup, `404` → log byte-identical, mixed schema with `spend` hidden → log plus one `warn`,
      budget without `budget_policy` → log while user scope stays on the rollup, `401`/`403` → `forbidden`,
      `503`/timeout → `unavailable` with no log call, the `debug` source line), `rollup figures` (spend from
      `usage_spend`, requests from `sum(requests)` and `sum(calls)`, no `latestRequestAt`, `tokens` from the plain
      sums, `byClient` from `client_type`) and `call concurrency` (a gated fake ADAS never sees more than 4 calls of
      one request in flight, and a waiting call is not aborted by `ANALYTICS_TIMEOUT_MS`). The three existing
      `usage-history.service.*.spec.ts` files pass unchanged, with the fake answering `404` to the rollup schema read.
- [x] 5.3 Update `tests/user-usage-history.controller.integration.spec.ts` and
      `tests/user-usage-history.timing.integration.spec.ts` the same way as task 3.3 (`404` by default, plus one
      rollup case each). Verification: both pass with `npm run test:file`, and the rollup body validates against
      `UserUsageHistoryResponseDto` with no `latestRequestAt`.
- [x] 5.4 Change the descriptions in `apps/chat-api/src/usage-history/dto/user-usage-history-response.dto.ts` that
      the rollup makes inaccurate: `latestRequestAt` (absent on the rollup) and the `available` line that lists it,
      spend (the chain's own prices on the rollup) and `byModel`/`unattributed` (the whole history on the rollup). Then run `npm run openapi` and `npm run openapi:check`, and
      build and lint `chat-api-client` through Nx. Verification: the regenerated `libs/chat-api-client/openapi.json`
      differs only in those descriptions, and the generated operation and types are unchanged.
- [x] 5.5 Add the history rows to the README's rollup column table (whole history, `byClient`, `tokens`, budget
      `model`/`root`/`root_nested`), and note under "Columns each feature reads" that `latestRequestAt` is absent on
      the rollup and that user-scope spend sums `deployment_price` there. Verification:
      `usage-analytics-columns.spec.ts` passes against the rollup Q1–Q8, and `npm run validate:docs` passes.
- [x] 5.6 Run `npm run verify:changed` for the slice. Verification: it passes.

## 6. ADAS answers (before merge; design.md D3, Open Questions)

- [ ] 6.1 Record ADAS's answer on priced counts (question 3 of the follow-up). If ADAS adds priced count columns, point
      `HOURLY_USER_REQUESTS_FIELD` and `HOURLY_PAID_CALLS_FIELD` at them, regenerate the rollup golden, add them to the
      README table and amend "Priced rows on the rollup" in `specs/user-usage-history/spec.md` of this change. If ADAS declines,
      nothing changes: "Priced rows on the rollup" already states which unpriced calls count. Verification:
      `openspec validate read-usage-from-hourly-rollup --strict` passes, and the affected tests pass.
- [ ] 6.2 Record ADAS's answer on the rollup token columns (unpriced calls that share a row with a priced one). If
      they still differ from Q7 after task 4.3, add that to the "Prompt token totals" rollup sentence of this change's
      delta spec and to the README note. Verification: `openspec validate read-usage-from-hourly-rollup --strict` passes.
- [ ] 6.3 Put the ADAS or catalog version that ships `user_usage_hourly` and epam/ai-dial-analytics#131 into the
      README prerequisite. Verification: `npm run validate:docs` passes.

## 7. Integration checks

- [x] 7.1 Run `npm run verify:full` once. Verification: it passes. Any failure is fixed in the group that owns it.
      (2026-12-15: typecheck, lint and every `chat-api` test pass. Two lib tests fail the same way on
      `origin/development` at `9d4b9aed7`: `AddAttachmentButton.prompts.spec.tsx` in `conversation-input` and
      `UserMenuActions.spec.tsx` in `navigation-panel`.)
- [x] 7.2 Run `npm run validate:specs`, `npm run spec:impact` and
      `openspec validate read-usage-from-hourly-rollup --strict`. Verification: the first and third pass. Every spec
      `spec:impact` lists is either covered by this change's delta or explained in the PR draft.
- [x] 7.3 On dev with the catalog imported, compare one user's current month: whole history, each budget history and
      totals, from the rollup and from the log (a caller without the rollup grant, or the log documents sent
      directly). Verification: a local table of spend, requests and `tokens` per figure. The user-scope spend change
      and any count difference are explained by questions 2 and 3, and the summary (no prod figures) goes into the PR
      draft. If dev has no catalog, say so in the PR draft.
- [x] 7.4 On dev, time a month history, the full set of a portal page's requests and the totals on both paths with
      the cap at 4. Tune `ANALYTICS_REQUEST_CONCURRENCY` if the timings call for it. Verification: the timings are
      recorded locally, and the chosen value and its reason are written into design.md D7.
- [x] 7.5 Check that `docs/architecture.md` still describes the BFF's ADAS reads accurately. Update it in the same
      commit if a sentence names `dial_usage_log` as the only source. Verification: `npm run validate:docs` passes.

## Workflow follow-up

- With the user's go-ahead only: push the branch and open the PR against `development`. Its description states the
  behaviour changes (user-scope spend on `deployment_price`, no `latestRequestAt` on the rollup, hour-granular
  previous window, `unattributed` in user scope, about 5 minutes of lag) and marks the priced-count question as
  waiting for ADAS until task 6.1 is done.
- After merge, with the user's go-ahead: cherry-pick into `release-1.4` for a `1.4.x` the portal can pin.
- Separate portal step after prod reads the rollup: pin that BFF and lower the adapter timeouts (80 s and 60 s) to
  about 30 s.
- Second change, after ADAS answers on `sessions`: move S1–S3 and S5 to `sessions`, S4 in batches of 20 ids (at most
  two at a time), and the sessions route behind the call limiter.
- Archive this change once merged (`opsx:archive`).
