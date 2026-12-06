Slicing strategy: **risk-first refactor slices**. Each slice is one commit, green on its own, with no behaviour change.

- Slice 1 adds the characterization tests against unchanged code, so every later slice runs on a proven net. That includes the latent quirks in design Open Questions OQ1–OQ3.
- Slice 2 moves the riskiest piece first: timers, which bring fake-timer capture, timer counts and the shutdown microtask path.
- Slice 3 moves the bookkeeping and deduplicates the cancellation sequence.
- Slice 4 is the closing verification.

No slice edits an existing assertion or test name, or a characterization test after slice 1. If one would need to, stop: the refactor has changed behaviour. If something looks like a bug, add it to design.md Open Questions and the report. Never fix it in this change.

**Standard checks.** This worktree is junctioned to `c:\projects\ai-dial-chat\node_modules`. Never run `nx`, `npm install` or `npm run openapi`: they write into the main checkout. CI runs the full `nx` suite.

- **Scratch** below means `C:/Users/PALINA~1/AppData/Local/Temp/claude/3435ff383a8556b9/a288437a-62a5-487b-b273-e64431bdd926/scratchpad`.
- **Guard set:** the 18 spec files that construct the real service.
  - In `src/conversations/generation/`: `background-generation.service.spec.ts`, `conversation-generation.service.spec.ts`.
  - In `src/conversations/streaming/tests/`: `conversation-streaming.annotations.spec.ts`, `.foreground-lock.spec.ts`, `.registry-races.spec.ts`, `.responder.spec.ts`, `.routing.spec.ts`.
  - In `src/conversations/tests/`: `attach-generation-backpressure.spec.ts`, `attach-generation.integration.spec.ts`, `background-attach.integration.spec.ts`, `completion-persistence.integration.spec.ts`, `completion-response-lifecycle.spec.ts`, `completions.integration.spec.ts`, `conversation-title-stream.controller.integration.spec.ts`, `conversation.controller.integration.spec.ts`, `project-completions.integration.spec.ts`.
  - Elsewhere: `src/projects/tests/project-conversations.integration.spec.ts`, `src/telemetry/tests/sse-subscription-metrics.spec.ts`.

  Baseline on c941a2f0a: 483 tests, all passing; `conversation-generation.service.spec.ts` has 84. The baseline report is `<scratch>/b15-baseline.json`.
- **Tests.** Run from the upper-case path `C:\tmp\b15\apps\chat-api` with `timeout 400 node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run --config vitest.config.ts <files> --reporter=json --outputFile=<scratch>/b15-<slice>.json`. Use `vitest.config.ts`, not `.mts`. Compare names with `node <scratch>/compare-names.cjs <before.json> <after.json>`.
- **Typecheck.** The git-ignored `apps/chat-api/out-tsc/tsconfig.typecheck.json` (spec, `outDir` `<scratch>/dts-b15`) and `apps/chat-api/out-tsc/tsconfig.app-typecheck.json` (app, `outDir` `<scratch>/dts-b15-app`) are declaration-emitting copies of the B14 configs and already exist. Run `timeout 300 node C:/projects/ai-dial-chat/node_modules/typescript/bin/tsc -p <config>` from `C:\tmp\b15`. The baseline is exactly 5 spec errors and 4 app errors:
  - `net/proxy-agent.setup.ts` ×2;
  - `telemetry/nestjs-otel-logger.ts`;
  - `user-budgets/user-budgets.service.ts`;
  - spec only: `prompts/tests/prompt-name.dto.spec.ts`.

  Any other error is a regression. Declaration emit also enforces explicit types on exported members.
- **Lint and format.** Run `node C:/projects/ai-dial-chat/node_modules/eslint/bin/eslint.js <touched files>` and `node C:/projects/ai-dial-chat/node_modules/prettier/bin/prettier.cjs --check <touched files>`.
- **Scope.** `git diff --stat HEAD~1` lists only `apps/chat-api/src/conversations/generation/**`. No `*.controller.ts`, DTO, `conversation.module.ts` or `libs/chat-api-client/openapi.json` appears in it, so OpenAPI is unaffected and no `npm run openapi` is needed.
- **Commits.** Stage new files with `git add <paths>`, then `git commit -m "<msg>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <explicit paths>`. Do not push.

## 1. Slice 1 — characterization tests (tests only)

