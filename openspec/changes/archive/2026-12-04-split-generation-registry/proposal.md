## Why

`apps/chat-api/src/conversations/generation/conversation-generation.service.ts` is 774 lines and is refactoring plan item B15. One class holds three concerns:

- **Lease bookkeeping.** Two maps (`registry` by `ownerKey::path`, `entriesByOperationId` by lease), the `nextOperationId` counter, `resolveByLease` (conversation-generation.service.ts:501) and the identity-checked delete in `releaseKey` (conversation-generation.service.ts:310). The 65-line `GenerationEntry` record (conversation-generation.service.ts:145) sits in the same file.
- **Expiry timing.** The derived stale threshold and the timeout config (constructor, conversation-generation.service.ts:241). The per-entry max-duration timer, armed inline in `register` (conversation-generation.service.ts:480). The finalization-bound timer (`requestFinalizationBound`, conversation-generation.service.ts:403). The stale cutoff (`requestCancellationForExpired`, conversation-generation.service.ts:381). The shutdown flush race (`onModuleDestroy`, conversation-generation.service.ts:359).
- **The registry facade.** The public API used by five collaborators, the lifecycle state machine, terminal delivery, logging and gauge tracking.

The same cancellation sequence (set the reason, move to `CancelRequested`, update the gauge, abort) is written out four times: in `abort`, `requestCancellation`, the stale sweep and the max-duration callback. Timer and bookkeeping edits land in the file that also owns the concurrency contract of `generation-registry`. That contract is enforced by 84 unit tests and about 400 cross-layer tests.

## What Changes

The change follows the plain-class collaborators the streaming service already owns: `GenerationPreparation` (`apps/chat-api/src/conversations/streaming/generation-preparation.ts`) and `ForegroundGenerationLock` (`apps/chat-api/src/conversations/streaming/foreground-generation-lock.ts`). `ConversationStreamingService` constructs both in its constructor (conversation-streaming.service.ts:127).

1. **Characterization tests first, against the unchanged service.** They pin the timer, ordering and shutdown branches that no test covers today (design D6). This slice changes no production code.
2. **`GenerationExpiryScheduler`** (new `generation-expiry-scheduler.ts`, a plain class). It owns the timeout values, the derived stale threshold, arming and clearing the max-duration and finalization-bound timers, the stale cutoff, and the shutdown flush race. It decides when; it never changes an entry's state, logs, or touches the gauge.
3. **`GenerationLeaseStore`** (new `generation-lease-store.ts`, a plain class). It owns the two maps, operation-id minting, lookup by key and by operation id, insertion and identity-checked removal. It is generic over the entry and reads only its key and operation id; `GenerationEntry` stays in the service file (design D8, revised in review). It makes no lifecycle decision.
4. **`ConversationGenerationService` stays the registry facade.** It keeps:
   - its file, class name, constructor signature, `GENERATION_SHUTDOWN_FLUSH_MS` injection and every exported name;
   - every public method;
   - the lifecycle transitions, `releaseResources`/`releaseKey`/`settle`, terminal delivery, every log line (same `Logger` context), and gauge updates.

   The four cancellation copies route through the existing private `requestCancellation`, which applies the same steps in the same order.

There is no behaviour change. These stay the same: the public API, state-transition order, the number of timers and when they are armed and cleared, log text and logger context, metrics, the order of `Map` iteration, and the single-threaded concurrency guarantees.

### Non-goals

- Fixing the latent timer and shutdown quirks this plan uncovers (design Open Questions). They are pinned by characterization tests and left for the user to decide.
- Adding `unref()`, an interval sweep, or any new timer.
- Moving the public enums or interfaces (`GenerationLifecycleState`, `GenerationLease`, `GenerationAttachment` and the others) out of the service file.
- Changing any injector (`ConversationStreamingService`, `ConversationCompletionsResponder`, `BackgroundGenerationService`, `GenerationPreparation`, `ForegroundGenerationLock`) or `ConversationModule`.
- Any change to an endpoint, DTO, the OpenAPI document, the generated client, the frontend or a lib.

### Acceptance criteria

