## Context

This is the second wave of B16. It uses the method of the archived first wave, `openspec/changes/archive/2026-12-04-split-backend-mega-specs/`:

- per-concern files;
- one fixtures module per subject;
- verbatim moves cut by line ranges;
- sameness proven by full test names.

The first wave recorded two deviations, and this design applies both:

- Its line ranges for `app-config.service.spec.ts` swept 12 caching and ordering cases into unrelated files. Every range below was checked case by case against its concern (D1 "Concern check").
- For `files.controller.spec.ts`, the summed per-file time grew while wall clock fell. Timing here is the wall clock of the folder (D8).

The first wave also cited the auth spec as `auth/tests/auth.controller.spec.ts`. The file has always been `apps/chat-api/src/auth/auth.controller.spec.ts`, next to the controller.

### Baseline (`989dab882`, run from `C:\tmp\b16b\apps\chat-api`)

| Spec | Lines | Occurrences | Executed | Time (JSON) | Wall clock, file | Preamble |
| --- | --- | --- | --- | --- | --- | --- |
| `auth/auth.controller.spec.ts` | 2048 | 94 | 118 | 1.90 s | 4.9–5.5 s | 277 lines. One `vi.mock('jose')` whose factory reads the module-level `headerJwksRegistry`. Supertest is loaded with `require`. Nine constants. Four module-level mock objects with values set at module scope. Two module-level `let` overrides that tests reassign. `makeHeaderToken`, `buildApp` (116 lines), `makeSessionCookie`, `makeTxCookie`, `sampleSession`. The outer describe `AuthController (integration)` has `let app` and `beforeEach`/`afterEach` (lines 278–295). |
| `conversations/lifecycle/tests/conversation-lifecycle.service.spec.ts` | 1707 | 71 | 71 | 0.16 s | 3.6–4.1 s | 41 lines: one `vi.mock` of `dial-error.mapper`, `UUID_REGEX`, `ISO_REGEX`, `TEST_CONVERSATION`. The outer describe has eight `let`s and a 67-line `beforeEach` (lines 64–130). |
| `share/invitation/tests/share-invitation.service.spec.ts` | 1685 | 58 | 58 | 0.05 s | 2.8–3.4 s | 81 lines: `okResponse`, `errResponse`, `DAY_MS` and a `makeService` function declaration. The outer `beforeEach` calls only `vi.restoreAllMocks()`. No `vi.mock`. |
| `usage-history/tests/usage-history.service.spec.ts` | 1639 | 51 | 78 | 3.06 s | 4.4–5.1 s | 428 lines of fake-ADAS fixtures: `QueryKind`, schemas, example queries, `adas`, `unpricedAdas`, `executed`, `executedFilters`, and more. No `vi.mock`. The outer describe has three `let`s, the closures `history`, `buildService` and `logged`, and an async `beforeEach`/`afterEach` pair (lines 430–472). |

- **Occurrences:** `grep -cE "^\s*it(\.each(<.*>)?)?[(\x60]"`. The first wave's pattern misses `it.each<…>(`; `usage-history.service.spec.ts` lines 651 and 1554 use it.
- **Time (JSON):** the sum of `endTime - startTime` in the JSON report.
- **Wall clock, file:** two runs of the single file from `date +%s%N` deltas, including vitest startup.
- **Baseline reports:** `b16b-before-{auth,lifecycle,invitation,usage}.json` in the session scratchpad.

Folder wall clock, the measure D8 compares against, from two runs each:

| Folder | Files | Executed | Wall clock |
| --- | --- | --- | --- |
| `src/auth` | 25 | 437 | 6.3–6.4 s |
| `src/conversations/lifecycle/tests` | 2 | 74 | 4.5–4.8 s |
| `src/share/invitation/tests` | 1 | 58 | 3.5–3.7 s |
| `src/usage-history/tests` | 17 | 526 | 5.6–5.8 s |

The reports are `b16b-folder-*.json`. Vitest uses its default pool here (`apps/chat-api/vitest.config.ts` sets none).

### Other candidates

`find apps/chat-api/src -name '*.spec.ts'` sorted by lines, everything from about 1,450 lines up:

