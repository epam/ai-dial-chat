# Design

## Context

See proposal.md (Why, Problem). What shapes the approach:

- **Additive measures.** Every measure of `user_usage_hourly` can be summed over any subset of its keys: `spend` is a
  decimal, `requests` and `calls` are counts. So a day, a group and the window are sums of (day, group) rows.
- **The source descriptor.** Builders take a `UsageSource`. `LOG_SOURCE` and `HOURLY_SOURCE` hold what differs, and the log
  goldens pin the log documents.
- **The page.** DIAL Analytics answers at most 1000 rows. On dev the (day, root) and the (day, client) pairs of every user
  over 31 dates fit with room to spare, so a full page is the exception.
- **What was measured.** On dev each query of a history, a (day, root) query included, answered about as fast as a one-hour
  aggregate. The rows are the caller's own key range, so a scan adds almost nothing to a round trip.
- **The release.** The change has to apply to `release-1.4` without conflicts.

## Goals / Non-Goals

**Goals:**

- One place that ranks, folds, rounds and builds the body, whichever queries supplied the rows.
- Today's queries stay in use as the fallback, so they stay tested.

**Non-Goals:**

- Combining queries on the log path, although some of its figures add up too: its documents stay byte-identical.
- New configuration. The page limit and the cap of four are constants.

## Decisions

### D1. Three combined documents, on the rollup only

| | Reads | Replaces |
| --- | --- | --- |
| **H1** `buildDailyGroupsQuery` | day, group, spend text, requests; grouped and sorted by day, then group | Q1, Q2, Q3, Q5 |
| **H2** `buildDailyClientsQuery` | day, client type, spend text, requests; grouped and sorted by day, then client | Q4, Q8 |
| **H3** `buildServedModelsQuery` | Q6 without its `in` conjunct, the same columns and order | Q6 |

Each asks for 1000 rows (`COMBINED_PAGE_LIMIT`) and has the filter of the queries it replaces: the window bounds, the own
rows, then the scope's conjuncts (`countedScope`). The group is `groupField(budget, source)`, so one builder serves the
whole history and every breakdown mode, for a period and for a range. No combined document names a top-ten list, so none
waits for another answer. None reads a column that `hourlyHistoryFields` does not already require, so the choice of the
source does not change.

`UsageSource` gets a flag, `hasCombinedReads`, `true` on `HOURLY_SOURCE` only, and the service branches on it. The builders
read `HOURLY_SOURCE` themselves: it is their only legal source, so it is not a parameter that a caller could get wrong
(changed in review, 2026-12-17).

Alternative: branch on `source === HOURLY_SOURCE`. Rejected: the descriptor is where the two sources differ today
(`hasLatestRequest`).

### D2. One assembly, two ways to fill it

`buildAvailableHistory` both parses the answers and builds the body. It is split where its parsing ends:

- **Figures.** A typed value with the daily totals per date, the ranking (`DeploymentRanking`), the top groups per date, the
  rows without a root per date, the served models and the client breakdown.
- **From separate queries.** Today's parsing, unchanged, for the log path and for a fallback.
- **From combined rows.** H1's rows are added up per date, per group and per (date, group). The group of rows without a root
  is the value `noRootValue`, as in `rankDeployments`. The ranking goes through the same sort and `selectTopDeployments`.
  Only the listed groups are kept per date, because `other` is the day minus what is listed.
- **Body.** Today's code from there on, for both.

H2's rows are added up per client, then go through the steps of `mapClientSplit` and `selectTopClients`, with `''` and null
read as `unknown` before adding. Sums stay in `BigInt` until the one rounding per output value, so the order of adding
cannot change a figure.

H3's rows are filtered by root first and parsed after: rows of a root that is not listed, of a reserved name or without a
root are skipped. Today they are not read at all, so they must not be able to fail the history either.

Alternative: write the combined rows back as answers of Q1-Q3 and Q5 and call today's mapper as it is. Rejected: smaller, but
it turns numbers into text and back, and hides that the two paths differ.

### D3. The top-ten rules stay as they are

Both paths call the same selectors, so both keep two different rules for an entry without spend:

- **Outside a root breakdown** (`topWithoutReserved`): a place freed by a real entry named `other` goes only to an entry with
  spend.
- **In a root breakdown**, which the whole history on the rollup also uses: a real root named `other` or `unattributed` is
  never listed, and the next root takes its place even without spend.

Making the second rule follow the first would change responses, so it is not part of this change. The specification gets a
scenario for it, since the equality of both paths depends on it.

### D4. A full page falls back, each part on its own

A combined answer with at least `COMBINED_PAGE_LIMIT` rows is not mapped at all:

| Full | Then |
| --- | --- |
| H1 | Q1 and Q2 together, then Q3 and, as today, Q5. H3, if it fits, is filtered by the roots Q2 ranks |
| H2 | Q4, then Q8 |
| H3 | Q6 for the listed roots, once H1 or Q2 has named them. Its own full page still gives a root's `other`, as today |

