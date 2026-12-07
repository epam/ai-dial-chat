## Purpose

In-memory tracking of active generations per principal+path, enforcing one active generation per conversation and supporting stop, complete, and error transitions. The owner key is opaque to this capability — `generation-principal-ownership` defines how it is derived.
## Requirements
### Requirement: In-memory generation registry keyed by principal and path

`ConversationGenerationService` (`apps/chat-api/src/conversations/generation/conversation-generation.service.ts`) SHALL track generations in an in-memory map keyed by `` `${ownerKey}::${path}` ``, where `ownerKey` is the caller's principal key as defined by `generation-principal-ownership` — the cookie session id for a cookie-authenticated caller, and the verified `providerId`+`sub` pair for a header-authenticated caller. The service SHALL accept that key as an opaque `ownerKey` parameter on the public, client-addressed operations `register`, `abort` and `attach`, and SHALL NOT itself inspect the authentication mode or derive the key. Worker-facing operations address their entry through the lease returned by `register` instead.

Each entry stores the client-supplied `generationId`, the internal operation identity, an `AbortController`, an explicit lifecycle state drawn from a named string enum, an optional cancellation reason, `startedAt`, the assembled message snapshot, its attach emitter, its max-duration timer, its runtime-tracking release, and its pre-rendered subject-free log label.

The lifecycle states SHALL be exactly the members of `GenerationLifecycleState`: `Active` (`'active'`, running); `CancelRequested` (`'cancel_requested'`); `Finalizing` (`'finalizing'`), entered when the terminal write is dispatched; `Settling` (`'settling'`), the retained state entered when that write has not settled within the finalization bound; and `Released` (`'released'`), meaning the entry is no longer in the map. Every state other than released denotes continuing ownership of the key.

The registry map, its index by internal operation identity and the operation-identity counter SHALL be held by `GenerationLeaseStore` (`apps/chat-api/src/conversations/generation/generation-lease-store.ts`), a plain class each `ConversationGenerationService` instance constructs and owns privately, so every service instance keeps its own registry. The store sees only each entry's key and operation identity; the `GenerationEntry` record type is declared beside the service. The entry's timers SHALL be armed and cleared through `GenerationExpiryScheduler` (`apps/chat-api/src/conversations/generation/generation-expiry-scheduler.ts`), owned the same way, which owns each timer slot of the entry: arming replaces any handle already in the slot, and nothing is armed once the entry's resources are released. `ConversationGenerationService` remains the only class that reads or changes an entry's lifecycle state, cancellation reason, subscribers or runtime tracking; see `generation-registry-decomposition`.

The registry is not persisted; a pod restart clears it, and the registry is not a cross-pod coordination mechanism.

#### Scenario: Concurrent generation for the same path is rejected

- **WHEN** `register` is called for an `ownerKey + path` whose key is occupied by an entry in any state other than released
- **THEN** it throws `ConflictException` (HTTP 409)

#### Scenario: Completed generation frees the path

- **WHEN** a generation settles on successful completion
- **THEN** the entry is removed, so a later `register` for the same `ownerKey + path` succeeds

#### Scenario: Two different principals generate on the same path independently

- **WHEN** `register` is called for the same `path` under two different `ownerKey` values
- **THEN** both registrations succeed and produce separate entries, because the map key differs

#### Scenario: One principal's cancellation does not affect another's entry on the same path

- **GIVEN** two principals each own a generation on the same conversation path
- **WHEN** one of them is stopped, expires, times out, or settles
- **THEN** the other principal's entry keeps its state, its subscribers, its timer, and its runtime tracking, and its own registry key remains admissible to no one else

### Requirement: Stop validates the generation id

`abort(ownerKey, path, generationId)` SHALL only abort when the stored entry is `active` and its `generationId` matches the supplied id. For a matching entry that shutdown itself cancelled it SHALL record a user stop in place of the shutdown reason and return `true`, without aborting it again (see "Process shutdown has its own contract…"); otherwise it returns `false`.

#### Scenario: Abort with a stale generation id is a no-op

- **WHEN** `abort` is called with a `generationId` that does not match the active entry
- **THEN** it returns `false` and does not abort the running generation

#### Scenario: Abort under another principal's key is a no-op

- **WHEN** `abort` is called with the correct `path` and `generationId` but an `ownerKey` that does not own the entry
- **THEN** it returns `false` and does not abort the running generation

### Requirement: Stale entries are evicted

Stale handling SHALL request cancellation rather than remove an entry. On each `register`, for every entry older than the stale threshold that is still running, the service SHALL set that entry's cancellation reason to stale-expiry, log the expiry at warning level using the entry's pre-rendered subject-free label, and abort the entry's `AbortController`.

Stale handling SHALL NOT clear the entry's max-duration timer, SHALL NOT delete the registry key, SHALL NOT release the entry's runtime generation tracking, and SHALL NOT deliver a terminal event. Those belong to the owning worker's single settlement, which still runs exactly once. An entry that already has a cancellation reason, or that is finalizing or retained pending an unsettled write, SHALL be left untouched, so cancellation is not requested twice.

