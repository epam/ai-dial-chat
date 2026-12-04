## ADDED Requirements

### Requirement: App config service specs are organized per concern

The cases of `AppConfigService` SHALL live in per-concern spec files in `apps/chat-api/src/app-config/tests/`:

| File | Cases |
| --- | --- |
| `app-config.service.client-config.spec.ts` | `getClientConfig` fields other than served application identifiers, catalog creation permissions and the caching and ordering cases |
| `app-config.service.served-applications.spec.ts` | `getClientConfig` › served application identifiers |
| `app-config.service.client-config-caching.spec.ts` | `getClientConfig` caching per role set, resolution and key order, and value mapping |
| `app-config.service.catalog-permissions.spec.ts` | `getClientConfig` › `catalogCreationPermissions` |
| `app-config.service.flags.spec.ts` | `isEnabled`, `resolveValue`, deployment role gate |
| `app-config.service.managed.spec.ts` | managed classification, managed view capture |

A slice of the cut `getClientConfig` describe SHALL keep the `AppConfigService › getClientConfig` chain, so full test names are unchanged. Shared constants and the service factory SHALL live in `app-config-service.fixtures.ts`, and every function it exports SHALL declare its return type.

Splitting SHALL NOT drop, rename or weaken a case. The six files together execute 192 tests.

#### Scenario: Case count and names survive the split

- **WHEN** the six `app-config.service.*.spec.ts` files run with the JSON reporter
- **THEN** they execute 192 tests, all passing, and the sorted list of full test names equals the one recorded from the former single `app-config.service.spec.ts`