- `conversation-generation.service.ts` is at most 660 lines (measured 672 after the split; accepted, see tasks 3.4; 742 after the review kept `GenerationEntry` in the service file, see tasks 5.1). `generation-lease-store.ts` and `generation-expiry-scheduler.ts` are each at most 200 lines.
- The 84 tests in `conversation-generation.service.spec.ts` and the 399 tests in the 17 other spec files that construct the real service pass, with the same names and no assertion edits. Baseline: 483 tests in 18 files, all passing.
- The characterization tests from slice 1 pass unchanged before and after the move.
- New unit specs `generation-lease-store.spec.ts` and `generation-expiry-scheduler.spec.ts` cover each collaborator method.
- `git diff origin/development --stat` shows no file outside `apps/chat-api/src/conversations/generation/` and `openspec/changes/split-generation-registry/`. In particular there is no controller, DTO, module or `libs/chat-api-client/openapi.json` change.
- The app and spec typecheck report only the known environmental errors: 4 in the app config and 5 in the spec config.

### Alternatives considered

1. **Baseline: deduplicate the cancellation sequence and stop there.** This has the lowest risk but leaves the file at about 760 lines with both concerns inline. Rejected as too small for B15.
2. **Injectable Nest providers for the two collaborators.** This would change `ConversationModule` and the service constructor. That breaks 26 direct `new ConversationGenerationService(...)` constructions in 7 spec files, plus the seven `Test.createTestingModule` setups in 5 spec files that provide `GENERATION_SHUTDOWN_FLUSH_MS`. It would also make two singletons share state that is per-instance today, because each `new ConversationGenerationService` owns its maps. Rejected (design D1).
3. **Plain classes owned by the service (chosen).** The constructor and DI stay the same. Each test's service keeps private maps and timing. The pattern already exists in the streaming folder.
4. **A scheduler that also owns the timer handles in its own map keyed by operation id.** This would put a second source of truth beside the entry's `resourcesReleased` guard, and it changes what `generation-registry` says an entry stores. Rejected (design D3).

### Rollback

The change is internal to `chat-api`. It keeps behaviour and has no data, config or contract migration. Each slice is one commit. Reverting the scheduler and store commits restores the inline code. The characterization tests stay valid against either version.

### Clarifying questions

- Should the uncovered quirks (design Open Questions OQ1–OQ4) stay pinned as current behaviour, as this plan assumes, or be fixed in a follow-up change? The default answer is to pin them now and fix them in a separate change.

## Capabilities

### New Capabilities

- `generation-registry-decomposition`: the structural contract of the generation registry. It covers the facade and its two plain-class collaborators: who owns which state, the API of each, what stays in the facade, and behaviour equivalence across the split, including timer count, order and logger context.

### Modified Capabilities

- `generation-registry`: the requirement "In-memory generation registry keyed by principal and path" says `ConversationGenerationService` tracks generations in an in-memory map and lists the entry's fields. After the split, the maps and the operation-id counter live in `GenerationLeaseStore`, which the service owns; `GenerationEntry` stays beside the service. The requirement gains one paragraph that says so. The behaviour does not change.

## Impact

- **Code:** `apps/chat-api/src/conversations/generation/`.
  - Edited: `conversation-generation.service.ts`.
  - New: `generation-lease-store.ts`, `generation-expiry-scheduler.ts` and their co-located specs.
- **Tests:** `conversation-generation.service.spec.ts` gains a characterization `describe` block in slice 1 and is otherwise frozen. The 17 other guard specs are untouched.
- **Unaffected:** `ConversationModule`, every injector, endpoints, `operationId`s, `libs/chat-api-client` (OpenAPI is unaffected because no controller or DTO changes), the frontend, libs, env vars, i18n (no strings), a11y and RTL (no UI), feature flags, and the generation gauge.
- **Docs:** none. `docs/architecture.md` ("Generation lifecycle and admission") and `docs/responses-api-integration.md` describe behaviour and name only `ConversationGenerationService`, which remains the facade.
- **Cross-instance coordination:** none in this code. The registry is process-local. Cross-pod exclusion is the stored `foregroundGeneration` marker in `ForegroundGenerationLock`, which this change does not touch. No Redis or cache is involved.
