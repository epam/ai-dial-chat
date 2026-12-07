## ADDED Requirements

### Requirement: Share invitation service specs are organized per concern

The cases of `ShareInvitationService` SHALL live in per-concern spec files in `apps/chat-api/src/share/invitation/tests/`:

| File | Describe blocks |
| --- | --- |
| `share-invitation.create-link.spec.ts` | `createShareLink`, `createShareLink — invitation expiry` |
| `share-invitation.attached-prompts.spec.ts` | `createShareLink — application attached prompts` |
| `share-invitation.accept.spec.ts` | `acceptInvitation` |

Each file SHALL wrap its blocks in `describe('ShareInvitationService', …)` with the outer `beforeEach`, so full test names are unchanged.

`share-invitation.fixtures.ts` SHALL hold the service factory and the response helpers. Every function it exports SHALL declare its return type.

Splitting SHALL NOT drop, rename or weaken a case. The three files together execute 58 tests.

#### Scenario: Case count and names survive the split

- **WHEN** the three `share-invitation.*.spec.ts` files run with the JSON reporter
- **THEN** they execute 58 tests, all passing, and the sorted list of full test names equals the one recorded from the former single `share-invitation.service.spec.ts`