- [x] 1.1 Append `describe('registry timing and bookkeeping characterization', …)` to `apps/chat-api/src/conversations/generation/conversation-generation.service.spec.ts`. Reuse `makeConfigService`, `destroyNow`, `OWNER_KEY`, `OTHER_OWNER_KEY`, `PATH`, `GENERATION_ID` and `FOREGROUND_SHUTDOWN_FLUSH_MS`. Use fake timers in `beforeEach` and `vi.useRealTimers()` in `afterEach`, and restore every `Logger.prototype` spy. Add cases C1–C15 exactly as listed in design D6. Name each test after the observable behaviour. Give C4, C5 and C6 a `/* … */` comment naming the Open Question they pin (OQ1, OQ2, OQ3) and saying that the behaviour is pinned as current, not endorsed.
- [x] 1.2 Verification:
  - Run the guard set. Expect 483 + 15 or more tests (more if a case is an `it.each`), all passing.
  - `compare-names.cjs` against `b15-baseline.json` must show only additions, all under the new `describe`.
  - Typecheck both configs (5/4 errors). Lint and prettier the spec file.
  - `git diff --stat` shows only the spec file.
- [x] 1.3 Commit `test(chat-api): characterize generation registry timers, shutdown and bookkeeping` with pathspec `apps/chat-api/src/conversations/generation/conversation-generation.service.spec.ts`. Save the report as `<scratch>/b15-s1.json`; it is the name baseline for slices 2–4.

## 2. Slice 2 — `GenerationExpiryScheduler`

- [x] 2.1 Create `apps/chat-api/src/conversations/generation/generation-expiry-scheduler.ts` (design D2, D3, D4):
  - **Exports:** `STALE_ENTRY_FLOOR_MS` and `STALE_GRACE_MS`, moved from the service with their comments; `interface GenerationExpiryTiming { maxGenerationDurationMs; finalizeTimeoutMs; shutdownFlushMs }`; `const deriveStaleThresholdMs = (maxGenerationDurationMs: number): number`, which keeps the D8 comment from the constructor.
  - **`class GenerationExpiryScheduler`:** readonly `maxGenerationDurationMs`, `finalizeTimeoutMs`, `shutdownFlushMs` and `staleThresholdMs`.
  - **Methods:** `armMaxDuration(onElapsed: () => void): NodeJS.Timeout`; `armFinalizationBound(onElapsed: () => void): NodeJS.Timeout`; `clearTimers(timers: { maxDurationTimer: NodeJS.Timeout; finalizeTimer?: NodeJS.Timeout }): void`, which clears max-duration first, then finalize if set; `staleCutoff(): number`, which returns `Date.now() - this.staleThresholdMs`; and `awaitFlush(pending: Promise<void>[]): Promise<void>`, which moves the `Promise.race` and `clearTimeout` block verbatim.
  - **Rules:** call the globals `setTimeout` and `clearTimeout` directly in each method. No `unref`, no logger, no `@Injectable`. Give every exported member an explicit return type.
- [x] 2.2 In `apps/chat-api/src/conversations/generation/conversation-generation.service.ts`:
  - Keep the constructor signature and the two `configService.get` calls in their order. Build `private readonly expiry = new GenerationExpiryScheduler({...})` from the resolved values, and drop the four private timing fields.
  - In `register`, replace the inline `setTimeout` with `this.expiry.armMaxDuration(() => this.expireAtMaxDuration(operationId))`, in the same position: after the entry literal, before insertion. Move the callback body verbatim, including the warning, into a private `expireAtMaxDuration(operationId: number): void`. It keeps its inline cancellation steps until slice 3.
  - In `requestFinalizationBound`, use `this.expiry.armFinalizationBound(...)` with the unchanged arrow.
  - In `releaseResources`, use `this.expiry.clearTimers(entry)` at the same point.
  - In `requestCancellationForExpired`, use `const cutoff = this.expiry.staleCutoff()`.
  - In `onModuleDestroy`, keep `if (pending.length > 0)` and call `await this.expiry.awaitFlush(pending)` inside it.
  - Keep every exported name.
