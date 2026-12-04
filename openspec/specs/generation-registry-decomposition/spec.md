# generation-registry-decomposition Specification

## Purpose

Defines how `ConversationGenerationService` delegates lease bookkeeping to `GenerationLeaseStore` and expiry timing to `GenerationExpiryScheduler` while keeping its public API, lifecycle transitions, logs and gauge, and which invariants and tests guard that split.

## Requirements
### Requirement: The generation registry is a facade over two plain-class collaborators

`ConversationGenerationService` (`apps/chat-api/src/conversations/generation/conversation-generation.service.ts`) SHALL remain the generation registry's only Nest provider and its only public surface. Its file, class name, constructor signature, `@Optional()` `GENERATION_SHUTDOWN_FLUSH_MS` injection and `OnModuleDestroy` hook SHALL be unchanged. Every public method and every exported name SHALL also be unchanged, including `GenerationStatus`, `GenerationLifecycleState`, `GenerationCancelReason`, `GenerationLease`, `GenerationCancellation`, `GenerationTerminalEvent`, `GenerationAttachment`, `DEFAULT_MAX_GENERATION_DURATION_MS`, `DEFAULT_GENERATION_FINALIZE_TIMEOUT_MS` and `GENERATION_SHUTDOWN_FLUSH_MS`. So `ConversationModule`, `ConversationStreamingService`, `ConversationCompletionsResponder`, `BackgroundGenerationService`, `GenerationPreparation` and `ForegroundGenerationLock` need no change.

The service SHALL construct, in its constructor, one `GenerationLeaseStore` (`apps/chat-api/src/conversations/generation/generation-lease-store.ts`) and one `GenerationExpiryScheduler` (`apps/chat-api/src/conversations/generation/generation-expiry-scheduler.ts`). It SHALL hold them in private fields. Neither class SHALL be a Nest provider, be registered in `ConversationModule`, inject anything, or be shared between service instances.

#### Scenario: Injectors compile and run unchanged

- **WHEN** the split is complete
- **THEN** no file outside `apps/chat-api/src/conversations/generation/` changes, and every importer of `conversation-generation.service` resolves the same names

#### Scenario: Each service instance owns its own registry

- **GIVEN** two `ConversationGenerationService` instances built with `new` from the same config
- **WHEN** both register the same owner key and path
- **THEN** both registrations succeed, because each instance owns a separate `GenerationLeaseStore`

### Requirement: The lease store owns key and operation-identity bookkeeping only

`GenerationLeaseStore` SHALL own:

- the registry map keyed by `` `${ownerKey}::${path}` ``;
- the index from internal operation identity to entry;
- the operation-identity counter, which starts at 1 and increments by one per minted identity;
- the `GenerationEntry` record type.

It SHALL expose these operations:

- check whether a key is occupied;
- find an entry by key, by internal operation identity, and by lease;
- mint the next operation identity;
- insert an entry into both maps, registry map first;
- remove an entry: delete its key only if the key still maps to that same entry, then delete its operation-identity index entry;
- iterate live entries, and return a snapshot array of them.

Iteration SHALL use the registry map's insertion order.

The store SHALL NOT read or write an entry's lifecycle state, cancellation reason, subscribers, timers or runtime tracking, and SHALL NOT log. `ConversationGenerationService.register` SHALL mint an identity only after the conflict check passes, so a rejected registration consumes no identity.

#### Scenario: A rejected registration consumes no operation identity

- **GIVEN** a generation is registered and holds operation identity N
- **WHEN** a second `register` for the same key is rejected with 409 and a third `register` for another key is admitted
- **THEN** the third lease's operation identity is N + 1

#### Scenario: Removal never frees a key held by a different entry

- **GIVEN** an entry was removed from the store and a new entry now occupies its key
- **WHEN** removal is requested again for the first entry
- **THEN** the new entry keeps the key, and only the first entry's operation-identity index entry is affected

### Requirement: The expiry scheduler owns timing and timers without changing their semantics

`GenerationExpiryScheduler` SHALL own:

- the maximum generation duration, the finalization bound and the shutdown flush bound, as the service resolves them;
- the stale threshold derived from them as `max(30 minutes, MAX_GENERATION_DURATION_MS) + 1 minute`;
- arming the max-duration timer and the finalization-bound timer through callbacks the service passes in;
- clearing an entry's timers, max-duration first;
- computing the stale cutoff from one `Date.now()` read per sweep;
- racing the pending foreground settlements against the shutdown flush bound, then clearing that bound's timer.

