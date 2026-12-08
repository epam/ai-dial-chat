## Context

### Baseline (`origin/development` c941a2f0a)

`apps/chat-api/src/conversations/generation/conversation-generation.service.ts` is 774 lines.

- **Lines 1–229, module level:**
  - the public enums `GenerationStatus`, `GenerationLifecycleState` and `GenerationCancelReason`;
  - the public types `GenerationLease`, `GenerationCancellation`, `GenerationTerminalEvent` and `GenerationAttachment`;
  - the constants `STALE_ENTRY_FLOOR_MS`, `STALE_GRACE_MS`, `OWNER_DIGEST_LENGTH`, `GENERATION_SHUTDOWN_FLUSH_MS`, `DEFAULT_MAX_GENERATION_DURATION_MS` and `DEFAULT_GENERATION_FINALIZE_TIMEOUT_MS`;
  - the helpers `digestOwnerKey`, `createPlaceholderMessage` and `toGaugeState`;
  - the 65-line private `GenerationEntry` interface.
- **Lines 230–774:** the class.

Method inventory (lines include the signature, not the JSDoc). "→" marks where the code moves:

| Method                                        | Lines | Concern                                                                    |
| --------------------------------------------- | ----: | -------------------------------------------------------------------------- |
| `constructor`                                 |    23 | config → timing (→ scheduler), stale threshold derivation (→ scheduler)    |
| `buildKey` (private)                          |     3 | key format (stays)                                                         |
| `releaseResources` (private)                  |    25 | timer clear (→ scheduler call), terminal delivery (stays)                  |
| `releaseKey` (private)                        |     9 | map deletes (→ store), state/gauge/settled (stays)                         |
| `settle` (private)                            |     7 | stays                                                                      |
| `onModuleDestroy`                             |    37 | shutdown policy (stays), flush race (→ scheduler)                          |
| `requestCancellationForExpired` (private)     |    15 | cutoff (→ scheduler), transition + log (stays)                             |
| `requestFinalizationBound` (private)          |     6 | timer arm (→ scheduler)                                                    |
| `retainUnsettled` (private)                   |     9 | stays                                                                      |
| `register`                                    |    67 | conflict + mint + insert (→ store), timer arm (→ scheduler), entry (stays) |
| `resolveByLease` (private)                    |     3 | → store                                                                    |
| `seedAssembledMessage`                        |     8 | stays                                                                      |
| `applyChunk`                                  |    10 | stays                                                                      |
| `getCancellation`                             |     8 | stays                                                                      |
| `getAssembledMessage`                         |     5 | stays                                                                      |
| `attach`                                      |     9 | stays                                                                      |
| `setBackground`                               |     4 | stays                                                                      |
| `hasLocalForegroundGeneration`                |    12 | stays                                                                      |
| `abort`                                       |    16 | inline cancellation copy → `requestCancellation`                           |
| `abortByGeneration`                           |    14 | stays (iterates the store)                                                 |
| `requestUserStop`, `cancel`                   |  3, 5 | stays                                                                      |
| `requestCancellation` (private)               |     9 | stays; becomes the single cancellation path                                |
| `getStatus`                                   |     7 | stays                                                                      |
| `beginFinalizing`                             |     7 | stays (arms through scheduler)                                             |
| `abandonPreparation`                          |    11 | stays                                                                      |
| `complete`, `persistenceFailed`, `error`      | 5,9,9 | stays                                                                      |

**State fields:** `logger`, `registry: Map<string, GenerationEntry>`, `entriesByOperationId: Map<number, GenerationEntry>`, `maxGenerationDurationMs`, `staleThresholdMs`, `finalizeTimeoutMs`, `shutdownFlushMs`, `nextOperationId = 1`. Per entry:

- identity and lookup: `key`, `generationId`, `operationId`, `resourcePath`, `logLabel`;
- control: `abortController`, `lifecycleState`, `cancelReason?`, `isBackground`;
- timing: `startedAt`, `maxDurationTimer`, `finalizeTimer?`;
- subscribers: `assembledMessage`, `emitter`, `resourcesReleased`;
- tracking and settlement: `metrics`, `settled`, `resolveSettled`.

