# generation-registry-decomposition Specification

## Purpose

Defines how `ConversationGenerationService` divides the generation registry between itself and two private plain-class collaborators: `GenerationLeaseStore` for lease bookkeeping and `GenerationExpiryScheduler` for expiry timing. The service keeps every lifecycle transition, terminal delivery, log line and gauge update. It also fixes where the registry's public types live (`generation-registry.types.ts`, re-exported by the service) and how the registry's specs are split per concern.
## Requirements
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

### Requirement: The lease store owns key and operation-identity bookkeeping only

`GenerationLeaseStore` SHALL own:

- the registry map keyed by `` `${ownerKey}::${path}` ``;
- the index from internal operation identity to entry;
- the operation-identity counter, which starts at 1 and increments by one per minted identity.

The store SHALL be generic over the record it holds and SHALL read only that record's key and operation identity. The `GenerationEntry` record type SHALL be declared beside `ConversationGenerationService`, so the store cannot depend on the service and cannot read or write an entry's lifecycle state, cancellation reason, subscribers, timers or runtime tracking. The store SHALL NOT log.

It SHALL expose these operations:

- find an entry by key and by internal operation identity;
- mint the next operation identity;
- insert an entry under its key and its operation identity;
- remove an entry: delete its key only if the key still maps to that same entry, and always delete its operation-identity index entry;
- iterate live entries, and return a snapshot array of them.

Iteration SHALL use the registry map's insertion order. `ConversationGenerationService.register` SHALL mint an identity only after the conflict check passes, so a rejected registration consumes no identity.

#### Scenario: A rejected registration consumes no operation identity

- **GIVEN** a generation is registered and holds operation identity N
- **WHEN** a second `register` for the same key is rejected with 409 and a third `register` for another key is admitted
- **THEN** the third lease's operation identity is N + 1

#### Scenario: Removal never frees a key held by a different entry

- **GIVEN** an entry was removed from the store and a new entry now occupies its key
- **WHEN** removal is requested again for the first entry
- **THEN** the new entry keeps the key, and only the first entry's operation-identity index entry is affected

### Requirement: The expiry scheduler owns timing and timers

`GenerationExpiryScheduler` SHALL own:

- the maximum generation duration, the finalization bound and the shutdown flush bound, as the service resolves them;
- the stale threshold derived from them as `max(30 minutes, MAX_GENERATION_DURATION_MS) + 1 minute`;
- each entry's two timer slots, the max-duration slot and the finalization-bound slot, and every write to them;
- arming the max-duration timer and the finalization-bound timer into those slots, which run callbacks the service passes in;
- clearing an entry's timers;
- computing the stale cutoff from one `Date.now()` read per sweep;
- racing the pending foreground settlements against the shutdown flush bound, then clearing that bound's timer.

The scheduler SHALL work on a narrow slot interface that holds the two handles and the entry's resources-released flag, not on the service's `GenerationEntry`. Each slot SHALL hold at most one handle. Arming a slot SHALL first clear the handle already in it, so a re-armed timer never leaves an earlier one running, and SHALL arm nothing once the entry's resources are released, so no timer outlives the release that should have cleared it. Clearing SHALL clear both handles and empty both slots. The service SHALL NOT assign or clear a timer handle itself.

The scheduler SHALL call the global `setTimeout` and `clearTimeout` at the moment of each operation and SHALL NOT capture them at construction, so fake timers installed after the service is constructed still govern every timer. It SHALL NOT log and SHALL NOT change an entry's lifecycle state, cancellation reason, subscribers or runtime tracking; it reads the resources-released flag but never writes it.

#### Scenario: Re-arming a slot replaces its timer

- **GIVEN** a timer is pending in an entry's finalization-bound slot
- **WHEN** the scheduler arms that slot again
- **THEN** exactly one timer is pending for the slot, and only the latest callback runs when its delay elapses

#### Scenario: A released entry's slots are never armed again

- **GIVEN** an entry's resources were released, which cleared both slots
- **WHEN** the scheduler is asked to arm either slot
- **THEN** no timer is armed and the slot stays empty

#### Scenario: The max-duration callback resolves its target when it fires

- **GIVEN** a generation was settled and a replacement registered on the same key with the same client generation id
- **WHEN** the first generation's max-duration callback would fire
- **THEN** it looks up its entry by the operation identity it captured, finds none, and aborts nothing

### Requirement: Lifecycle transitions, terminal delivery, logs and metrics belong to the facade

`ConversationGenerationService` SHALL own:

- every lifecycle transition and cancellation-reason write;
- `releaseResources`, `releaseKey`, `settle` and `retainUnsettled`;
- isolated raw-listener terminal delivery;
- every generation-gauge update;
- every log line.

The service SHALL apply these orders:

- **`register`:** stale sweep, conflict check, identity minting, entry construction with its tracker, arming of the max-duration timer, and finally insertion.
- **Cancellation:** reason, `CancelRequested`, gauge state, abort. Every cancellation entry point (`abort`, `abortByGeneration`, `cancel`, `requestUserStop`, the stale sweep, the max-duration callback, and shutdown for an `Active` entry) SHALL use one private `requestCancellation` that applies these steps in this order. The stale and max-duration warnings SHALL be logged before it runs. A user Stop (`abort`, `abortByGeneration`, `requestUserStop`) on an entry that shutdown already cancelled is not a second cancellation: it only replaces the shutdown reason with user-stop, with no state, gauge or abort step (`generation-registry`).
- **Resource release:** the guard, the timers, terminal delivery to each raw listener, then `removeAllListeners`.
- **Key release:** removal from the store, `Released`, `metrics.finish()`, then resolving `settled`.
- **Settlement:** resource release before key release.
- **Shutdown:** for each entry in insertion order, an `Active` entry goes through `requestCancellation` with the shutdown reason; any other entry gets `cancelReason ??= Shutdown` then abort, keeping its state. A background entry then settles at once; a foreground entry has its resources released and its `settled` promise collected. The flush wait runs only when that collection is non-empty. Last, every remaining entry settles.

The stale-expiry, max-duration and abandoned-preparation warnings and the subscriber-notification error SHALL be emitted by the service's own `Logger`, whose context is `ConversationGenerationService`.

#### Scenario: Registry warnings come from the facade's logger

- **WHEN** a stale entry is expired, a max-duration timer fires on an active entry, or a preparation is abandoned
- **THEN** the warning is emitted with logger context `ConversationGenerationService`

#### Scenario: Terminal listeners run before the key is freed

- **GIVEN** an attach subscriber whose terminal listener calls `register` for the same owner and path
- **WHEN** the generation completes
- **THEN** that inner `register` is rejected with 409, because the key is released only after terminal delivery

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