| Spec | Lines | Decision |
| --- | --- | --- |
| `publish/tests/publish.service.spec.ts` | 1679 | **Excluded.** Open PR #10201 (approvers unpublish directly) changes its `makeService`. The first wave excluded it for #10173, which has since merged and cut it from 2274 lines. |
| `conversations/listing/tests/conversation-listing.service.spec.ts` | 1646 | **Left** (Open Question 5). 54 of 56 cases sit in one `listConversations` describe. Each concern's cases are spread across it: pagination at lines 109–319 and 1295–1448, partial-failure handling at 263, 1096, 1265, 1534 and 1564. A concern split would cut one describe into four or more separate ranges. That is the kind of cut that misfiled cases in the first wave, and it gives little navigation gain for a file 3 % over the bar. |
| `conversations/generation/conversation-generation.service.spec.ts` | 1567 | **Excluded.** Open PRs #10185 (split the generation registry) and #10188 (finalization and shutdown races) both change it. It is also under 1,600 lines. |
| `app-config/tests/config-registry/env-resolution-characterization.spec.ts` | 1479 | Under the bar. |
| `user-config/tests/user-config.service.spec.ts` | 1459 | Under the bar. |

Open PRs, checked with `gh pr diff <n> --name-only` on 2026-12-07:

- **#10185:** `conversation-generation.service.spec.ts`, `generation-expiry-scheduler.spec.ts`, `generation-lease-store.spec.ts`.
- **#10188:** `conversation-generation.service.spec.ts`, `generation-expiry-scheduler.spec.ts`, `conversation-streaming.registry-races.spec.ts`.
- **#10193:** eleven specs, among them `deployments-listing.service.spec.ts` (1368 lines) and `conversation-streaming.{registry-races,responder}.spec.ts`.

None of these touches the four chosen specs. The other open PRs touch them only indirectly:

- #10201 edits `publish.service.spec.ts` (see above).
- #10204 adds `pool: 'threads'` to `apps/chat-api/vitest.config.ts` (Risks).

## Goals / Non-Goals

**Goals:**

- In the four subjects, no spec file is over about 900 lines, and most are under 500.
- A concern can be found by file name.
- Full test names and the executed count are unchanged, proven per slice.

**Non-Goals:**

- No production change, no new cases, and no case retargeted to another unit.
- No refactor of moved code. Union types, `function` bodies and assertions stay as they are, except for the edits listed in D3.
- No deduplication against sibling specs. For example, `auth/callback/tests/auth-callback.service.spec.ts` overlaps with the callback characterization cases.
- No change to vitest, tsconfig or ESLint configuration.

## Decisions

### D1. Target files

Original line ranges are on `989dab882`. "Occ." counts `it` occurrences; "Exec." counts executed tests from the baseline report.

**`auth.controller.spec.ts`**

All files go to `apps/chat-api/src/auth/tests/` (D6). Each wraps its blocks in `describe('AuthController (integration)', …)`.

| File | Blocks (original lines) | Occ. | Exec. | About |
| --- | --- | --- | --- | --- |
| `auth.controller.login.spec.ts` | `GET /api/v1/auth/providers` (297–304), `GET /api/v1/auth/login/:providerId` (306–464) | 12 | 12 | 235 lines |
| `auth.controller.callback.spec.ts` | `GET /api/v1/auth/callback/:providerId`, with its nested `characterization: callback side effects` (466–1261) | 30 | 35 | 860 lines |
| `auth.controller.userinfo.spec.ts` | `job title and picture from Keycloak UserInfo` (1263–1555) | 21 | 37 | 360 lines |
| `auth.controller.session.spec.ts` | `GET /api/v1/auth/me` (1557–1743), `Global SessionGuard (Slice 2)` (2005–2047) | 14 | 17 | 310 lines |
| `auth.controller.logout.spec.ts` | `POST /api/v1/auth/logout`, with its nested `characterization: logout side effects` (1745–2003) | 17 | 17 | 325 lines |

Total: 94 occurrences, 118 executed. No describe is cut.

**`conversation-lifecycle.service.spec.ts`**

Files stay in `conversations/lifecycle/tests/` and wrap their blocks in `describe('ConversationLifecycleService', …)`.