- [x] 2.3 Create `apps/chat-api/src/conversations/generation/generation-expiry-scheduler.spec.ts` with these cases:
  - `deriveStaleThresholdMs` for a maximum below, equal to and above the 30-minute floor;
  - `armMaxDuration` and `armFinalizationBound` fire at their configured milliseconds and not one earlier;
  - `clearTimers` clears both handles and tolerates a missing finalize handle;
  - `staleCutoff` follows `vi.setSystemTime`;
  - `awaitFlush` resolves when every pending promise settles and leaves `vi.getTimerCount()` at 0; it resolves at the bound when one never settles;
  - it honours fake timers installed after the scheduler was constructed under real timers (I19);
  - under real timers, armed timers report `hasRef()` as `true`, so nothing is unref'd; clear them at the end of the test.
- [x] 2.4 Verification:
  - Run the guard set plus `generation-expiry-scheduler.spec.ts`. `compare-names.cjs` of the guard set against `b15-s1.json` must report `SAME`, all passing.
  - Typecheck (5/4). Once only, add `const probe: number = 'x';` to the new scheduler file, confirm both configs report exactly one extra TS2322 there, then remove it.
  - Lint and prettier the touched files. Scope check.
- [x] 2.5 Commit `chore(chat-api): move generation expiry timing and timers into GenerationExpiryScheduler` with pathspecs for the service, the scheduler and its spec.

## 3. Slice 3 — `GenerationLeaseStore` and one cancellation path

