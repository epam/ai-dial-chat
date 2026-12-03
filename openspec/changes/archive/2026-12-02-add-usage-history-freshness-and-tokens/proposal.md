# Proposal

## Why

Rows reach DIAL Analytics (ADAS) minutes after a call: about 1–11 minutes by default, and up to a day when the
poller misses a blob. `GET /api/v1/user/usage/history` does not say how far its figures reach, so a client cannot
tell "no usage since 14:00" from "ADAS has not ingested it yet". The route also reports spend and requests but no
tokens, so a client cannot show how much of the prompt the provider served from its cache. Both figures come
from `dial_usage_log`, which the history already queries on every call, so two optional fields cost less than a
second route.

## What Changes

- **`latestRequestAt`** (optional, top level, next to `period`). The `request_time` of the latest row the response
  counts, in the response's scope, as ISO-8601 UTC with milliseconds. Absent when the window has no counted row. It
  is "the time of the latest counted request", not an ingest watermark: ADAS exposes no watermark to regular users.
  Q1 (daily totals, `buildDailyTotalsQuery`, `apps/chat-api/src/usage-history/queries/usage-history.queries.ts:325`)
  gains a `to_string(max(request_time))` column. The response takes the maximum across its days. This adds no ADAS
  call and no new column, since every filter already names `request_time`.
- **`tokens`** (optional, top level): `{ prompt, cached, cacheCreation }`, the window's sums of `prompt_tokens`,
  `cached_prompt_tokens` and `cache_creation_tokens`, as non-negative integers.
  - The figures follow DIAL Core's OpenAI-style accounting: `prompt` includes `cached` and `cacheCreation`, so
    `cached ÷ prompt` is the cache hit rate.
  - They come from a new optional single-row aggregate. It is a sibling of T1 (`buildPaidSpendTotalsQuery`, `:514`),
    with no `group_by`.
  - The aggregate is sent only when the caller's schema lists the four columns it names. `discoverUsageSchema`
    (`apps/chat-api/src/usage-history/usage-analytics.ts:86`) learns them. The query runs in the step of the client
    split (`queryClientSplit`, `apps/chat-api/src/usage-history/usage-history.service.ts:239`).
  - Like `byClient`, it never fails the history. `tokens` is omitted and one `warn` is logged when the columns are
    hidden, the schema read fails, the query fails or its row is malformed.
- **Bounded work.** One more ADAS call at most: six, seven with `root`, eight with `root_nested`, still in three
  sequential steps.
- **Contract.** Two optional response fields and one new DTO (`UsageHistoryTokensDto`). The OpenAPI document and
  `libs/chat-api-client` are regenerated with `npm run openapi`. Nothing in the generated client is edited by hand.
- **Docs.** `apps/chat-api/README.md` "Usage history (DIAL Analytics)" gets the fields, the new call counts and an
  "ADAS prerequisites" item for `columns` allowlists. The history row of `docs/architecture.md` gets the two fields.

### Decisions (recommendation first)

- **Placement: top level.** `latestRequestAt` goes next to `period`, and `tokens` is a top-level object present only
  when read. Rejected: optional fields inside `totals`, which would mix the always-present `spend`/`requests` with
  figures that a deployment's column policy can remove.
- **Token scope: the caller's own chat-completion rows at any depth** (`event_kind = 'llm_call'`). This differs from
  the root-span rule of the other figures. With a budget, the scope is the budget's paid rows that are also
  `llm_call`. Facts behind this, from `epam/ai-dial-core` and `epam/ai-dial-analytics` on `development`:
  - ADAS derives `event_kind` from the request URI, so `llm_call` covers application, assistant and interceptor rows
    as well as model rows. No caller-visible column tells a model row from an application row.
  - Since Core 0.47, an application's row carries only the usage the application reports itself, zeros when it
    reports none. Core never adds its models' tokens to it (Core spec "Usage roll-up to the ancestors"). So
    application rows do not repeat their models' tokens, unless an application copies its models' usage into its
    own report. Rows written by Core older than 0.47 carried the subtree aggregate and are counted twice.
  - `llm_call` keeps embedding input out of `prompt`, which would otherwise lower the hit rate. That is why the
    budget scope adds `llm_call` too.
  - Rejected: root spans only. This is consistent with the other figures, but an application's root row has zero
    own tokens, so application users would see almost nothing. Also rejected: classifying deployments against Core's
    model listing. That needs a Core call and a grouped query, and the BFF would have to hold model names.
