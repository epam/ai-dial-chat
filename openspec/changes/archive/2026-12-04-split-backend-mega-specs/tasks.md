**Slicing: one slice per original spec, simplest first** (design "Migration Plan"). Each slice is one commit typed `test(chat-api)`; the PR title check rejects `refactor`. Commit only your own paths: `git add <new files>` and `git rm <old spec>`, then `git commit -- <paths>`.

Read first: `.claude/rules/spec.md`, `.claude/rules/all-ts.md` (extensionless imports, const arrow helpers, `/* */` comments), `.claude/rules/nestjs-best-practices.md` ("Tests co-locate"), and design D2–D6.

Bodies move **verbatim**. Review each slice with `git diff --color-moved=zebra`.

**Commands** (design D5/D6). `API` is `C:\tmp\b16\apps\chat-api`; `SCRATCH` is the session scratchpad. Never run Nx, `npm install` or `npm run openapi` in the worktree.

- `VITEST`: from `API`, `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run --config vitest.config.ts <files> --reporter=json --outputFile=SCRATCH/b16-<subject>-<before|after>.json`.
- `NAMES`: `node SCRATCH/compare-names.cjs <before> <after>` prints `<n> <n> SAME`, every status `passed`.
- `OCC`: `grep -cE "^\s*it(\.each)?[(\x60]"` summed over the new files equals the original count.
- `ALONE`: run each new file alone with `VITEST`; all pass.
- `LINT`: from `C:\tmp\b16`, `node C:/projects/ai-dial-chat/node_modules/eslint/bin/eslint.js <touched files>`.
- `TSC`: from `API`, `node C:/projects/ai-dial-chat/node_modules/typescript/bin/tsc -p out-tsc/tsconfig.typecheck.json 2>&1 | grep "^src/"` and the same with `out-tsc/tsconfig.app-check.json`. Output equals the baseline from 0.2.

## 0. Baseline (no commit)

- [x] 0.1 Re-measure on the branch head and compare with the plan (`e81e465a9`): lines / occurrences / executed / time = streaming 4510 / 100 / 107 / 1.6 s, files 2498 / 122 / 135 / 3.8 s, app-config 2344 / 125 / 192 / 0.8 s, deployments-details 2219 / 98 / 120 / 0.2 s. If a count differs, the spec changed after planning; map its new cases to a target file before slicing. Re-check that #10173 is the only open PR touching these four files.
- [x] 0.2 Create both git-ignored configs from design D6 (`out-tsc/tsconfig.typecheck.json` extending `../tsconfig.spec.json`, `out-tsc/tsconfig.app-check.json` extending `../tsconfig.app.json`, both with declaration emit to `SCRATCH/dts-b16` and `references: []`). Prove each with a temporary `src/zz-probe.spec.ts` (`const probe: number = 'x'`; for the app config name it `src/zz-probe.ts`) reporting TS2322, then delete the probe. Record the baseline `^src/` lines (five environmental errors are known).
- [x] 0.3 Confirm `SCRATCH/compare-names.cjs` exists and prints `SAME` for a report compared with itself.

## 1. `deployments-details.service.spec.ts`

- [x] 1.1 `VITEST` before (120).
- [x] 1.2 Create `deployments/details/tests/deployments-details.fixtures.ts` with `configWith`, the service factory and `okResponse`/`errResponse` (lines 17–85). Give each export an explicit return type; export a named interface for the factory result.
- [x] 1.3 Create `deployments-details.limits-usage.spec.ts` (39), `deployments-details.details.spec.ts` (41) and `deployments-details.invalidation.spec.ts` (18), each wrapping its blocks in `describe('DeploymentsDetailsService', …)` with the outer `beforeEach`.
- [x] 1.4 `git rm` the original. `VITEST` after, `NAMES` (120 120 SAME), `OCC` (98), `ALONE`, `LINT`, `TSC`.
- [x] 1.5 Commit `test(chat-api): split the deployments details service spec by concern`.

## 2. `app-config.service.spec.ts`

- [x] 2.1 `VITEST` before (192). Read the `getClientConfig` `beforeEach` and any describe-local helpers above line 126; they are repeated in each `getClientConfig` slice (design D3 item 4). Resolve Open Question 1 before cutting lines 73–1365.
- [x] 2.2 Create `app-config/tests/app-config-service.fixtures.ts` with `ctx`, `CLIENT_DEFINITIONS_COUNT` and the service factory (lines 24–67), with explicit return types.
- [x] 2.3 Create `app-config.service.client-config.spec.ts` (90), `app-config.service.served-applications.spec.ts` (3), `app-config.service.client-config-caching.spec.ts` (12; the direct `getClientConfig` cases at lines 1430–1826 and 2010–2023, design Open Question 6), `app-config.service.catalog-permissions.spec.ts` (7), `app-config.service.flags.spec.ts` (9) and `app-config.service.managed.spec.ts` (4; it also holds the top-level `AppConfigService managed view capture` describe).
- [x] 2.4 `git rm` the original. `VITEST` after, `NAMES` (192 192 SAME), `OCC` (125), `ALONE`, `LINT`, `TSC`.
- [x] 2.5 Commit `test(chat-api): split app-config.service.spec into per-concern files`.

