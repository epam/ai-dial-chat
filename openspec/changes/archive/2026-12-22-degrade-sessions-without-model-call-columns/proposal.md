# Proposal

## Why

Since epam/ai-dial-chat#10400, `GET /api/v1/user/usage/sessions` without a budget answers `sessions_unsupported`
whenever the caller's schema of `dial_usage_log` lacks `event_kind`, `success`, `deployment` or `budget_outcome`, and a
client shows "no session data". Take a DIAL Analytics deployment whose `*` grant has a `columns` allowlist written
before that rule. It listed the user's sessions before the upgrade and lists none after it. Those four columns serve
one branch of the model-call condition: failed calls without a price or a budget outcome, which count since
epam/ai-dial-chat#10338. Losing that branch should cost those calls, not the whole route.

## Problem

- `discoverSessionSchema` adds `SESSION_MODEL_CALL_FIELDS` to the required session columns of every read without a
  budget (`apps/chat-api/src/usage-history/usage-analytics.ts:197`). The service answers `sessions_unsupported` for
  any missing required column and sends no query (`apps/chat-api/src/usage-history/usage-sessions.service.ts:277`).
- The four columns are read only by the third branch of `SESSION_MODEL_CALL`: a failed `llm_call` or `embedding`
  call outside `applications/` (`apps/chat-api/src/usage-history/queries/usage-history.queries.ts:1417`). Its first
  branch tests `deployment_price`, a required session column (`SESSION_FIELDS`, `:1316`). Its second tests
  `budget_outcome`.
- Before #10400 the user-scope documents counted `deployment_price IS NOT NULL` alone, and the same allowlist listed
  the sessions.
- The token sums and the MCP count already degrade this way. Without their columns they are left out, with one `warn`
  (`warnOptionalFieldsOmitted`, `usage-sessions.service.ts:676`).
- A later page reads no schema: it repeats the first page's documents from what the cursor names
  (`apps/chat-api/src/usage-history/usage-sessions-cursor.ts:44`). The cursor does not name the model-call condition
  today, so a later page would go back to the full condition and name the hidden columns.

## What Changes

- **The four columns become optional in user scope.** When the schema lists all of them, nothing changes: documents,
  cursors and logs stay byte-identical. When any is missing, the user-scope documents on the log (page, totals,
  daily, day bounds) count `deployment_price IS NOT NULL OR budget_outcome <> ''`. When `budget_outcome` is missing
  too, they count `deployment_price IS NOT NULL` alone, which is the pre-#10400 condition. A failed call without a
  price is then not counted, and without `budget_outcome` neither is a refused one.
- **One `warn` per first page.** It says that failed calls without a price are not counted. It names each missing
  column once, together with the missing token and MCP columns (`event_kind` is in all three lists). With full
  columns the existing line is unchanged.
- **`sessions_unsupported` only for `SESSION_FIELDS`.** That is the enrichment's three columns, `trace_id` and
  `deployment_price`. Budget reads are unchanged: they never named the four columns.
- **The cursor names a reduced condition.** A log first page with a reduced condition writes one more cursor key, so
  its later pages send the same documents. A cursor of a full first page is unchanged.
- **Rollup, history and totals are not changed.** `user_sessions_daily` counts `model_calls`, which ADAS computes
  itself, so the rollup path names none of the four columns (`sessionsDailyFields`, `queries/usage-history.queries.ts:1849`).
  #10338 and #10400 added no required column to the history or the totals route (design D5).
- **Docs.** In the chat-api README, the "Sessions without a budget" row and its note become optional, with what is lost
  without them. The sessions section and prerequisite 10 change too. So do the `user-usage-history` spec deltas and
  the `COUNTED_ROWS` Swagger description, followed by a regenerated client with no type change. No new API field.

### Alternatives considered

| Option | Verdict |
| --- | --- |
| Keep `sessions_unsupported` and tell operators to extend the allowlist (baseline) | Rejected. An upgrade of the BFF silently takes a working route away. The fix is on the ADAS side and needs another team. |
| Drop the third branch for everyone | Rejected. It undoes epam/ai-dial-chat#10338 for deployments that list the columns, and the log path would differ from the rollup again. |
| Read the schema again on every later page instead of a cursor key | Rejected. It adds one ADAS call per page, against the paging design (one page query plus the optional MCP count). |
| Optional columns with a reduced condition and a cursor key (chosen) | The full-schema behaviour is byte-identical. A reduced deployment gets the sessions it had before #10400. |

## Non-goals

- No change to budget-scope documents, to the rollup documents, or to the history and totals routes.
- No new response field to tell a client that failed calls were not counted. The `warn` line is the signal, as for
  the omitted token sums.
- No change to which columns ADAS stores or grants.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-usage-history`: the sessions route needs only `SESSION_FIELDS` on the log. The model-call columns become
  optional with a reduced counting rule. The cursor names that rule. The sources may differ on a reduced log read.

## Impact

- **Code:** `apps/chat-api/src/usage-history/` only. That is `usage-analytics.ts` (the discovery),
  `queries/usage-history.queries.ts` (the model-call rule as a parameter of the four log documents),
  `usage-sessions.service.ts` (the rule, the warn, the cursor), `usage-sessions-cursor.ts` (an optional key), a new
  string enum under `types/`, and the sessions response DTO description.
- **API:** no new field, parameter or status. The description of the counted rows changes, so `openapi.json` and the
  generated client are regenerated with no type change. A cursor of a reduced first page has one more key.
- **Libs:** none, apart from the regenerated `libs/chat-api-client` description. No i18n, UI, loading surface or
  environment variable.
- **Rollback:** revert the commit. During a rolling deploy, an old replica refuses a reduced cursor written by a new
  one with `400`. The client then starts again without a cursor, as for any foreign cursor (design D3). Cursors of
  full first pages are byte-identical in both directions.

## Acceptance criteria

- A first page without a budget, on a schema without `success` (or any one of the four), lists the sessions,
  counts priced and budget-outcome calls, and logs one `warn` that names the missing column once. The response has
  no new field.
- The full-schema goldens of the sessions, paging and day documents stay byte-identical. New goldens hold the documents
  of a schema without each of the four columns.
- A later page of a reduced first page sends the reduced page document. A full first page's cursor decodes and
  encodes as today.
- Budget reads, the rollup path, the history and the totals are unchanged.
- `nx run chat-api:test`, lint, typecheck, `openapi:check`, `validate:docs` and `validate:specs` pass.
