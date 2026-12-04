## ADDED Requirements

### Requirement: Conversation streaming service specs are organized per concern

The cases of `ConversationStreamingService` SHALL live in per-concern spec files in `apps/chat-api/src/conversations/streaming/tests/`:

| File | Cases |
| --- | --- |
| `conversation-streaming.recovery.spec.ts` | background recovery with the background flag off, `saveClientConversation` |
| `conversation-streaming.routing.spec.ts` | `streamCompletion`: hidden model, forwarded headers, Responses API routing, background start and eligibility |
| `conversation-streaming.payload.spec.ts` | `streamCompletion`: the DIAL Core payload (status messages, custom fields) |
| `conversation-streaming.responder.spec.ts` | `streamCompletion`: stream errors, SSE relay, finalization and terminal writes |
| `conversation-streaming.annotations.spec.ts` | `streamCompletion — customViewState annotation pool` |
| `conversation-streaming.registry-races.spec.ts` | `streamCompletion — cross-layer races against the real registry` |
| `conversation-streaming.foreground-lock.spec.ts` | `streamCompletion — foreground generation lock` |

Each file SHALL wrap its blocks in `describe('ConversationStreamingService', …)`. A slice of the cut `streamCompletion` describe keeps that describe name, so full test names are unchanged. Shared constants, factories and the outer setup SHALL live in `conversation-streaming.fixtures.ts`, and every function it exports SHALL declare its return type.

Splitting SHALL NOT drop, rename or weaken a case. The seven files together execute 107 tests.

#### Scenario: Case count and names survive the split

- **WHEN** the seven `conversation-streaming.*.spec.ts` files run with the JSON reporter
- **THEN** they execute 107 tests, all passing, and the sorted list of full test names equals the one recorded from the former single `conversation-streaming.service.spec.ts`

#### Scenario: Each file passes alone

- **WHEN** any one of the seven files runs on its own
- **THEN** all of its cases pass