| File | Blocks (original lines) | Occ. | Exec. | About |
| --- | --- | --- | --- | --- |
| `conversation-lifecycle.create.spec.ts` | `createConversation` (132–299); `DIAL SDK error status propagation` › `createConversation throws NotFoundException…` (1578–1592) | 12 | 12 | 230 lines |
| `conversation-lifecycle.duplicate.spec.ts` | `duplicateConversation` (300–1017); `encoded conversation resource paths — mutations` › `preserves nested deployment paths when duplicating` (1480–1515); `DIAL SDK error status propagation` › `duplicateConversation throws ForbiddenException…` (1543–1556) | 30 | 30 | 820 lines |
| `conversation-lifecycle.delete.spec.ts` | `deleteConversations` (1018–1172), `deleteAllConversations` (1174–1280); `encoded…` › `does not double-encode delete paths` (1286–1302); `DIAL SDK…` › `deleteConversation throws NotFoundException…` (1528–1541) | 16 | 16 | 345 lines |
| `conversation-lifecycle.rename.spec.ts` | `encoded…` › the five rename cases (1304–1478); `DIAL SDK…` › `renameConversation throws ConflictException…` (1558–1576); `renameConversation keeps the read state of a read chat` (1595–1706) | 13 | 13 | 355 lines |

Total 71. Two describes are cut by the service method each case calls (Open Question 1):

- `encoded conversation resource paths — mutations` is cut into `delete`, `rename` and `duplicate`. Each slice repeats its `conversationPath` constant (lines 1283–1284).
- `DIAL SDK error status propagation` is cut into all four files. Each slice repeats its `beforeEach` (lines 1519–1526).

**`share-invitation.service.spec.ts`**

Files stay in `share/invitation/tests/` and wrap their blocks in `describe('ShareInvitationService', …)` with the outer `beforeEach`.

| File | Blocks (original lines) | Occ. | Exec. | About |
| --- | --- | --- | --- | --- |
| `share-invitation.create-link.spec.ts` | `createShareLink` (87–643), `createShareLink — invitation expiry` (645–765) | 28 | 28 | 705 lines |
| `share-invitation.attached-prompts.spec.ts` | `createShareLink — application attached prompts` (767–1216) | 12 | 12 | 475 lines |
| `share-invitation.accept.spec.ts` | `acceptInvitation` (1218–1684) | 18 | 18 | 490 lines |

Total 58. No describe is cut.

**`usage-history.service.spec.ts`**

Files stay in `usage-history/tests/` and wrap their blocks in `describe('UsageHistoryService', …)`. The folder already holds `usage-history.queries.spec.ts` and `usage-history.mapper.spec.ts` for other units, so the names keep `.service`, as `app-config.service.*` did in the first wave.

| File | Blocks (original lines) | Occ. | Exec. | About |
| --- | --- | --- | --- | --- |
| `usage-history.service.availability.spec.ts` | `access` (474–511), `available history` (513–648), `unavailable states` (650–778), `client breakdown` (780–847) | 18 | 30 | 435 lines |
| `usage-history.service.budget.spec.ts` | `budget scope` (849–957), `budget breakdown modes` (959–1340) | 22 | 32 | 550 lines |
| `usage-history.service.totals.spec.ts` | `priced rows` (1342–1412), `token totals` (1414–1638) | 11 | 16 | 360 lines |

Total: 51 occurrences, 78 executed. No describe is cut.

**Concern check.** Every case title in each range was read against the file's concern:

- **Auth.** Each top-level describe covers one endpoint or flow. `job title and picture from Keycloak UserInfo` runs through the callback, `/me` and `/me/picture`. It is one concern (UserInfo enrichment), so it gets its own file and is not spread over `callback` and `session`.
- **Lifecycle.** `encoded conversation resource paths — mutations` holds 5 rename cases, 1 delete case and 1 duplicate case. `DIAL SDK error status propagation` holds one case for each of `deleteConversation`, `duplicateConversation`, `renameConversation` and `createConversation`. Filing either describe whole under one method would hide cases, the first wave's app-config mistake. They are cut by method instead.
- **Share invitation.** The conversation related-resource cases at lines 240–508 belong to `createShareLink` and stay with it.
- **Usage history.** `client breakdown` covers the optional `byClient` enrichment and how it degrades, so it goes with availability rather than budget.

