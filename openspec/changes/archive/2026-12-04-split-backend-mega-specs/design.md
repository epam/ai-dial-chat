## Context

Plan item B16. The backend services behind these specs were already split: `ConversationStreamingService` along the B12 seams, the files domain in `split-files-service`, deployments details in `split-deployments-toolsets-services`. Their specs stayed as one file each.

### Baseline (`e81e465a9`, run from `C:\tmp\b16\apps\chat-api`)

| Spec | Lines | Occurrences | Executed | Time | Preamble |
| --- | --- | --- | --- | --- | --- |
| `conversation-streaming.service.spec.ts` | 4510 | 100 | 107 | 1.6 s | 177 lines, 1 `vi.mock`, outer describe with 8 `let`s, `runStreamCompletion` and a 90-line `beforeEach` |
| `files.controller.spec.ts` | 2498 | 122 | 135 | 3.8 s | 166 lines (`TEST_USER`, `MOCK_LIST_RESPONSE`, Nest app builders), no `vi.mock`; 18 top-level describes, each with its own `let app` |
| `app-config.service.spec.ts` | 2344 | 125 | 192 | 0.8 s | 67 lines (`ctx`, `CLIENT_DEFINITIONS_COUNT`, a service factory), no `vi.mock` |
| `deployments-details.service.spec.ts` | 2219 | 98 | 120 | 0.2 s | 85 lines (`configWith`, a service factory, `okResponse`, `errResponse`), no `vi.mock` |

Occurrences: `grep -cE "^\s*it(\.each)?[(\x60]"`. Executed and time come from the JSON reports (sum of `endTime - startTime`).

### Other candidates measured

| Spec | Lines | Decision |
| --- | --- | --- |
| `publish/tests/publish.service.spec.ts` | 2274 | Excluded. Open PR #10173 (B22) changes this file and its siblings; a split now would conflict with it. |
| `conversations/lifecycle/tests/conversation-lifecycle.service.spec.ts` | 1707 | Follow-up |
| `share/invitation/tests/share-invitation.service.spec.ts` | 1685 | Follow-up |
| `conversations/listing/tests/conversation-listing.service.spec.ts` | 1646 | Follow-up |
| `usage-history/tests/usage-history.service.spec.ts` | 1603 | Follow-up |
| `auth/tests/auth.controller.spec.ts` | 1582 | Follow-up |

## Goals / Non-Goals

**Goals:**

- No spec file in the four subjects over about 1,400 lines, and most under 800.
- A concern can be found by file name.
- Full test names and the executed count are unchanged, proven per slice.

**Non-Goals:**

- No production change, no new cases, no retargeting of cases to other units.
- No dedup against sibling specs. Overlap is recorded, not removed.
- No change to vitest, tsconfig or ESLint configuration.

## Decisions

### D1. Target files

**`conversation-streaming.service.spec.ts`** (outer describe `ConversationStreamingService`):

| File | Blocks (original lines) | Occ. | Seam |
| --- | --- | --- | --- |
| `conversation-streaming.recovery.spec.ts` | `background recovery with the background flag off`, `saveClientConversation` (331–468) | 3 | service facade |
| `conversation-streaming.routing.spec.ts` | `streamCompletion` cases from hidden model to background eligibility (533–1644) | 28 | `stream-completion-request.ts`, `generation-preparation.ts` |
| `conversation-streaming.payload.spec.ts` | `streamCompletion` payload cases: status messages, custom fields (1645–1887) | 5 | `stream-completion-request.ts` |
| `conversation-streaming.responder.spec.ts` | `streamCompletion` error, SSE relay and terminal-write cases (1888–2901) | 17 | `conversation-completions.responder.ts` |
| `conversation-streaming.annotations.spec.ts` | `streamCompletion — customViewState annotation pool` | 5 | responder |
| `conversation-streaming.registry-races.spec.ts` | `streamCompletion — cross-layer races against the real registry` | 22 | `generation-preparation.ts`, registry |
| `conversation-streaming.foreground-lock.spec.ts` | `streamCompletion — foreground generation lock` | 20 | `foreground-generation-lock.ts` |

Total 100. The `streamCompletion` describe is cut across `routing`, `payload` and `responder`. Each slice keeps `describe('streamCompletion', …)` inside `describe('ConversationStreamingService', …)`.

