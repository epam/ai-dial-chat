# Design

## Context

See proposal.md (Why, Problem) for the ADAS facts this design relies on. All of them were checked on 2026-12-04
against epam/ai-dial-analytics tags `0.23.2`, `0.23.3` (`bab6c06`) and `0.24.0-rc.1`, and its `development` branch.

The usage routes (`apps/chat-api/src/usage-history/`) send fixed structured queries. Their documents come only from
`queries/usage-history.queries.ts`. Before any query, each route reads the caller's schema of `dial_usage_log`:

- `discoverUsageSchema` (history, totals) and `discoverSessionSchema` (sessions) in `usage-analytics.ts` decide which
  documents may be sent;
- a hidden column is absent from that schema, and a document naming it gets `400`, which `reportQueryFailure` maps to
  `forbidden` with `OWN_ROWS_HINT` before ADAS has accepted the own-rows filter.

The golden files `tests/usage-history.queries.golden.json` and `tests/usage-sessions.queries.golden.json` pin the
user-scope and `model` documents and the sessions documents byte for byte. The root-mode documents and T1 are pinned
by `tests/usage-history.queries.spec.ts`.

## Goals / Non-Goals

**Goals:**

- Every version, grant and column statement the README makes about ADAS is true for 0.23.3 and 0.24.
- An operator can copy one `*` entry for the features they enable.
- The column table cannot drift from the builders without a failing test.

**Non-Goals:**

- No query document changes, so the golden files stay byte-identical.
- No change to `discoverUsageSchema`, `discoverSessionSchema`, or the history's and sessions route's budget checks.

## Decisions

### D1. Versions: 0.23.3 minimum, 0.24 for the root modes

- **Minimum: 0.23.3.**
  - It runs everything the routes send:
    - the `param` caller value in a structured filter (its `RowPolicyIntegrationTest` executes exactly that shape);
    - `count` with `distinct`, and every function the documents name;
    - enrichment fields of `usage_client_identity`;
    - `columns` policies, the `*` grantee and the budget columns.
  - 0.23.2 has no caller values, so every usage query gets `400`.
  - Texts: "ADAS 0.23.3 or later (epam/ai-dial-analytics#94, the 0.23 backport of #86)".
- **Root modes: 0.24 (`0.24.0-rc.1` or later).** That build carries ClickHouse `V19` and Postgres `V60`. The README
  says that 0.24.0 has no stable release yet as of 2026-12-04. It gives the version as "0.24", so the text stays true
  when 0.24.0 ships.
- **Where 0.25 or the old 0.24 minimum appears.**
  - Docs and configuration text:
    - the README;
    - `.env.template`;
    - `config-registry.constants.ts` (the `ANALYTICS_BUDGET_BREAKDOWN` description);
    - `config/env/integrations.env.ts` (comment);
    - `types/usage-history-budget-breakdown.ts` (JSDoc);
    - the `ROOT_DEPLOYMENT_FIELD` comment;
    - `dto/user-usage-history-response.dto.ts` (the `reason` description), then `npm run openapi`;
    - `docs/architecture.md` (the history row).
  - Logs: the `warn` in `usage-history.service.ts`.
  - The spec scenarios in this change's delta.
- **Alternative: keep 0.24 as the minimum.** It is not a stable release, and 0.23.3 is verified. Rejected.

### D2. `OWN_ROWS_HINT`

The hint names both causes, with the version corrected and the column cause widened to what the README already says:

```text
every usage query filters on `user_hash = caller.user_hash`, so ADAS rejects it when it is older than 0.23.3
(no query caller values, ai-dial-analytics#86, #94) or when a column policy hides `user_hash` or another column
the query reads from the caller; no query is sent without the filter
```

`usage-analytics.spec.ts` asserts the constant, not its words, so it needs no edit.

### D3. Budget-columns hint in the `budget_unsupported` logs