Aborting is requested by the four cancellation entry points — user Stop, stale expiry, max-duration timeout, and shutdown — and additionally, defensively and idempotently, by the `finally` block of the streaming generator in `apps/chat-api/src/conversations/streaming/conversation-streaming.service.ts` when its consumer abandons it before the relay loop reaches a terminal outcome; that path sets no cancellation reason and finalizes as a user stop only if a user-stop reason was already recorded, otherwise as a non-user abort. Entry removal SHALL NOT abort as a side effect, and the shutdown path SHALL NOT be copied into stale handling.

The stale threshold SHALL be derived from the configured maximum generation duration so that it can never pre-empt the max-duration timer:

```
staleThreshold = max(30 minutes, MAX_GENERATION_DURATION_MS) + a fixed grace period
```

`MAX_GENERATION_DURATION_MS` is validated with a minimum and no maximum, so a configuration above 30 minutes SHALL still have its max-duration timer fire before the stale threshold is reached.

Stale handling SHALL be triggered by `register` only. No per-request sweep timer and no queue SHALL be introduced. Consequently, recovery of an entry orphaned in-process depends on a later `register` from some principal, and a fully idle process performs no sweep; the per-entry max-duration timer, which is traffic-independent, is what bounds a running generation without another request.

The stale sweep SHALL NOT be described as a backstop for a process crash. A crash loses the registry, its timers, and the sweep together; after a restart the registry is empty and no claim can be made about any write that was in flight.

For a generation on the background path defined by `background-responses-generation`, `BackgroundGenerationService` (`apps/chat-api/src/conversations/generation/background-generation.service.ts`) SHALL treat an aborted relay whose cancellation reason is anything other than user-stop — including stale-expiry — as a detach: no Core cancel and no conversation write are made, the outcome metric is recorded as `DetachedShutdown` for shutdown and `DetachedMaxDuration` otherwise, and the lease is settled through `complete`, delivering a `done` terminal event.

#### Scenario: An expired running generation is cancelled, not removed

- **GIVEN** a generation is still running and has passed the stale threshold
- **WHEN** `register` runs for any owner and path and performs the sweep
- **THEN** the expired entry's cancellation reason is set to stale-expiry, its `AbortController` is aborted, it is logged by path and owner digest only, and its registry key, max-duration timer, runtime tracking, and subscribers are all left in place for its owning worker to settle

#### Scenario: Stale cancellation does not orphan upstream work

- **GIVEN** a generation is cancelled by the stale sweep
- **WHEN** its worker unwinds
- **THEN** the worker performs its own single terminal save attempt, delivers exactly one terminal event per subscriber, and releases the registry entry — the entry is never removed while its worker is still running

#### Scenario: Stale cancellation detaches a background generation

- **GIVEN** a background generation is cancelled by the stale sweep
- **WHEN** its relay observes the abort
- **THEN** no Core cancel and no conversation write are made, the outcome is recorded as `DetachedMaxDuration`, and the entry settles with a `done` terminal event

#### Scenario: A configured maximum above 30 minutes is not pre-empted by the stale threshold

- **GIVEN** `MAX_GENERATION_DURATION_MS` is configured to 45 minutes
- **WHEN** a generation runs past 30 minutes
- **THEN** its max-duration timer is still armed and still fires at 45 minutes, and the stale threshold has not been reached

#### Scenario: Cancellation is not requested twice for the same entry

- **GIVEN** an entry has already had cancellation requested, or is finalizing, or is retained pending an unsettled write
- **WHEN** a later `register` performs the sweep
- **THEN** the entry is left untouched and its `AbortController` is not aborted again

#### Scenario: Recovery depends on later traffic, and this is the documented behaviour

- **GIVEN** an entry is orphaned in-process and the service receives no further `register` calls
- **THEN** no sweep runs and the entry is not cancelled by expiry; the per-entry max-duration timer remains the traffic-independent bound on a running generation

### Requirement: Active generations are bounded by a server-owned max-duration timeout, independent of client connection state

`ConversationGenerationService.register` SHALL start a timer for the new entry, in addition to the existing `AbortController`. If the entry is still running after `MAX_GENERATION_DURATION_MS` from registration, the timer SHALL set the entry's cancellation reason to max-duration and abort the entry's `AbortController`, and the owning worker SHALL finalize it as a non-user abort, releasing the registry entry the way any other non-user abort does. Settlement SHALL clear the entry's timer, so a generation that finishes normally never triggers it.

The timer SHALL resolve its target entry by the entry's internal operation identity, so a timer armed for one generation can never abort a later generation that occupies the same key — including one that reuses the same client-supplied `generationId`.

Only the release of the entry's resources SHALL clear this timer. That release runs on settlement, and also while the key is retained: when the finalization bound elapses, when preparation is abandoned, and when shutdown releases a foreground entry's subscribers before its flush. In each of those retained cases the entry has already left `Active` (it is `Finalizing`, `Settling` or `CancelRequested`), so the timer, which acts only on an `Active` entry, could no longer do anything. No cancellation entry point SHALL clear it. In particular, stale handling SHALL NOT clear it, because the stale threshold is derived to be strictly greater than the configured maximum duration.

This bound is independent of the client's HTTP connection: it fires whether or not the originating browser connection is still open, and it is not affected by disconnect (which, per `backend-owned-generation-persistence`, has no effect on the generation). It is the traffic-independent bound on a running generation; stale handling is a backstop for entries this timer cannot cover, and is not a backstop for a process crash, which loses the timer and the registry together.

