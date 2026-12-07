**Slicing: one slice per original spec, simplest first** (design "Migration Plan"). Each slice is one commit with the message `test(chat-api): split <file> into per-concern files`; the PR title check rejects `refactor`. Commit only your own paths. Run `git add <new files>` and `git rm <old spec>`, then `git commit -- <paths>`. Every slice is independent and can be reverted alone.

Before starting, read:

- `.claude/rules/spec.md`;
- `.claude/rules/all-ts.md` (extensionless imports, `const` arrow helpers, `/* */` comments);
- `.claude/rules/nestjs-best-practices.md` ("Tests co-locate");
- design D1–D8 and its Open Questions.

Bodies move **verbatim**. Review each slice with `git diff --color-moved=zebra`. The only lines that may show as not moved are the D3 edits.

**Commands** (design D8):

- `API` is `C:\tmp\b16b\apps\chat-api`.
- `SCRATCH` is `C:/Users/PALINA~1/AppData/Local/Temp/claude/3435ff383a8556b9/a288437a-62a5-487b-b273-e64431bdd926/scratchpad`.
- Never run Nx, `npm install` or `npm run openapi` in the worktree. `npm run test:file -- <workspace-relative path>` (no Nx) is fine for a quick red/green run, but the JSON runs below are the evidence.

| Name | What to run | Expected |
| --- | --- | --- |
| `VITEST` | From `API`: `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run --config vitest.config.ts <files> --reporter=json --outputFile=SCRATCH/b16b-<subject>-<before\|after>.json` | — |
| `NAMES` | `node SCRATCH/compare-names.cjs <before> <after>` | prints `<n> <n> SAME`; every status is `passed` |
| `OCC` | `grep -cE "^\s*it(\.each(<.*>)?)?[(\x60]"`, summed over the new files | equals the original count |
| `ALONE` | each new file alone with `VITEST` | all pass |
| `WALL` | From `API`, `VITEST` over the subject folder from the design Context table, twice, timed with `date +%s%N` deltas | record the best run |
| `LINT` | From `C:\tmp\b16b`: `node C:/projects/ai-dial-chat/node_modules/eslint/bin/eslint.js <touched files>` | no findings |
| `TSC` | From `API`: `node C:/projects/ai-dial-chat/node_modules/typescript/bin/tsc -p out-tsc/tsconfig.typecheck.json 2>&1 \| grep "^src/"`, then the same with `out-tsc/tsconfig.app-typecheck.json` | equals the baseline from 0.2 |

## 0. Baseline (no commit)

- [x] 0.1 Re-measure on the branch head and compare with the design baseline. Lines / occurrences / executed should be:
  - auth 2048 / 94 / 118;
  - lifecycle 1707 / 71 / 71;
  - share invitation 1685 / 58 / 58;
  - usage history 1639 / 51 / 78.

  If a count differs, the spec changed after planning. Map its new cases to a target file before slicing.

  Re-run `gh pr diff <n> --name-only` for every open PR and confirm that none touches the four specs. If #10204 (`pool: 'threads'`) has merged, re-measure the `WALL` baselines on the new config.
- [x] 0.2 Copy `C:\tmp\logsweep\apps\chat-api\out-tsc\tsconfig.typecheck.json` and `tsconfig.app-typecheck.json` into `API/out-tsc/`. The folder is git-ignored; `git check-ignore` confirms it. Change their `outDir` to `SCRATCH/dts-b16b` and `SCRATCH/dts-b16b-app`.

  Prove each config with a temporary probe that must report TS2322, then delete the probe:
  - `src/zz-probe.spec.ts` with `const probe: number = 'x'` for the spec config;
  - `src/zz-probe.ts` for the app config.

  Record the baseline `^src/` lines. Five spec errors and four app errors are known to be environmental.
- [x] 0.3 Confirm that `SCRATCH/compare-names.cjs` exists and prints `SAME` when a report is compared with itself. The planning reports `SCRATCH/b16b-before-{auth,lifecycle,invitation,usage}.json` may serve as the "before" runs only if 0.1 found no change.
- [x] 0.4 Record the user's answers to design Open Questions 1–7 in design.md. Unanswered questions take the stated default. Slices 3 and 4 depend on questions 1–4 and 6.

## 1. `share-invitation.service.spec.ts`

- [x] 1.1 `VITEST` before (58). `WALL` before on `src/share/invitation/tests`.
- [x] 1.2 Create `apps/chat-api/src/share/invitation/tests/share-invitation.fixtures.ts` with `okResponse`, `errResponse`, `DAY_MS` and `makeService` (lines 21–80):
  - `makeService` becomes an exported `const` arrow returning an exported `ShareInvitationHarness` interface;
  - every export declares its return type.
- [x] 1.3 Create three files in that folder, each wrapping its blocks in `describe('ShareInvitationService', …)` with the outer `beforeEach(() => { vi.restoreAllMocks(); })`:
  - `share-invitation.create-link.spec.ts` (28): `createShareLink` and `createShareLink — invitation expiry`;
  - `share-invitation.attached-prompts.spec.ts` (12);
  - `share-invitation.accept.spec.ts` (18).
