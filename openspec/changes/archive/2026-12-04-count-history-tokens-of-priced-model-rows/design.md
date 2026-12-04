# Design

## Context

The motivation and product decisions are in `proposal.md` (Why, Decisions). The requirements are in
`specs/user-usage-history/spec.md`.

The token totals today, in `apps/chat-api/src/usage-history/`:

- **Q7.** `queries/usage-history.queries.ts` builds Q7 with `buildTokenTotalsQuery(window, budget?)`.
  - Its filter is `windowFilter(window, tokenScope(budget), equals(EVENT_KIND_FIELD, LLM_CALL_EVENT_KIND))`.
  - `tokenScope` is `budget ? scopePredicates(budget) : []`.
  - Its select holds three plain `sum(<counter>)` columns.
- **Sessions scope.** In the same file, the sessions route has `sessionScope(budget)`:
  `[...(budget ? scopePredicates(budget) : []), isNotNull('deployment_price')]`, the scope of S1–S3. It also has
  `nonEmbeddingTokenSum(column, as)`: `sum(if(equals(event_kind, 'embedding'), 0, <column>))`, used by S1 for two
  columns (#10172 D4). Both helpers are defined below Q7.
- **Columns check.** `TOKEN_FIELDS` lists the four columns Q7 names. `discoverUsageSchema` (`usage-analytics.ts`)
  reports the missing ones as `missingTokenColumns`. The service's discovery-failure fallback sets all of them.
  `queryTokenTotals` (`usage-history.service.ts`) logs one `warn` and returns `undefined` when the list is non-empty,
  when discovery failed, or when Q7 fails or its row is malformed.
- **Mapper.** `mapTokenTotals` and `parseTokenCount` (`usage-history.mapper.ts`) read exactly one row of
  non-negative integer or NULL cells.
- **Golden file.** `tests/usage-history.queries.golden.json` holds `user.tokenTotals` and `model.tokenTotals`.
  `tests/usage-sessions.queries.golden.json` pins S1–S4.
- **`deployment_price` in user scope.** In user scope, Q1–Q6 read `total_price`. Only S1–S3 and the budget-scope
  documents name `deployment_price`.

Upstream facts, taken from the archived designs (not re-read upstream for this change):

- `deployment_price` is written only for a positive cost of the called deployment (#10172 Context). Application,
  router, route and MCP rows, failed and refused calls, and calls to a model without pricing have none.
- `event_kind` is a non-nullable `LowCardinality(String)`. `/chat/completions` is `llm_call`, while Messages and
  Responses are `''` (#10155 Context, epam/ai-dial-analytics#12).
- The counters are `Nullable(UInt32)`. `if(cond, 0, <counter>)` widens the `0` to that type, and `sum` skips NULL
  (#10172 D4). Over no row, or over NULLs only, the sum is NULL. Over embedding rows only, it is `0`.
- Core sets `budget_outcome = paid` at the budget check, before the upstream call (#10162 D3).

## Goals / Non-Goals

**Goals:**

- Q7 and the sessions documents share one scope helper and one sum helper, so the two token figures cannot drift
  apart.
- Exactly two golden strings change, plus the `_comment`.

**Non-Goals:**

- A behaviour change in the mapper or the service beyond the extra column in `TOKEN_FIELDS`.
- Touching the sessions route's discovery (`SESSION_TOKEN_FIELDS`). S1 needs `deployment_price` already through
  `SESSION_FIELDS`.

## Decisions

### D1. Q7 reuses the sessions scope, renamed `pricedModelScope`

- `sessionScope` becomes `pricedModelScope(budget?: UsageBudgetRequest)`, unchanged in body. S1, S2 and S3 call it
  under the new name. The old name says "session", and Q7 is not a session query.
- Q7's filter becomes `windowFilter(window, pricedModelScope(budget))`. That is the window bounds, `OWN_ROWS_PREDICATE`,
  in budget scope the three budget predicates, then `deployment_price ne null`. It has no extra conjunct.
- The filter is the same as S2's. A test asserts this, so a later edit to either one shows up.
- `tokenScope` is removed. `scopePredicates`' comment ("Q7 reads this scope alone") is corrected.
- Q7 still takes `UsageBudget`, so the service call does not change. `UsageBudget` extends `UsageBudgetRequest`, so
  it passes as is. The breakdown mode still cannot reach the document.
- **Rejected: `countedScope(budget)` for Q7.** In user scope it would be root spans priced on `total_price`, which
  loses the model rows under an application, the reason Q7 has its own scope (#10155 D2).
- **Rejected: a separate `tokenScope` with the same body.** Two copies of one rule can drift apart.

### D2. Q7's columns are the non-embedding sums

- `EMBEDDING_EVENT_KIND` and `nonEmbeddingTokenSum` move above Q7, next to the other shared helpers, beside
  `pricedModelScope`. Their bodies are unchanged.
- Q7's select becomes:
  - `nonEmbeddingTokenSum(PROMPT_TOKENS_FIELD, PROMPT_TOKENS_ALIAS)`;
  - the same for `CACHED_PROMPT_TOKENS_FIELD` / `CACHED_TOKENS_ALIAS`;
  - the same for `CACHE_CREATION_TOKENS_FIELD` / `CACHE_CREATION_TOKENS_ALIAS`.

  The aliases are unchanged, so the mapper is untouched. `SESSION_TOKEN_SELECT` keeps its two entries.
- `LLM_CALL_EVENT_KIND` is removed, because nothing reads it any more. `EVENT_KIND_FIELD` stays, since the
  embedding test and S4 use it.
- **Rejected: an `event_kind ne 'embedding'` filter conjunct.** Q7 shows no spend, so a filter would be equivalent,
  but its document would no longer match S2's filter. The `if` form also keeps one meaning for "tokens of a priced
  row" across the two routes (#10172 D4).

### D3. `deployment_price` joins `TOKEN_FIELDS`

- `TOKEN_FIELDS` becomes `[prompt_tokens, cached_prompt_tokens, cache_creation_tokens, event_kind, deployment_price]`.
- The service, the discovery code and the `warn` text need no code change. Each already reads the list, and the
  `warn` already names whichever columns are missing.
- This keeps the rule "no document names a hidden column" in user scope, where nothing else names
  `deployment_price`.
- In budget scope Q1–Q6 already name the column. A hidden `deployment_price` there fails the required queries
  before this change and after it (proposal Non-goals). With the new entry, Q7 at least is not sent.
- **Rejected: a fallback to the old `llm_call` document when the column is hidden.** It would make a second
  constant document with a different meaning, and the figure could not say which one it came from.

### D4. Golden documents and comments

- `user.tokenTotals` and `model.tokenTotals` are regenerated. Every other key of
  `tests/usage-history.queries.golden.json`, and all of `tests/usage-sessions.queries.golden.json`, stay
  byte-identical. The existing golden tests are the proof, and `git diff` on the two files shows only those two strings
  and the `_comment`.
- The `_comment` gains one sentence citing this change's D1 and D2.
- These comments in `usage-history.queries.ts` are rewritten to state the new scope: the file header, which says that
  Q7 sums "chat-completion rows" and that "Every document but Q7" is priced, the `event_kind` note above
  `PROMPT_TOKENS_FIELD`, the Q7 JSDoc, and the sessions comment that says Q7 counts application usage on top.

### D5. DTO, README, architecture and client

- **`dto/user-usage-history-response.dto.ts`.** `TOKENS_SCOPE` becomes: priced model calls at every depth, whatever
  `event_kind`, so Messages and Responses count; embedding calls add 0; applications' own rows, failed and refused
  calls and calls to a model without pricing add nothing; with `budget`, that budget's priced paid calls.
  - The `tokens` property description lists the five columns and drops the double-count sentence. The sentence for
    applications that copy their models' usage goes away, because those rows are unpriced. So does the sentence for
    rows from Core older than 0.47, because their application rows are unpriced too.
  - The `cacheCreation` note about Core older than 0.47 stays.
- **`apps/chat-api/README.md`.**
  - The "Prompt tokens" paragraph states the price rule and the embedding rule, and that Messages and Responses count
    (#12). It drops the application double count, and keeps the lower-bound note and the optional-query paragraph.
  - Prerequisite 9 lists `deployment_price`.
  - The sessions paragraph's "an application's own usage report is not added on top of its models'" stays true, and
    so it is not changed.
- **`docs/architecture.md`.** The history route row says "priced non-embedding model rows at any depth" in place of
  "`llm_call` rows".
- **Client.** `npm run openapi` regenerates `libs/chat-api-client/openapi.json` and the client's doc comments. Only
  description strings change, which `openapi:check` confirms. `getUserUsageHistory` keeps its operationId, its
  parameters and its types.

## Risks / Trade-offs

- **[Installations without `pricing` read `tokens` as zero]** → The same holds for `requests` since #10162. The DTO
  and the README say so. A token figure on an unpriced installation was never a cost view anyway.
- **[A model with zero pricing that a budget lets through drops from budget `tokens`]** → It drops from every other
  budget figure already (#10162). The README states the price rule once for all figures.
- **[A value jump on deploy]** → `tokens` rises for Claude Code and Codex users and falls for application users who
  were double counted. The field shape is unchanged. The release note names the new rule. The portal cell is new and
  has no history to break.
- **[Inference: `count_tokens` rows are unpriced]** → If Core ever prices them, they would add prompt tokens with no
  cache, which lowers the hit rate as a lower bound would. No live ADAS was queried to confirm this. The README keeps
  the lower-bound wording.
- **[An operator's `columns` allowlist without `deployment_price` loses `tokens`]** → One `warn` per request names
  the column, and prerequisite 9 lists it. The default catalog lists it.

## Migration Plan

- Ship on `development`. No data, config or schema migration.
- `release-1.4`: a plain cherry-pick after merge. Its `usage-history` tree equals `development`'s, it already holds
  #10155, #10162 and #10172, and nothing here waits for a Core release. The pick needs the user's go-ahead.
- Rollback: revert the commit. The old document and the four-column check come back, with no state to undo.