For a generation on the background path defined by `background-responses-generation`, the timer SHALL instead detach: it SHALL abort only the entry's relay of the DIAL Core stream, SHALL NOT cancel the Core job, SHALL NOT write the conversation (the message stays `pending`), SHALL end the client stream without a terminal event, and SHALL release the registry entry. The job then continues in DIAL Core, bounded by Core's background-job TTL, and is resumed through attach.

#### Scenario: A stalled generation is finalized without depending on client disconnect or the stale sweep

- **GIVEN** a generation is registered and actively streaming, and the client remains connected throughout
- **WHEN** the upstream stream produces no terminal event within `MAX_GENERATION_DURATION_MS`
- **THEN** the backend sets the cancellation reason to max-duration, aborts the generation's `AbortController`, persists the partial assistant message as a non-user abort, and releases the registry entry — without waiting for the stale sweep and without requiring the client to disconnect

#### Scenario: A normal-speed generation never triggers the timeout

- **WHEN** a generation reaches a terminal upstream event or an explicit Stop well within `MAX_GENERATION_DURATION_MS`
- **THEN** its max-duration timer is cleared by that settlement and never fires

#### Scenario: The timeout is unaffected by client disconnect

- **GIVEN** the client disconnects mid-generation
- **WHEN** the upstream subsequently reaches a terminal event before `MAX_GENERATION_DURATION_MS` elapses
- **THEN** the generation finalizes from that terminal event, and the max-duration timer — cleared by the same settlement — never fires

#### Scenario: A timer armed for an earlier generation cannot abort a later one on the same key

- **GIVEN** a generation was registered, settled, and a new generation was registered for the same owner and path, reusing the same client-supplied `generationId`
- **WHEN** the first generation's max-duration timer fires
- **THEN** it matches no entry by internal operation identity and aborts nothing

#### Scenario: A background generation is detached, not finalized, at the max duration

- **GIVEN** a background generation is still running when `MAX_GENERATION_DURATION_MS` elapses
- **WHEN** the timer fires
- **THEN** the relay is aborted and the registry entry released, no Core cancel is sent, no conversation write is made, and the message stays `pending`

### Requirement: Each admitted generation has an internal operation identity distinct from the client generation id

`ConversationGenerationService.register` SHALL mint a process-local internal operation identity for every admitted entry and SHALL return it to the caller together with the entry's `AbortController` as an opaque lease value. The lease SHALL be the only way a worker addresses its own entry.

Every worker-facing method — seeding the assembled message, applying a chunk, reading the entry's cancellation state, reading the entry's assembled message, and the `complete`/`error` terminal transitions — SHALL match on the lease's internal operation identity, and SHALL be a no-op when the entry currently occupying the registry key does not carry that identity. The client-supplied `generationId` SHALL NOT be used for this match, because it is supplied by the caller and a later request MAY reuse it; it remains the public handle for the Stop endpoint and for log correlation.

The two public, client-addressed operations — `abort(ownerKey, path, generationId)` and `attach(ownerKey, path)` — SHALL keep addressing an entry the way a client can, and SHALL keep their existing behaviour.

#### Scenario: A replacement reusing the same client generation id is not reachable by the old worker's callbacks

- **GIVEN** a generation was registered with client generation id `G`, released its registry key, and a new generation was then registered for the same owner and path with the same client generation id `G`
- **WHEN** a late callback from the first generation applies a chunk, seeds an assembled message, reads cancellation state, reads the assembled message, or performs a `complete`/`error` transition using the first generation's lease
- **THEN** every one of those calls is a no-op: the replacement's assembled message is unchanged, no terminal event is delivered to the replacement's subscribers, the replacement's registry entry is not removed, and the replacement's runtime generation tracking is not decremented

#### Scenario: Stop and attach remain addressable by the client generation id and path

- **WHEN** a client posts a valid `generationId` and `path` to the Stop endpoint, or attaches by `path`
- **THEN** the operation resolves the entry exactly as before, without the caller needing the internal operation identity

### Requirement: A present registry entry is always a conflict — ownership is released only by the owning worker

`register` SHALL admit a generation only when the registry holds no entry for the `ownerKey + path` key. An entry in any non-released lifecycle state is still owned and SHALL be rejected with `ConflictException` (HTTP 409). Those states are `Active`, `CancelRequested`, `Finalizing` and `Settling`, the last being retained pending an unsettled terminal write or an unsettled abandoned preparation step. `register` SHALL NOT remove or replace an existing entry under any circumstance.

The registry key SHALL be freed only by the owning worker's single settlement, and only after the last operation that can still write that conversation on the generation's behalf has settled. That is the one terminal save attempt. When no terminal save is attempted, it is the preparation step that rejected or was abandoned. As a result, no replacement generation can exist for a key while an older worker retains the ability to write that conversation.

This conflict check SHALL be evaluated before any `await` in the completion request's pre-stream phase, so the 409 propagates to the exception filter with no SSE response headers sent.

#### Scenario: A Stop immediately followed by a new completion is rejected while the partial save is pending

- **GIVEN** a generation was stopped by the user and its partial terminal save has not yet settled
- **WHEN** a request for the same principal and conversation path calls `register`
- **THEN** it throws `ConflictException` (HTTP 409), the stopped generation keeps its registry key and its ability to complete its partial save, and no second entry exists for that key

#### Scenario: An expired generation still finalizing is rejected rather than replaced