- **NULL counters count as zero.** `cached_prompt_tokens` and `cache_creation_tokens` are NULL on rows whose provider
  reported no cache details (for example Anthropic with no cache activity, or an OpenAI upstream without
  `prompt_tokens_details`). `cache_creation_tokens` is NULL on every row from Core older than 0.47
  (epam/ai-dial-core#1772). Such rows add their `prompt` and nothing to `cached` or `cacheCreation`, which is
  documented as "the provider reported no cache counters". Rejected: also reporting the prompt tokens of the rows
  that did report a counter, which adds a field and a conditional aggregate for a refinement no client has asked for.
- **`latestRequestAt` source: `request_time`.** It is always visible, because every filter already depends on it.
  Rejected: `max(_ingested_at)`. That says when ADAS last stored one of the caller's rows, but the system column must
  be in the allowlist, and a re-ingest moves it.
- **Release: `development` only in this change.** The fields are optional, there is no new env variable and no SDK
  change, and `apps/chat-api/src/usage-history/` is identical on `release-1.4` and `development` today. So the change
  can later be cherry-picked into `release-1.4` the way epam/ai-dial-chat#10124 was, as a separate decision.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-usage-history`: the available body gains `latestRequestAt` and `tokens` (new requirements for each, with
  hidden-column and failed-query scenarios). "Available response shape", "Root-span counting" (`tokens` is the stated
  exception), "Fixed server-side queries", "Bounded upstream work", "Budget breakdown mode" (its "documents
  unchanged" scenario now refers to the model-mode documents of this spec), "OpenAPI and generated client contract"
  and "Feature exposure and observability" (the degraded-`tokens` `warn`) are modified.

## Non-goals

- Sessions (a separate route), a window start from Core's schedule, and request counts without failed calls
  (`count-priced-usage-requests`).
- The totals route (`GET /api/v1/user/usage/totals`): its documents, body and call count are unchanged.
- Any ADAS or Core change, including an ingest watermark or a model/application discriminator column.
- Changing any existing field, its meaning or rounding, the zero-filled `daily`, the reserved `other` and
  `unattributed` names, `budget.breakdown`, the unavailable reasons and their mapping, or `Cache-Control`.
- A frontend caller. The route still has no UI surface, so there are no new user-visible strings, i18n keys, RTL or
  accessibility work.

## Acceptance criteria

- With Q1 rows, the body has `latestRequestAt` equal to the latest `request_time` across them, in
  `YYYY-MM-DDTHH:mm:ss.sssZ`. With no rows it has no `latestRequestAt`. A malformed or out-of-day cell answers
  `unavailable`, as any other Q1 cell does.
- When the caller's schema lists `prompt_tokens`, `cached_prompt_tokens`, `cache_creation_tokens` and `event_kind`,
  the body has `tokens` from one extra single-row query carrying the own-rows predicate and the response's scope.
  Without those columns, or when that query fails or returns a malformed row, `tokens` is absent, one `warn` is
  logged, and every other field is byte-for-byte what it would otherwise be.
- Every other query document is byte-identical to `development`. The golden file changes only in its `dailyTotals`
  entries and gains the token documents.
- At most six, seven and eight ADAS calls in three steps, for user/`model`, `root` and `root_nested`.
- `npm run openapi:check`, `npm run validate:specs`, `npm run validate:docs`, and lint, test and typecheck of
  `chat-api` pass.

## Impact

- Code: `apps/chat-api/src/usage-history/` (`queries/usage-history.queries.ts`, `usage-analytics.ts`,
  `usage-history.service.ts`, `usage-history.mapper.ts`, `dto/user-usage-history-response.dto.ts`) and its tests,
  plus `apps/chat-api/src/openapi/tests/user-usage-history-response.schema.spec.ts`.
- Generated: `libs/chat-api-client/openapi.json` and the generated client, by `npm run openapi` only.
- Docs: `apps/chat-api/README.md`, `docs/architecture.md`, and the `user-usage-history` spec delta.
- No shared lib, provider, env variable, dependency or frontend file changes. Nothing is added to `libs/*` by hand.

## Rollback / compatibility

Not breaking. Both fields are optional, so older clients ignore them and newer clients read an older server as "not
reported". To revert, revert the commit and regenerate the client. No data, configuration or ADAS migration is
involved. A deployment whose `*` grant uses a `columns` allowlist without the token columns keeps working: it gets no
`tokens` and one `warn` per request until the allowlist is extended.