### D2. Shared fixtures module per subject

As in the first wave:

- There is one module per subject, never shared across subjects. Code is moved, never generalized.
- **Every exported function declares its return type.** `tsconfig.spec.json` inherits `composite` and declaration emit, so an inferred type that names an unexported or unportable type fails with TS2883 or TS4023.
- **An exported mock object whose inferred type cannot be named gets an exported interface.** This applies to `MOCK_CLIENT` with its `vi.fn()` members. The declaration-emit typecheck (D8) is the judge.
- A module-level `function` declaration that moves into a fixtures module becomes an exported `const` arrow (`.claude/rules/all-ts.md`). Its body is unchanged.

| Module | Holds | Stays in each spec |
| --- | --- | --- |
| `auth/tests/auth-controller.fixtures.ts` | the supertest `request` (56–59); the constants (61–69); `MOCK_CLIENT`, `MOCK_REFRESH_SERVICE`, `MOCK_BUCKET_SERVICE`, `MOCK_CACHE_MANAGER` (71–99); `buildAuthApp(overrides: AuthAppOverrides): Promise<INestApplication>`, built from `buildApp` (119–234, D3 item 3); `makeSessionCookie`, `makeTxCookie` (236–260); `sampleSession` (262–276) | `headerJwksRegistry` (40) and `vi.mock('jose', …)` (42–54) in every file; the two override `let`s (101–102) and a `buildApp` wrapper in every file; `makeHeaderToken` (104–117) only in `session`, its only user. It writes the registry of its own file. |
| `conversations/lifecycle/tests/conversation-lifecycle.fixtures.ts` | `UUID_REGEX`, `ISO_REGEX`, `TEST_CONVERSATION` (25–40); the exported `LifecycleHarness` interface; `setupLifecycleService(): LifecycleHarness` holding the outer `beforeEach` body (64–130) | `vi.mock('…/dial-error.mapper', …)` (21–23); the outer `let`s each file reads |
| `share/invitation/tests/share-invitation.fixtures.ts` | `okResponse`, `errResponse`, `DAY_MS`; `makeService` (21–80), returning an exported `ShareInvitationHarness` | the outer `beforeEach` |
| `usage-history/tests/usage-history-service.fixtures.ts` | lines 16–427, including `QueryKind`, which `it.each<[string, QueryKind, …]>` uses in `unavailable states` | the outer prelude (430–472) |

`vi.mock` is hoisted only within its own file, so it stays in each file. The `jose` factory reads `headerJwksRegistry`. Keeping the registry inline means the hoisted factory never touches an imported binding.

### D3. The only edits allowed to moved code

`describe` and `it` bodies move byte-for-byte, except for these edits:

1. **Imports.** Each file imports what it uses and drops the rest (`noUnusedLocals`). Auth specifiers gain one `../` (D6).
2. **Repeated preludes.** These are copied verbatim into each file of the subject:
   - auth: `headerJwksRegistry`, the `jose` mock, the two override `let`s, the `buildApp` wrapper and the outer describe prelude (278–295);
   - lifecycle: the `dial-error.mapper` mock, the outer `let`s that file reads, and a `beforeEach` that destructures `setupLifecycleService()`;
   - share invitation: the outer `beforeEach`;
   - usage history: the outer prelude (430–472), with each file dropping a closure it does not use (`history`, `logged`).
3. **Harness wiring.**
   - **Auth.** Tests reassign `providerConfigOverride` and `configOverride` (for example at lines 371, 431 and 1561), and an imported binding is read-only, so each file keeps both `let`s. `buildAuthApp` reads them through getters:

     ```ts
     const buildApp = (): Promise<INestApplication> =>
       buildAuthApp({
         providerConfig: () => providerConfigOverride,
         config: () => configOverride,
       });
     ```

     Inside the moved `buildApp` body, the two `...providerConfigOverride` spreads become `...overrides.providerConfig()`, and `...configOverride` becomes `...overrides.config()`. Reads stay lazy: they happen at request time, as before. These three lines are the only change to that body (Open Question 3).
   - **Lifecycle.** The outer `beforeEach` becomes a destructuring call to `setupLifecycleService()`, as `setupStreamingService` did in the first wave.