- **GIVEN** a generation passed the stale threshold, had cancellation requested, and is awaiting its terminal save
- **WHEN** a request for the same principal and conversation path calls `register`
- **THEN** it throws `ConflictException` (HTTP 409) and the expiring entry is neither removed nor overwritten

#### Scenario: An abandoned preparation with a pending start-state save is rejected rather than replaced

- **GIVEN** a generation's preparation was abandoned at the deadline while its start-state save is still pending
- **WHEN** a request for the same principal and conversation path calls `register`
- **THEN** it throws `ConflictException` (HTTP 409), and the retained entry is neither removed nor overwritten until that save settles

#### Scenario: A conflict is reported before an SSE response is opened

- **GIVEN** a generation is already owned for this principal and conversation path
- **WHEN** a second request to `POST /api/v1/conversations/completions` reaches `register`
- **THEN** the rejection reaches the exception filter with `res.headersSent` false, and the client receives a `409` with the conflict message rather than a `200` with an empty body

#### Scenario: A released key admits the next generation

- **WHEN** the owning worker settles a generation, removing its registry entry
- **THEN** a later `register` for the same `ownerKey + path` succeeds

### Requirement: Cancellation reason is explicit and distinguishes a stale cancellation from a user Stop

The registry SHALL record, per entry, an explicit cancellation reason drawn from a named string enum with exactly these values:

- user-stop;
- stale-expiry;
- max-duration;
- shutdown;
- lock-lost.

The reason SHALL be set by the corresponding cancellation entry point and SHALL be readable by the owning worker through its lease. The lock-lost reason is set when the worker's re-read finds its own `foregroundGeneration` marker gone (`foreground-generation-lock` "The worker re-reads its conversation and honours a stored Stop"). A Stop stored on the marker by another writer or instance sets user-stop.

Terminal outcome classification SHALL be derived from that reason, not from a status field that several cancellation sources can set.

- Only a user-stop reason SHALL produce a `stopped` terminal event to attach subscribers and the `wasStoppedByUser: true` persisted marker.
- A stale-expiry, max-duration or lock-lost reason SHALL be classified as a non-user abort, which `backend-owned-generation-persistence` already defines as `streamErrorMessage: ''`.
- For lock-lost the terminal write is then skipped, because the marker it would apply to is gone.

The existing persisted-marker set for successful completion, user Stop, provider error, and non-user abort SHALL be preserved unchanged in meaning.

#### Scenario: A stale cancellation is not reported or persisted as a user stop

- **GIVEN** a generation is cancelled because it passed the stale threshold
- **WHEN** the owning worker finalizes it
- **THEN** attach subscribers receive an `error` terminal event, the persisted partial message carries `streamErrorMessage: ''` and no `wasStoppedByUser`, and the registry entry is released

#### Scenario: A max-duration cancellation is not reported or persisted as a user stop

- **GIVEN** a generation is cancelled because `MAX_GENERATION_DURATION_MS` elapsed while it was still running
- **WHEN** the owning worker finalizes it
- **THEN** the outcome is classified as a non-user abort, exactly as for a stale cancellation, and never as a user Stop

#### Scenario: A user stop keeps its existing markers

- **WHEN** the principal stops a generation through the Stop endpoint and the worker finalizes it
- **THEN** attach subscribers receive a `stopped` terminal event and the persisted partial message carries `wasStoppedByUser: true` and no `streamErrorMessage`

#### Scenario: A lost marker is a non-user abort

- **GIVEN** a generation is cancelled because its re-read found its marker gone
- **WHEN** the owning worker finalizes it
- **THEN** attach subscribers receive an `error` terminal event, the cancellation reason is lock-lost, and no conversation write is made

### Requirement: Settlement is idempotent and releases every resource exactly once

All terminal transitions — normal completion, provider error, user Stop, stale expiry, max-duration timeout, an abandoned generator's cleanup, repeated cleanup calls, and process shutdown — SHALL funnel into one settlement path guarded so that an entry settles at most once, no matter how many of those paths run or in what order.

One settlement SHALL, exactly once: clear the entry's max-duration timer; deliver exactly one terminal event to each currently-subscribed attach listener; remove all listeners from the entry's emitter; remove the entry from the registry; and release the entry's runtime generation tracking. Runtime generation tracking SHALL NOT be decremented more than once for an entry and SHALL NOT go negative.

Terminal events SHALL be delivered by invoking each raw listener in isolation, so that a listener which throws is logged and cannot prevent the remaining listeners from being notified or prevent any part of the cleanup above from running. Raw listeners SHALL be used so that one-shot listener wrappers are preserved.

#### Scenario: A throwing terminal listener does not block other listeners or cleanup

- **GIVEN** three attach subscribers are listening for the terminal event and the first one throws when invoked
- **WHEN** the generation completes, errors, is stopped, expires, or times out
- **THEN** the failure is logged, the other two subscribers still receive their terminal event, and the entry's timer, listeners, registry key, and runtime tracking are all released

#### Scenario: Overlapping cleanup paths settle an entry once

- **GIVEN** a generation for which a user Stop, a stale cancellation, a max-duration timeout, a normal completion, and an error path all run
- **WHEN** they overlap in any order
- **THEN** exactly one terminal event is delivered per subscriber, the registry entry is removed once, its timer is cleared once, and runtime generation tracking is decremented once and never below zero

#### Scenario: A subscriber that already disconnected does not affect settlement

