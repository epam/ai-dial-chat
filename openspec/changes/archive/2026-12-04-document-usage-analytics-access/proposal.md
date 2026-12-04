# Proposal

## Why

The "ADAS prerequisites" of the usage routes (`apps/chat-api/README.md`, "Usage history (DIAL Analytics)") are wrong
in three places, and an operator who follows them gets `budget_unsupported` on every budget feature:

- They ask for ADAS 0.24, which has no stable release yet, while 0.23.3 already runs every usage query.
- They ask for ADAS 0.25 for the root breakdowns, while `0.24.0-rc.1` already has `root_deployment`.
- Their `*` grant has no `sensitive` clearance, and ADAS marks `budget_policy` sensitive.

A deployment that narrows `*` with a `columns` allowlist also has nothing to copy from: the columns each route reads
are scattered over prerequisites 5, 9 and 10, and none of them names the columns of the history itself or of the
totals route.

## Problem

Checked against epam/ai-dial-analytics on 2026-12-04 (tags `0.23.2`, `0.23.3` = `bab6c06`, `0.24.0-rc.1`, and
`development`):

- **Version.**
  - `0.23.3` (epam/ai-dial-analytics#94) brings the caller values, the own-rows policies, role-keyed access with
    `columns` policies, the `*` grantee and the budget columns (ClickHouse `V18`, Postgres `V59`). `0.23.2` has none
    of them.
  - The 0.23.3 integration tests run a structured query whose filter is `{"type": "param", "name":
    "caller.user_hash"}` (`RowPolicyIntegrationTest`), which is the shape of `OWN_ROWS_PREDICATE`.
  - Its function catalog has every function the documents use (`to_string`, `date_trunc`, `sum`, `count` with
    `distinct`, `max`, `min`, `if`, `equals`, `not_empty`).
  - Our texts still say 0.24: the README, `OWN_ROWS_HINT` (`apps/chat-api/src/usage-history/usage-analytics.ts:47`)
    and the spec scenarios that quote it.
- **Root modes.** `root_deployment` is ClickHouse `V19` and Postgres `V60`, both in `0.24.0-rc.1`
  (epam/ai-dial-analytics#107; `docs/release-0.24-upgrade.md` moves from 0.23.3 to 0.24). Our texts say 0.25 in:
  - the README;
  - `apps/chat-api/.env.template`;
  - the `ANALYTICS_BUDGET_BREAKDOWN` descriptions (`config-registry.constants.ts`, `integrations.env.ts`,
    `usage-history-budget-breakdown.ts`);
  - the history DTO's `reason` description, and so `libs/chat-api-client/openapi.json`;
  - the `warn` line of `usage-history.service.ts:151`, and the spec scenarios that quote it.
- **Sensitive columns.**
  - Postgres `V59` marks `budget_policy` and `budget_assignment` sensitive. The others on `dial_usage_log` are
    `jwt_claims`, `request_body`, `response_body` (V3) and `request_tags` (V12).
  - None of the other columns the usage routes read is sensitive.
  - Without the clearance the caller's schema omits `budget_policy`, so `discoverUsageSchema`
    (`usage-analytics.ts:92`) reports no budget columns, and every budget history, budget sessions page and totals
    request answers `budget_unsupported`.
- **Sensitive is broad.** `sensitive` on `*` clears every sensitive column of the table and of its enrichments (the
  payload enrichment's bodies included), on the caller's own rows. Only a `columns` allowlist keeps that clearance to
  `budget_policy`.
- **Column policies.**
  - A hidden column reads as an unknown one: discovery does not list it, and a query that names it gets `400`.
  - A role with a row policy and the `*` allowlist sees only the allowlist ("visible when some row-unrestricted
    governing role allows it, or when every governing role allows it").
  - ADAS refuses a `columns` entry naming a column the table does not store with `422`, so `root_deployment` cannot
    be listed on 0.23.3.
- **Totals check.**
  - `usage-totals.service.ts:52-65` requires `BUDGET_FIELDS` (`queries/usage-history.queries.ts:89`), all three
    budget columns.
  - Its only document, T1 (`buildPaidSpendTotalsQuery`, `:623`), reads `budget_outcome` and `deployment_price`
    (`PAID_SCOPE`, `:613`), besides `request_time` and `user_hash`.
  - So a hidden `budget_policy` refuses a figure that does not need it.
  - A hidden `deployment_price` passes the check, and T1 then gets `400`, which reads as `forbidden` with the own-rows
    hint.

## Solution

1. **Minimum version.**
   - The README states ADAS 0.23.3. `OWN_ROWS_HINT` and the spec scenarios that quote it say "older than 0.23.3",
     citing epam/ai-dial-analytics#86 and #94.
   - The hint also names the other cause the README already gives: a column policy that hides `user_hash` or another
     column the query reads.
   - The root modes need ADAS 0.24 (`0.24.0-rc.1` or later), in every text listed above. The OpenAPI artifacts are
     regenerated.
2. **Grant.**
   - The README shows two `*` entries: the base one, which is today's, and the one for budget features, which adds
     `sensitive` and a `columns` allowlist.
   - It says what fails without the clearance (`budget_unsupported` for every budget history and budget sessions
     page), and what the clearance would expose without the allowlist.
   - It keeps the warning never to grant `read` to `*` without `rows`, and adds the `SYNC_SENSITIVE_COLUMNS` note:
     ingest must write `budget_policy`.
3. **Allowlist recipe.**
   - A README table next to "ADAS prerequisites" lists the `dial_usage_log` columns each feature reads:
     - every query;
     - the whole history;
     - `byClient` and `tokens`;
     - a budget history;
     - `root` and `root_nested`;
     - the totals route;
     - the sessions route with its optional fields and its budget scope.
   - It also gives one allowlist that covers them all, and the role-merge caveat.
   - Prerequisites 5, 9 and 10 point to it instead of repeating their column lists.
   - The columns are read from the query builders.
   - A new spec, `apps/chat-api/src/usage-history/tests/usage-analytics-columns.spec.ts`, builds every document
     variant. It fails when a document names a column that the table row of its feature does not list, and when a row
     lists a column that no document of that feature reads.
4. **Totals check.**
   - The totals route requires only the columns T1 reads beyond `request_time` and `user_hash`: `budget_outcome` and
     `deployment_price` (new `TOTALS_FIELDS`).
   - When either is missing, the answer stays `budget_unsupported`, and the `warn` names the missing columns.
   - The budget history and the budget sessions page keep the three-column check, because they filter on
     `budget_policy`.

### Decisions (recommendation first)

- **Totals discovery: require only `budget_outcome` and `deployment_price`.**
  - A deployment that grants `*` without `sensitive` still gets the home figure, which reads no sensitive column.
  - A hidden price becomes `budget_unsupported` with the column named, not a `forbidden` that blames the own-rows
    filter.
  - Alternative: docs only, keeping one rule for both routes. It forces `sensitive` on `*` for a figure that reads no
    sensitive column, and keeps the misleading `forbidden`. Rejected.
- **Where the recipe lives: the README section, next to "ADAS prerequisites".** That section is the one authoritative
  doc for these routes (`dial-docs`), and operators already read the prerequisites there.
  - Alternative: a separate doc under `docs/`. It adds a second place to keep in sync and a link hop. Rejected.
- **Check the recipe against the builders.** The test reads the README table and compares it in both directions
  with the documents the builders produce.
  - Alternative: a code constant that mirrors the table, with a test against the builders. The README could then
    still drift from the constant. Rejected.
- **No new reason.** The totals route keeps `budget_unsupported` for a missing price, as the sessions route does for
  its required columns. The reasons and their mapping do not change.

## Non-goals

- No ADAS change: `budget_policy` stays sensitive.
- No change to any query document, to the own-rows predicate, or to the unavailable reasons and their mapping.
- No change to the budget history's or the sessions route's budget check.
- No new field, route or setting.
- No UI change.

## Acceptance criteria

- The README names ADAS 0.23.3 as the minimum and 0.24 for the root modes. Nothing in `apps/`, `libs/`, `docs/` or
  `openspec/specs/` still names ADAS 0.25, or 0.24 as the minimum.
- The README shows the budget `*` entry with `sensitive` and an allowlist, and says that without `sensitive` every
  budget history and budget sessions page answers `budget_unsupported`.
- The recipe table matches the builders in both directions, enforced by the new spec.
- A totals request whose schema hides `budget_policy` (or `budget_cost_object`) but lists `budget_outcome` and
  `deployment_price` is available. One that hides either of those two answers `budget_unsupported` with one `warn`
  naming the missing columns, and runs no query.
- These pass:
  - `npm run validate:docs`;
  - `npm run validate:specs`;
  - `openspec validate document-usage-analytics-access`;
  - `npm run openapi:check`;
  - `nx test chat-api` and `nx lint chat-api`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-usage-history`:
  - "Spend totals require the budget columns": the totals route requires only `budget_outcome` and
    `deployment_price`.
  - Version text in "Feature exposure and observability", "Root column required for a root breakdown", "ADAS that
    cannot run the own-rows filter is refused" and "Spend totals unavailable states" (0.25 → 0.24 for the root column,
    0.24 → 0.23.3 for caller values).
  - "Budget narrowing unsupported by DIAL Analytics" gains a scenario for a caller without the `sensitive` clearance.
  - "What a session is" corrects "No sensitive column SHALL be read": in budget scope the sessions queries read
    `budget_policy`, which ADAS marks sensitive.

## Impact

- **Code (`apps/chat-api/src/usage-history`).**
  - `usage-totals.service.ts`: the check.
  - `usage-analytics.ts`: `missingTotalsColumns` and `OWN_ROWS_HINT`.
  - `queries/usage-history.queries.ts`: `TOTALS_FIELDS`, and the `ROOT_DEPLOYMENT_FIELD` comment.
  - `usage-history.service.ts`: the root-column `warn`.
  - Two DTO descriptions, and `types/usage-history-budget-breakdown.ts`.
- **Configuration text.** `config-registry.constants.ts`, `config/env/integrations.env.ts` and `.env.template`.
- **Generated.** `libs/chat-api-client/openapi.json` and the generated models (description text only).
- **Tests.** The totals service and controller specs, the history service spec (`ADAS 0.25` → `ADAS 0.24`), and the
  new columns spec.
- **Docs.** `apps/chat-api/README.md` and the `docs/architecture.md` route rows (versions).
- **API.** No contract change. A totals request on a deployment whose `*` grant lacks `sensitive` now answers
  `available: true` instead of `budget_unsupported`.
- **Rollback.** Revert the commit. The totals route then needs all three budget columns again. There is no data or
  configuration migration.
- **i18n.** No user-visible string. Log and OpenAPI text only.
- **Scope.** No shared lib or global provider is touched. The generated client changes only in description strings.