Q4 lists at most `CLIENT_SPLIT_LIMIT` (100) client types, and the body must not depend on the path, so `byClient` keeps the
first 100 of H2's. H2 does not fall back for that: its rows are complete, and the separate queries would only return the
same list, cut (changed in review, 2026-12-17). One line names the query that was full. It is at `log`, the production
default, because such a request costs up to three times the calls.

The worst case, every part full in `root_nested`, is twelve calls in four steps: the schema; H1, H2, H3 and Q7; Q1, Q2 and
Q4; Q3, Q5, Q6 and Q8.

### D5. Failures keep their reasons

H1 and H3 are now in flight together, and the own-rows rule depends on which query is refused first. The service therefore
waits for H1 before it looks at H3's outcome, whichever answers first:

- **H1 fails.** The reason is that of Q1 and Q2 today: a `400` means DIAL Analytics cannot run the own-rows filter, so
  `forbidden`.
- **H1 succeeds, H3 fails.** The reason is that of Q6 today: a `400` is a defect of the BFF, so `unavailable`. When no root
  is listed by name, Q6 is not sent today, so a failed or malformed H3 is ignored then (fixed in review, 2026-12-17). A
  full H1 always lists a root, since at most three of its rows a date name none, so the history then fails before any
  separate query is sent (PR review, 2026-12-18).
- **A query of the fallback fails.** H1 has run the own-rows filter, so a `400` is `unavailable`.
- **H2 or its fallback fails.** `byClient` and `daily[].byClient` are left out with today's `warn`. A malformed row still
  makes the history `unavailable`, and so does a defect of the BFF in reading the rows, logged under its own error name,
  not as a malformed row (PR review, 2026-12-18).
- **Q7.** Unchanged.

H3's promise, and that of the client breakdown, get their handler when they are created, so a rejection that comes
before H1's answer is never unhandled.

### D6. Calls and the limiter

After the schema read the request sends H1, H3 (in `root_nested`), H2 and Q7: at most four, so none waits for a slot. A
fallback uses the same limiter.

`UsageSessionsService` creates one `createAnalyticsCallLimiter(ANALYTICS_REQUEST_CONCURRENCY)` per request and runs the
schema read and S1-S5 through it. Only a window that needs four or more day-bounds ranges beside the MCP count ever waits.
The limiter wraps the SDK call, and the transport arms `ANALYTICS_TIMEOUT_MS` inside that call, so a waiting call is not
timed. The MCP count is sent first, as today.

Alternative: one limiter per process. Rejected for the reasons of
`openspec/changes/archive/2026-12-16-read-usage-from-hourly-rollup/design.md` (D7): one user's page would delay every other.

### D7. Tests

- **Old against new.** A helper in `usage-history-service.fixtures.ts` wraps `adasWithCalls` and answers every combined
  document with a full page. The same calls through both handlers must give an equal body, so one comparison covers the
  mapping and the fallback.
- **The evaluator.** `usage-query-evaluator.ts` runs the combined documents as they are. Its `to_string` renders a small sum
  as `1e-7`, which the mapper rightly refuses, so the rounding cases need it to write a plain decimal. Nothing else in it
  changes.
- **Goldens.** A new file, `usage-combined.queries.golden.json`, holds H1-H3 for a month and for a range. No existing golden
  is edited, so `git diff` on them is the check.

### D8. Authorization, caching, flags

No new route, guard, role, flag or environment variable. Every call keeps the caller's own bearer token, every document keeps
the own-rows predicate, and the responses stay `Cache-Control: private, no-store`.

## Risks / Trade-offs

- [The root's figures and its served models are now read at the same moment, not one after the other, so a refresh of the
  rollup in between can leave `servedBy` slightly below its root as well as above] → Accepted. The next request is
  consistent, and the specification says so.
- [A user with more than 999 (day, group) pairs waits for one answer that is thrown away and one more step] → Rare on the
  data seen: no dev user comes near it by root. By deployment (a budget in `model`) only one user was counted. The `log`
  line shows how often it happens.
- [A combined answer is larger than any single answer it replaces] → It holds at most 1000 short rows.
- [The gain depends on the distance to DIAL Analytics. Where the BFF runs beside it, one step less saves little time] → The
  number of calls still halves, which is what its connection pool sees.
- [The sessions limit can slow a very busy window, whose five ranges and MCP count no longer start together] → At most two
  calls wait for one slot each. If every call takes nearly `ANALYTICS_TIMEOUT_MS`, such a request takes up to four times
  that, not three, as a history with a full page does. A caller with a timeout of its own has to allow for it.
- [A read that waits for a slot is still sent when another one has already failed] → Accepted. The calls are those that
  were sent at once before, so nothing is added. Cancelling them belongs in the limiter all usage routes share.
- [The history half has no effect where the rollup is not granted] → Expected. Those requests read the log as before.

## Migration Plan

1. Merge to `development`. No configuration and no grant changes.
2. On dev, compare one user's figures and timings before and after (task 5.3).
3. Cherry-pick to `release-1.4` and cut a patch release, each on explicit approval.

Rollback: revert the commit. There is no state to migrate.