- **GIVEN** one attach subscriber removed its own listeners on disconnect while another remains subscribed
- **WHEN** the generation settles
- **THEN** the remaining subscriber receives its terminal event and cleanup completes normally

### Requirement: Subscriber release and upstream termination are bounded; ownership handoff is not

Upstream termination SHALL be bounded: every cancellation entry point SHALL abort the entry's `AbortController`.

Subscriber and resource release SHALL be bounded: if a generation's terminal write has not settled within a configured finalization bound measured from the moment that write was dispatched, the entry SHALL deliver its terminal event to every subscriber, remove all listeners, clear its timer, and release its runtime generation tracking — so no attach subscriber or SSE response is held open by an unsettled write.

`beginFinalizing(lease)` records that dispatch: it moves the entry to `Finalizing` and arms the bound. A call on an entry that is already `Finalizing` — a repeated call on the same lease — SHALL be ignored, and that check SHALL key on the lifecycle state, not on whether a timer handle is present: it SHALL NOT arm a second timer, SHALL NOT restart or extend the bound, and SHALL NOT leave a timer pending after settlement, because a worker makes one terminal write and the bound runs from its dispatch. A call on an entry whose subscriber resources were already released — by shutdown, the finalization bound or an abandoned preparation — SHALL change nothing: it SHALL NOT arm the bound, because no later release would clear that timer, and SHALL NOT change the lifecycle state or the gauge, so a `Settling` entry never moves back to `Finalizing`.

That bound SHALL also cover subscribers that would arrive after it: once an entry's subscriber resources have been released — by the finalization bound or by any other path that releases them while the key is retained — `attach(ownerKey, path)` SHALL return no attachment for that entry, exactly as for an absent entry, so no listener can be added to an emitter that will never deliver another terminal event and no later settlement is relied on to release one. The check SHALL key on the entry's resources-released guard, not on a particular lifecycle state, and SHALL be evaluated in the same synchronous step that would otherwise hand out the attachment. An entry whose resources have not yet been released — including one in `Finalizing` — SHALL keep returning its attachment unchanged.

Safe ownership handoff SHALL NOT be bounded. An entry whose terminal write has not settled SHALL be **retained** in the registry in a distinct retained state, continuing to own its `ownerKey + path` key and continuing to reject `register` with 409, because releasing the key would readmit the stale-overwrite this capability exists to prevent. Ownership SHALL NOT be cleared merely in order to report fewer active generations, and SHALL NOT be cleared in order to refuse an attach: refusing a late attachment SHALL NOT remove, replace, or settle the retained entry, and SHALL NOT change `hasLocalForegroundGeneration`, `abort`, or any lease-scoped worker method.

Recovery SHALL be: the write settling — resolving or rejecting — releases the entry; otherwise the entry persists for the process lifetime and a process restart clears it. A terminal write that fails or whose failure is ambiguous about whether the data was committed SHALL be treated as settled, and ownership released, because the worker is demonstrably finished. When the terminal save throws, the worker SHALL settle through `persistenceFailed(lease)`, which delivers `{ type: 'error', errorType, message }` taken from `GENERATION_PERSISTENCE_ERROR` to every subscriber regardless of the cancellation reason — including a user Stop — so a storage failure stays visible, and the completion stream SHALL yield one additional `data: { error: GENERATION_PERSISTENCE_ERROR }` SSE frame.

#### Scenario: A never-settling terminal write releases subscribers but not ownership

- **GIVEN** a generation's terminal write is dispatched and never settles
- **WHEN** the finalization bound elapses
- **THEN** every attach subscriber receives its terminal event and is unsubscribed, the entry's timer and runtime tracking are released, the entry remains in the registry in the retained state, and a `register` for the same principal and path still returns 409

#### Scenario: A slow but healthy terminal write is neither cancelled nor duplicated

- **GIVEN** a generation's terminal write exceeds the finalization bound and then succeeds
- **WHEN** it resolves
- **THEN** no second write was attempted, the write was not cancelled, and the entry leaves the retained state and releases its registry key

#### Scenario: An ambiguous persistence failure releases ownership

- **WHEN** a terminal write rejects without establishing whether the data was committed
- **THEN** the failure is logged, the entry settles and releases its registry key, and no second write is attempted

#### Scenario: A failed terminal save after a user Stop reports a persistence error

- **GIVEN** a generation was stopped by the user
- **WHEN** its terminal save rejects
- **THEN** every subscriber receives an `error` terminal event carrying `GENERATION_PERSISTENCE_ERROR`'s type and message rather than `stopped`, and the completion stream emits a `GENERATION_PERSISTENCE_ERROR` SSE frame

#### Scenario: An attach after the finalization bound gets no attachment while ownership is retained

- **GIVEN** a generation's terminal write is dispatched, the finalization bound has elapsed, and the write is still pending
- **WHEN** `attach` is called for the same principal and path, once or repeatedly
- **THEN** every call returns no attachment, the entry's emitter gains no listener, no timer is armed, and `register` for the same principal and path still throws `ConflictException`

#### Scenario: Settlement after a refused late attach still frees the key once

- **GIVEN** a late `attach` was refused for a retained entry
- **WHEN** the pending terminal write then resolves or rejects and the worker settles its lease
- **THEN** the key is released and runtime tracking is finished exactly once, a later `register` for the same principal and path succeeds, and a further settlement call on the old lease is a no-op that cannot affect the new entry

