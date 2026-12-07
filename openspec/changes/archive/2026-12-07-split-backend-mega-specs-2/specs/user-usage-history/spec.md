## ADDED Requirements

### Requirement: Usage history service specs are organized per concern

The cases of `UsageHistoryService` SHALL live in per-concern spec files in `apps/chat-api/src/usage-history/tests/`:

| File | Describe blocks |
| --- | --- |
| `usage-history.service.availability.spec.ts` | `access`, `available history`, `unavailable states`, `client breakdown` |
| `usage-history.service.budget.spec.ts` | `budget scope`, `budget breakdown modes` |
| `usage-history.service.totals.spec.ts` | `priced rows`, `token totals` |

Each file SHALL wrap its blocks in `describe('UsageHistoryService', …)` with the outer setup, which starts a fake ADAS server, freezes `Date` and spies on the logger. Full test names are therefore unchanged.

`usage-history-service.fixtures.ts` SHALL hold the fake ADAS schemas, queries and request helpers. Every function it exports SHALL declare its return type.

Splitting SHALL NOT drop, rename or weaken a case. The three files together execute 78 tests.

#### Scenario: Case count and names survive the split

- **WHEN** the three `usage-history.service.*.spec.ts` files run with the JSON reporter
- **THEN** they execute 78 tests, all passing, and the sorted list of full test names equals the one recorded from the former single `usage-history.service.spec.ts`