4. **Sliced describes (lifecycle only).** Each slice of a cut describe re-wraps its cases in the same describe chain and keeps that describe's `beforeEach` or local constants. Cases keep their original relative order within a file.
5. **Leaked mock state (D5).** Suppose a moved case relied on a value that an earlier describe set outside `beforeEach`. Then that value goes into its own describe's `beforeEach`, never into the assertion.

Every line that did not move shows in `git diff --color-moved=zebra`.

### D4. No build or lint configuration change

This is the same as the first wave's D4. `tsconfig.app.json` includes `src/**/*.ts` and excludes only spec and test files, so the four fixtures modules enter the app program. Fifteen existing `tests/**/*.fixture(s).ts` modules already do this, including the first wave's `files-controller.fixtures.ts`, which imports `supertest` and `@nestjs/testing`. The app bundle never imports them. `vitest.config.ts` collects only `*.{test,spec}.*`. The app-program typecheck (D8) confirms that each module compiles with `types: ["node"]`, so it imports `vi` explicitly.

### D5. Module-level mock state, per spec

Vitest 4's `clearAllMocks` and `restoreAllMocks` keep a `vi.fn()` implementation. A value set outside `beforeEach` therefore carries across describes. Splitting changes which describes run before a case.

| Spec | Set outside `beforeEach` | Reset |
| --- | --- | --- |
| auth | **At module scope:** `MOCK_CLIENT.authorizationUrl.mockReturnValue`, `MOCK_CLIENT.revoke.mockResolvedValue`, `MOCK_CLIENT.endSessionUrl.mockReturnValue`, `MOCK_BUCKET_SERVICE.getUserBucket.mockResolvedValue`, `MOCK_CACHE_MANAGER.get.mockResolvedValue`, `MOCK_CLIENT.issuer.metadata = { jwks_uri }`, the `headerJwksRegistry` Map. **Inside tests, never reset:** `MOCK_CLIENT.callbackParams.mockReturnValue` and `MOCK_CLIENT.callback.mockResolvedValue` (callback and UserInfo describes); `MOCK_CLIENT.refresh.mockResolvedValue` (`GET /api/v1/auth/me`, line 1577). **Inside the logout describe:** its `afterEach` replaces `MOCK_CLIENT.issuer.metadata` with `{}`, dropping `jwks_uri` for every later describe. One UserInfo case deletes `userinfo_endpoint`. | Outer `beforeEach`: the overrides, `MOCK_CLIENT.userinfo.mockReset()`, `metadata.userinfo_endpoint`. Outer `afterEach`: `MOCK_REFRESH_SERVICE.refresh.mockReset()`. |
| lifecycle | `vi.mock` gives `handleDialSdkError: vi.fn()`. The `DIAL SDK…` describe sets the real implementation in its own `beforeEach`. | Outer `beforeEach`: `mockReset()`, a fresh harness and spies. No cross-describe state. |
| share invitation | None. `makeService` builds every mock per call. | Outer `beforeEach`: `vi.restoreAllMocks()` |
| usage history | None. Module constants are never written (`grep` for assignments finds none). | `afterEach`: real timers, `unstubAllEnvs`, `restoreAllMocks`, server close |

For auth, the known shifts are these. Task 4.1 re-checks each one before cutting.

- In the original, `Global SessionGuard (Slice 2)` ran after the logout `afterEach` had dropped `jwks_uri`. In `session` it runs with `jwks_uri` present. Its three cases use cookie sessions only.
- `job title and picture…` and `GET /api/v1/auth/me` no longer inherit the callback's `callbackParams`/`callback` values. `loginAndGetProfile` sets both itself.

### D6. Auth files move into `auth/tests/`