**Timers:** three `setTimeout`s, no `setInterval`, and no `unref()` anywhere in `conversations/`:

1. **Max-duration** (`register`). It is armed after the entry is built and before it is inserted. The callback captures only `operationId`. When it fires, it resolves the entry through `entriesByOperationId` and acts only if the entry is `Active`. It is cleared only in `releaseResources`.
2. **Finalization bound** (`beginFinalizing` → `requestFinalizationBound`). The callback captures the entry. When it fires, it does nothing if `resourcesReleased` is set; otherwise it calls `retainUnsettled`. It is cleared only in `releaseResources`.
3. **Shutdown flush** (`onModuleDestroy`). It is armed only when foreground entries are pending, raced against `Promise.all(settled)`, and cleared after the race.

The stale sweep is not a timer. It runs synchronously at the start of each `register`.

**Dependencies:** `ConfigService` (`MAX_GENERATION_DURATION_MS`, `GENERATION_FINALIZE_TIMEOUT_MS`), the optional `GENERATION_SHUTDOWN_FLUSH_MS` token, `trackGeneration` (`apps/chat-api/src/telemetry/runtime-metrics.ts`), `FOREGROUND_SHUTDOWN_FLUSH_MS` (`foreground-generation.ts`), `GENERATION_PERSISTENCE_ERROR` (`persistence-error.ts`), `GenerationPreparationStep` (`generation.types.ts`), `node:crypto` and `node:events`.

**Injectors and what each calls:**

