# Proposal

## Why

A budget's history and sessions are narrowed by its policy path, but a policy path does not identify a budget over time.
When an administrator points an assignment at another policy, DIAL Core's spend counter carries on, while the history
loses every call made before the change (epam/ai-dial-chat#10342). The two figures then disagree on the same page.

## Problem

- `GET /api/v1/user/usage/history` and `GET /api/v1/user/usage/sessions` take only `costObject` with `policy`. The filter is
  `budget_cost_object`, `budget_policy` and `budget_outcome = 'paid'` (`budgetPredicates`,
  `apps/chat-api/src/usage-history/queries/usage-history.queries.ts:442`).
- DIAL Core keeps the counter per budget instance: the assignment, or the policy itself when it applies by itself. It
  logs the assignment's instance id as `spending_limits.assignment`, and DIAL Analytics (ADAS) stores it in
  `dial_usage_log.budget_assignment`. The BFF does not read that column.
- `GET /api/v1/user/budgets` already gives clients the instance id, as `budget`
  (`apps/chat-api/src/user-budgets/dto/user-budgets-response.dto.ts:105`).

## What Changes

- **New optional parameter `budget`** on both routes: the instance id, as `budget` of a `GET /user/budgets` entry. It
  narrows every figure to the paid rows whose assignment is that id, or which have no assignment and whose policy is
  that id (a self-applying policy).
- **Not with the pair.** `budget` together with `costObject` or `policy` is a `400`.
- **Source.** With `budget`, the history reads the hourly rollup only when the caller's schema of it lists
  `budget_assignment`. Otherwise it reads `dial_usage_log`. There is no new setting.
- **Missing column.** When the caller's schema of `dial_usage_log` does not list the column either, the answer is
  `budget_unsupported`, so a client can fall back to `costObject` with `policy`.
- **Echo.** The response's `budget` object holds the instance id as `budget.budget`. `costObject` and `policy` are there
  only when the request named them, so they become optional in the two response schemas. For a TypeScript consumer of the
  generated client this is a type change (see "The echo" below); no response to an existing request changes.
- Requests without `budget` send the same documents, byte for byte, and do not need the new column.

## Solution

One new condition beside the existing one, chosen by what the request named. It stands where the three budget predicates
stand today, so every document of both routes gets it. Discovery learns one more column. The model to follow is the
existing pair: `budgetPredicates`, `hourlyHistoryFields` and the `budget_unsupported` step of both services.

### Decisions

**`budget` together with `costObject` and `policy`: not allowed (`400`).** One request then has one meaning.

| Option | Verdict |
| --- | --- |
| **`400` (chosen)** | No precedence to document or test. A client that has both values picks one. Allowing it later breaks nobody. |
| Accept both and let `budget` win | Rejected: a server would silently ignore two parameters, and the echo would have to say which one counted. |
| Accept both and require all conditions | Rejected: it brings the fault back, because the policy condition drops the calls made before the change. |

**The echo: inside the existing `budget` object, as `budget.budget`.** The field has the name of the parameter and of the
field in `GET /user/budgets`.

| Option | Verdict |
| --- | --- |
| **Inside `budget`; `costObject` and `policy` optional (chosen)** | One place says what the response is narrowed to, and `breakdown` stays where it is. In the generated client `costObject: string` and `policy: string` become `costObject?: string` and `policy?: string` in `UsageHistoryBudgetDto` and `UsageSessionsBudgetDto`. A strict TypeScript consumer that reads them as strings must add a check when it takes the new client. At run time nothing changes for a request with the pair: both are always sent. |
| A separate field, such as a top-level `budgetInstance: { budget, breakdown }`, with no `budget` | Keeps both fields required, so no consumer has to touch its types. Rejected: the same fact then has two places, `breakdown` is defined twice, and a client that tests `budget` to see whether a history is narrowed would take this one for the whole history. |
| Look up and echo the cost object and policy too | Rejected: the policy can have changed within the window, so there is no one right value. |

No consumer of these types exists in this repository. If a consumer cannot accept the optional fields, the second option
is the fallback. It changes only the two response DTOs, the two mappers and their tests.

**Alternatives to the parameter itself.** Filtering by cost object alone mixes the budgets of one cost object. Having the
BFF look up every policy an assignment has had is not possible from what DIAL Core's budget routes return.

## Non-goals

- The spend totals route. It counts all budgets together and takes no budget.
- Changes in DIAL Core or ADAS. The rollup's column is epam/ai-dial-analytics#133.
- Client changes, and deprecating `costObject` with `policy`.
- A release-branch backport. It is a separate step; this change is kept small for it.
- UI, i18n, RTL, accessibility, loading states: no user-visible string or surface changes.

## Acceptance criteria

- A history and a sessions page by `budget` include the calls an assignment paid for both before and after its policy
  changed. By `costObject` with the new `policy` they still include only the later ones.
- A self-applying policy is found by its policy path. Calls of another assignment of the same policy, of another budget
  in the same cost object, and calls no budget paid for are in no figure.
- The history reads the rollup when its schema lists `budget_assignment`, and the log otherwise. When the log's schema
  does not list it either, both routes answer `budget_unsupported`, run no query, and log one `warn` that names the column
  and the grant.
- `budget` empty, longer than 1024 characters, repeated, or together with `costObject` or `policy` is a `400` with no call
  to ADAS.
- The three existing golden files are unchanged. New golden documents cover `budget` on the log, the rollup and the
  sessions route.
- The README tells operators when to grant `budget_assignment` on each table, and what to check first.
- On dev, for a budget whose policy never changed, `budget` and `costObject` with `policy` give equal figures.

## Rollback / compatibility

The parameter is optional, so no existing request changes. Reverting the commit removes it at once; there is no stored
state, setting or migration. A BFF without this change answers `budget` with `400`, as any unknown parameter, so a client
that talks to servers of both versions must handle that as well as `budget_unsupported`.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `user-usage-history`: the history and sessions routes accept a budget instance. New requirements define its rows, the
  conditions in the documents, validation, the read source and the API contract. Six existing requirements are modified:
  what the response echoes (both routes), the sessions parameters, the rows a session counts, `budget_unsupported`, and
  the values that may vary in a document.

## Impact

- **Code:** `apps/chat-api/src/usage-history/`: `queries/usage-history.queries.ts`, `usage-analytics.ts`, the two services,
  the two mappers (echo only), the two controllers, the two query DTOs and the two response DTOs.
- **Tests:** one new spec with one new golden file, small extensions of the query evaluator and the service fixtures, and
  new cases in the existing specs.
- **OpenAPI:** one optional parameter on `getUserUsageHistory` and `getUserUsageSessions`, one new optional field and two
  fields made optional in `UsageHistoryBudgetDto` and `UsageSessionsBudgetDto`. Regenerated with `npm run openapi`.
- **Docs:** `apps/chat-api/README.md` and two route rows of `docs/architecture.md`.
- **Operators:** nothing to do for existing requests. `budget` needs a new column in the grant (design.md, Migration Plan).
- **Shared libs, i18n, environment variables, feature flags:** none.
