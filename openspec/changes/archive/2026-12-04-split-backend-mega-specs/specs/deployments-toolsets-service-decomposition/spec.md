## ADDED Requirements

### Requirement: Deployments details service specs are organized per concern

The cases of `DeploymentsDetailsService` SHALL live in per-concern spec files in `apps/chat-api/src/deployments/details/tests/`:

| File | Describe blocks |
| --- | --- |
| `deployments-details.limits-usage.spec.ts` | `getDeploymentConfiguration`, `getDeploymentLimits`, `getDeploymentUsage`, `getUserLimits`, `getUserUsage` |
| `deployments-details.details.spec.ts` | `getDeploymentDetails`, `getDeploymentInterfaces` |
| `deployments-details.invalidation.spec.ts` | `getDeploymentDetails invalidation races` |

Each file SHALL wrap its blocks in `describe('DeploymentsDetailsService', …)`. The service factory and response helpers SHALL live in `deployments-details.fixtures.ts`, and every function it exports SHALL declare its return type.

Splitting SHALL NOT drop, rename or weaken a case. The three files together execute 120 tests.

#### Scenario: Case count and names survive the split

- **WHEN** the three `deployments-details.*.spec.ts` files run with the JSON reporter
- **THEN** they execute 120 tests, all passing, and the sorted list of full test names equals the one recorded from the former single `deployments-details.service.spec.ts`