| Caller                                                         | Calls                                                                                                                                                                 |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ConversationStreamingService` (`streaming/conversation-streaming.service.ts`) | `register`, `setBackground`, `seedAssembledMessage`, `applyChunk`, `getAssembledMessage`, `getCancellation`, `error`; imports `DEFAULT_*`, `GenerationCancelReason`, `GenerationStatus` |
| `ConversationCompletionsResponder` (`streaming/conversation-completions.responder.ts`) | `hasLocalForegroundGeneration`, `abort`, `abortByGeneration`, `attach`                                                                                     |
| `BackgroundGenerationService` (`generation/background-generation.service.ts`) | `getCancellation`, `beginFinalizing`, `complete`                                                                                                             |
| `ForegroundGenerationLock` (plain class, `streaming/foreground-generation-lock.ts`) | `cancel`, `requestUserStop`, `beginFinalizing`, `persistenceFailed`, `complete`, `error`; imports `GenerationStatus`                                   |
| `GenerationPreparation` (plain class, `streaming/generation-preparation.ts`) | `abandonPreparation`, `getCancellation`, `error`                                                                                                              |
| `background-terminal.ts`                                       | type `GenerationTerminalEvent` only                                                                                                                                   |
| `ConversationModule`                                           | provider registration                                                                                                                                                 |

No caller reaches a private member.

**Tests (baseline run: 18 files, 483 tests, all passing):**

- **`conversation-generation.service.spec.ts`:** 1567 lines, 76 `it` declarations and 84 executed tests (`it.each` for the stale-threshold and race-matrix cases). It uses fake timers in 13 blocks, `vi.setSystemTime` for the stale sweep, `vi.getTimerCount()` in 10 assertions, and `vi.spyOn(Logger.prototype, 'warn' | 'error')` for log text. It builds the service with `new ConversationGenerationService(makeConfigService(...))`, 18 times.
- **The 17 other spec files**, which construct the real service directly or through `Test.createTestingModule`, hold 399 tests:
  - B16's `streaming/tests/conversation-streaming.registry-races.spec.ts` (22 tests: preparation bounds, abandoned steps, shutdown during preparation, and `vi.getTimerCount()` of 0 and 2);
  - `conversation-streaming.foreground-lock.spec.ts` (20);
  - `.responder` (18), `.routing` (34) and `.annotations` (5);
  - `background-generation.service.spec.ts` (53);
  - `attach-generation-backpressure.spec.ts` (8, timer counts);
  - `completion-response-lifecycle.spec.ts` (12, timer counts);
  - seven integration specs (209);
  - `telemetry/tests/sse-subscription-metrics.spec.ts` (16).

  The names of all 483 are frozen.

**Typecheck baseline.** The git-ignored `apps/chat-api/out-tsc/tsconfig.typecheck.json` (spec) and `tsconfig.app-typecheck.json` (app) are declaration-emitting copies of the B14 configs, with `outDir` set to the scratch `dts-b15` and `dts-b15-app` folders. On the base commit they report 5 and 4 errors, all environmental:

- `net/proxy-agent.setup.ts` (2);
- `telemetry/nestjs-otel-logger.ts`;
- `user-budgets/user-budgets.service.ts`;
- in the spec config only, `prompts/tests/prompt-name.dto.spec.ts`.

### Constraints

- `apps/chat-api/AGENTS.md` and `.claude/rules/nestjs-best-practices.md` (Logger per class, no `console`, config through `ConfigService`) and `.claude/rules/all-ts.md` (arrow functions, string enums, `/* */` multi-line comments, extensionless imports).
- Exported functions and methods get explicit return types.
- `describeErrorForLog` is not on `development`. The one `logger.error` call keeps its current `error instanceof Error ? error.stack : undefined` argument.
- The worktree's `node_modules` is a junction to the main checkout, so no `nx`, no `npm install` and no `npm run openapi`. Tests, `tsc` and `eslint` run through `node` on the main checkout's binaries.

## Goals / Non-Goals

**Goals:**

- Move lease bookkeeping into `GenerationLeaseStore` and expiry timing into `GenerationExpiryScheduler`, both plain classes the service owns.
- Leave `ConversationGenerationService` as the registry facade: public API, lifecycle state machine, terminal delivery, logs and metrics.
- Prove every invariant below by an existing test, a characterization test committed before the move, or a collaborator unit test.

**Non-Goals:**

- Fixing anything listed under Open Questions.
- Moving the public types or enums.
- Changing any injector, the module, the OpenAPI document, or the stale, max-duration and finalization semantics.
- Adding `unref()`, an interval or a new timer.

## Invariants and how each is preserved

The runtime is single-threaded Node. Every registry method except `onModuleDestroy` runs synchronously to completion, so the only possible interleavings happen between method calls, at timer callbacks, and around the one `await` in `onModuleDestroy`. The move keeps this:

| #   | Invariant                                                                                                                                                                                                                                                             | Preserved by                                                                                                    | Proof                                                                                                                                             |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| I1  | **Key exclusivity.** At most one entry per `ownerKey::path`. `register` never removes or replaces one, and every non-released state is a 409.                                                                                                                                              | `store.has` checked before minting; no store method replaces a key                                                     | existing `register`, `a present entry is always a conflict`, `generation memory diagnostics`; store spec                                          |
| I2  | **Lease identity.** One operation id per admitted entry, starting at 1 and incremented by one. A rejected registration mints none. Ids are never reused within an instance. Every worker method resolves by lease and is a no-op for a stale lease.                                                                  | `store.mintOperationId()` after the conflict check; `store.findByLease`                                         | existing race matrix `late callback…`, `register` tests; **C2**; store spec                                                                       |
| I3  | **Identity-checked key release.** The key is deleted only when the map still holds the same entry, and the index entry is deleted unconditionally.                                                                                                                                         | `store.remove(entry)` moves `releaseKey`'s two deletes verbatim                                                 | existing `attach after the finalization bound › frees the key…late settlement…`; store spec                                                       |
| I4  | **Settle once.** `releaseResources` runs its body at most once (`resourcesReleased`). `metrics.finish` is idempotent, and `settled` resolves once.                                                                                                                                         | guard stays in facade                                                                                           | existing race matrix (7 cases), `a throwing terminal listener…`                                                                                  |
| I5  | **Cancellation only from `Active`.** This holds for `abort`, `abortByGeneration`, `cancel`, `requestUserStop`, the stale sweep and the max-duration callback. Shutdown is the exception: it writes `cancelReason ??=` without a state change.                                                                                       | the guards stay in the facade                                                                                   | existing `storage-authorized Stop`, `stale expiry`; **C6**, **C7**, **C8**, **C9**                                                                |
| I6  | **Cancellation order.** Reason, then `CancelRequested`, then gauge, then `abort()`. Synchronous `abort` listeners see the reason already recorded.                                                                                                                                                          | one `requestCancellation` (D5) with that order                                                                  | **C15** (no existing test observes the order from inside an abort listener; upstream adapters react to the signal synchronously) |
| I7  | **Max-duration timer.** It is armed once per admitted entry, after the entry is built and before insertion, and fires after `maxGenerationDurationMs`. It resolves by captured `operationId` and acts only on `Active`. It is cleared only by `releaseResources`. It is never unref'd.                                                         | `scheduler.armMaxDuration(cb)` in the same position; callback body stays in facade (D3)                         | existing `max-duration timeout` (9), `log redaction`; **C1**, **C8**, **C9**; scheduler spec                                                      |
| I8  | **Stale sweep.** It runs only at the start of `register`, before the conflict check. One `Date.now()` read gives the cutoff, compared with strict `<`. It touches only `Active` entries, iterates live in insertion order, and has no interval. Threshold = `max(30 min, max) + 1 min`.                                                         | `scheduler.staleCutoff()` once per sweep; loop stays in facade                                                  | existing `stale expiry cancels, never removes` (3), threshold `it.each`; **C10**, **C11**; scheduler spec (derivation)                            |
| I9  | **Finalization bound.** `beginFinalizing` arms a fresh timer on every call for any entry found by lease, regardless of `resourcesReleased`. When it fires, it does nothing if resources are already released; otherwise it calls `retainUnsettled`.                                                                                  | `scheduler.armFinalizationBound(cb)` replaces the inline `setTimeout`; callback unchanged                       | existing `finalization bound` (2), `attach after the finalization bound` (6); **C3**, **C4**, **C5**                                              |
| I10 | **Retained ownership.** `retainUnsettled` and `abandonPreparation` never free the key. `attach` refuses once `resourcesReleased` is set.                                                                                                                                                         | unchanged facade code                                                                                           | existing `abandoned preparation` (7), `attach after the finalization bound`                                                                       |
| I11 | **Attach atomicity.** The snapshot and the emitter are returned in one synchronous step.                                                                                                                                                                                                       | unchanged                                                                                                       | existing `attach`, integration attach specs                                                                                                       |
| I12 | **Terminal delivery.** `rawListeners('terminal')` are called one by one under `try/catch`, then `removeAllListeners`. `setMaxListeners(0)`.                                                                                                                                                         | unchanged                                                                                                       | existing `a throwing terminal listener…`, `many concurrent attach subscribers`                                                                    |
| I13 | **Release order.** Resource release (timers, then listeners) runs before key release. Key release is store removal, then `Released`, then `finish`, then `settled`.                                                                                                                                            | `settle` unchanged; `releaseKey` calls `store.remove` first                                                     | **C14**; existing gauge tests                                                                                                                     |
| I14 | **Shutdown.** Iterates a snapshot in insertion order. For each entry: `??= Shutdown`, then abort, then either a background settle or a foreground release plus collect. Waits on the flush race only if something was collected, then clears the flush timer. Finally settles every remaining entry, again over a snapshot.                                       | `store.snapshot()`; the `pending.length > 0` guard stays in the facade; `scheduler.awaitFlush(pending)` (D4)    | existing `shutdown flush of foreground entries` (3), `memory diagnostics › shutdown` (2), registry-races shutdown cases (4); **C13**               |
| I15 | **Logs.** The text of the four messages is unchanged. They are emitted by the facade's `Logger` (context `ConversationGenerationService`), and no owner key or subject is logged.                                                                                                                                        | no logger in either collaborator (D7)                                                                           | existing `log redaction` (2), `abandoned preparation › logs the pending step…`; **C12**                                                           |
| I16 | **Gauge.** `trackGeneration` is called once per admitted entry, after the conflict check. There is one `setState` per transition and one `finish` at key release.                                                                                                                                            | unchanged facade code                                                                                           | existing `generation memory diagnostics` (9), `sse-subscription-metrics.spec.ts`                                                                  |
| I17 | **No new microtask boundary.** No method gains an `await`, and the shutdown path without pending entries stays synchronous up to the final settlement loop.                                                                                                                                       | D4                                                                                                              | existing `detaches a background entry at once without waiting`; **C13**                                                                           |
| I18 | **Per-instance isolation.** Each `new ConversationGenerationService` owns its own maps, counter and timing.                                                                                                                                                                                            | collaborators constructed per instance (D1)                                                                     | the 26 direct constructions in specs; store spec                                                                                                  |
| I19 | **Fake-timer compatibility.** Timers resolve the global `setTimeout` and `clearTimeout` at call time.                                                                                                                                                                                       | the scheduler calls the globals directly (D3)                                                                   | scheduler spec `honours fake timers installed after construction`; the whole guard set (services are built under real timers, then fake timers are installed) |
| I20 | **No cross-instance coordination here.** The registry is process-local. Cross-pod exclusion is the stored `foregroundGeneration` marker (`ForegroundGenerationLock`), and the local half of a cross-principal Stop is `abortByGeneration`. No Redis or cache is involved.                                                                       | not touched                                                                                                     | existing `foreground-lock` spec (20), `storage-authorized Stop` (4)                                                                               |

## Decisions

### D1. Plain classes owned by the service, not Nest providers

`GenerationLeaseStore` and `GenerationExpiryScheduler` are plain classes that the service constructs in its constructor. They follow the pattern of `GenerationPreparation` and `ForegroundGenerationLock`, which `ConversationStreamingService` constructs itself.

- **Unchanged constructor.** The constructor keeps `(configService, @Optional() @Inject(GENERATION_SHUTDOWN_FLUSH_MS) shutdownFlushMs)`, so the 26 direct constructions in 7 spec files and the seven testing modules that provide the token keep working with no edit.
- **Per-instance state.** Each service instance owns its registry (I18). Providers would be module singletons.
- **Simpler timers.** Timer ownership stays with the object whose `onModuleDestroy` settles everything, so no second lifecycle hook has to be ordered against the first.

**Rejected:** injectable providers (proposal alternative 2).

### D2. Ownership map

| Owner                       | Holds                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GenerationLeaseStore<T>`   | `registry` map, `entriesByOperationId` map, `nextOperationId`; `findByKey(key)`, `findByOperationId(id)`, `mintOperationId()`, `insert(entry)`, `remove(entry)`, `entries()` (live iterator), `snapshot()` (array copy); generic over `T extends GenerationLeaseStoreEntry` (`{ key, operationId }`). Revised in review, see D8                                                                |
| `GenerationExpiryScheduler` | `maxGenerationDurationMs`, `finalizeTimeoutMs`, `shutdownFlushMs`, `staleThresholdMs` (readonly); `armMaxDuration(onElapsed)`, `armFinalizationBound(onElapsed)`, `clearTimers(entry)` (takes `Pick<GenerationEntry, 'maxDurationTimer' \| 'finalizeTimer'>`), `staleCutoff()`, `awaitFlush(pending)`; exported `deriveStaleThresholdMs(maxMs)` plus `STALE_ENTRY_FLOOR_MS`/`STALE_GRACE_MS` |
| `ConversationGenerationService` | config resolution (same `configService.get` calls in the same order), `buildKey`, entry construction, `register`, every public method, `requestCancellation`, `releaseResources`, `releaseKey`, `settle`, `retainUnsettled`, `onModuleDestroy` policy, every log line, every gauge call, `digestOwnerKey`, `createPlaceholderMessage`, `toGaugeState` and every public export                    |