## 3. `files.controller.spec.ts`

- [x] 3.1 `VITEST` before (135).
- [x] 3.2 Create `files/tests/files-controller.fixtures.ts` with `TEST_USER`, `MOCK_LIST_RESPONSE` and the Nest app builders (lines 47–166), with explicit return types (`Promise<INestApplication>` or a named interface).
- [x] 3.3 Create `files.controller.upload.spec.ts` (32; it keeps `answerAfterBody`, `STAGED_FILE_NAME` and `listStagedFiles` inline), `files.controller.download.spec.ts` (17), `files.controller.listing.spec.ts` (34), `files.controller.mutations.spec.ts` (33) and `files.controller.sharing.spec.ts` (6). Each describe keeps its own `let app` and `beforeEach`/`afterEach`.
- [x] 3.4 `git rm` the original. In `openspec/specs/file-manager-delete-api/spec.md` `## Tests`, change the controller path to `apps/chat-api/src/files/tests/files.controller.mutations.spec.ts` (design Open Question 4). Check that the delete cases it lists are in that file.
- [x] 3.5 `VITEST` after, `NAMES` (135 135 SAME), `OCC` (122), `ALONE`, `LINT`, `TSC`, `npm run validate:specs`.
- [x] 3.6 Commit `test(chat-api): split the files controller spec by concern`, including the main-spec path.

## 4. `conversation-streaming.service.spec.ts`

- [x] 4.1 `VITEST` before (107). List the 11 `mockResolvedValue|mockImplementation|mockReturnValue|mockRejectedValue` calls in the outer describe (lines 178–330) and every describe that consumes a value set outside a `beforeEach` (design D3 item 5).
- [x] 4.2 Create `conversations/streaming/tests/conversation-streaming.fixtures.ts` with `TEST_CONVERSATION`, `makeMockRes`, `makeLease`, `textToStream`, `installStorageConsistency` (lines 63–177), the `vi.mock` factory body, and `setupStreamingService(): StreamingHarness` holding the outer `beforeEach` body. Export `StreamingHarness` and give every export an explicit return type.
- [x] 4.3 Create the seven files from design D1: `recovery` (3), `routing` (28), `payload` (5), `responder` (17), `annotations` (5), `registry-races` (22), `foreground-lock` (20). Each keeps the `vi.mock` line, `describe('ConversationStreamingService', …)`, the outer `let`s, a `beforeEach` that destructures `setupStreamingService()`, and a verbatim copy of `runStreamCompletion` where used. `routing`, `payload` and `responder` each re-wrap their cases in `describe('streamCompletion', …)` with verbatim copies of `baseConversation` and `callStream` (design D3 item 2). List every copied helper in the commit body.
- [x] 4.4 `git rm` the original. `VITEST` after, `NAMES` (107 107 SAME), `OCC` (100), `ALONE` (fake-timer and registry files especially), `LINT`, `TSC`.
- [x] 4.5 Commit `test(chat-api): split the conversation streaming service spec by concern`.

## 5. Close-out

Results (commit messages use `test(chat-api): split <file> into per-concern files` instead of the wording above):

| Subject | New files (lines / executed) | NAMES | Occurrences | Time before → after |
| --- | --- | --- | --- | --- |
| deployments-details | limits-usage 640/50, details 1147/52, invalidation 400/18 | `120 120 SAME` | 98 | 0.2 s → per-file runs, all pass |
| app-config | client-config 1305/112, client-config-caching 429/48, served-applications 75/4, catalog-permissions 198/8, flags 144/11, managed 209/9 | `192 192 SAME` | 125 | 0.8 s → per-file runs, all pass |
| files.controller | upload 712/40, download 432/17, listing 495/37, mutations 681/35, sharing 96/6 | `135 135 SAME` | 122 | wall clock 6.86 s → 2.71 s (summed per-file time 3.8 s → 7.9 s, module import repeated per file) |
| conversation-streaming | recovery 171/3, routing 1283/34, payload 396/5, responder 1120/18, annotations 373/5, registry-races 914/22, foreground-lock 633/20 | `107 107 SAME` | 100 | 1.6 s → 1.4 s |

The merge rule in design "Risks" was not applied: the files subject got faster in wall clock; only the summed per-file time grew, from repeated module imports. `responder` does not use `baseConversation`/`callStream`, so only `runStreamCompletion` is copied there (deviation from 4.3).

- [x] 5.1 `git grep -nE "conversation-streaming\.service\.spec|files\.controller\.spec\.ts|app-config\.service\.spec|deployments-details\.service\.spec" -- ':!openspec/changes'` returns no current reference. `npm run validate:specs` and `npm run validate:docs` pass.
- [x] 5.2 Record the final table in this file: each new file's lines and executed count, the before/after totals (107 / 135 / 192 / 120), and the wall-clock change per subject. Apply the merge rule in design "Risks" if a subject grew by more than about 30 %, then re-run `NAMES`.
- [x] 5.3 Run `openspec validate split-backend-mega-specs --strict`. `nx test chat-api`, `nx typecheck` and `verify:full` are left to CI.