**`files.controller.spec.ts`** (18 independent top-level describes, each `FilesController — <op>`):

| File | Describes | Occ. |
| --- | --- | --- |
| `files.controller.upload.spec.ts` | upload, uploadFileContent (DIAL Core stubbed), upload-archive | 32 |
| `files.controller.download.spec.ts` | download, downloadArchive, html-preview-frame | 17 |
| `files.controller.listing.spec.ts` | listFiles, getFileMetadata, listPublicFiles, listSharedFiles, listSharedByMe | 34 |
| `files.controller.mutations.spec.ts` | createFolder, deleteFiles, renameFiles, copyFiles, moveFiles | 33 |
| `files.controller.sharing.spec.ts` | revokeAccess, discardShared | 6 |

Total 122. The module-level helpers used only by `uploadFileContent` (`answerAfterBody`, `STAGED_FILE_NAME`, `listStagedFiles`, lines 447–457) move with it into `upload`.

**`app-config.service.spec.ts`** (outer describe `AppConfigService`, plus `AppConfigService managed view capture`):

| File | Blocks | Occ. |
| --- | --- | --- |
| `app-config.service.client-config.spec.ts` | `getClientConfig` cases before `served application identifiers` (74–1365) | 90 |
| `app-config.service.served-applications.spec.ts` | `getClientConfig` › `served application identifiers` (1366–1428) | 3 |
| `app-config.service.client-config-caching.spec.ts` | the direct `getClientConfig` cases after `served application identifiers` (1430–1826: caching per role set, resolution and key order, value mapping) and the cache-hit metadata case after `catalogCreationPermissions` (2010–2023) | 12 |
| `app-config.service.catalog-permissions.spec.ts` | `getClientConfig` › `catalogCreationPermissions` (1828–2008) | 7 |
| `app-config.service.flags.spec.ts` | `isEnabled`, `resolveValue`, `deployment role gate` | 9 |
| `app-config.service.managed.spec.ts` | `managed classification`, `AppConfigService managed view capture` | 4 |

Total 125. `getClientConfig` is cut across four files; each keeps the `AppConfigService › getClientConfig` chain and the `getClientConfig` `beforeEach`, if any. `client-config` stays about 1,300 lines (Open Questions).

**`deployments-details.service.spec.ts`** (outer describe `DeploymentsDetailsService`):

| File | Blocks | Occ. |
| --- | --- | --- |
| `deployments-details.limits-usage.spec.ts` | `getDeploymentConfiguration`, `getDeploymentLimits`, `getDeploymentUsage`, `getUserLimits`, `getUserUsage` | 39 |
| `deployments-details.details.spec.ts` | `getDeploymentDetails`, `getDeploymentInterfaces` | 41 |
| `deployments-details.invalidation.spec.ts` | `getDeploymentDetails invalidation races` | 18 |

Total 98.

### D2. Shared fixtures module per subject

- One `*.fixtures.ts` per subject, never shared across subjects. Code is moved, never generalized.
- It holds module-level constants and factories (`TEST_CONVERSATION`, `makeMockRes`, `makeLease`, `textToStream`, `installStorageConsistency`; `TEST_USER`, `MOCK_LIST_RESPONSE`, the Nest app builders; `ctx`, `CLIENT_DEFINITIONS_COUNT`, the service factory; `configWith`, the service factory, `okResponse`, `errResponse`).
- **Explicit return types on every exported function.** The spec program emits declarations (`tsconfig.spec.json` inherits `composite` and `emitDeclarationOnly` from `tsconfig.base.json`). An exported helper whose inferred type names an unexported or unnameable type fails with TS2883/TS4023, as #10154 did in CI. Declare the return type, or export a named interface for a harness object.
- `vi.mock` is hoisted only within its own file. The streaming spec's single `vi.mock` call stays in every streaming file; its factory body may move to the fixtures module.
- **Outer state of the streaming spec.** Tests read and write the outer `let`s (`service`, `mockDialClient`, …) by name, and an imported binding is read-only. So each streaming file keeps the `let` declarations inline. The 90-line `beforeEach` body moves to `setupStreamingService(): StreamingHarness` in the fixtures module. Each file's `beforeEach` destructures the harness into its `let`s. `runStreamCompletion` closes over those `let`s, so it stays inline in every file (D3 item 2).