#### Scenario: An attach from inside a terminal notification is refused

- **GIVEN** an entry is releasing its subscriber resources — on settlement, the finalization bound, or shutdown — and is notifying its `terminal` listeners
- **WHEN** a listener calls `attach` for the same principal and path from inside that notification
- **THEN** `attach` returns no attachment, while the key is still owned at that moment (`hasLocalForegroundGeneration` is true for a non-background entry)

#### Scenario: A repeated beginFinalizing keeps the first bound

- **GIVEN** a generation's lease called `beginFinalizing`, so its entry is `Finalizing`
- **WHEN** `beginFinalizing` is called again on the same lease before the bound elapses
- **THEN** exactly one finalization timer stays pending, the entry is retained when the bound measured from the first call elapses, and settling the lease leaves no finalization timer pending

#### Scenario: A retained entry does not return to finalizing

- **GIVEN** a generation's preparation was abandoned, so its entry is `Settling` with its subscribers released
- **WHEN** its worker then calls `beginFinalizing`
- **THEN** no timer is armed and the entry stays `Settling` on the gauge

#### Scenario: An attach during finalization, before the bound, still receives the terminal event

- **GIVEN** a generation has entered `Finalizing` and the finalization bound has not elapsed
- **WHEN** a client attaches and the write then settles, or the bound then elapses
- **THEN** the attachment is returned and its subscriber receives exactly one terminal event and is unsubscribed

### Requirement: Generation preparation is bounded, and an abandoned preparation retains ownership until it settles

`ConversationStreamingService.streamCompletion` (`apps/chat-api/src/conversations/streaming/conversation-streaming.service.ts`) SHALL bound **preparation** with one server-owned deadline of `GENERATION_PREPARATION_TIMEOUT_MS`.

**What preparation covers.** Preparation is every await between a successful `register` and the end of the pre-stream phase. The deadline is measured from immediately after `register` succeeds. Preparation ends:

- at the `onReadyToStream` call on the non-background path;
- at the handoff to `BackgroundGenerationService.startAndRelay` on the background path;
- or when a preparation step rejects or is abandoned.

The steps are:

- the hidden-model check;
- generation-capability resolution;
- the stored-conversation read;
- on the non-background path, the start-state save, which is the conditional write that stores the `foregroundGeneration` marker.

**Configuration.** `GENERATION_PREPARATION_TIMEOUT_MS` SHALL be an optional integer declared on `EnvironmentVariables` (`apps/chat-api/src/config/environment.config.ts`), validated at boot with a minimum of `1000`, defaulting to `30000`, and read through `ConfigService` with `infer: true`. It is independent of `MAX_GENERATION_DURATION_MS` and `GENERATION_FINALIZE_TIMEOUT_MS`.

**One timer.** The deadline SHALL be implemented with exactly one timer per admitted generation. That timer SHALL be cleared on every exit from preparation and SHALL add no listener to the lease's `AbortSignal`. A preparation that completes before the deadline SHALL behave exactly as it did without the deadline.

The deadline bounds the *wait*, not the remote operation. It SHALL NOT be described as cancelling, fencing or establishing the outcome of a DIAL Core request. When the deadline elapses while a step is still pending, the preparation is **abandoned**:

1. **No further code runs** on that generation's behalf once the pending step settles, with one exception. That means no later preparation step, no further start-state save, no `onReadyToStream`, no upstream model request and no terminal save, and the step's eventual result SHALL be discarded. The exception: when the abandoned step is the start-state write and it settles in any way other than a version conflict or `409`, the worker SHALL make the single release write `foreground-generation-lock` "A generation that stored its marker always releases it" requires. It is a no-op when the marker was not stored.
2. **Subscribers are released.** Through its lease, the registry entry SHALL move to the retained `settling` state and release its subscriber resources exactly as the finalization bound does:
   - each current attach subscriber receives one terminal event: `stopped` when the recorded cancellation reason is user-stop, `error` otherwise;
   - all listeners are removed and the max-duration timer is cleared;
   - the entry keeps its key, its runtime generation tracking and its `settling` gauge contribution.

   This SHALL be a no-op for an entry that is absent, belongs to another lease, or already released its resources.
3. **Ownership is retained:** `register` for the same principal and path keeps throwing `ConflictException`, `abort` for it returns `false`, and `attach` returns no attachment.
4. **Settlement.** The key SHALL be released only when the abandoned step itself resolves or rejects — and, for a start-state write, after the release write above settles — through the owning lease's single settlement.
   - A rejection SHALL be observed and logged through the service `Logger` and never left unhandled.
   - A later settlement call on the old lease SHALL NOT affect a newer entry for the same key.
5. **Logging.** The abandonment SHALL be logged once at `warn` with the entry's subject-free log label and a bounded step name. It SHALL NOT log the owner key, the token or conversation content.

**Cancellations during preparation.** A user-stop, max-duration or stale-expiry cancellation that arrives during preparation SHALL NOT by itself abandon preparation. It records its reason and aborts the lease as before, and `backend-owned-generation-persistence` defines what follows once preparation completes. Process shutdown during preparation follows its own contract, and the worker then stops at its next preparation boundary as `backend-owned-generation-persistence` defines. A marker the generation already stored is released as `foreground-generation-lock` defines.