- [x] 1.4 `git rm` the original. Check:
  - `VITEST` after;
  - `NAMES`: `58 58 SAME`;
  - `OCC`: 58;
  - `ALONE`, `LINT`, `TSC`;
  - `WALL` after.
- [x] 1.5 Commit `test(chat-api): split share-invitation.service.spec into per-concern files`.

## 2. `usage-history.service.spec.ts`

- [x] 2.1 `VITEST` before (78). `WALL` before on `src/usage-history/tests`. Confirm that no test writes a module-level constant (design D5).
- [x] 2.2 Create `apps/chat-api/src/usage-history/tests/usage-history-service.fixtures.ts` from lines 16–427:
  - export `QueryKind`, because `it.each<[string, QueryKind, …]>` uses it;
  - give every exported function an explicit return type;
  - do not convert `QueryKind` or any other moved code (design Non-Goals).
- [x] 2.3 Create three files in that folder. Each repeats the outer prelude (lines 430–472) verbatim inside `describe('UsageHistoryService', …)` and drops only a closure it does not use (`history`, `logged`):
  - `usage-history.service.availability.spec.ts` (18 occurrences / 30 executed): `access`, `available history`, `unavailable states`, `client breakdown`;
  - `usage-history.service.budget.spec.ts` (22 / 32): `budget scope`, `budget breakdown modes`;
  - `usage-history.service.totals.spec.ts` (11 / 16): `priced rows`, `token totals`.
- [x] 2.4 `git rm` the original. Check:
  - `VITEST` after;
  - `NAMES`: `78 78 SAME`;
  - `OCC`: 51;
  - `ALONE`, `LINT`, `TSC`;
  - `WALL` after.
- [x] 2.5 Commit `test(chat-api): split usage-history.service.spec into per-concern files`.

## 3. `conversation-lifecycle.service.spec.ts`

- [x] 3.1 `VITEST` before (71). `WALL` before on `src/conversations/lifecycle/tests`.

  For each case in `encoded conversation resource paths — mutations` (lines 1282–1516) and `DIAL SDK error status propagation` (lines 1518–1593), list the `service.<method>` it calls. Confirm the design D1 mapping:
  - create: 1;
  - duplicate: 1 + 1;
  - delete: 1 + 1;
  - rename: 5 + 1.

  This step applies the first wave's lesson: ranges are checked against concerns.
- [x] 3.2 Create `apps/chat-api/src/conversations/lifecycle/tests/conversation-lifecycle.fixtures.ts` with:
  - `UUID_REGEX`, `ISO_REGEX` and `TEST_CONVERSATION` (lines 25–40);
  - an exported `LifecycleHarness` interface;
  - `setupLifecycleService(): LifecycleHarness`, holding the outer `beforeEach` body (lines 64–130).
- [x] 3.3 Create four files in that folder, following design D1 and the Open Question 1 answer:
  - `conversation-lifecycle.create.spec.ts` (12);
  - `conversation-lifecycle.duplicate.spec.ts` (30);
  - `conversation-lifecycle.delete.spec.ts` (16);
  - `conversation-lifecycle.rename.spec.ts` (13).

  Each file keeps:
  - the `vi.mock('../../../common/dial/dial-error.mapper', …)` line;
  - `describe('ConversationLifecycleService', …)`;
  - the outer `let`s it reads, with their original types;
  - a `beforeEach` that destructures `setupLifecycleService()`.

  Each slice of a cut describe repeats its local setup verbatim:
  - the `encoded…` slices repeat `conversationPath` (lines 1283–1284);
  - the `DIAL SDK…` slices repeat its `beforeEach` (lines 1519–1526).

  List every repeated block in the commit body.
- [x] 3.4 `git rm` the original. In the same commit, copy this change's MODIFIED blocks into the main specs (design D7, Open Question 6):
  - "ConversationLifecycleService unit tests cover deletion logic" into `openspec/specs/bulk-conversation-deletion-api/spec.md`;
  - "Backend and frontend tests for deploymentId" into `openspec/specs/conversation-deployment-selection/spec.md`.
- [x] 3.5 Check:
  - `VITEST` after;
  - `NAMES`: `71 71 SAME`;
  - `OCC`: 71;
  - `ALONE`, `LINT`, `TSC`;
  - `WALL` after;
  - `npm run validate:specs`.
- [x] 3.6 Commit `test(chat-api): split conversation-lifecycle.service.spec into per-concern files`, including the two main-spec files.

## 4. `auth.controller.spec.ts`

- [x] 4.1 `VITEST` before (118). `WALL` before on `src/auth`.

  Re-check the design D5 auth list. For each module-level mock value and each non-`Once` override that is never reset, list the describes that read it. Confirm the two known shifts:
  - `Global SessionGuard (Slice 2)` now runs with `jwks_uri` present;
  - the UserInfo and `/me` describes no longer inherit the callback's `callbackParams`/`callback` values.

  Any other dependency goes into that describe's `beforeEach` (design D3 item 5).