The scheduler SHALL call the global `setTimeout` and `clearTimeout` at the moment of each operation and SHALL NOT capture them at construction, so fake timers installed after the service is constructed still govern every timer. It SHALL NOT introduce any other timer, interval or sweep, SHALL NOT call `unref()` or `ref()` on any timer, SHALL NOT log, and SHALL NOT change an entry's state.

These counts SHALL hold: exactly one timer per admitted entry from `register`, one more for the entry's first `beginFinalizing` call while its resources are not yet released (a repeated call, or one after the release, arms none), and one shutdown flush timer only when at least one foreground entry is pending.

#### Scenario: Timer counts are unchanged

- **GIVEN** fake timers
- **WHEN** a generation is registered, then a conflicting registration is rejected, then `beginFinalizing` is called on the first lease, then it completes
- **THEN** the pending timer count is 1, then 1, then 2, then 0

#### Scenario: The max-duration callback resolves its target when it fires

- **GIVEN** a generation was settled and a replacement registered on the same key with the same client generation id
- **WHEN** the first generation's max-duration callback would fire
- **THEN** it looks up its entry by the operation identity it captured, finds none, and aborts nothing

### Requirement: Lifecycle transitions, terminal delivery, logs and metrics stay in the facade in the same order

`ConversationGenerationService` SHALL keep:

- every lifecycle transition and cancellation-reason write;
- `releaseResources`, `releaseKey`, `settle` and `retainUnsettled`;
- isolated raw-listener terminal delivery;
- every generation-gauge update;
- every log line.

The orders that SHALL be preserved:

- **`register`:** stale sweep, conflict check, identity minting, entry construction with its tracker, arming of the max-duration timer, and finally insertion.
- **Cancellation:** reason, `CancelRequested`, gauge state, abort. Every cancellation entry point (`abort`, `abortByGeneration`, `cancel`, `requestUserStop`, the stale sweep, the max-duration callback, and shutdown for an `Active` entry) SHALL use one private `requestCancellation` that applies these steps in this order. The stale and max-duration warnings SHALL be logged before it runs.
- **Resource release:** the guard, the timers, terminal delivery to each raw listener, then `removeAllListeners`.
- **Key release:** removal from the store, `Released`, `metrics.finish()`, then resolving `settled`.
- **Settlement:** resource release before key release.
- **Shutdown:** for each entry in insertion order, an `Active` entry goes through `requestCancellation` with the shutdown reason; any other entry gets `cancelReason ??= Shutdown` then abort, keeping its state. A background entry then settles at once; a foreground entry has its resources released and its `settled` promise collected. The flush wait runs only when that collection is non-empty. Last, every remaining entry settles.

The stale-expiry, max-duration and abandoned-preparation warnings and the subscriber-notification error SHALL keep their exact text and SHALL be emitted by the service's own `Logger`, whose context is `ConversationGenerationService`.

#### Scenario: Log lines keep their text and context

- **WHEN** a stale entry is expired, a max-duration timer fires on an active entry, or a preparation is abandoned
- **THEN** the warning text is unchanged and the emitting logger's context is `ConversationGenerationService`

#### Scenario: Terminal listeners run before the key is freed

- **GIVEN** an attach subscriber whose terminal listener calls `register` for the same owner and path
- **WHEN** the generation completes
- **THEN** that inner `register` is rejected with 409, because the key is released only after terminal delivery

### Requirement: Behaviour equivalence is proven by frozen tests and prior characterization

The tests of `apps/chat-api/src/conversations/generation/conversation-generation.service.spec.ts` that exist before this change SHALL pass with unchanged names and assertions. So SHALL every other spec that constructs the real service, including `apps/chat-api/src/conversations/streaming/tests/conversation-streaming.registry-races.spec.ts` and `apps/chat-api/src/conversations/streaming/tests/conversation-streaming.foreground-lock.spec.ts`. Characterization tests for the branches no existing test covers SHALL be committed and pass against the unchanged service before any production code moves, and SHALL pass unchanged after each later slice. Each collaborator SHALL have its own co-located unit spec.

#### Scenario: The guard set is unchanged across the move

- **WHEN** the 18 guard spec files are run before and after each production slice
- **THEN** the sorted lists of full test names are identical and every test passes