This requirement adds no lifecycle state, no telemetry instrument and no cross-pod coordination. It is not gated behind `ENABLED_FEATURES` / `ENABLED_FEATURES_ROLES` and has no i18n, RTL or accessibility impact.

#### Scenario: A stalled stored-conversation read is abandoned at the deadline

- **GIVEN** a generation is registered and its stored-conversation read never settles
- **WHEN** `GENERATION_PREPARATION_TIMEOUT_MS` elapses
- **THEN** the entry is `settling` with its subscribers released, the request fails before SSE headers are sent, and no start-state save and no upstream model request are made

#### Scenario: A stalled start-state save is abandoned without releasing ownership

- **GIVEN** a non-background generation's start-state save is dispatched and has not settled
- **WHEN** the deadline elapses
- **THEN** `register` for the same principal and path throws `ConflictException`, `onReadyToStream` is never called, and no upstream model request and no terminal save are made

#### Scenario: A late start-state write that stored the marker is released

- **GIVEN** a preparation was abandoned while its start-state write was pending
- **WHEN** that write is stored
- **THEN** one release write removes the generation's marker, and only then is the key released exactly once

#### Scenario: A late resolution releases the key exactly once

- **GIVEN** a preparation was abandoned and its pending step, other than the start-state write, later resolves
- **WHEN** it resolves
- **THEN** the result is discarded, no further preparation step or save runs, the key and runtime tracking are released exactly once, and a later `register` for the same principal and path succeeds

#### Scenario: A late rejection is observed and releases the key

- **GIVEN** a preparation was abandoned and its pending step later rejects
- **WHEN** it rejects
- **THEN** the rejection is logged, no unhandled rejection is raised, and the key is released exactly once

#### Scenario: Attach subscribers are released at the deadline

- **GIVEN** a client attached during preparation and received the placeholder snapshot
- **WHEN** the deadline elapses
- **THEN** that subscriber receives exactly one `error` terminal event and is unsubscribed, and a later `attach` for the same principal and path returns no attachment

#### Scenario: Abandonment after a user Stop delivers a stopped event

- **GIVEN** the principal stopped the generation during preparation and preparation then stalls
- **WHEN** the deadline elapses
- **THEN** current subscribers receive `stopped`, and the entry is retained until the pending step settles

#### Scenario: A preparation that completes in time is unaffected

- **WHEN** every preparation step settles before the deadline
- **THEN** the preparation timer is cleared, no subscriber is released early, and the generation proceeds exactly as without the deadline

#### Scenario: The old lease cannot affect a newer entry

- **GIVEN** an abandoned preparation's pending step settled, its key was released, and a new generation was registered for the same principal and path
- **WHEN** any lease-scoped call is made with the old lease
- **THEN** it is a no-op and the new entry's state, subscribers and key are unchanged

#### Scenario: No timer or listener is left behind

- **WHEN** a preparation completes, fails, or is abandoned and later settles
- **THEN** no preparation timer remains armed, the lease's `AbortSignal` gained no listener from the deadline, and the entry's emitter has no listeners

### Requirement: Process shutdown has its own contract and waits for foreground terminal writes within a bound

`onModuleDestroy` SHALL remain a distinct path from stale cancellation, and SHALL NOT be reused as the implementation of eviction. For every entry it SHALL, at once:

- for an `Active` entry, request cancellation with the shutdown reason exactly as every other cancellation entry point does — reason, `CancelRequested`, gauge state, then abort — so the entry leaves the cancellable state;
- for any other entry, set the cancellation reason to shutdown unless one is already recorded, keep its lifecycle state, and abort the entry's `AbortController`;
- notify every attach subscriber with a `stopped` terminal event, using the same isolated raw-listener delivery.

**Background entries.** For an entry on the background path defined by `background-responses-generation`, shutdown SHALL detach instead of finishing it:

- the relay is aborted and the client's completion stream ends cleanly;
- the entry is released;
- no Core cancel and no conversation write are made;
- the message stays `pending` for recovery on another instance.

**Foreground entries.** For an entry on the Chat Completions or stateless Responses path, shutdown SHALL retain the key while the owning worker makes its own terminal write, or its release write when the stream had not opened (`foreground-generation-lock`). A stored marker is then removed before the process exits.

- `onModuleDestroy` SHALL wait for those entries to settle for at most `FOREGROUND_SHUTDOWN_FLUSH_MS` (10 s) in total.
- When the bound elapses, it SHALL release every entry still present — its timer, listeners, registry key and runtime tracking — exactly as before this change.
- The bound is a code constant, kept below the usual 30 s termination grace period of a container platform.

**Only a user Stop replaces the shutdown reason.** During the flush window a lost lock (`cancel` with lock-lost), the stale sweep and the max-duration timer SHALL NOT overwrite the shutdown reason, because each cancels only an `Active` entry. A user Stop SHALL win instead, because the user asked for that stop: `abort`, `abortByGeneration`, and `requestUserStop` for a Stop the worker found stored on its marker, on a matching entry that shutdown itself moved to `CancelRequested`, SHALL replace the shutdown reason with user-stop. `abort` and `abortByGeneration` then return `true`, so the Stop endpoint answers `204` as before. The entry's lifecycle state and gauge state stay unchanged and its `AbortController` is not aborted again, because shutdown already did both. A Stop for an entry cancelling for any other reason, finalizing or retained keeps returning `false` and changes nothing, and a second Stop after the first is refused as it is outside shutdown.

