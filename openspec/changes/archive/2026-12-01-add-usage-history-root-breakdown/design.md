# Design

## Context

See proposal.md "Why" for the motivation and the specs delta for the behavior. This section lists only the state the
design builds on.

- **Queries.** `apps/chat-api/src/usage-history/queries/usage-history.queries.ts` holds four fixed documents. Q1 is the
  daily totals, Q2 the model ranking (group `deployment`, 1000 rows), Q3 the per-day split of the ranked top 10
  (`in` list, 310 rows) and Q4 the client split. `scopePredicates` swaps the root-span predicate for the three budget
  predicates, and `priceField` swaps `total_price` for `deployment_price`. `ROOT_SPAN_PREDICATE` already sends an `eq`
  against a null literal, which ADAS renders `IS NULL`. The documents use local wire types (`UsageQuery`), because the
  SDK's `StructuredQuery` does not describe ADAS's wire format
  (openspec/changes/archive/2026-11-26-integrate-dial-analytics-sdk/design.md, D7).
- **Mapper.** `apps/chat-api/src/usage-history/usage-history.mapper.ts`: `rankDeployments` rejects a null or empty name
  cell, `selectTopDeployments` folds a real `other` into the remainder, and `buildAvailableHistory` computes `other` as
  `totals − top` and the daily `other` as `day − day's top`, both clamped at zero.
- **Service.** `apps/chat-api/src/usage-history/usage-history.service.ts`: schema discovery starts first. In budget
  scope step 1 awaits it and answers `forbidden`/`unavailable` for a failed read and `budget_unsupported` without the
  budget columns. Step 2 runs Q1 and Q2 together (Q4 follows discovery on its own), and step 3 runs Q3. A `400` before
  ADAS has accepted the own-rows filter means `forbidden`, and a `400` after it means `unavailable`.