- [x] 3.1 Create `apps/chat-api/src/conversations/generation/generation-lease-store.ts` (design D2, D8).
  - Move the `GenerationEntry` interface and its JSDoc verbatim, and export it. Import `GenerationLifecycleState`, `GenerationCancelReason` and `GenerationLease` with `import type` from `./conversation-generation.service`. `ConversationMessageDto`, `GenerationTracker` and `EventEmitter` are type-only imports too.
  - `class GenerationLeaseStore` holds `private readonly registry = new Map<string, GenerationEntry>()`, `private readonly entriesByOperationId = new Map<number, GenerationEntry>()` and `private nextOperationId = 1`.
  - Its methods, each with an explicit return type:
    - `has(key): boolean`;
    - `findByKey(key): GenerationEntry | undefined`;
    - `findByOperationId(operationId: number): GenerationEntry | undefined`;
    - `findByLease(lease: GenerationLease): GenerationEntry | undefined` (delegates to `findByOperationId`);
    - `mintOperationId(): number` (post-increment);
    - `insert(entry): void` (registry first, then index);
    - `remove(entry): void` (moves `releaseKey`'s identity-checked delete and the index delete verbatim);
    - `entries(): IterableIterator<GenerationEntry>` (live `registry.values()`);
    - `snapshot(): GenerationEntry[]` (`[...registry.values()]`).
  - No logger, no state writes.
- [x] 3.2 In `conversation-generation.service.ts`:
  - Add `private readonly leases = new GenerationLeaseStore()` and drop the two maps, the counter and `resolveByLease`.
  - **`register`:** `this.leases.has(key)` for the conflict, `this.leases.mintOperationId()` after it, and `this.leases.insert(entry)` where the two `set` calls were.
  - **`releaseKey`:** call `this.leases.remove(entry)` first, then the unchanged state, `finish` and `resolveSettled` lines.
  - **`onModuleDestroy`:** `this.leases.snapshot()` in both loops.
  - **Live iteration:** `requestCancellationForExpired` and `abortByGeneration` iterate `this.leases.entries()`.
  - **Lookups:** every `this.registry.get(this.buildKey(...))` becomes `this.leases.findByKey(...)`, and every `resolveByLease` becomes `this.leases.findByLease`. `expireAtMaxDuration` resolves through `this.leases.findByOperationId(operationId)`.
  - **Cancellation dedupe (design D5):** `abort`, `requestCancellationForExpired` and `expireAtMaxDuration` call `this.requestCancellation(entry, reason)` in place of their inline four-step copies, after their guards and warnings.
  - Keep every JSDoc that describes public behaviour. Fix any comment that named a moved field.
- [x] 3.3 Create `apps/chat-api/src/conversations/generation/generation-lease-store.spec.ts` with these cases:
  - minted ids start at 1 and increase by one;
  - `insert`, `has`, `findByKey`, `findByOperationId` and `findByLease` agree;
  - `remove` frees the key and index entry;
  - `remove` of a superseded entry leaves the new key holder in place and removes only its own index entry;
  - `remove` of an absent entry is a no-op;
  - `entries()` yields in insertion order and is live;
  - `snapshot()` is a copy that is unaffected by removal while iterating;
  - two stores share no state.
- [x] 3.4 Verification:
  - Run the guard set plus both new specs. `compare-names.cjs` of the guard set against `b15-s1.json` must report `SAME`, all passing.
  - Typecheck (5/4). Lint and prettier the touched files. Scope check.
  - `wc -l` on the three source files against the acceptance ceilings: 660 for the service, 200 for each collaborator.
  - Result: the service is 672 lines, over the 660 ceiling (store 143, scheduler 104). Accepted by the user under the measured-size rule: the extra lines are moved code and the new `expireAtMaxDuration`/imports, not new logic; the ceiling is recorded as 672. Moving the public types (OQ5) is the follow-up that brings it to about 550.
- [x] 3.5 Commit `chore(chat-api): move generation lease bookkeeping into GenerationLeaseStore` with pathspecs for the service, the store and its spec.

## 4. Slice 4 — closing verification

- [x] 4.1 Run the whole `apps/chat-api` suite once from `C:\tmp\b15\apps\chat-api` with `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run --config vitest.config.ts --reporter=json --outputFile=<scratch>/b15-full.json`, with a 600 s timeout. Compare its failures with a run of the same command on c941a2f0a. Only failures that also occur on the base are acceptable, and each one goes in the PR body.
  - Result: 10 540 tests, 2 failures. `src/openapi/tests/user-usage-history-response.schema.spec.ts` (`requires a period query parameter typed by the named UsageHistoryPeriod enum`) also fails with the generation folder at c941a2f0a. `src/files/tests/upload/files-upload.service.spec.ts` (`completes a transfer that outlasts the idle limit while bytes keep flowing`) is a timing flake under load and passes alone.
- [x] 4.2 Confirm these:
  - `git diff origin/development --stat` lists only the generation folder and this change folder;
  - `grep -rn "unref\|setInterval" apps/chat-api/src/conversations/generation/*.ts` (non-spec) finds nothing;
  - `grep -n "setTimeout\|clearTimeout" apps/chat-api/src/conversations/generation/conversation-generation.service.ts` finds nothing, so every timer goes through the scheduler.
- [x] 4.3 Re-read the `generation-registry-decomposition` and `generation-registry` delta specs against the final code: file paths, method names, and the order in the "Lifecycle transitions…" requirement. If a name settled differently, update the delta, then run `npx openspec validate split-generation-registry --strict`. Run `npm run validate:specs` only if it does not invoke `nx`. Its scan of `openspec/specs/**` is unaffected until archive.
- [x] 4.4 Docs: no change is expected (proposal "Impact"). Confirm that `docs/architecture.md` "Generation lifecycle and admission" and `apps/chat-api/README.md` still describe the behaviour and name only `ConversationGenerationService`.
- [x] 4.5 If 4.3 changed a delta spec, commit it with `docs(openspec): align split-generation-registry specs with the final names` and the change folder as pathspec. Report the Open Questions OQ1–OQ5 to the user, unchanged and unfixed.

## 5. Review revision (PR #10185)

- [x] 5.1 Make `GenerationLeaseStore` generic over `GenerationLeaseStoreEntry` (`{ key, operationId }`) and keep `GenerationEntry` as a private interface in `conversation-generation.service.ts` (design D8, revised). Drop `has` and `findByLease`. `register` checks `findByKey(key) !== undefined`, and the service's private `resolveByLease` calls `findByOperationId(lease.operationId)`. Update `generation-lease-store.spec.ts` to plain `{ key, operationId }` records.
  - Result: the service is 742 lines, because `GenerationEntry` (66 lines with its JSDoc) is back in it; the store is 69. Moving the public types (OQ5) is still the follow-up that shrinks the service.
- [x] 5.2 In `openspec/specs/generation-registry-decomposition/spec.md`, keep only the durable ownership split. The timer counts, the `unref()` ban, the frozen-test requirement and the "no file outside `generation/` changes" scenario stay in this change's delta and design only, so the OQ1–OQ3 follow-up `fix` change does not violate the main spec. In `openspec/specs/generation-registry/spec.md`, drop "while their handles stay on the entry", so that follow-up can move the timer slots into the scheduler.
- [x] 5.3 Verification: the 18-file guard set plus the store and scheduler specs (20 files, 524 tests) pass; both typecheck configs report only the known 5/4 environmental errors; eslint and prettier pass on the touched files; `npm run validate:specs` reports no errors, and `openspec validate --type spec --strict` passes for both main specs.
