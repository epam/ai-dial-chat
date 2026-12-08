## How the work is sliced

Slicing strategy: **risk-first refactor slices, one commit per part, each green on its own (design D5).**

1. Slice 1 records the baseline.
2. Slice 2 splits the registry spec, so the type move in slice 3 runs on per-concern guards.
3. Slices 4 and 5 split the other two specs.
4. Slice 6 updates docs and specs.

After its own slice, no slice edits an assertion, a test title, a mock value or a request in a moved case. If a slice would need such an edit, stop: the move has changed behaviour.

## Standard checks

**Junctioned worktree.**

- Never run `nx`, `npm install` or `npm run openapi` here.
- Never touch `c:\projects\ai-dial-chat`.
- CI runs the full `nx` suite.

**Paths.** `<scratch>` is `C:/Users/PALINA~1/AppData/Local/Temp/claude/3435ff383a8556b9/a288437a-62a5-487b-b273-e64431bdd926/scratchpad`. `<gen>` is `src/conversations/generation`, relative to `C:\tmp\gensplit\apps\chat-api`.

**Tests.**

- Run from `C:\tmp\gensplit\apps\chat-api` (upper-case `C:`):
  `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run --config vitest.config.ts <files> --reporter=json --outputFile=<scratch>/gen-<name>.json`
- Compare names with `node <scratch>/compare-names.cjs <before.json> <after.json>`. It must print `SAME` with no `NON-PASSED`.
- Count `it` occurrences with `grep -cE "^\s*it(\.each(<.*>)?)?[(\x60]"`.

**Typecheck.**

- Copy `C:\tmp\logsweep\apps\chat-api\out-tsc\tsconfig*.json` into `apps/chat-api/out-tsc/`. They already set `"noEmitOnError": false`. Set `outDir` to `<scratch>/dts-gensplit` and `<scratch>/dts-gensplit-app`.
- Run `node C:/projects/ai-dial-chat/node_modules/typescript/bin/tsc -p <config>` from `C:\tmp\gensplit`.
- Baseline: 5 errors in the spec program and 4 in the app program, all outside `src/conversations/`.
- For each new fixtures module and for `generation-registry.types.ts`, prove the config once:
  - add a temporary TS4094 probe and a `const probe: number = 'x';`;
  - confirm tsc reports both;
  - remove them.

**Lint.** `node C:/projects/ai-dial-chat/node_modules/eslint/bin/eslint.js <every file the slice touched>`, run from `C:\tmp\gensplit\apps\chat-api`.

**Commits.**

- `git add <new files>` first, then `git commit -m "…" -- <paths>`.
- Each body ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Never push without the user's request.

## 1. Slice 1 — baseline

- [x] 1.1 (done: 5 spec / 4 app errors, all outside `src/conversations/`) Set up the typecheck configs as in the standard checks and record both baselines in `<scratch>/gen-tsc-spec.txt` and `<scratch>/gen-tsc-app.txt`.
- [x] 1.2 (done: executed registry 114, background 56, adapter 68, all passing) Run each of the three specs alone. Save `<scratch>/gen-base-registry.json`, `<scratch>/gen-base-background.json` and `<scratch>/gen-base-adapter.json`, and record the executed counts and the `it` occurrence counts (98, 54, 58) here.
- [x] 1.3 (done: 9 spec files — the registry and background specs, three `conversation-streaming.*` specs, and `completion-persistence.integration`, `completion-response-lifecycle`, `completions.integration`, `conversation.controller.integration` in `conversations/tests/`; baseline 371/371) List every spec file under `apps/chat-api/src` that imports one of the seven names of design D4. Record the list as the slice 3 guard and save its baseline run as `<scratch>/gen-base-types-guard.json`.

## 2. Slice 2 — split the registry spec

- [x] 2.1 Create `apps/chat-api/src/conversations/generation/tests/conversation-generation.fixtures.ts` with the module scope of lines 25–73:
  - the four constants;
  - `TestMetricReader`;
  - `makeMessage`;
  - `makeConfigService`;
  - `destroyNow`.

  Each item is exported verbatim, and every exported function gets an explicit return type.
- [x] 2.2 Create the seven `conversation-generation.<concern>.spec.ts` files in `<gen>/tests/` from the line ranges in the design "Registry spec map".
  - Each non-characterization file reopens `describe('ConversationGenerationService')` with the `beforeEach`/`afterEach` of lines 76–84.
  - The characterization file takes lines 1763–2253 whole.
  - Imports point one folder up (`../conversation-generation.service`, …).
- [x] 2.3 Delete `<gen>/conversation-generation.service.spec.ts` in the same commit.
- [x] 2.4 Verification (done: 114 SAME; 98 `it`; alone 27/13/22/9/10/11/22; typecheck 5/4 unchanged, probes reported on the fixtures module; lint: 15 `no-non-null-assertion` warnings, the same 15 the original spec had; sizes 201–448 lines, characterization 514):
  - Run the seven files together and save `<scratch>/gen-s2-registry.json`. `compare-names` against `gen-base-registry.json` must print `SAME`.
  - The summed `it` occurrences must be 98.
  - Run each file alone.
  - Typecheck both programs, with the probes proven on the fixtures module.
  - Lint the eight files.
- [x] 2.5 Commit: `test(chat-api): split the generation registry spec per concern`.

## 3. Slice 3 — registry types