- **Upstream** (2026-12-01).
  - DIAL Core (epam/ai-dial-core#2419, `development`; `release-0.51` backport pending) writes `root_deployment` on
    every row of a request. A row has none when Core refused the client's own call before it resolved the deployment,
    when the call's per-request key was minted by a Core without the field, and on every row written before the
    change. A root can name a config route, and Core accepts that a route and a deployment may share a name.
  - DIAL Analytics 0.25 (epam/ai-dial-analytics#107, ClickHouse `V19`, Postgres `V60`) stores it as the nullable
    column `root_deployment`, which is NULL on rows from a Core without the field and on rows ingested earlier until
    they are re-ingested. ADAS never derives it from `execution_path`, and a query that names the column fails on an
    ADAS without it.
  - In the ADAS structured query language, `fn` has no `coalesce`: `ExprTranslator` answers "unsupported function"
    for the name, and `SqlFunctionCatalog` marks `coalesce` as SQL-only ("Lowers onto a CASE expression … hence no
    dsl_function"). The filter grammar has `and`/`or`/`not`, and `in` requires a non-empty array.

## Goals / Non-Goals

**Goals:**

- One server setting selects the grouping, with `model` producing byte-identical documents.
- Root modes add only fixed documents whose varying parts are values ADAS itself returned. They add no step and no new
  wire type.
- Every figure stays exact in picodollars, and every remainder is computed one way.

**Non-Goals:**

- Detecting at runtime whether Core writes the root. The strict check reads the column, not the data.
- Reconciling figures across queries beyond today's clamp-at-zero remainders.
- Any change to authorization. The route keeps its session guard, the forwarded bearer token and the own-rows
  predicate in every query, the two new ones included. No permissions pre-check and no cache are added.

## Decisions

### D1. SDK `0.4.0-dev.6`, its own commit

`apps/chat-api/package.json` pins `"@epam/ai-dial-typescript-sdk": "0.4.0-dev.6"`. It is installed from the
repository root with `npm install @epam/ai-dial-typescript-sdk@0.4.0-dev.6 --save-exact --workspace apps/chat-api`, the
command the `0.3.1` bump used (openspec/changes/archive/2026-11-25-bump-typescript-sdk-0-3-1/tasks.md). npm then
rewrites only the SDK's entries in `package-lock.json`. Nothing else changes.

Why it is additive for chat-api:

- `0.4.0-dev.6` (dist-tag `development`, gitHead `6536944`) is `0.3.2` plus #90. Since `0.3.1` only the Core OpenAPI
  changed: #85 (cost-object fields), #87 (packages, plugin providers and default budget endpoints) and #90 (key
  budget fields). The package also gained a `cross-spawn` override, which applies only to the SDK's own installs.
- In the published `index.d.ts`, the analytics `paths`, `operations` and `components` blocks are byte-identical
  between `0.3.1` and `0.4.0-dev.6`. The SDK therefore brings no `root_deployment` type, and none is needed: the
  usage queries use local wire types.
- The Core types are not all widened. `Plugin.type` became `pluginId`, `TranslatorRef` became
  `string | Translator`, `Translator.out` became required, and `userClaims` values went from `string[]` to `unknown`.
  chat-api imports none of them. The one changed Core type it uses, `ResourceTypes` in
  `apps/chat-api/src/share/utils/share-resource.util.ts`, only gains `PACKAGE` and `USER_BUDGET_DEFAULT`.
- The runtime dependency is unchanged (`openapi-fetch` `^0.17.0`).

A typecheck and the build prove it. Their expected result is "no change needed".

Observed after the brief was written: `0.3.3` was published at 12:45Z on 2026-12-01, after `0.4.0-dev.6` (12:19Z),
under dist-tag `latest`, and its `dist/` is byte-identical to `0.4.0-dev.6`. The pin follows the request
(`0.4.0-dev.6`). See Open Questions.

**Rejected: bump inside the feature commit** — the bump is independent and reverts on its own.

### D2. Mode setting

- **Enum.** `UsageHistoryBudgetBreakdown` (`Model = 'model'`, `Root = 'root'`, `RootNested = 'root_nested'`) lives in
  `apps/chat-api/src/usage-history/types/usage-history-budget-breakdown.ts`, beside the period and reason enums. The
  env schema, the service, the DTO and OpenAPI (`enumName: 'UsageHistoryBudgetBreakdown'`) all use it.
- **Env.** `IntegrationsEnv.ANALYTICS_BUDGET_BREAKDOWN` follows `SPENDING_LIMITS_MODE`
  (`apps/chat-api/src/config/env/feature-flags.env.ts`): `@IsOptional()`, a `@Transform` that reads `''` as unset,
  `@IsEnum(UsageHistoryBudgetBreakdown, { message: 'ANALYTICS_BUDGET_BREAKDOWN must be model, root or root_nested' })`
  and the default `Model`. An empty value reads as unset, as `SPENDING_LIMITS_MODE` does; any other unknown value fails
  boot. The name is added to `config/tests/environment-composition.spec.ts`.
- **Read once.** `UsageHistoryService` injects `ConfigService<EnvironmentVariables>` and reads the mode in its
  constructor with `get('ANALYTICS_BUDGET_BREAKDOWN', { infer: true }) ?? Model`, as `DialAnalyticsClientService`
  reads its timeout. The mode is a domain choice, so it does not go on the transport service.
- **Registry.** `analytics.budgetBreakdown` follows `analytics.timeoutMs`: `type: 'config'`, `valueType: 'string'`,
  `visibility: 'server'`, `defaultValue: 'model'`, `critical: false`, `envVar: 'ANALYTICS_BUDGET_BREAKDOWN'`,
  `management: localOnlyKey(LocalOnlyReason.Capability)`. It is local-only because the right value depends on the
  ADAS and Core versions of this deployment. The registry then declares 54 keys, 30 of them local-only. The count is
  asserted by `config-registry.constants.spec.ts` and stated in `managed-config-contract` "Schema 1.2.0 managed set",
  so this change carries a delta for that spec (found during apply).

### D3. The budget carries its mode; builders branch only on it

The service completes the validated budget with the configured mode before it builds any query. `UsageBudget` becomes
`{ costObject, policy, breakdown }`, and the controller keeps passing `{ costObject, policy }`. A grouping helper
returns `root_deployment` when `budget?.breakdown` is a root mode and `deployment` otherwise. Q2 and Q3 select, group
and tie-break on that field. In `model`, and in user scope, every builder therefore emits today's object literals in
today's key order. The golden documents in `usage-history.queries.spec.ts` stay unchanged and prove this. Q1 and Q4
never name the field.

Two new builders take a budget in a root mode and throw otherwise, just as Q3 throws for an empty or oversized `in`
list:

| Query                          | Filter (beside window, own-rows, budget)  | Group                            | Sort                                              | Page |
| ------------------------------ | ----------------------------------------- | -------------------------------- | ------------------------------------------------- | ---- |
| Q5 per-day without a root      | `eq(root_deployment, null)`               | `usage_day`                      | day asc                                           | 31   |
| Q6 served-by (`root_nested`)   | `in(root_deployment, <top roots>)`        | `root_deployment`, `deployment`  | spend rank desc (nulls last), requests desc, names asc | 1000 |

Both reuse the existing comparison, `NullValue` and `ArrayExpr` wire types, so the local types do not change. Q6
selects the spend twice, as text for money and numerically for the sort, as Q2 does.

**Rejected: a separate `breakdown` argument on every builder** — the mode only means something with a budget, and one
value is easier to keep consistent than two.

### D4. Rows without a root: a separate per-day query (option b)

The per-day split (Q3) filters with `in`, which excludes NULL roots.

- **(a) `coalesce(root_deployment, <marker>)` as the group expression — rejected.** It cannot be sent: ADAS's
  structured `fn` has no `coalesce` (Context). It would also let a real root equal to the marker merge with the
  unattributed rows.
- **(c) An `or(in(…), eq(root_deployment, null))` branch in Q3 — rejected.** It saves one call, but it needs a nested
  `or` node in the local wire types. It also ties the unattributed split to Q3, which is not sent when no root is
  listed by name, and it grows Q3's page to 341 rows.
- **(d) A `case` column in Q1 — rejected.** ADAS `development` has a `case` expression, but the BFF has never sent
  one and the local types do not model it. It would also put a conditional aggregate into the one query every mode
  shares.
- **(b) Q5, chosen.** A fixed document grouped by day, at most 31 rows, run in step 3 beside Q3. It is sent when the
  ranking (Q2) lists a row without a root, or returns a full page (1000 rows). A full page can hide such a row beyond
  the page. The `unattributed` entry's figures are the sum of Q5's days, never Q2's null row. So rows without a root
  are never counted in `other`, even past the ranking page, and the entry agrees with its own daily series. When Q5
  is not sent, the history has no unattributed rows: the ranking showed every group, none of them null.

### D5. `servedBy`: a separate served-by query for the named top roots

- **Chosen: Q6** (D3), sent in step 3 beside Q3 and Q5 when `root_nested` lists at least one named root. Each named
  root's spend and requests stay those of the ranking (Q2), so the top 10 and their order do not depend on Q6.
- **Rejected: rank (root, model) pairs in Q2 and sum the roots in the BFF.** At the 1000-row limit a root's sum would
  silently miss its cut pairs, and the top 10 could be wrong.
- **Rejected: one served-by query per root.** It takes up to ten calls for what one grouped query returns.
- **At the limit.** Q6 is sorted by spend, so a full page cuts the lowest-spend pairs. Only when Q6 returns its
  1000 rows, the mapper computes for each root the remainder `root − listed` (clamped at zero, as every remainder
  is). When it is non-empty, the mapper ends the root's `servedBy` with an `other` entry holding it, and folds a real
  model named `other` of that root into it. Below the limit every model of the root is listed and no `other` is
  added, so a lagging read cannot invent one. `servedBy` therefore sums to its root without a cap per root, apart
  from the race below.
- **Rounding.** Each `servedBy.spend` is rounded on its own with `toRoundedSpend`. The exact picodollar sums are
  equal, so the rounded parts differ from the rounded root by at most 0.0000005 per entry. That is the existing
  "up to rounding" rule of `byModel` against `totals`. A largest-remainder rounding that sums exactly was rejected: no
  other figure of the response does that, and a client then could not round a figure the same way the BFF does.
- **Failure.** Q6 is required in `root_nested`. Its failure takes the existing catch path, so the body is never
  `byModel` without `servedBy`.

### D6. Mapper rules

- **Ranking.** `rankDeployments` reads the grouping field the mode names. In a root mode a null cell is the
  unattributed group: it is dropped from the named list, and its presence only decides whether Q5 is sent. In `model`
  and user scope a null cell is still a `UsageHistoryMappingError`. An empty string or a non-string cell is an error
  in every mode.
- **Selection.** One function returns `{ top, hasOther }`, so the service (which builds Q3, Q5 and Q6) and the mapper
  agree:
  - `named` is the ranked non-null groups.
  - In a root mode, `listable` is `named` without a real `other` or `unattributed`; `hasOther` is
    `listable.length > 10 || listable.length < named.length`, and `top` is the first 10 of `listable`. Both reserved
    names then always mean the remainder and the rows without a root, and `other` never gets `servedBy`.
  - In `model` and user scope, `hasOther` is `named.length > 10`, and `top` is `named` when there is no remainder;
    otherwise `named` without a real `other`, first 10.

  In `model` and user scope this reduces to today's rule.
- **Figures.**
  - `unattributed` is the sum of Q5's days.
  - `other` is `totals − top − unattributed`.
  - A day's `other` is `day − day's top − day's unattributed`.

  Each remainder is clamped at zero. A day's `unattributed` comes from Q5, so the daily `other` is right even when Q3
  was not sent (no root listed by name). `byModel` lists `top`, then `other`, then `unattributed`. `daily[].byModel`
  uses those keys and omits empty ones.
- **Per-day rows.** Q3 rows must name a requested root, as today. Q5 rows carry only a day and usage. Q6 rows must
  name a requested root and a non-empty model.
- **Echo.** `budget` gains `breakdown`.

### D7. Service flow and the strict column check

`discover` also reports `rootColumn: names.has('root_deployment')`. In budget scope, step 1 keeps its order:

1. a failed read → `forbidden` / `unavailable`;
2. no budget columns → `budget_unsupported`;
3. then, only in a root mode, no `root_deployment` → `unavailable`.

The third check logs one `warn` and returns before any usage query. The line follows the `budget_unsupported` line:
`Usage history (<period>) for a budget unavailable: ANALYTICS_BUDGET_BREAKDOWN=<mode> groups by root_deployment, which
the caller's DIAL Analytics schema of dial_usage_log does not list (ADAS 0.25, ai-dial-analytics#107)`. It does not
go through `unavailableAfter`, which logs at `error`. User scope never awaits discovery for this, so a slow schema read
still never delays its required queries.

Step 3 sends Q3 (when `top` is non-empty), Q5 (D4) and Q6 (D5) together with `Promise.all`. `hasAcceptedOwnRows`
keeps its meaning: a `400` to any of them is `unavailable`. That makes at most six calls in `root` and seven in
`root_nested`, in three sequential steps.

### D8. Response DTOs and the generated client

- `UsageHistoryServedByEntryDto { deployment, spend, requests }`: a separate class, so the schema is not recursive.
- `UsageHistoryModelEntryDto.servedBy?: UsageHistoryServedByEntryDto[]`, as `@ApiPropertyOptional({ type: () => [UsageHistoryServedByEntryDto] })`.
- `UsageHistoryBudgetDto.breakdown?: UsageHistoryBudgetBreakdown`, as `@ApiPropertyOptional` with `enumName`.
  It is optional in the schema, although this BFF always sends it in budget scope, so a generated client still reads a
  BFF built before this change.
- **Descriptions.**
  - `deployment` names: the root deployment the user called (user scope), the model the budget paid for (`model`),
    or the deployment or route the user called (root modes).
  - It also names the reserved `other` and `unattributed` entries.
  - `requests` adds "for each root and each served model, the paid model calls".
- `npm run openapi` regenerates `libs/chat-api-client/openapi.json` and `src/generated/src/models/index.ts`. The
  `getUserUsageHistory` signature does not change. `apps/chat` and `libs/*` have no caller: a search for
  `getUserUsageHistory`, `usage/history` and `UserUsageHistory` outside `libs/chat-api-client` finds nothing. There is
  therefore no frontend wrapper or `Raw` method to change.

### D9. Latency attribution needs no change

Q5 and Q6 go through `runQuery` and the shared `DialAnalyticsClientService` transport. The `analytics` phase of
`request-latency-attribution` therefore covers them, and overlapping calls count once. That spec, its scenario
"Concurrent Analytics calls" and `user-usage-history.timing.integration.spec.ts` stay as they are.

## Risks / Trade-offs

- [The Core `release-0.51` backport is pending, and rows written before Core 0.51 with #2419 have no root] → `model`
  stays the default. The README tells operators to switch only after Core with #2419 has written rows for a full
  month window. Until then a root mode shows mostly `unattributed`. That is correct, not a fault.
- [During a Core rollout, keys minted by older pods give rows without a root] → they show as `unattributed` (Core D4:
  no fallback to the path), and they shrink to zero once every pod runs 0.51.
- [The ADAS catalog lists the column while ClickHouse lacks it (`V60` applied, `V19` not, migrations disabled)] →
  discovery passes, and the ranking query fails: `unavailable` for a `5xx`, or `forbidden` for a `400` with the
  own-rows hint. The README prerequisites say to apply `V19` and `V60` together, as the ADAS 0.25 upgrade note does.
- [A column policy hides `root_deployment`] → discovery does not list it. The answer is `unavailable` with the `warn`
  line, which names the column.
- [More ADAS calls] → root modes add at most two calls, both in the existing third step. In steady state every paid
  row has a root, so Q5 is rarely sent. The page bounds hold.
- [Rows ingested between queries] → remainders clamp at zero, as today. Q6 runs a step after Q2, so a `servedBy`
  may sum slightly above its root; the spec and the DTO say so. It ends with `other` only at the Q6 limit.
- [A route and a deployment share a name] → they group under one root, which Core accepts (#2419, Risks). The BFF
  does not read `route_name`.
- [Reserved names are real names] → in root modes a real `other` or `unattributed` root always counts in `other`,
  which then exists. Both rules are tested, including that a real `other` root gets no `servedBy`.
- [The SDK pin is a prerelease] → `0.3.3` is a stable release with the same `dist/` (Open Questions).

## Migration Plan

1. Merge with the default `model`. No deployment changes behavior.
2. Upgrade DIAL Analytics to 0.25 (`V19` and `V60`; copy the `root_deployment` mapping entry into a custom mapping
   file), and DIAL Core to a build with #2419 (0.51 once the backport ships).
3. After Core has written rows for a full month window, set `ANALYTICS_BUDGET_BREAKDOWN=root` or `root_nested` and
   restart chat-api.
4. Rollback: unset the variable or set `model`, then restart. The code reverts commit by commit; the SDK commit
   reverts on its own. No data migration.

## Open Questions

- Pin `0.3.3` (`latest`, same `dist/`) instead of `0.4.0-dev.6`? This changes one value in task 1 and nothing else.
  The artifacts keep `0.4.0-dev.6` as requested.