### D3. The only edits allowed to moved code

Describe and `it` bodies move byte-for-byte except:

1. **Imports.** Each file imports what it uses and drops the rest (`noUnusedLocals`).
2. **Repeated closures.** A helper that closes over describe-local `let`s and is used by more than one slice is copied verbatim into each slice: `runStreamCompletion`, and the `streamCompletion` locals `baseConversation` and `callStream` (lines 470–532). Each copy is listed in its slice's task.
3. **Harness wiring.** The streaming outer `beforeEach` becomes a destructuring call to `setupStreamingService()` (D2).
4. **Sliced describes.** Each slice of a cut describe re-wraps its cases in the same describe chain and keeps that describe's `beforeEach`/`afterEach`. Cases keep their original relative order within a file.
5. **Leaked mock implementations.** If a moved case relied on an implementation that an earlier describe set outside `beforeEach`, that value goes into its own describe's `beforeEach`, never into the assertion. The streaming outer describe has 11 `mock*Value`/`mockImplementation` calls; the task lists each consumer before slicing.

Every non-moved line shows in `git diff --color-moved=zebra`.

### D4. No build or lint configuration change

`apps/chat-api/tsconfig.app.json` includes `src/**/*.ts` and excludes only `*.spec.ts`/`*.test.ts`. A new `tests/*.fixtures.ts` therefore enters the app program. This already holds for ten existing modules, for example:

- `src/app-config/tests/managed-runtime/managed-runtime.fixtures.ts`, which imports `vitest`;
- `src/files/tests/upload/files-upload.fixtures.ts`;
- `src/conversations/tests/conversation-controller.fixture.ts`.

The app bundle starts from `main.ts` and never imports them. `apps/chat-api/eslint.config.mjs` has no `@nx/dependency-checks` rule, so the helpers raise no dependency finding. The change follows that precedent and adds no exclude. Each slice still runs the app-program typecheck (D6) to confirm a fixtures module compiles under `tsconfig.app.json` (`types: ["node"]`; it must not rely on `vitest/globals`, so it imports `vi` explicitly).

### D5. How sameness is proven

Per slice, from `C:\tmp\b16\apps\chat-api` (uppercase `C:`):

1. **Before:** `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run --config vitest.config.ts <old spec> --reporter=json --outputFile=<scratch>/b16-<subject>-before.json`. Baselines for all four were recorded while planning as `b16-before-{streaming,files,appcfg,deps}.json` in the session scratchpad.
2. **After:** the same command over the new files into `b16-<subject>-after.json`. Also run each new file alone.
3. **Names:** `node <scratch>/compare-names.cjs <before> <after>`. It sorts `[...ancestorTitles, title].join(' > ')` from both reports and must print `<n> <n> SAME` (107 / 135 / 192 / 120), with every status `passed`.
4. **Occurrences:** the `grep -cE` count summed over the new files equals 100 / 122 / 125 / 98.
5. **Moves:** `git diff --color-moved=zebra` shows only D3 lines as non-moved.

### D6. Verification in the junctioned worktree

`node_modules` is a junction to the main checkout. Nx commands and `npm run openapi` write into the main checkout, so neither is run here.

- **Tests:** D5.
- **Lint:** `node C:/projects/ai-dial-chat/node_modules/eslint/bin/eslint.js <touched files>` from `C:\tmp\b16`.
- **Spec-program typecheck with declaration emit.** A git-ignored `apps/chat-api/out-tsc/tsconfig.typecheck.json`:

  ```json
  {
    "extends": "../tsconfig.spec.json",
    "compilerOptions": {
      "noEmit": false,
      "composite": false,
      "declaration": true,
      "declarationMap": false,
      "emitDeclarationOnly": true,
      "outDir": "C:/Users/PALINA~1/AppData/Local/Temp/claude/3435ff383a8556b9/a288437a-62a5-487b-b273-e64431bdd926/scratchpad/dts-b16"
    },
    "include": ["../src/**/*.ts"],
    "references": []
  }
  ```

  Run `node C:/projects/ai-dial-chat/node_modules/typescript/bin/tsc -p out-tsc/tsconfig.typecheck.json` and keep lines starting with `src/`. It keeps declaration emit on, so TS2883/TS4023 surface here and not first in CI. Prove it once: a temporary `src/zz-probe.spec.ts` with `const probe: number = 'x'` must report TS2322, then is deleted. Five environmental `^src/` errors are a known baseline; record them in task 0.2 and diff against them.
