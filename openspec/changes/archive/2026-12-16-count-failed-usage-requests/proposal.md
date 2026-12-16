# Proposal

## Why

A request that failed is still a request the user made, so it must count. Today the rule depends on the figure: the whole
history on the hourly rollup counts failed requests, while budget histories and the totals leave out calls without a
price, and the usage log leaves them out everywhere. One person therefore sees request counts that follow different
rules on two screens, and the counts change rule when an environment moves to the rollup.

## Problem

- The budget scope (`countedScope`, `apps/chat-api/src/usage-history/queries/usage-history.queries.ts:576`), the totals
  document (`paidScope`, `:901`) and the log's user scope (`LOG_SOURCE.userScope`, `:492`) require a price. This came
  from epam/ai-dial-chat#10162 and epam/ai-dial-chat#10189, when only the log existed.
- On the rollup the condition is not even exact. A row groups one hour's calls of one root, deployment, client and
  budget, and `calls` includes the ones without a price. The condition drops only rows without any priced call, so a
  failed call counts or not depending on what else ran in that hour.
- epam/ai-dial-chat#10332 recorded this as waiting for a priced request count from DIAL Analytics (ADAS). With failed
  requests counted, no such count is needed.

## What Changes

- **Requests.** Budget histories and the totals count every call the budget paid for, with or without a price, on the
  rollup and on the log. The whole history on the log counts every root call that reached a deployment, as the rollup's
  already does.
- **Refused calls** (`budget_outcome` `exhausted` or `no_budget`) stay out of budget histories and the totals: no budget
  paid for them. The whole history counts them as requests, on both sources.
- **Tokens and spend do not change.** The token totals keep the priced-row condition. Sums skip NULL, so a call without a
  price adds no spend.
- **Behaviour changes for clients** (to be stated in the PR; the response shape is the same):
  - `requests` rises wherever calls without a price exist. These are failed calls, and also successful calls to a model
    without `pricing`. An installation without pricing, which counts no requests on the log today, now counts them.
  - A model, root or client whose calls all lack a price is listed with spend `0`, after every entry with spend.
  - A day with only such calls has `requests` above zero and spend `0`. **A client that counts active days by `requests`
    will count that day.**
  - On the log, `latestRequestAt` can be the time of a failed call.
  - On the log, the whole history also counts root calls that never have a price, such as MCP requests to a toolset and
    `rate` or `tokenize` calls. A toolset can then appear in `byModel` with spend `0`.

## Solution

Remove the price condition from the two scopes that carry it and give the log's user scope the condition the rollup
already has, `deployment <> ''`. No new query, column, setting or response field. The mapper already reads a NULL sum as
`0` (`parseSpend`, `apps/chat-api/src/usage-history/usage-history.mapper.ts:122`) and ranks by spend first
(`byUsageThenName`, `:261`). The model to follow is the rollup's user scope (`HOURLY_SOURCE.userScope`,
`usage-history.queries.ts:518`).

### Alternatives considered

| Option | Verdict |
| --- | --- |
| **(a) Both sources (chosen, decided 2026-12-16)** | One rule everywhere, and the counts do not change rule when an environment moves to the rollup. The log's golden documents change. |
| (b) The rollup only | Rejected: the log keeps the old rule until every environment has the rollup, so the same jump happens later. |
| Ask ADAS for priced counts and leave failed calls out everywhere | Rejected: it needs an upstream change, and it answers the wrong question, since a failed request is a request. |
| Separate `failedRequests` field | Rejected: a new DTO field that no client asked for. It can be added later without undoing this change. |

## Non-goals

- The sessions route and its documents (S1–S5). They keep counting priced calls until the route moves to its own rollup,
  with the same rule. Until then a budget's sessions can show fewer requests than its history.
- Spend, the token totals, the DTOs' shape, query parameters and unavailable reasons.
- Requests that reached no deployment (for example an unknown deployment name). They stay out, as on the rollup today.
- Merging or reducing the queries (`reduce-usage-history-queries`, which follows this change).
- UI, i18n, RTL, accessibility, loading states: no user-visible string or surface changes.

## Acceptance criteria

- A failed call a budget paid for adds `1` to `requests` in that budget's history and in the totals, and adds no spend
  and no tokens. A refused call adds nothing there. Both hold on the rollup and on the log.
- For the same calls, the rollup and the log give the same `totals.requests` and `daily[].requests` in the whole
  history, in every budget history and in the totals.
- A model, root or client with only failed calls is listed with spend `0`, and never takes a top-10 place from one with
  spend.
- Spend in every figure is the same as before, in every scope and on both sources.
- Only the golden documents listed in design.md D7 change. The token and sessions documents do not.
- The README, the DTO descriptions and the spec no longer say that failed calls are left out or that an exact count needs
  a priced count from ADAS.
- On dev, one user's month is compared before and after: request counts differ only by calls without a price, and spend is
  equal.

## Rollback / compatibility

Not breaking for the API: same operations, types and reasons. The figures change as listed above. There is no stored
state, flag or migration, so reverting the commit restores today's figures at once.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `user-usage-history`: request counts of budget histories, the totals and the log's whole history include calls without
  a price. Entries and days without spend are defined, and so is the latest counted request. The fixed documents lose the
  price condition, except the token totals and the sessions documents.
  Nine requirements are replaced under new names instead of modified, because some of their scenarios now state the
  opposite and OpenSpec does not let a modified requirement drop a scenario. epam/ai-dial-chat#10162 did the same.

## Impact

- **Code:** `apps/chat-api/src/usage-history/queries/usage-history.queries.ts` (three scopes and their comments), and the
  descriptions in `dto/user-usage-history-response.dto.ts` and `dto/user-usage-totals-response.dto.ts`. No logic change in
  the services. In the mappers, a real entry named `other` no longer gives its top-10 place to one without spend, and a
  totals row of nulls reads as zero.
- **Tests:** two golden files, the query, mapper, service and totals specs, and one small query evaluator for tests
  (design.md D6).
- **OpenAPI:** descriptions only, regenerated with `npm run openapi`. `getUserUsageHistory` and `getUserUsageTotals` keep
  their types. The repository's frontend does not call either.
- **Docs:** the counting notes of `apps/chat-api/README.md`.
- **Order:** before `reduce-usage-history-queries`, which rewrites the same documents.
- **Shared libs, i18n, environment variables, feature flags:** none.
