# Design

## Context

See proposal.md (Why, Problem, Decisions). The facts below were checked on 2026-12-16 in this repository at `bf1fdd700`, in
DIAL Core at `f018c8eeb` and in DIAL Analytics (ADAS) at `4075d49`, except where the text says otherwise.

**DIAL Core**

- A budget instance is an assignment (`<costObject>/<id>`) or a self-applying policy (its own path). `BudgetInstance.id` is
  what `GET /v1/user/budgets` returns as `budget`.
- `GfLogStore` writes `spending_limits.policy` from the payer's policy path and `spending_limits.assignment` from
  `BudgetInstance.assignmentPath()`, which is null for a self-applying policy.
- A budget that applies by itself must live in the folder of its cost object, and `BudgetEnforcer` takes the cost object
  from the text before the first `/` of the id. An instance id therefore fixes the cost object.
- Core's policy API refuses an assignment at the path of a self-applying policy of the same cost object, and the reverse
  (`409`). A policy named in the config file does not go through that check.
- An assignment can use a self-applying budget policy: Core refuses that only for caps. Both are then instances of their
  own, and only `assignment` tells their rows apart.

**ADAS**

- `dial_usage_log.budget_assignment` is `Nullable(String)`, marked sensitive. A blank or absent value is stored as NULL.
- Where `SYNC_SENSITIVE_COLUMNS` is set, ingest writes NULL into every sensitive column the list does not name.
- The query filter takes `and` and `or` at any depth, and `eq` with a null literal is `IS NULL`. `or` has been in the
  filter grammar since before 0.23.3, the oldest ADAS these routes support.
- An allowlist that names a column the table does not have is refused (`apps/chat-api/README.md`, "Version and catalog").