- [x] 4.2 Create `apps/chat-api/src/auth/tests/auth-controller.fixtures.ts` with:
  - the supertest `request` (lines 56–59);
  - the constants (lines 61–69);
  - `MOCK_CLIENT`, `MOCK_REFRESH_SERVICE`, `MOCK_BUCKET_SERVICE` and `MOCK_CACHE_MANAGER` (lines 71–99), each with an exported interface type wherever `TSC` cannot name the inferred one;
  - `buildAuthApp(overrides: AuthAppOverrides): Promise<INestApplication>` from `buildApp` (lines 119–234). Only the three override reads change (design D3 item 3, Open Question 3);
  - `makeSessionCookie` and `makeTxCookie` (lines 236–260) as exported `const` arrows;
  - `sampleSession` (lines 262–276).
- [x] 4.3 Create five files in `apps/chat-api/src/auth/tests/` (design D6, Open Question 2):
  - `auth.controller.login.spec.ts` (12 occurrences / 12 executed);
  - `auth.controller.callback.spec.ts` (30 / 35);
  - `auth.controller.userinfo.spec.ts` (21 / 37);
  - `auth.controller.session.spec.ts` (14 / 17), which also holds `makeHeaderToken` (lines 104–117);
  - `auth.controller.logout.spec.ts` (17 / 17).

  Each file keeps, verbatim:
  - `headerJwksRegistry` (line 40) and `vi.mock('jose', …)` (lines 42–54);
  - the two override `let`s (lines 101–102);
  - the `buildApp` wrapper (design D3 item 3);
  - `describe('AuthController (integration)', …)` with its prelude (lines 278–295).

  Relative specifiers gain one `../`. Apply the Open Question 4 answer to `callback`.
- [x] 4.4 `git rm apps/chat-api/src/auth/auth.controller.spec.ts`. Then:
  - copy this change's MODIFIED "Each service has a unit spec" block into `openspec/specs/auth-callback-service/spec.md` (design D7);
  - in `docs/auth/testing-current-auth-implementation.md`, change "the integration tests in `auth.controller.spec.ts`" to "the integration tests in `tests/auth.controller.*.spec.ts`".
- [x] 4.5 Check:
  - `VITEST` after;
  - `NAMES`: `118 118 SAME`;
  - `OCC`: 94;
  - `ALONE`, `LINT`, `TSC`;
  - `WALL` after;
  - `npm run validate:specs` and `npm run validate:docs`.
- [x] 4.6 Commit `test(chat-api): split auth.controller.spec into per-concern files`, including the main spec and the doc.

## 5. Close-out

- [x] 5.1 `git grep -nE "auth\.controller\.spec\.ts|conversation-lifecycle\.service\.spec|share-invitation\.service\.spec|usage-history\.service\.spec\.ts" -- ':!openspec/changes'` finds no current reference. `npm run validate:specs` and `npm run validate:docs` pass.
- [x] 5.2 Record a results table in this file. For each subject, list:
  - each new file's lines and executed count;
  - the `NAMES` totals (118 / 71 / 58 / 78);
  - the `WALL` change of its folder, with the summed per-file time for reference only.

  Results:

  | Subject | New files (lines / executed) | NAMES | Occurrences | Folder wall clock before → after |
  | --- | --- | --- | --- | --- |
  | share-invitation | create-link 702/28, attached-prompts 465/12, accept 488/18; fixtures 80 | `58 58 SAME` | 58 | 3.49 s → 3.43 s |
  | usage-history | availability 447/30, budget 567/32, totals 374/16; fixtures 426 | `78 78 SAME` | 51 | 8.69 s → 7.96 s (noisy, parallel load) |
  | conversation-lifecycle | create 219/12, duplicate 827/30, delete 337/16, rename 357/13; fixtures 125 | `71 71 SAME` | 71 | 5.35 s → 5.57 s (+4 %, interleaved) |
  | auth controller | login 231/12, callback 865/35, userinfo 354/37, session 320/17, logout 322/17; fixtures 243 | `118 118 SAME` | 94 | `src/auth` 6.75 s → 7.25 s (+7 %, interleaved) |

  No subject grew by more than about 30 %, so the merge rule did not apply. Declaration diagnostics: `tsconfig.base.json` sets `noEmitOnError: true` and chat-api has known environmental errors, so the shared declaration-emitting configs never reach emit; every new fixture module was checked with a focused config (`noEmitOnError: false`, only the new files) proven by a TS4094 probe — no declaration errors.

  Apply the design D8 merge rule to any folder that grew by more than about 30 %, then re-run `NAMES`.
- [x] 5.3 Run `openspec validate split-backend-mega-specs-2 --strict`. `nx test chat-api`, `nx typecheck` and `verify:full` are left to CI.