The service constructor builds `new GenerationExpiryScheduler({ maxGenerationDurationMs, finalizeTimeoutMs, shutdownFlushMs })` from the values it resolves today. Its private timing fields go away. Wherever a private field was read, the service reads the scheduler's readonly field instead.

### D3. Timer handles stay on the entry; callbacks stay in the facade

`maxDurationTimer` and `finalizeTimer` remain fields of `GenerationEntry`, as `generation-registry` lists. The scheduler returns the handle and the service stores it, exactly where the inline `setTimeout` used to. The callbacks are built in the facade:

- **Max-duration:** an arrow that captures only `operationId` and calls a private `expireAtMaxDuration(operationId)`. It resolves through the store, checks `Active`, logs, then calls `requestCancellation(entry, MaxDuration)`.
- **Finalization bound:** the existing `if (entry.resourcesReleased) return; this.retainUnsettled(entry);` arrow.

The scheduler only calls `setTimeout(onElapsed, ms)` and `clearTimeout(...)` through the globals at call time (I19). It never calls `unref` (I7).

**Rejected:** a scheduler-owned handle map keyed by operation id. It would duplicate the `resourcesReleased` guard as a second source of truth, change what an entry stores, and need its own cleanup on removal.

### D4. No new await; the flush guard stays in the facade

