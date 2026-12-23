# Tasks

Slicing: vertical. Group 1 makes the documents take the model-call rule (D1, D2), proven by goldens before any
behaviour changes. Group 2 wires the rule into a first page end to end, with its warn line, README and Swagger.
Group 3 carries the rule across later pages through the cursor. Each group lands its own tests and docs. Group 4 is
the integration check only.

Working rules:

- Read `apps/chat-api/AGENTS.md` first (§4 services, §10 logging, §11 testing, §12 verification). Keep relative imports
  extensionless, put string enums in `apps/chat-api/src/usage-history/types/`, and use `/* */` for multi-line comments.
- These stay byte for byte: `usage-sessions.queries.golden.json`, `usage-sessions-paging.queries.golden.json`,
  `usage-sessions-daily.queries.golden.json`, the sessions section of `usage-budget-instance.queries.golden.json`, every
  history and totals golden, and the cursor of a full first page.
- Run focused tests with `NX_LOAD_DOT_ENV_FILES=false npm run test:file -- <path>`. Run `npm run verify:changed` once
  after each group.
- This is a public repository. Cite upstream work only as `owner/repo#number`. No internal links, hostnames, names or
  production figures go into tracked files.
- Branch `fix/sessions-without-model-call-columns`, from `origin/development` at `dde4c72ad` (later than `21fba0370`).
  Nothing is pushed and no PR is opened without the user's go-ahead.

## 1. The model-call rule in the documents (design.md D1, D2, D5)

- [x] 1.1 Add the string enum `UsageSessionsModelCall` (`full`, `priced_or_outcome`, `priced`) in
      `apps/chat-api/src/usage-history/types/usage-sessions-model-call.ts`. In
      `apps/chat-api/src/usage-history/queries/usage-history.queries.ts`, add `sessionModelCall(missing)`, which maps
      missing model-call columns to a member (none → `Full`; `budget_outcome` missing → `Priced`; otherwise
      `PricedOrOutcome`). Make `sessionScope(budget, modelCall)` return the D1 condition, with `Priced` as the bare
      `deployment_price` `ne null` comparison. Give `buildSessionPageQuery` a `LogSessionPageOptions` with a required
      `modelCall`, and `buildSessionTotalsQuery`, `buildSessionDailyQuery` and `buildSessionDayBoundsQuery` a required
      `modelCall` parameter (design D2); tests pass `Full` explicitly. Leave the MCP and `buildDailySession*` builders unchanged. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.queries.spec.ts` and
      `.../usage-sessions-paging.queries.spec.ts` pass with their goldens untouched (`git diff --stat` shows no
      `*.golden.json` change yet).
- [x] 1.2 Add `apps/chat-api/src/usage-history/tests/usage-sessions-model-call.queries.spec.ts` and its golden
      `usage-sessions-model-call.queries.golden.json`, with a `_comment` citing this change's design D1 and D6. For a full
      column set and for one without each of `event_kind`, `success`, `deployment` and `budget_outcome`, go missing
      columns (`SESSION_MODEL_CALL_FIELDS` the set lacks) → `sessionModelCall` → user-scope S1 (no tokens), S2, S3 and
      S5 for the month of the existing golden instant. Task 2.1 adds the same path through `discoverSessionSchema`. For each reduced rule, also build a later page's S1 (`latest_desc`, with `after`).
      Assert that the full schema equals `GOLDEN.user` of `usage-sessions.queries.golden.json`, that a budget's
      documents ignore the rule, and that no reduced document names a hidden column. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions-model-call.queries.spec.ts` passes.
- [x] 1.3 In `apps/chat-api/src/usage-history/tests/usage-sessions-sources.spec.ts` (or `usage-request-counting.spec.ts`,
      whichever already runs the sessions documents through `usage-query-evaluator.ts`), evaluate both reduced rules over
      a session with a priced call, a refused call (`budget_outcome` `exhausted`, no price) and a failed call
      (`success = false`, no price, no outcome). Verification: the file passes; `PricedOrOutcome` counts 2 requests and
      `Priced` counts 1.
- [x] 1.4 Add the D5 guard to `apps/chat-api/src/usage-history/tests/usage-sessions-daily.queries.spec.ts`:
      `sessionsDailyFields()` and the user-scope rollup documents name none of `event_kind`, `success`, `deployment` and
      `budget_outcome`. Verification: the file passes and its golden is unchanged.
- [x] 1.5 In `apps/chat-api/src/usage-history/tests/usage-analytics-columns.spec.ts`, add a feature case for the
      reduced sessions documents on the existing rows (`Every usage query`, `Sessions route`, `Sessions without a
      budget`). Verification: the file passes against the current README.

## 2. A first page with a reduced rule (design.md D1, D4, D7)

