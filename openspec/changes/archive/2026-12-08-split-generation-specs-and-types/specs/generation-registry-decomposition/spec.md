## ADDED Requirements

### Requirement: Registry specs are organized per concern

The `ConversationGenerationService` cases SHALL live in per-concern spec files in `apps/chat-api/src/conversations/generation/tests/`, with shared constants and helpers in `apps/chat-api/src/conversations/generation/tests/conversation-generation.fixtures.ts`:

| File | Describe blocks |
| --- | --- |
| `conversation-generation.lifecycle.spec.ts` | `hasLocalForegroundGeneration`, `register`, `owner isolation`, `attach`, `seedAssembledMessage / applyChunk`, `getCancellation / getAssembledMessage`, `complete`, `error`, `abort`, `a present entry is always a conflict` |
| `conversation-generation.shutdown-and-stop.spec.ts` | `shutdown flush of foreground entries`, `storage-authorized Stop` |
| `conversation-generation.expiry.spec.ts` | `stale expiry cancels, never removes`, `max-duration timeout`, `preparation-phase entries`, `abandoned preparation — subscriber release without ownership release` |
| `conversation-generation.finalization.spec.ts` | `finalization bound — subscriber release without ownership release`, `attach after the finalization bound` |
| `conversation-generation.subscribers.spec.ts` | `a throwing terminal listener does not block other listeners or cleanup`, `many concurrent attach subscribers`, `race matrix — overlapping cleanup paths settle an entry exactly once` |
| `conversation-generation.diagnostics.spec.ts` | `log redaction`, `generation memory diagnostics` |
| `conversation-generation.characterization.spec.ts` | `registry timing and bookkeeping characterization` |

Every block except the characterization block SHALL stay nested in `describe('ConversationGenerationService', …)` with the same `beforeEach`/`afterEach`, so full test names are unchanged. Every function the fixtures module exports SHALL declare its return type. Splitting SHALL NOT drop, rename or weaken a case.

#### Scenario: Each registry spec file passes alone

- **WHEN** any one of the seven files runs on its own
- **THEN** all of its cases pass, without relying on state set by another file

#### Scenario: Test names are unchanged by the split

- **WHEN** the sorted full test names of the seven files are compared with those of the former `conversation-generation.service.spec.ts`
- **THEN** both lists are identical

## MODIFIED Requirements

### Requirement: The generation registry is a facade over two plain-class collaborators

`ConversationGenerationService` (`apps/chat-api/src/conversations/generation/conversation-generation.service.ts`) SHALL be the generation registry's only Nest provider and its only public surface. Code outside the registry SHALL call only the service and import only the service's exports.

The registry's public enums and interfaces (`GenerationStatus`, `GenerationLifecycleState`, `GenerationCancelReason`, `GenerationLease`, `GenerationCancellation`, `GenerationTerminalEvent`, `GenerationAttachment`) SHALL be declared in `apps/chat-api/src/conversations/generation/generation-registry.types.ts`, and the service SHALL re-export each of them, so code outside the registry keeps importing them from the service. The injection token `GENERATION_SHUTDOWN_FLUSH_MS`, the defaults `DEFAULT_MAX_GENERATION_DURATION_MS` and `DEFAULT_GENERATION_FINALIZE_TIMEOUT_MS`, and the internal entry type SHALL stay in the service.

The service SHALL construct, in its constructor, one `GenerationLeaseStore` (`apps/chat-api/src/conversations/generation/generation-lease-store.ts`) and one `GenerationExpiryScheduler` (`apps/chat-api/src/conversations/generation/generation-expiry-scheduler.ts`). It SHALL hold them in private fields. Neither class SHALL be a Nest provider, be registered in `ConversationModule`, inject anything, or be shared between service instances.

#### Scenario: Each service instance owns its own registry

- **GIVEN** two `ConversationGenerationService` instances built with `new` from the same config
- **WHEN** both register the same owner key and path
- **THEN** both registrations succeed, because each instance owns a separate `GenerationLeaseStore`

#### Scenario: Registry types are re-exported by the service

- **WHEN** a module outside the registry imports `GenerationStatus` or `GenerationLease` from `conversation-generation.service`
- **THEN** it receives the enum object and the type declared in `generation-registry.types.ts`, and no import outside `apps/chat-api/src/conversations/generation/` names `generation-registry.types`