- [x] 3.1 Create `apps/chat-api/src/conversations/generation/generation-registry.types.ts` with lines 44–121 of `conversation-generation.service.ts`, verbatim, and the one import they need (`ConversationMessageDto`, `EventEmitter`).
- [x] 3.2 (done: neither collaborator uses the seven names, so neither changed) In `conversation-generation.service.ts`:
  - delete the block;
  - import the names the service uses from `./generation-registry.types`;
  - re-export all seven: values with `export { … } from`, types with `export type { … } from`.

  `GenerationLeaseStore` and `GenerationExpiryScheduler` may switch their imports of these names to the types file. No file outside `generation/` changes.
- [x] 3.3 Verification (done: the seven registry files plus the eight other guard specs 371/371 SAME against `gen-base-types-guard.json`; typecheck 5/4 unchanged, probes reported on the types file; lint clean; service 787 → 730 lines, types file 81 — the ~715 estimate under-counted the 14-line import and the re-export block; the diff touches only `conversation-generation.service.ts` and the new file):
  - Run the slice 2 registry files plus the slice 1.3 guard list. `compare-names` against `gen-s2-registry.json` plus `gen-base-types-guard.json` must print `SAME`.
  - Typecheck both programs, with the probes proven on the types file.
  - Lint the touched files.
  - Record the service's line count here (expected about 715; measured 730).
  - `git diff --stat` lists no file outside `apps/chat-api/src/conversations/generation/`.
- [x] 3.4 Commit: `chore(chat-api): move the generation registry's public types into their own file`.

## 4. Slice 4 — split the background spec

- [x] 4.1 (done; the return types are `BackgroundStore`, `MockCore`, `BackgroundHarness`, `BackgroundStartParams` and inline types. The store mocks are typed with precise `Mock<…>` signatures, because `ReturnType<typeof vi.fn>` is `Mock<Procedure | Constructable>` in vitest 4 and its `getMockImplementation()` is not callable, TS2349) Create `<gen>/tests/background-generation.fixtures.ts` with lines 36–251 exported verbatim, each exported function with an explicit return type.
- [x] 4.2 Create the four `background-generation.<concern>.spec.ts` files from the "Background spec map".
- [x] 4.3 Delete the original spec.
- [x] 4.4 Verification (done: 56 SAME; 54 `it`; alone 22/14/17/3; typecheck 5/4 unchanged, probes reported on the fixtures module; lint clean; sizes 105–418 lines):
  - `SAME` against `gen-base-background.json`.
  - 54 `it` occurrences.
  - Each file passes alone.
  - Typecheck, with probes on the fixtures module.
  - Lint.
- [x] 4.5 Commit: `test(chat-api): split the background generation spec per concern`.

## 5. Slice 5 — split the Responses adapter spec

- [x] 5.1 (done; written by hand, because `makeAdapter` was a closure inside the describe. The bodies are unchanged, and the return types are `MockRes`, `ReadableStream<Uint8Array>` and `{ adapter, mockDialClient }`) Create `<gen>/tests/responses-adapter.fixtures.ts` with `makeMockRes`, `textToStream` and the `makeAdapter` body (lines 59–64) as an exported `makeAdapter`, each with an explicit return type.
- [x] 5.2 Create `responses.adapter.{request,input-items,relay}.spec.ts` from the "Responses adapter spec map".
  - Nested blocks reopen `describe('ResponsesAdapter')`.
  - The relay file also takes the `generation.types — Responses terminal-state types` describe.
- [x] 5.3 Delete the original spec.
- [x] 5.4 Verification (done: 68 SAME; 58 `it`; alone 25/7/36; typecheck 5/4 unchanged, probes reported on the fixtures module; lint clean; sizes request 328, input-items 197, relay 683):
  - `SAME` against `gen-base-adapter.json`.
  - 58 `it` occurrences.
  - Each file passes alone.
  - Typecheck, with probes on the fixtures module.
  - Lint.
- [x] 5.5 Commit: `test(chat-api): split the Responses adapter spec per concern`.

## 6. Slice 6 — docs and close-out

- [x] 6.1 In `docs/responses-api-integration.md`, point the "Responses-adapter unit tests" row to the three new files.
- [x] 6.2 (done: all three pass) Run `npm run validate:docs`, `npm run validate:specs` and `openspec validate split-generation-specs-and-types --strict`.
- [x] 6.3 Final verification (done: `src/conversations` 87 files, 1389/1389 passing with no flaky failure; typecheck 5 spec / 4 app, unchanged; ESLint on every changed `.ts` file: 0 errors and the 15 `no-non-null-assertion` warnings moved with the registry cases; spec sizes 105–448 lines, `responses.adapter.relay` 683, characterization 514):
  - Run all of `src/conversations` once and record the counts. Allowed failures: only the known flaky cases, each confirmed on base.
  - Typecheck both programs.
  - Lint every `.ts` file in the branch diff.
  - Confirm that no spec file under `<gen>/tests/` exceeds 700 lines except the characterization file, and record the sizes.
- [x] 6.4 Commit: `docs(chat-api): point the Responses integration doc at the split adapter specs`.

## 7. Follow-ups (out of scope, recorded only)

- [x] 7.1 Record in the local `refactoring-backend.md` B16 entry:
  - the third wave;
  - the ten remaining sibling specs of `generation/`, which could move to `tests/`;
  - `conversation-listing`, which needs a reordering change, not a verbatim split;
  - `publish.service.spec.ts`, after #10201.