**The rollup.** `user_usage_hourly` comes from ADAS's recommended catalog, whose definition is not in ADAS's public
repository. As our README describes it, it has no assignment column (epam/ai-dial-analytics#133 asks for one). How that
column will hold a missing assignment is not decided there: "null or empty".

**This repository.** `budgetPredicates` is used by `countedScope` (history) and `pricedModelScope` (the token totals and
the sessions documents S1, S2, S3 and S5), and both already receive the source. S4, the MCP count, has no budget condition.

## Goals / Non-Goals

**Goals:**

- One condition, written once, that reaches every document of both routes.
- Byte-identical documents, the same required columns and the same log lines for requests without `budget`.
- A small diff that applies to the previous release branch without conflicts.

**Non-Goals:**

- Merging or restructuring the documents.
- Detecting from the data that `budget_assignment` was never written (Risks, first item).

## Decisions

### D1. The request names a budget in one of two ways

`UsageBudgetRequest` becomes a union: `{ costObject, policy }` or `{ budget }`. `UsageBudget` adds `breakdown` to either. The
two controllers build the value, the query builders branch on it in one place (D2), and the mappers echo it (D5). Every
builder signature stays as it is.

Alternative: one interface with three optional fields. Rejected: it allows combinations that validation forbids, and each
reader would have to check for them again.

### D2. The instance condition

`budgetPredicates(budget, source)` returns the three predicates of today for a cost object with a policy, and for an
instance:

```
( budget_assignment = :budget OR ( <empty assignment> AND budget_policy = :budget ) )
AND budget_outcome = 'paid'
```

- **The empty test is needed.** Without it, a `budget` equal to a policy's path would also match the rows of every
  assignment of that policy.
- **No cost object.** The instance id fixes it (Context), so the documents do not name `budget_cost_object` and do not
  require it.
- **Empty.** `UsageSource` gets the condition for an empty assignment: `IS NULL` on the log; `IS NULL OR = ''` on the
  rollup, because the rollup stores the log's null root as `''` and epam/ai-dial-analytics#133 leaves both open. One
  rollup form that accepts both needs no later change.
- **Own rows.** `OWN_ROWS_PREDICATE` stays a top-level conjunct, right after the window bounds. The `or` is one conjunct
  among the others, so it cannot widen the rows beyond the caller's own.

The filter types gain a logical node: a conjunct is a comparison, or an `and`/`or` of conjuncts. The filter itself stays an
`and`. Building the node only for an instance keeps every other document byte-identical.

Alternatives:

- `(assignment = b OR assignment IS NULL) AND (assignment = b OR policy = b)`, the same condition without a nested `and`.
  Rejected: equal in result and harder to read.
- Two queries, one per branch, added up by the BFF. Rejected: twice the ADAS calls, and distinct sessions and top-10 lists
  cannot be added up.
- The same empty test on both sources. Rejected: the log never holds `''`, so the second comparison would be dead there.

### D3. Columns and source

The required columns of an instance are `budget_assignment`, `budget_policy` and `budget_outcome`, beside the window, price
and group columns a budget history needs today.

- **History.** `hourlyHistoryFields` returns them for an instance. `chooseUsageSource` then does the rest: without
  `budget_assignment` in the rollup's schema, the request reads the log. The line that says so names the column and says to
  grant it only once the table has it and its past hours are rebuilt (Risks, third item). It is a `debug` line when no
  other column is missing, because no grant can fix that before epam/ai-dial-analytics#133. Any other missing column
  keeps the `warn`.
- **Log.** `discoverUsageSchema` and `discoverSessionSchema` take the requested budget and report which of its columns are
  missing, whichever way the budget is named. One list replaces the former `budgetColumns` flag.
- **Order of the checks.** Unchanged: a failed schema read, then (sessions) the session columns, then the budget columns,
  then (history in a root mode) the root column.

Alternative: a setting that says whether to use the rollup for `budget`. Rejected: the caller's schema already says it, and
granting the column is the switch.

### D4. `budget_unsupported` for a missing `budget_assignment`

The existing reason, because the meaning for a client is the same: this narrowing is not available, try the other one. A
new value would be a new enum member in two generated types.

The `warn` for an instance names the missing columns, then says what to grant: `budget_assignment` is sensitive, so the
`*` grant on `dial_usage_log` needs the `sensitive` clearance and the column in its `columns` allowlist, and
`SYNC_SENSITIVE_COLUMNS` must be checked first (README). One helper in `usage-analytics.ts` builds the text for both routes.
It never holds the requested id. The text for a cost object with a policy does not change.

### D5. The echo

Decided in proposal.md. `buildAvailableHistory` and `buildAvailableSessions` return the budget value they were given: the
fields the request named, with `breakdown` in the history. The response descriptions say "narrowed to a budget", not "with
`budget`", which is now also a parameter. `@ApiProperty` becomes `@ApiPropertyOptional` on `costObject` and `policy` in both budget DTOs,
so the schemas lose their `required` list. The generated client has no runtime check on it: the models are interfaces.
The existing schema test that pins both fields as required changes with it.

### D6. Validation

`budget` is checked when present: a string, not empty, at most `BUDGET_KEY_MAX_LENGTH`, and not combined with `costObject`
or with `policy` (`IsNotCombinedWith`, which the sessions DTO already uses for `date`). A repeated parameter arrives as an
array and fails the string check. The id's format is not checked: like `policy`, it goes into the document only as a string
literal, and an unknown id gives zeros.

### D7. Tests

- **Golden documents.** `usage-budget-instance.queries.golden.json` with `usage-budget-instance.queries.spec.ts`, in the
  form of the existing ones: the log and the rollup in each breakdown mode, and the sessions documents. A new file keeps
  the three existing golden files untouched, which is also the proof that other requests did not change.
- **Figures.** `usage-request-counting.spec.ts` already runs one list of calls through the service on both sources. The
  fixture's calls get an optional assignment, and its rows the column. The instance cases go there.
- **Evaluator.** `usage-query-evaluator.ts` learns nested `and`/`or` and `count(DISTINCT …)`. With the latter the sessions
  daily document (S3) runs over rows in memory, which shows which sessions an instance counts.
- **The rollup's two empties.** A document-level case over rows with NULL and with `''`, because the fixture's rollup
  writes only `''`.
- **README tables.** One new row in each column table, "Budget named by `budget`", that adds only `budget_assignment`. The
  columns spec checks it in both directions.

## Risks / Trade-offs

- **[The column can exist and be empty]** `budget_assignment` is written only where `SYNC_SENSITIVE_COLUMNS` is unset (`*`)
  or names it. Elsewhere every row holds NULL, so the history of an assignment is empty or almost empty, and the history of
  a self-applying policy also counts the calls of any assignment of that policy. Both come with `available: true` and no
  error, and the BFF cannot detect either. → The README tells operators to check the setting
  before they grant the column. Without the grant the answer is `budget_unsupported`, and a client falls back. Rows
  ingested before the column was added to the list stay NULL until they are ingested again.
- **[A month from the log is slow]** Where the rollup is on but lacks the column, a history by `budget` scans the log again,
  which is what the rollup is there to avoid, and can reach `ANALYTICS_TIMEOUT_MS` for a month. → A client should switch to `budget` on
  such an environment only after epam/ai-dial-analytics#133. The README says so.
- **[Old hours of the rollup]** When the rollup gains the column, hours written before that have no assignment. A history by
  `budget` then reads the rollup and, with no error, misses them for an assignment or counts an assignment's calls for a
  self-applying policy. → Grant the column on `user_usage_hourly` only after those
  hours are rebuilt. This needs a `columns` allowlist on that grant: with the `sensitive` clearance and no allowlist, the
  column is visible, and used, as soon as it exists.
- **[A client reads `budget.costObject` from an instance response]** It is absent there. → Only a client that sends `budget`
  gets such a response. The DTO descriptions say which fields to expect.
- **[Same path in the config file]** A self-applying policy and an assignment at one path would both match. → Core's API
  refuses it, and Core itself keys both counters by that id, so their spend is already one figure.
- **[The `or` is slower than an equality]** → `user_hash` and the window still bound the rows read, as today. Not
  measured: task 4.3, the comparison on dev, was open when this change was archived.

## Migration Plan

1. Deploy chat-api. Nothing changes for existing requests.
2. On ADAS, check `SYNC_SENSITIVE_COLUMNS`: unset, `*`, or a list with `budget_assignment`. If it was added just now, a
   `budget` history is complete only for rows ingested since, or after a re-ingest.
3. Add `budget_assignment` to the `columns` allowlist of the `*` grant on `dial_usage_log`. `budget` now works from the log.
4. After epam/ai-dial-analytics#133, rebuild the rollup's past hours, then add the column to the grant on
   `user_usage_hourly`.
5. Clients move to `budget`: after step 3 where the rollup is not used, after step 4 where it is.

Rollback: revert the commit. A client that sends `budget` then gets `400` and must use `costObject` with `policy`. Removing
the column from the grants turns the feature off without a deploy (`budget_unsupported`).