- [x] 2.1 In `apps/chat-api/src/usage-history/usage-analytics.ts`, change `discoverSessionSchema` so that
      `missingSessionColumns` is `SESSION_FIELDS` only. Add `missingModelCallColumns` to `SessionSchemaDiscovery`
      (`SESSION_MODEL_CALL_FIELDS` the schema lacks, always empty with a budget) and update its JSDoc. Land it together
      with 2.2, so that no commit sends the full rule to a schema that hides one of its columns. In
      `usage-sessions-model-call.queries.spec.ts`, derive the missing columns through `discoverSessionSchema` too.
      Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-analytics.spec.ts` and
      `.../usage-sessions-model-call.queries.spec.ts` pass, with new cases for each hidden column with and without a
      budget.
- [x] 2.2 In `apps/chat-api/src/usage-history/usage-sessions.service.ts`, `getLogSessions` derives the rule with
      `sessionModelCall(discovery.missingModelCallColumns)` and passes it to S1, S2, S3 and S5. Extend
      `warnOptionalFieldsOmitted` (and make `missingModelCallColumns` optional in `OptionalColumns`) so that it logs the
      single D4 line. With no reduced rule, the line must stay exactly today's. Verification: the existing warn
      assertions in `apps/chat-api/src/usage-history/tests/usage-sessions.service.spec.ts` and
      `usage-sessions.service.rollup.spec.ts` pass unchanged.
- [x] 2.3 Update `apps/chat-api/src/usage-history/tests/usage-sessions.service.spec.ts`. Narrow the
      `it.each(USER_SCOPE_COLUMNS)` `sessions_unsupported` case to the session columns. Add cases:
      - without `success`, the sessions are listed and one `warn` names `success` and says failed calls without a
        price are not counted;
      - each of the four columns sends its rule's documents;
      - without `budget_outcome`, the bare price conjunct;
      - without `event_kind` and `mcp_method`, one combined line that names `event_kind` once;
      - `trace_id` and `success` both hidden still answer `sessions_unsupported` and name `trace_id` only;
      - a budget request without `success` keeps its documents and logs no rule warn.

      Rewrite the MCP case "names event_kind in one warn line without it, for a budget" so that it covers user scope
      too. Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions.service.spec.ts`
      passes.
- [x] 2.4 In `apps/chat-api/src/usage-history/tests/user-usage-sessions.controller.integration.spec.ts`, add one
      supertest case: a log schema without `success` answers `200` with `available: true` and the listed sessions.
      Update any case there that expected `sessions_unsupported` for a model-call column. Verification: the file
      passes.
- [x] 2.5 Swagger: add one sentence on the reduced rule to `COUNTED_ROWS` in
      `apps/chat-api/src/usage-history/dto/user-usage-sessions-response.dto.ts`. Then run `npm run openapi` and
      `npm run openapi:check`, and `npm exec nx run-many -- -t lint,typecheck,build -p chat-api-client`. Verification:
      the regenerated `libs/chat-api-client` differs only in that description, and every command passes.
- [x] 2.6 README: in `apps/chat-api/README.md` "Columns each feature reads", keep the "Sessions without a budget" row.
      Rewrite its note: the columns are optional, and without one of them failed calls without a price are not counted,
      nor refused calls without `budget_outcome`, with one `warn`. Fix the "A missing column" bullet. In the sessions
      section and prerequisite 10, state that `sessions_unsupported` needs only the session columns. Verification:
      `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-analytics-columns.spec.ts` and
      `npm run validate:docs` pass.
- [x] 2.7 Run `npm run verify:changed`. Verification: it passes.

## 3. Later pages keep the rule (design.md D3)

- [x] 3.1 In `apps/chat-api/src/usage-history/usage-sessions-cursor.ts`, add `modelCall` to `UsageSessionsCursor`.
      Encode `mc` only for a reduced rule. Decode the eight keys (as `Full`) or the eight plus `mc`, and refuse `mc`
      that is `full`, unknown, or on a rollup source. Keep `CURSOR_VERSION` `1`. Update the module comment.
      Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-sessions-cursor.spec.ts` passes,
      with new cases for the round trip, the three refusals and the unchanged bytes of a full cursor.
- [x] 3.2 In `apps/chat-api/src/usage-history/usage-sessions.service.ts`, make `nextCursorOf` write the log path's
      rule, and make `getLaterSessionsPage` pass `cursor.modelCall` to `buildSessionPageQuery`. Verification: new
      cases in `apps/chat-api/src/usage-history/tests/usage-sessions.service.spec.ts` (or the existing paging service
      spec). A reduced first page's `nextCursor` leads to a later page that sends the reduced S1, no schema read and no
      rule warn. A full first page's walk is unchanged. Also add a supertest walk in
      `user-usage-sessions.controller.integration.spec.ts`: a reduced first page, then its next page. The files pass.
- [x] 3.3 Run `npm run verify:changed`. Verification: it passes.

## 4. Integration check

- [x] 4.1 Run `npm exec nx run-many -- -t lint,test,typecheck -p chat-api`. Verification: all targets pass; record
      any target that could not run.
- [x] 4.2 Run `npm run openapi:check`, `npm run validate:docs`, `npm run validate:specs`,
      `node scripts/spec-impact.mjs`, and once `npm run verify:full`. Verification: all pass; `spec-impact` lists only
      `user-usage-history`, which this change's delta covers.
- [x] 4.3 Run the `code-review-and-quality` review on the branch, including its existing-spec conformance gate, and fix
      what it blocks. Verification: the review reports no blocking finding.

## Workflow follow-up

- Not run, to report as such: a live ADAS whose `*` grant has a limited `columns` allowlist.
- Show the user the diff. Push and open a PR only after their explicit go-ahead.
- Archive the change with `/opsx:archive` after the PR is merged.
