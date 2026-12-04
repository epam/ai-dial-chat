# Proposal

## Why

The usage history's `tokens { prompt, cached, cacheCreation }` come from their own query, Q7 (epam/ai-dial-chat#10155).
Q7 sums over `event_kind = 'llm_call'` rows, and ADAS gives that kind only to `/chat/completions` rows. Anthropic
Messages rows (Claude Code) and OpenAI Responses rows (Codex) get `''` (epam/ai-dial-analytics#12, open). So the
token totals, and any cache hit rate built on them, leave out exactly these harnesses. The User Profile portal's
cache hit rate cell waits for this change or for #12.

The sessions route (epam/ai-dial-chat#10172) already avoids the gap. Its design D4 sums prompt and cached tokens over
priced rows (`deployment_price IS NOT NULL`) and counts embedding rows as 0. Its tasks list this follow-up for Q7.

## Problem

- `apps/chat-api/src/usage-history/queries/usage-history.queries.ts:636` (`buildTokenTotalsQuery`) filters on
  `equals(EVENT_KIND_FIELD, LLM_CALL_EVENT_KIND)` (`:105`).
- Q7's scope is `tokenScope` (`:628`): nothing beyond the own-rows predicate in user scope, and the three budget
  predicates in budget scope. It has no price test.
- So in user scope Q7 adds every `llm_call` row at any depth. That includes application rows, which carry the
  application's self-reported usage. This is the double count that the DTO and the README document. It also includes
  failed calls and calls to models without `pricing`.
- `''` rows are never added: Messages, Responses, and also `count_tokens` and every other non-completion URI.

## Solution

Q7 adopts the row rule of the sessions route (#10172 D4):

- **Rows.** Priced rows (`deployment_price IS NOT NULL`) at any depth, in both scopes. In budget scope this comes after
  the three budget predicates. The `event_kind = 'llm_call'` conjunct goes away.
- **Sums.** Each of the three sums reads `sum(if(equals(event_kind, 'embedding'), 0, <counter>))`. These are the same
  expressions S1 uses for prompt and cached tokens, plus a third over `cache_creation_tokens`.
- **Code.** Q7 reuses the sessions scope helper (`sessionScope`, `:742`) and `nonEmbeddingTokenSum` (`:774`).
  `tokenScope` and `LLM_CALL_EVENT_KIND` are removed.

What this changes in `tokens`:

- **Messages and Responses rows join.** They are priced model calls, whatever their `event_kind`.
- **Application rows no longer add their self-reported usage.** Core gives them no `deployment_price`. This removes the
  documented double count for applications that copy their models' usage into their own report.
- **Calls to models without `pricing`, and failed calls, drop out.** They have no `deployment_price`. Refused calls
  drop out too. On an installation without pricing, `tokens` reads zero, as `requests` already does there.
- **Router rows drop out, and route and MCP rows stay out.** None of them carries a price. Inference: `count_tokens`
  rows carry no price either, because Core prices only a positive model cost.
- **Embedding rows still add 0.** They also stay in `spend`.
- **Rows from DIAL Core older than 0.47.** Their application rows carried the whole chain's tokens. Being unpriced,
  they are no longer counted twice.

Budget scope stays "the budget's paid rows", and gains only the price test. Core sets `paid` at the budget check
(#10162 D3). It sets `deployment_price` only for a positive cost of the called deployment (#10172 Context). So a paid
row without a price is a call that failed after the check, or a call whose cost came out zero or unknown (for
example a model with zero or no pricing that a budget still let through). Those rows leave `tokens`. Every other
figure of the budget history already leaves them out (#10162).

Q7 now names `deployment_price`, which the user-scope documents do not read. So `deployment_price` joins the columns
the token query needs (`TOKEN_FIELDS`). If a `columns` allowlist hides it, `tokens` is absent and the `warn` names
it, as it does today for a hidden token column. No document names a hidden column.

### Decisions (recommendation first)

- **Row rule: priced rows, embeddings as 0 (#10172 D4).** The price, not the kind, marks a model call. The same rule
  then holds for the history and the sessions route. Their prompt and cached sums agree for the same rows, with one
  difference: only the history sums `cacheCreation`.
  - Alternative `event_kind NOT IN ('embedding', 'mcp', 'route')`. It still admits application and router rows, which
    keeps the double count. It admits every `''` row, `count_tokens` included. It also keeps failed calls and unpriced
    models. Rejected.
  - Alternative: wait for #12. Messages and Responses rows would then be `llm_call`, but application rows and failed
    calls would still be counted. That leaves the double count in place, and #12 has no date. Rejected.
  - Alternative: priced rows, embeddings included. It is simpler, but RAG chats would sink the cache hit rate
    (#10172 D4). Rejected.
- **Budget scope: keep "the budget's paid rows", plus the price test.** The only rows that leave are the paid rows
  without a price, as described above.
- **Once #12 ships: keep the rule.** The price test does not depend on the kind, so #12 changes nothing in Q7. The
  embedding test reads `event_kind = 'embedding'`, which #12 does not touch. Moving back to `llm_call` would bring back
  the application double count.
- **Hidden `deployment_price`: omit `tokens` (the existing optional-query rule).** The alternative is to fall back to
  the old `llm_call` document. That would need a second constant document with a different meaning. Rejected.
- **Release: `development` only.** The change can follow #10162 into `release-1.4` as a plain cherry-pick:
  - `release-1.4` already carries #10155, #10162 and #10172;
  - its `apps/chat-api/src/usage-history` tree equals `development`'s (checked on 2026-12-04);
  - nothing in it waits for a Core release. #10162 had to wait for epam/ai-dial-core#2320, because only that Core
    writes failed rows. Here the fix is the Messages and Responses rows, which every Core writes.

  The pick is a separate step and needs your go-ahead.

### Non-goals

- ADAS changes, including #12.
- The sessions route: its documents, its golden file and its figures stay byte-identical.
- Any UI. The portal cell is a consumer, not part of this change.
- Pre-existing behaviour when `deployment_price` is hidden in budget scope. Q1–Q6 already name the column there, and
  that is not changed here.
- `cached ≤ prompt` consistency checks (#10155 Non-Goals).

## Acceptance criteria

- `tokens` keeps its field names and shape and stays optional. It is absent when a token column is hidden, when the
  schema read fails, or when the query fails or answers a malformed row. The other fields are unaffected.
- Q7's filter, in both scopes, is: the window bounds, the own-rows predicate, the scope conjuncts (none in user scope,
  the three budget predicates in budget scope), then `deployment_price ne null`. It has no `event_kind` conjunct and no
  root-span predicate. Its three columns are the non-embedding sums. The breakdown mode does not change it.
- Only `user.tokenTotals`, `model.tokenTotals` and `_comment` change in `tests/usage-history.queries.golden.json`. Every
  other history document, the totals document and every sessions document stays byte-identical.
- The call count (six, seven, eight) and the three steps are unchanged.
- A hidden `deployment_price` in user scope omits `tokens`. The `warn` line names it, and every other field is
  unchanged.
- The DTO description, the README token note, the `docs/architecture.md` route row and the regenerated client state
  the new scope. `openapi:check`, `validate:specs`, `validate:docs`, and the `chat-api` lint, test and typecheck pass.

## Rollback

The change is not breaking. Shape and optionality are unchanged, and only the value of `tokens` moves. Revert the
commit to restore the `llm_call` document. Nothing is stored or migrated.

## What Changes

- `buildTokenTotalsQuery`: priced-row scope, non-embedding sums, no `event_kind` filter.
- `TOKEN_FIELDS` gains `deployment_price`. `tokenScope` and `LLM_CALL_EVENT_KIND` are removed. The shared scope helper
  and the token-sum helper serve both Q7 and S1–S3.
- Tests: the Q7 builder (user and budget scope, golden), the mapper on embedding-only and mixed sums, the service with
  a hidden `deployment_price`, and discovery.
- Docs: the `UsageHistoryTokensDto` and `tokens` descriptions, the README "Prompt tokens" note and prerequisite 9,
  `docs/architecture.md`, the regenerated `libs/chat-api-client`, and the query-file comments.
- No new user-visible strings, so no i18n impact. No lib behaviour changes: only the generated client's descriptions
  are regenerated.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-usage-history`:
  - "Prompt token totals": the scope moves from `llm_call` rows to priced non-embedding rows;
  - "Token totals need the token columns": adds `deployment_price`;
  - "Fixed server-side queries": Q7 carries the priced-row condition;
  - "Usage history narrowed to one budget": a paid row without a price is in no figure;
  - "Own-rows predicate in every usage query": in budget scope every query carries the price condition.

## Impact

- Code: `apps/chat-api/src/usage-history/queries/usage-history.queries.ts`. `usage-analytics.ts` and
  `usage-history.service.ts` change only through `TOKEN_FIELDS`. The mapper is unchanged (`parseTokenCount`,
  `usage-history.mapper.ts:221`, already reads a 0 or NULL sum).
- API: `GET /api/v1/user/usage/history`. Only the value of `tokens` and its OpenAPI descriptions change. There is no
  new parameter or field.
- ADAS: the same calls. Q7's filter now matches S2's (#10172), and only its select differs. No live ADAS is needed to
  plan this change.