The history and sessions `warn` lines for missing budget columns get one appended clause, kept in a shared constant
(`BUDGET_COLUMNS_HINT` in `usage-analytics.ts`):

```text
ADAS 0.23.3 or later stores them, and `budget_policy` is sensitive: the `*` grant on dial_usage_log needs the
`sensitive` clearance
```

The reason and the existing words stay, so tests that match on "budget columns" still pass. This is log text only.
The alternative is no log change. An operator would then have nothing that points to the most likely cause on a
0.23.3 deployment. Rejected.

### D4. Totals check: the columns T1 reads

- **`queries/usage-history.queries.ts`:**
  - `TOTALS_FIELDS = [BUDGET_OUTCOME_FIELD, DEPLOYMENT_PRICE_FIELD] as const`;
  - `PAID_SCOPE` and `buildPaidSpendTotalsQuery` are unchanged.
- **`usage-analytics.ts`:** `missingTotalsColumns(schema): string[]`, built on `schemaFieldNames`.
  - A route-specific function, so `discoverUsageSchema` and its `SchemaDiscovery` (and the history's error fallback
    object) stay as they are. It returns the list itself, not a one-field object (review follow-up). The three
    discovery functions share one private `missingFrom(names, fields)` filter.
- **`usage-totals.service.ts`:**
  - Step 1 calls `missingTotalsColumns`. A non-empty list answers `budget_unsupported`, as today.
  - The `warn` names the missing columns:

    ```text
    Usage totals (<period>) unsupported: the caller's DIAL Analytics schema of dial_usage_log does not list
    <columns>; add them to the `columns` allowlist of its `*` grant (budget columns: ai-dial-analytics V18,
    ai-dial-core#2308)
    ```

  - The comment above Step 1 says why only these two: T1 names nothing else beyond the window and own-rows columns.
- **DTO.** In `dto/user-usage-totals-response.dto.ts`, `budget_unsupported` reads "the caller's DIAL Analytics schema of
  the usage log lacks `budget_outcome` or `deployment_price`."
- **Alternatives.**
  - Reuse `discoverUsageSchema` and add a `totalsColumns` flag. That widens a shape three call sites build. Rejected.
  - Check only `budget_outcome`. A hidden price would still reach ADAS and come back `forbidden` with the own-rows
    hint. Rejected.

### D5. README: grant and recipe

**Where the text goes.** It replaces prerequisites 4, 5, 9 and the column sentences of 10 in "ADAS prerequisites"
(`apps/chat-api/README.md`). It adds a `#### Columns each feature reads` heading at the end of the section, after the
`SECURITY_MODE=none` paragraph. A heading, not a bold paragraph, so prerequisites 4 and 5 can link to its anchor.

**Prerequisite 4, the grant.** Two entries for `*` on `dial_usage_log`. Policies are written `caller.user_hash()`, as
the ADAS docs spell them now. The spelling without parentheses is still accepted.

- Without budget features (the whole history, `byClient`, `tokens`, totals, sessions without a budget):

  ```json
  { "privileges": ["get", "read"], "rows": { "where": "user_hash = caller.user_hash()" } }
  ```