The worker reads the reason when it maps its interrupted outcome, so a user Stop recorded before that point is persisted as a user stop (`wasStoppedByUser: true`). A worker still in preparation carries on as a stopped preparation and persists the stopped answer without calling the model, exactly as for a Stop during preparation outside shutdown. Without a user Stop the worker persists the shutdown interruption as a non-user abort (`streamErrorMessage: ''`, no `wasStoppedByUser`). When its marker is gone, the terminal write does not apply, exactly as it would after lock-lost.

**No persistence claim.** Shutdown SHALL NOT be documented or reported as establishing an outcome for a write that has not settled within the bound. Neither process shutdown nor a process crash can establish whether such a write committed. A marker whose write did not settle stops holding the conversation at its `expiresAt`.

#### Scenario: Shutdown releases every subscriber and resource

- **GIVEN** several generations are registered, in any mix of lifecycle states, with multiple attach subscribers each and one subscriber that throws
- **WHEN** the module is destroyed
- **THEN** every subscriber receives exactly one `stopped` terminal event, the throwing subscriber is logged and does not prevent the others, and by the end of the flush bound every timer, listener, registry entry, and runtime tracking release is performed

#### Scenario: Shutdown waits for a foreground terminal write

- **GIVEN** a foreground generation is streaming
- **WHEN** the module is destroyed and the worker's terminal write settles within `FOREGROUND_SHUTDOWN_FLUSH_MS`
- **THEN** the stored answer carries `streamErrorMessage: ''` and no `foregroundGeneration`, and the entry settles through its worker's own settlement

#### Scenario: Shutdown stops waiting at the bound

- **WHEN** the module is destroyed while a foreground terminal write never settles
- **THEN** after `FOREGROUND_SHUTDOWN_FLUSH_MS` the entry is released directly, and the capability does not assert whether the write committed

#### Scenario: A lost lock or stale sweep during the flush window does not replace the shutdown reason

- **GIVEN** the module is being destroyed and a foreground entry that was `Active` is waiting for its worker within the flush bound
- **WHEN** its marker is found gone or a stale sweep runs
- **THEN** the cancellation reason stays shutdown, the entry keeps counting as `cancel_requested` on the gauge, and the worker persists a non-user abort

#### Scenario: A user Stop during the flush window is persisted as a user stop

- **GIVEN** the module is being destroyed and a foreground entry that was `Active` is waiting for its worker within the flush bound
- **WHEN** the principal stops it through `abort` or `abortByGeneration`, or the worker finds a Stop stored on its marker, before the worker maps its interrupted outcome
- **THEN** `abort` and `abortByGeneration` return `true` and the Stop endpoint answers `204`, the cancellation reason becomes user-stop, the entry keeps counting as `cancel_requested` on the gauge, and the worker persists the answer with `wasStoppedByUser: true`

#### Scenario: A Stop during the flush window is still refused for an entry cancelled for another reason or finalizing

- **GIVEN** the module is being destroyed and a foreground entry was already cancelled for max-duration, stale expiry, a user stop or a lost lock before shutdown, or was already finalizing
- **WHEN** the principal stops it during the flush window
- **THEN** `abort` returns `false` and the entry keeps its reason

#### Scenario: A terminal write dispatched during the flush arms no bound

- **GIVEN** the module is being destroyed and a foreground entry's subscribers were already released
- **WHEN** its worker calls `beginFinalizing` before its terminal write and then settles
- **THEN** no finalization timer is armed, the gauge state is unchanged by that call, and no timer is pending once `onModuleDestroy` resolves

#### Scenario: Shutdown detaches a background generation

- **GIVEN** a background generation is running on the instance
- **WHEN** the module is destroyed
- **THEN** its relay is aborted and its entry released, no Core cancel is sent, no conversation write is made, and the message stays `pending`

### Requirement: A storage-authorized Stop aborts a local entry by path and generation id

`ConversationGenerationService` SHALL expose an operation that aborts the active foreground entry for a conversation `path` and `generationId`, whatever principal owns it. It sets the cancellation reason to user-stop and moves the entry to `CancelRequested`, as `abort` does.

It SHALL be called only after a Stop was stored on that generation's marker with the stopping caller's own token (`foreground-generation-lock` "A Stop from any writer is stored on the marker"). The stored write is the authorization: DIAL Core accepted it from a caller who may write the conversation. The operation returns `false` and changes nothing when:

- no entry for that `path` carries that `generationId`;
- the entry is not `Active`, unless shutdown itself cancelled it, in which case it records a user stop and returns `true`, as `abort` does;
- the entry runs on the background path.

The lookup needs no owner key. It SHALL NOT change `register`, `abort` or `attach`, which stay keyed by principal and path. Attach to another principal's generation stays refused.

#### Scenario: A stored Stop aborts another principal's local entry

- **GIVEN** principal P1 runs a foreground generation G on path X on this instance
- **WHEN** principal P2's Stop for G was stored on the marker and the operation is called with X and G
- **THEN** it returns `true`, the entry's cancellation reason is user-stop, and the generation ends as a user stop

#### Scenario: No entry for the id is a no-op

- **WHEN** the operation is called with a `generationId` no local entry on that path carries
- **THEN** it returns `false` and no entry changes

