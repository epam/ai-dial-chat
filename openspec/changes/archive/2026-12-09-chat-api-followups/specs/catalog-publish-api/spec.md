## ADDED Requirements

### Requirement: Publish service specs are organized per concern

The `PublishService` cases SHALL live in per-concern spec files in `apps/chat-api/src/publish/tests/`, with shared helpers in `apps/chat-api/src/publish/tests/publish-service.fixtures.ts`:

| File | Describe blocks |
| --- | --- |
| `publish.service.publish-request.spec.ts` | `PublishService` › `publish`: request shape, rules, credentials, versions, icons |
| `publish.service.publish-target.spec.ts` | `PublishService` › `publish`: target folder and URL encoding, Core errors, `when Core rejects because the target exists` |
| `publish.service.check-target.spec.ts` | `PublishService` › `checkPublishTarget` |
| `publish.service.dependencies.spec.ts` | `PublishService, publishing an application with its dependencies` |

Every function the fixtures module exports SHALL declare its return type. Splitting SHALL NOT drop, rename or weaken a case.

#### Scenario: Publish spec names are unchanged by the split

- **WHEN** the sorted full test names of the four files are compared with those of the former `publish.service.spec.ts`
- **THEN** both lists are identical, and each file passes when run alone