`.claude/rules/spec.md` places tests in a `tests/` folder. The other specs of root-level `auth/` sources (`admin-role.service.spec.ts`, `user-roles.service.spec.ts`, `auth.module.spec.ts`) already live in `auth/tests/`. `.claude/rules/nestjs-best-practices.md` ("Tests co-locate") also allows a spec next to its source, but five spec files and a fixtures module would crowd the seven source files in `auth/`. So the new files go to `auth/tests/`, and each relative specifier gains one `../`. `npm exec nx test chat-api -- src/auth` still selects them (Open Question 2).

### D7. Spec and doc references

`git grep` outside `openspec/changes` finds four current references:

| Reference | Kind | Update |
| --- | --- | --- |
| `openspec/specs/auth-callback-service/spec.md`, "Each service has a unit spec" | requirement | MODIFIED delta: `apps/chat-api/src/auth/tests/auth.controller.*.spec.ts` |
| `openspec/specs/bulk-conversation-deletion-api/spec.md`, "ConversationLifecycleService unit tests cover deletion logic" | requirement | MODIFIED delta: `conversation-lifecycle.delete.spec.ts` |
| `openspec/specs/conversation-deployment-selection/spec.md`, "Backend and frontend tests for deploymentId" | requirement | MODIFIED delta: `conversation-lifecycle.create.spec.ts` |
| `docs/auth/testing-current-auth-implementation.md`, "the integration tests in `auth.controller.spec.ts`" | doc | direct edit in the auth slice, then `npm run validate:docs` |

`npm run validate:specs` reads only main specs. When a slice deletes a file that a main-spec requirement names, the same commit copies that capability's MODIFIED requirement block from this change's delta into the main spec. The text is identical, so `validate:specs` passes at every commit, and the archive later replaces the block with the same text. ADDED requirements are synced at archive (Open Question 6).

### D8. Proving sameness, verification and timing

Per slice, from `C:\tmp\b16b\apps\chat-api` (uppercase `C:`):

1. **Before / after.** Run `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run --config vitest.config.ts <files> --reporter=json --outputFile=<scratch>/b16b-<subject>-<before|after>.json`. The planning baselines are `b16b-before-{auth,lifecycle,invitation,usage}.json`.
2. **Names.** `node <scratch>/compare-names.cjs <before> <after>` prints `<n> <n> SAME` (118 / 71 / 58 / 78), and every status is `passed`.
3. **Occurrences.** The pattern from Context, summed over the new files, gives 94 / 71 / 58 / 51.
4. **Alone.** Each new file passes in its own run.
5. **Moves.** `git diff --color-moved=zebra` shows only the D3 lines as not moved.
6. **Wall clock of the folder.** Run vitest over the subject folder from the Context table twice, before and after, and compare the best runs. The summed per-file time is recorded but does not decide anything.

   Merge rule: if a folder grows by more than about 30 %, merge that subject's named pair and re-run the names check. The pairs are:
   - auth: `login` with `logout`;
   - lifecycle: `create` with `delete`;
   - share invitation: `attached-prompts` into `create-link`;
   - usage history: `totals` into `budget`.