`scheduler.awaitFlush(pending)` is the `Promise.race` of `Promise.all(pending)` against a `shutdownFlushMs` timer, followed by `clearTimeout`. The `if (pending.length > 0)` check stays in `onModuleDestroy`. If the check moved into the async helper, the shutdown path with only background entries would gain an `await` before the final settlement loop, a microtask shift that I17 forbids.

### D5. One cancellation path

`abort` and the stale and max-duration paths each write the four cancellation steps inline today. All three will call the existing private `requestCancellation(entry, reason)`. Its order (reason, `CancelRequested`, `metrics.setState(toGaugeState(...))`, `abortController.abort()`) is identical to every copy. The guards (`Active`, the `generationId` match) and the two warnings stay before the call. C15 pins what an `abort` listener observes before the dedupe.

### D6. Characterization tests first (slice 1)

The new `describe('registry timing and bookkeeping characterization', …)` block is appended to `conversation-generation.service.spec.ts`. It reuses `makeConfigService`, `destroyNow` and the file's constants. It runs against the unchanged service, and the later slices never edit it. The cases:

- **C1:** `register` arms exactly one timer. A rejected conflicting `register` arms none. Advancing the clock by 0 adds no sweep timer, because no interval exists.
- **C2:** a rejected registration consumes no operation id. The next admitted lease's `operationId` is the previous one plus 1.
- **C3:** `beginFinalizing` arms one more timer, for a count of 2. `complete` clears both, for a count of 0.
- **C4:** two `beginFinalizing` calls on one lease leave 2 pending finalization timers beside the max-duration timer. The entry is retained (attach refused, terminal `error` delivered) when the first call's bound elapses. This pins OQ1.
- **C5:** during the shutdown flush window, a worker's `beginFinalizing` followed by `complete` leaves 1 timer pending after `destroy` resolves. Advancing past `GENERATION_FINALIZE_TIMEOUT_MS` delivers nothing and changes no gauge. This pins OQ2.
- **C6:** during the shutdown flush window, `abort(owner, path, id)` returns `true`, `getCancellation` changes from `Shutdown` to `UserStop`, and `getStatus` reports `Stopped`. This pins OQ3.
- **C7:** shutdown keeps a reason that is already recorded. A user-stopped entry still reports `UserStop`, and a max-duration-cancelled one still reports `MaxDuration`, while the flush is pending.
- **C8:** a max-duration timer that fires on a user-stopped, unsettled entry changes nothing. The reason stays `UserStop` and no warning is logged.
- **C9:** a max-duration timer that fires on a `Finalizing` entry changes nothing. The signal is not aborted and `getCancellation` reports none.
- **C10:** the stale boundary is strict, checked with `vi.setSystemTime`. At exactly `startedAt + threshold`, a sweeping `register` leaves the entry active. One millisecond later it expires the entry. This is checked for the default config (31 min) and for `MAX_GENERATION_DURATION_MS` = 45 min (46 min).
- **C11:** the sweep runs before the conflict check. A `register` on a stale entry's own key aborts that entry with `StaleExpiry` and still throws `ConflictException`.
- **C12:** the stale, max-duration and abandoned-preparation warnings are emitted with logger context `ConversationGenerationService`. The test reads `vi.spyOn(Logger.prototype, 'warn').mock.contexts`.
- **C13:** when the foreground worker settles inside the flush window, `onModuleDestroy` resolves before the bound and `vi.getTimerCount()` is 0, because the flush timer was cleared.
- **C14:** a terminal listener that calls `register` for the same owner and path gets a `ConflictException`, which the listener catches. After `complete` returns, the same `register` succeeds, because the key is freed after terminal delivery.
- **C15:** an `abort`-event listener on the lease's signal reads `getCancellation(lease)` and sees the reason already set. This is checked for `abort()`, `abortByGeneration`, `cancel(LockLost)`, the stale sweep and the max-duration timer.