- **App-program typecheck:** the same with `"extends": "../tsconfig.app.json"` (`tsconfig.app-check.json`), to cover D4.
- **Left to CI:** `nx typecheck`, `nx test chat-api`, `verify:full`.

## Risks / Trade-offs

- **[Leaked mock state]** Vitest's `clearAllMocks` keeps implementations. Mitigation: D3 item 5, and every file must pass alone and together.
- **[Shared registry or timers across describes]** The streaming races and lock describes use fake timers and a real registry. Each file must pass alone; any leftover timer shows as a failure in isolation.
- **[Runtime grows]** About 20 more files each pay Nest/module setup. Mitigation: record wall clock per slice; if a subject grows by more than about 30 %, merge its two smallest files (`app-config.service.managed` with `flags`, `streaming.payload` with `routing`).
- **[Fixture becomes a god-module]** Mitigation: D2 — one per subject, moved code only.
- **[Spec references]** Only `file-manager-delete-api` cites one of these files; `npm run validate:specs` fails on any missed path.
- **[Future audit re-merges]** Every family here is over 2,000 lines, so the refactoring-audit merge rule (≤ 400 lines) does not apply.

## Migration Plan

Four independent commits, simplest first, each typed `test(chat-api)`:

1. `deployments-details.service.spec.ts`: no mocks, plain factory.
2. `app-config.service.spec.ts`: one describe cut across four files.
3. `files.controller.spec.ts`: independent top-level describes, Nest app setup, and the main-spec path edit.
4. `conversation-streaming.service.spec.ts`: outer harness, repeated closures, leaked-state check.

Rollback: revert a slice commit.

## Open Questions

1. **`app-config.service.client-config.spec.ts` stays about 1,300 lines.** Lines 73–1365 hold 90 cases of `getClientConfig`, mostly direct `it`s with three small nested describes. Should the slice cut that range further by the client-config field each case asserts (for example themes, catalog, onboarding)? That needs a case-by-case mapping in task 2.1 but no new describe names. Default: keep one file.
2. **`app-config.service.spec.ts` was not in the plan's candidate list.** It was added because it is the third-largest backend spec (2344 lines). Confirm it belongs in B16, or drop slice 2.
3. **Repeated closures in the streaming files (D3 item 2).** Copying `runStreamCompletion`, `baseConversation` and `callStream` costs about 100 lines in up to four files. The alternative is a fixtures factory taking the harness, which changes every call site and breaks the verbatim rule. Default: copy.
4. **`file-manager-delete-api` `## Tests` section.** It is not a requirement, so the change cannot carry it as a delta. Default: the files slice edits that one path in the main spec directly, in the same commit, so `npm run validate:specs` keeps passing.
5. **`publish.service.spec.ts`.** Re-measure after #10173 merges and decide whether to split it in a follow-up change.
6. **Resolved (user, option C): line ranges vs concerns in `app-config.service.spec.ts`.** The planned counts (served applications 14, catalog permissions 8) came from line ranges that also swept in 12 direct `getClientConfig` cases about caching, resolution order and value mapping (lines 1430–1826 and 2010–2023). Filing them under served applications or catalog permissions would hide them; adding them to `client-config` would grow it to about 1,730 lines. They move to a sixth file, `app-config.service.client-config-caching.spec.ts`, so `served-applications` holds 3 cases and `catalog-permissions` 7. Totals are unchanged.

## Follow-ups (out of scope)

- Re-measure and possibly split `publish.service.spec.ts` after #10173.
- The 1,580–1,710-line specs listed in Context.
- The B12 modules (`stream-completion-request.ts`, `generation-preparation.ts`, `conversation-completions.responder.ts`, `foreground-generation-lock.ts`) have no unit spec of their own. A later change can add unit cases there; the service cases stay.