Typecheck with declaration emit uses git-ignored configs in `apps/chat-api/out-tsc/`. They are copied from `C:\tmp\logsweep\apps\chat-api\out-tsc\`:

- `tsconfig.typecheck.json` extends `../tsconfig.spec.json`;
- `tsconfig.app-typecheck.json` extends `../tsconfig.app.json`.

Their `outDir` is changed to `<scratch>/dts-b16b` and `<scratch>/dts-b16b-app`. Run `node C:/projects/ai-dial-chat/node_modules/typescript/bin/tsc -p out-tsc/<config> 2>&1 | grep "^src/"`. The known environmental baseline is 5 spec errors and 4 app errors; task 0.2 records and diffs them. A temporary probe proves that each config reports errors.

Lint: from `C:\tmp\b16b`, run `node C:/projects/ai-dial-chat/node_modules/eslint/bin/eslint.js <touched files>`. Nx, `npm install` and `npm run openapi` are never run in the worktree; `node_modules` is a junction to the main checkout. `nx test chat-api`, `nx typecheck` and `verify:full` are left to CI.

## Risks / Trade-offs

- **[Leaked mock state, auth]** → D5 lists every value. Each file must pass alone and together. A value a case inherited goes into its describe's `beforeEach` (D3 item 5).
- **[Edited moved code, auth]** → Only the three override reads inside `buildApp` change. The `--color-moved` diff shows them. Open Question 3 offers the verbatim alternative.
- **[Hoisted `jose` factory reads an imported binding]** → Avoided: `headerJwksRegistry` stays inline (D2).
- **[Declaration emit]** → D2 return types and interfaces. D8 runs `tsc` with declaration emit, so TS2883 and TS4023 surface locally, not first in CI.
- **[Concurrent PRs]** → Task 0.1 re-runs `gh pr diff --name-only` for every open PR against the four specs. #10204 (`pool: 'threads'`) changes how files are scheduled. If it merges before a slice, that slice re-measures "before" on the new config, so the merge rule compares like with like.
- **[Runtime grows]** → The D8 merge rule, judged on folder wall clock.
- **[Spec references]** → D7. `npm run validate:specs` and `npm run validate:docs` fail on any path that was missed.
- **[Future audit re-merges]** → The `refactoring-audit` skill never re-merges a family produced by a spec split.

## Migration Plan

Four independent commits, simplest first. Each is typed `test(chat-api)` with the message `split <file> into per-concern files`:

1. `share-invitation.service.spec.ts`: a pure factory, no mocks, no cut describe.
2. `usage-history.service.spec.ts`: a large fixtures module and a copied async prelude.
3. `conversation-lifecycle.service.spec.ts`: a harness, two cut describes, and two main-spec requirement syncs.
4. `auth.controller.spec.ts`: the folder move, the overrides wiring, leaked state, one main-spec requirement sync and one doc edit.

Rollback: revert the slice commit.

## Open Questions

**Resolved (user, 2026-12-07):** every question below takes its stated default — cut the lifecycle cross-method describes per method; auth files in `auth/tests/`; `buildAuthApp` with getters; keep the callback file whole; leave `conversation-listing`; sync main-spec blocks in each slice commit; record publish and generation as third-wave follow-ups.

1. **Lifecycle cross-method describes.** The default cuts `encoded conversation resource paths — mutations` and `DIAL SDK error status propagation` by method (D1). The alternative keeps both whole in `rename` (18 cases), which then holds one delete case, one duplicate case and three non-rename error cases. That is simpler, but it hides cases the way the first wave's app-config ranges did.
2. **Auth location.** The default is `auth/tests/` (D6). The alternative keeps the files next to `auth.controller.ts` (NestJS co-location), which saves the `../` edits.
3. **Auth overrides.** The default is `buildAuthApp` with getters, which changes three lines in the moved body. The alternative copies the 116-line `buildApp` verbatim into each of the five files, about 580 duplicated lines.
4. **Auth `callback` file of about 860 lines.** The default keeps one file. The alternative cuts `characterization: callback side effects` (lines 960–1260, 15 cases, and the describe has no `beforeEach` to repeat) into `auth.controller.callback-side-effects.spec.ts`. That leaves about 560 + 360 lines.
5. **`conversation-listing.service.spec.ts`.** The default leaves it (Context). The cheapest split moves the contiguous scheduled-task and unread block (lines 784–1077, 15 cases) into `conversation-listing.unread.spec.ts`. The `listConversations` chain and its `mockMetadata` helper would be repeated, leaving about 1,360 lines. Add it as a fifth slice?
6. **Timing of main-spec requirement syncs.** The default copies each touched MODIFIED block into its main spec in the slice commit (D7), so every commit passes `validate:specs`. The alternative syncs everything at archive, which leaves intermediate commits failing `validate:specs`.
7. **A third wave.** `publish.service.spec.ts` (1679 lines) and `conversation-generation.service.spec.ts` (1567 lines) can be re-measured after #10201, #10185 and #10188 merge. The default records them as follow-ups.

## Follow-ups (out of scope)

- Re-measure `publish.service.spec.ts` and `conversation-generation.service.spec.ts` once their PRs merge.
- `conversation-listing.service.spec.ts`, unless Open Question 5 adds it here.
- Overlap between the auth controller characterization cases and `auth/callback/tests/auth-callback.service.spec.ts` / `auth/logout/tests/auth-logout.service.spec.ts`: record it, do not dedupe it.