### D7. Logs stay in the facade

Neither collaborator logs. Every message keeps its text and is still emitted by `new Logger(ConversationGenerationService.name)`, so, unlike `split-applications-service` D8, no logger context changes. C12 proves it.

### D8. `GenerationEntry` stays beside the service; the store is generic

**Revised in review (PR #10185).** The first version moved `GenerationEntry` into `generation-lease-store.ts`, which then imported `GenerationLifecycleState`, `GenerationCancelReason` and `GenerationLease` back from the service with `import type`. The edge was erased at runtime, but the leaf depended on its facade, and "the store never reads lifecycle state" was enforced only by a doc comment.

The final version keeps `GenerationEntry` as a private interface in `conversation-generation.service.ts`, where it is on `development`. The store is `GenerationLeaseStore<T extends GenerationLeaseStoreEntry>`, and `GenerationLeaseStoreEntry` is `{ readonly key: string; readonly operationId: number }`. The store imports nothing from the service, so there is no cycle, and it cannot read anything else on an entry. The service builds `new GenerationLeaseStore<GenerationEntry>()`.

The same revision drops two duplicate store methods. `has(key)` was `findByKey(key) !== undefined`, which `register` now calls. `findByLease(lease)` was `findByOperationId(lease.operationId)`, which is now the service's private `resolveByLease(lease)` again, as on `development`.

**Rejected:** moving the public enums into a new types file to break the edge. It changes where 7 importers' names are declared, which is outside B15, and it is listed as a follow-up.

### D9. Expected sizes

- `conversation-generation.service.ts`: about 640 lines. Moving the entry type saves 65 lines, the timing constants and derivation about 25, the flush race about 12, the maps and resolution about 10, and the cancellation dedupe about 12, offset by about 10 lines of collaborator wiring. The acceptance ceiling is 660.
- `generation-lease-store.ts`: about 150 lines.
- `generation-expiry-scheduler.ts`: about 120 lines.

Most of what stays is JSDoc on the public API and the public type declarations, which are a non-goal here.

### D10. Verification without `nx`

Per slice:

- the 18 guard spec files plus any new spec, through `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run --config vitest.config.ts …` from `C:\tmp\b15\apps\chat-api`, with a JSON report and a full-name comparison (`compare-names.cjs`);
- both `out-tsc` typecheck configs, expecting 5 and 4 errors;
- a one-time TS2322 probe, which proves the config type-checks the generation folder;
- `eslint` and `prettier --check` on the touched files;
- `git diff --stat` scope check.

OpenAPI needs no run: no controller or DTO changes. The confirmation is that `libs/chat-api-client/openapi.json` and `apps/chat-api/src/**/*.controller.ts` are absent from the diff.

## Risks / Trade-offs

- **[A wrapper captures `setTimeout` at import or construction]** → Services built under real timers would then ignore fake timers, and many guard tests would hang or fail. Mitigation: D3/I19 and a dedicated scheduler test.
- **[A microtask shift in shutdown]** → Background entries would settle a tick later. Mitigation: D4, C13 and the existing `detaches a background entry at once` test, which awaits shutdown under fake timers without advancing.
- **[Live versus snapshot iteration mixed up]** → The shutdown loops mutate the map while iterating, so they must use `snapshot()`. The sweep and `abortByGeneration` don't mutate it and use `entries()`. Mitigation: the store spec covers both, and the existing shutdown tests cover the use.
- **[The dedupe changes what an abort listener sees]** → Mitigation: C15 runs before the dedupe.
- **[Pinning latent quirks makes them look intended]** → Mitigation: each pinned case carries a comment naming its Open Question, so a later fix updates the test deliberately.
- **[Size goal missed]** → The facade keeps about 230 lines of public types and JSDoc. The ceiling is set from D9, not from a round number.

## Migration Plan

There is no runtime migration. The slices are:

1. Characterization tests, `test(chat-api)`.
2. The scheduler, `chore(chat-api)`.
3. The store and the cancellation dedupe, `chore(chat-api)`.
4. The final verification pass.

Each slice is one commit with explicit pathspecs and is green on its own. Rollback is reverting the slice commits. The characterization tests pass against either version.

## Open Questions

None of these is fixed by this change. OQ1–OQ3 are pinned by characterization tests. Each line ends with the user's decision.

- **OQ1 (latent; no current caller triggers it).** `beginFinalizing` does not guard re-entry. A second call overwrites `entry.finalizeTimer` without clearing the first. The first timer still fires and can retain the entry, releasing its subscribers, before the second bound would have. Today every worker calls it once (`ForegroundGenerationLock.writeTerminalState`, `BackgroundGenerationService`). Should a second call clear the first timer, or be ignored? Pinned by C4. **Resolved:** pinned as current behaviour here; fixed in a separate `fix` change right after B15, which decides between clearing the first timer and ignoring the second call and updates C4 deliberately.
- **OQ2 (possible timer leak).** `beginFinalizing` arms a finalization timer even when the entry's resources are already released. The shutdown flush window is the reachable case: a foreground worker dispatches its terminal write after `onModuleDestroy` released resources. That timer is never cleared, because `releaseResources` returns early on its guard. So after the worker settles, a 60 s (`GENERATION_FINALIZE_TIMEOUT_MS`) timer stays pending. It is not unref'd. On SIGTERM, `app.enableShutdownHooks()` (`apps/chat-api/src/main.ts`) re-raises the signal after the hooks, so process exit is not blocked in production. In tests and on a programmatic `app.close()`, it keeps the event loop alive until it fires; it does nothing when it fires. The same call also moves an entry's state back to `Finalizing`, which would be a gauge regression if it ever followed `Settling`. Should `beginFinalizing` skip arming once resources are released? Pinned by C5. **Resolved:** pinned as current behaviour here; the same follow-up `fix` change makes `beginFinalizing` not arm (or clear) the bound once resources are released and stops the `Settling` → `Finalizing` regression, then updates C5 deliberately.
- **OQ3 (behaviour question).** Shutdown writes `cancelReason ??= Shutdown` but leaves `lifecycleState` (and the gauge) at `Active`. During the up-to-10 s flush window, a user Stop (`abort` / `abortByGeneration`), `cancel(LockLost)` or a stale sweep still passes its `Active` guard and overwrites the `Shutdown` reason. The worker then persists a user stop or a non-user abort instead of the shutdown interruption. Is that intended, or should shutdown move the entry to `CancelRequested`? Pinned by C6. **Resolved:** pinned as current behaviour here; the same follow-up `fix` change keeps the `Shutdown` reason from being overwritten during the flush window and updates C6 deliberately.
- **OQ4 (spec text mismatch, harmless).** `generation-registry` "Active generations are bounded by a server-owned max-duration timeout…" says "No path other than settlement SHALL clear this timer". The code also clears it in `releaseResources` when called from `retainUnsettled` (finalization bound, abandoned preparation) and from shutdown. In all three cases the entry is no longer `Active`, so a firing timer would be a no-op anyway. Should that sentence be reworded in a follow-up spec change? This change does not touch that requirement. **Resolved:** not reworded here; the follow-up `fix` change for OQ1–OQ3 rewords it in its `generation-registry` delta.
- **OQ5 (follow-up, not a defect).** No registry timer is unref'd. This is correct while `onModuleDestroy` settles everything, and this change keeps it so. Moving the public enums and interfaces (about 120 lines) into `generation.types.ts` with re-exports would bring the facade to about 520 lines. Should that be a separate item? **Resolved:** follow-up only, outside B15.
