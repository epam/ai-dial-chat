## ADDED Requirements

### Requirement: App config service specs are organized per concern

The cases of `AppConfigService` SHALL live in per-concern spec files in `apps/chat-api/src/app-config/tests/`:

| File | Cases |
| --- | --- |
| `app-config.service.client-config.spec.ts` | `getClientConfig` fields other than served application identifiers and catalog creation permissions |
| `app-config.service.served-applications.spec.ts` | `getClientConfig` › served application identifiers |
| `app-config.service.catalog-permissions.spec.ts` | `getClientConfig` › `catalogCreationPermissions` |
| `app-config.service.flags.spec.ts` | `isEnabled`, `resolveValue`, deployment role gate |
| `app-config.service.managed.spec.ts` | managed classification, managed view capture |

A slice of the cut `getClientConfig` describe SHALL keep the `AppConfigService › getClientConfig` chain, so full test names are unchanged. Shared constants and the service factory SHALL live in `app-config-service.fixtures.ts`, and every function it exports SHALL declare its return type.

Splitting SHALL NOT drop, rename or weaken a case. The five files together execute 192 tests.

#### Scenario: Case count and names survive the split

- **WHEN** the five `app-config.service.*.spec.ts` files run with the JSON reporter
- **THEN** they execute 192 tests, all passing, and the sorted list of full test names equals the one recorded from the former single `app-config.service.spec.ts`