- With budget features (a budget history, or a budget's sessions page), add `sensitive` and a `columns` allowlist:

  ```json
  {
    "privileges": ["get", "read", "sensitive"],
    "rows": { "where": "user_hash = caller.user_hash()" },
    "columns": ["user_hash", "request_time", "…the columns of the table below…"]
  }
  ```

- **Prose for this entry:**
  - ADAS marks `budget_policy` sensitive (Postgres `V59`), and a caller without the clearance does not see it.
  - Without `sensitive`, every budget history and every budget sessions page answers `budget_unsupported`. The totals
    route does not need it.
  - With the own-rows `rows`, `sensitive` exposes only the caller's own sensitive values. But it clears every
    sensitive column: `jwt_claims`, `request_tags`, `budget_assignment`, and the request and response bodies of the
    payload enrichment.
  - The allowlist is what keeps that to `budget_policy`. A sensitive column needs the allowlist entry and the
    clearance.
  - Keep the existing warning: never grant `read` to `*` without `rows`.
- **`SYNC_SENSITIVE_COLUMNS`.** If the deployment sets it, it must include `budget_policy`. Otherwise ingest stores
  `NULL` and a budget's history counts nothing.

**Prerequisite 5.** It is kept as the `user_hash` rule and points to the table.

**Prerequisites 9 and 10.** They keep their feature sentences and point to the table for the columns.

**The table**, read from the builders. Every row is what that feature adds. A deployment lists the union of the rows
for the features it enables. "Every usage query" applies to all of them.

| Feature                                                    | Columns                                                                                                         |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Every usage query                                          | `user_hash`, `request_time`                                                                                     |
| Whole history (`daily`, `byModel`, `totals`)               | `parent_deployment`, `total_price`, `deployment`                                                                |
| `byClient`                                                 | `usage_client_identity.client_type`                                                                             |
| `tokens`                                                   | `prompt_tokens`, `cached_prompt_tokens`, `cache_creation_tokens`, `event_kind`, `deployment_price`              |
| Budget history, `model`                                    | `budget_cost_object`, `budget_policy`, `budget_outcome`, `deployment_price`, `deployment`                       |
| Budget history, `root`                                     | `budget_cost_object`, `budget_policy`, `budget_outcome`, `deployment_price`, `root_deployment`                  |
| Budget history, `root_nested`                              | `budget_cost_object`, `budget_policy`, `budget_outcome`, `deployment_price`, `root_deployment`, `deployment`    |
| Totals route                                               | `budget_outcome`, `deployment_price`                                                                            |
| Sessions route                                             | `usage_client_identity.client_session_id`, `usage_client_identity.client_session_source`, `usage_client_identity.client_type`, `trace_id`, `deployment_price` |
| Sessions `promptTokens`, `cachedPromptTokens`              | `prompt_tokens`, `cached_prompt_tokens`, `event_kind`                                                           |
| Sessions `mcpCalls`                                        | `event_kind`, `mcp_method`                                                                                      |
| Sessions with a budget                                     | `budget_cost_object`, `budget_policy`, `budget_outcome`                                                         |

How the rows map to documents:

- **Whole history.** Q1–Q3 in user scope. `deployment` is Q2/Q3's group; `parent_deployment` and `total_price` are
  the root-span scope.
- **`byClient`.** Q4.
- **`tokens`.** Q7 in either scope.
- **Budget rows.** Q1–Q6 in budget scope:
  - `model` groups by `deployment`;
  - `root` groups by `root_deployment`, and Q5 tests it for null;
  - `root_nested` adds Q6, which groups by both.
- **Totals.** T1.
- **Sessions.** S1–S3; the session tokens are S1 with tokens; `mcpCalls` is S4; the budget row is S1–S3 in budget
  scope.

The prose under the table:

- **What a missing column does.**
  - A required column of the history or the totals route that is missing makes that route unavailable. For the
    history this is `forbidden`, `budget_unsupported` for a budget column, or `unavailable` for `root_deployment` in a
    root mode. For the totals route it is `budget_unsupported`.
  - A missing session column answers `sessions_unsupported`, and a missing budget column on a budget's sessions page
    `budget_unsupported`.
  - A missing column of an optional field (`byClient`, `tokens`, the session token sums, `mcpCalls`) drops that
    field, with one `warn`.
- **Version and catalog.** ADAS refuses (`422`) an allowlist naming a column it does not store. So list
  `root_deployment` only on 0.24 or later, and `usage_client_identity.*` only once the recommended catalog's
  enrichment is imported.
- **Role merge.** A caller who also reads through a role with a row policy (an analyst group, say) sees only the
  columns on this list. ADAS shows a column when a role without a row policy allows it, or when every role the caller
  reads through allows it. Add that role's columns here too, or leave `*` without `columns`. Administrators whose
  global read has no row policy are not affected.
- **One copyable list.** The union for every feature, on 0.24 with the enrichment imported:

  ```json
  [
    "user_hash", "request_time", "parent_deployment", "total_price", "deployment", "deployment_price",
    "root_deployment", "budget_cost_object", "budget_policy", "budget_outcome", "prompt_tokens",
    "cached_prompt_tokens", "cache_creation_tokens", "event_kind", "trace_id", "mcp_method",
    "usage_client_identity.client_type", "usage_client_identity.client_session_id",
    "usage_client_identity.client_session_source"
  ]
  ```

**Reason table.** In the README reason table:

- `budget_unsupported` gains the totals wording and the clearance cause;
- `forbidden` reads "an ADAS older than 0.23.3";
- the root-column sentence reads 0.24.

The "Spend totals" paragraph's reason sentence reads "`budget_unsupported` when the caller's schema lacks
`budget_outcome` or `deployment_price`".

### D6. The drift test

New file: `apps/chat-api/src/usage-history/tests/usage-analytics-columns.spec.ts`.

1. **Parse the table.**
   - Read `apps/chat-api/README.md` (`join(__dirname, '../../../README.md')`, as the query spec reads its golden
     files).
   - Find the table after the line `#### Columns each feature reads`, and parse its rows until the first non-table
     line.
   - Key each row by its first cell. Its columns are the backticked names of the second cell.
   - Fail with a clear message if the marker or a row the test expects is missing.
2. **Build the documents.** One case per feature, each a list of rows and the documents built for it:
   - whole history: Q1–Q4 and Q7, user scope;
   - one case per breakdown mode: Q1–Q7 in budget scope, with Q5 and Q6 where the mode sends them;
   - totals: T1 for one window;
   - sessions: S1 with and without tokens, S2–S4, in user scope and budget scope.

   The fixed inputs (window, top names, session ids) are those of the existing query specs.
3. **Check forward.** Walk every `{"type": "field"}` of each document. Each name must appear in the union of the
   case's rows. A document that names a column its rows omit fails, with the document and the column in the message.
4. **Check backward.** For each table row, the union of fields of the cases that include it must contain every
   column the row lists. A stale column fails.

Aliases (`usage_*`) are never `field` expressions, so they are not columns and the walk ignores them.

Alternatives:

- **Walk the golden files instead of the builders.** They lack the root-mode documents and T1. Rejected.
- **A code constant that mirrors the table.** The README could then drift from the constant. Rejected (proposal).

### D7. Spec corrections

The delta corrects version text in four requirements and the sensitive-column sentence of "What a session is". In
budget scope S1–S3 filter on `budget_policy`, which `V59` made sensitive after that sentence was written. The
behaviour is unchanged, and the sentence now says what the queries read.

## Risks / Trade-offs

- [The README table is now load-bearing for a test, so a reformat by Prettier or by hand could break the parser] →
  The parser accepts any cell padding and alignment row, and fails with a message that names the marker line.
- [`sensitive` on `*` is a real widening, even with the allowlist: `budget_policy` was made sensitive on purpose] →
  It exposes only the caller's own rows, and the README states the trade-off. A deployment that does not want it
  keeps the base entry and loses only the budget history and budget sessions page, now that totals do not need it.
- [The `*` allowlist narrows other row-restricted roles] → The role-merge caveat in the README, with the rule quoted
  from ADAS.
- [0.24.0 may ship with a different migration number or column set] → The texts name the version and the ADAS issue,
  not the migration, except where the README already names `V19`/`V60` for operators applying them by hand.
- [The totals route now answers on deployments it used to refuse] → It reads only columns the caller can see, and
  the own-rows predicate still confines every row. No sensitive value is read.

## Migration Plan

There is no data or configuration migration. Deployments already on the documented grant gain the totals figure
without a change. Deployments that want budget histories add `sensitive` and an allowlist to their `*` entry, as the
README now says. Rollback is a revert of the commit.
