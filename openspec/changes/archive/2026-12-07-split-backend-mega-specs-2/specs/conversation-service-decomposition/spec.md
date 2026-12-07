## ADDED Requirements

### Requirement: Conversation lifecycle service specs are organized per concern

The cases of `ConversationLifecycleService` SHALL live in per-method spec files in `apps/chat-api/src/conversations/lifecycle/tests/`:

| File | Cases |
| --- | --- |
| `conversation-lifecycle.create.spec.ts` | `createConversation`, and its upstream error case |
| `conversation-lifecycle.duplicate.spec.ts` | `duplicateConversation`, and its nested-deployment-path case and upstream error case |
| `conversation-lifecycle.delete.spec.ts` | `deleteConversations`, `deleteAllConversations`, and the single-delete path-encoding case and upstream error case |
| `conversation-lifecycle.rename.spec.ts` | `renameConversation`: saving in place, conflicts, missing conversation, its upstream error case, and keeping the read state of a read chat |

Each file SHALL wrap its blocks in `describe('ConversationLifecycleService', …)`.

Two describes cover several methods: `encoded conversation resource paths — mutations` and `DIAL SDK error status propagation`. They are cut by the method each case calls. Each slice SHALL keep the describe name and its local setup, so full test names are unchanged.

`conversation-lifecycle.fixtures.ts` SHALL hold the shared constants and the service harness. Every function it exports SHALL declare its return type.

Splitting SHALL NOT drop, rename or weaken a case. The four files together execute 71 tests.

#### Scenario: Case count and names survive the split

- **WHEN** the four `conversation-lifecycle.*.spec.ts` files run with the JSON reporter
- **THEN** they execute 71 tests, all passing, and the sorted list of full test names equals the one recorded from the former single `conversation-lifecycle.service.spec.ts`

#### Scenario: A cross-method case lands in its method's file

- **WHEN** a case under `DIAL SDK error status propagation` calls `service.renameConversation`
- **THEN** it lives in `conversation-lifecycle.rename.spec.ts` under `ConversationLifecycleService › DIAL SDK error status propagation`
