## Slicing strategy

Independent refactor slices, one commit per part (A–D), then the lint guard (design D6) and a close-out. Each slice is green on its own.

After slice 1 no slice edits an assertion, test title, mock value or request in a guard spec. There are three exceptions:

- slice 3 wraps the fake response in `createSseSink`;
- slice 4 replaces the mirrored org-unit cases with the shared table;
- new specs.

**Standard checks.** This is a junctioned worktree.

- **Off-limits:**
  - never run `nx`, `npm install` or `npm run openapi` here;
  - never touch `c:\projects\ai-dial-chat`.
- **Scratch folder:** `<scratch>` is `C:/Users/PALINA~1/AppData/Local/Temp/claude/3435ff383a8556b9/a288437a-62a5-487b-b273-e64431bdd926/scratchpad`.
- **Tests:**
  - chat-api: run from `C:\tmp\b17\apps\chat-api` (upper-case `C:`):
    `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run --config vitest.config.ts <files> --reporter=json --outputFile=<scratch>/b17-<name>.json`;
  - lib: run from `C:\tmp\b17\libs\chat-shared` with that lib's vitest config.
  - Compare names with `node <scratch>/compare-names.cjs`.
- **Typecheck:**
  - Copy `C:\tmp\gensplit\apps\chat-api\out-tsc\tsconfig*.json` (with `noEmitOnError: false`) into `apps/chat-api/out-tsc/` and set `outDir` to `<scratch>/dts-b17` and `<scratch>/dts-b17-app`.
  - Baseline: 5 errors (spec program) and 4 (app program), all environmental.
  - For `libs/chat-shared`, run `tsc -p libs/chat-shared/tsconfig.lib.json --noEmit` and `tsconfig.spec.json --noEmit` from `C:\tmp\b17`, and record their baseline.
  - For each new file, prove the config once with a TS4094 probe and a `const probe: number = 'x';`.
- **Lint:** `node C:/projects/ai-dial-chat/node_modules/eslint/bin/eslint.js <files>`, run from the project folder.
- **Commits:**
  - `git add <new files>`, then `git commit -m "…" -- <paths>`;
  - end each body with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`;
  - never push without the user's request.

## 1. Slice 1: baseline

- [x] 1.1 (done: chat-api 5 spec / 4 app errors; `chat-shared` 0 spec / 0 lib errors, via git-ignored `libs/chat-shared/out-tsc/tsconfig.{typecheck,lib-typecheck}.json` with `noEmitOnError: false`) Set up the typecheck configs and record both chat-api baselines and the `chat-shared` lib and spec baselines.
- [x] 1.2 (done: 56 chat-api specs, 1382/1382 passing; lib `org-unit.spec.ts` + `FileManagerDestinationPanel.spec.tsx`, 67/67) Build the guard list:
  - every spec under `apps/chat-api/src` that exercises a file named in design A, B and D4–D5 (search by import of the touched module);
  - `conversation-title-stream.service.spec.ts`;
  - `conversation-title-stream.controller.integration.spec.ts`;
  - `org-unit-rights.util.spec.ts`;
  - `libs/chat-shared/src/utils/tests/org-unit.spec.ts`;
  - the `FileManagerDestinationPanel` spec, if one exists.

  Save the chat-api baseline as `<scratch>/b17-base-api.json` and the lib baseline as `<scratch>/b17-base-lib.json`. Record the counts here.
- [x] 1.3 List the titles of the cases each org-unit spec mirrors for the four shared functions. These are the rows slice 4 must cover.
  - Done. Every chat-api case for the four functions goes into the table, plus the lib variants of the same rules: 26 rows (normalize 5, owner 8, `canWriteAt` 7, `canWriteIntoOrgUnitAt` 6). The chat-api spec drops all 15 of its `it`s for these functions. The lib spec drops only the tests the rows fully cover:
    - the `normalizeOrgUnitFolder` it.each (5);
    - `findOwningOrgUnit`: picks the nearest unit, returns the unit for its own folder, does not match a different name that shares a prefix, has no owner for the public root or a path under no unit, does not decode the tree path;
    - `canWriteAt and canReadAt`: returns false when the namespace has no entry, ignores role names and decides from permissions, lets a DIAL admin write anywhere;
    - all five `canWriteIntoOrgUnitAt` tests.

    The lib keeps every test that also checks `canReadAt`, or that covers a lib-only rule: encoded folders, no guessed parents, the memo, tree folders, publications.

## 2. Slice 2: marker constant (design D1)

- [x] 2.1 (done. Design listed three users; there were six production files — `files-batch-operations.service`, `files-folder.service`, `marker-name.validator`, `marker-metadata`, `resolve-listing-permissions`, `skills-package.service` — and two specs, `marker-metadata.spec` and `resolve-listing-permissions.spec`, whose only edit is the import and the identifier) Remove `MARKER_NAME` from `apps/chat-api/src/files/files.constants.ts`. Point its three users at `HIDDEN_FILE` from `apps/chat-api/src/constants/dial.constants.ts`, and move the sync note to `HIDDEN_FILE`.
- [x] 2.2 In `FileManagerDestinationPanel.tsx`, replace `FOLDER_PLACEHOLDER_NAME` with the lib's `HIDDEN_FILE`.
- [x] 2.3 (done: setting chat-api's value to `.dial_dir` failed it with the HIDDEN_FILE message, then reverted) Add `apps/chat-api/src/constants/tests/dial-constants-parity.spec.ts`. Use the same source-text read as `html-preview-frame.spec.ts`, and fail with a message naming `HIDDEN_FILE`. Confirm once that changing the expected value makes it fail.
- [x] 2.4 Correct the "MARKER_NAME constant" paragraph of `openspec/specs/file-manager-folder-creation/spec.md` so it names `HIDDEN_FILE` and the parity spec.
- [x] 2.5 Verification (done: guard 1382/1382 SAME plus the new parity case = 1383; lib 67/67 SAME; typecheck chat-api 5/4, lib 0/0, unchanged; lint clean after `--fix` reordered imports; two `.dial_folder` definitions):
  - the guard list gives `SAME`, plus the new spec passing;
  - the lib spec of the panel, if any, passes;
  - typecheck for chat-api and the lib;
  - lint;
  - `git grep "'.dial_folder'" -- apps libs ':!**/tests/**' ':!*.spec.*' ':!*.md'` shows two definitions.
- [x] 2.6 Commit: `chore(chat-api): keep one .dial_folder constant per side, checked by a parity spec`.

## 3. Slice 3: title-stream sink (design D2)

- [x] 3.1 Add `SseSink` and `createSseSink(res)` to `apps/chat-api/src/common/utils/sse.ts`, built only from the existing helpers.
- [x] 3.2 (done; the `ConversationService` binding needed no change, because `.bind` carries the new signature) Change `ConversationTitleStreamService.streamTitles` to take `sink: SseSink`, mapping each `res` use one-for-one, and drop the `express` import.
  - Change `ConversationTitlesController` to pass `createSseSink(res)`.
  - Change the `ConversationService` binding's type.
- [x] 3.3 (done: two call sites, `run` and the gauge test) In `conversation-title-stream.service.spec.ts`, wrap each fake response passed to `streamTitles` in `createSseSink(…)`. Nothing else changes.
- [x] 3.4 Add `apps/chat-api/src/common/utils/tests/sse-sink.spec.ts`. It covers the five operations on a fake response, including `finish(true)` destroying and `finish(false)` ending only when not already ended.
- [x] 3.5 Verification (done: guard 1383/1383 SAME, including the title-stream service and route specs; `sse-sink.spec.ts` 5/5; typecheck 5/4 unchanged, probes reported on `sse.ts`; lint clean; the service imports nothing from `express`):
  - the guard list gives `SAME`, with the title-stream service and route specs passing;
  - the new spec passes;
  - typecheck with probes;
  - lint.
- [x] 3.6 Commit: `chore(chat-api): let the title stream write SSE through a port the controller builds`.

## 4. Slice 4: shared org-unit rights table (design D3)

- [x] 4.1 Create `libs/chat-shared/src/utils/tests/org-unit-rights.cases.json` with one row for each case listed in 1.3, deduplicated across the two specs.
- [x] 4.2 (done; both specs read the JSON with `readFileSync`, because `chat-shared` has no `resolveJsonModule`. Titles come from `it.each(byName(rows))('%s')`, because `$name` quotes and truncates them) In both specs, replace the mirrored cases for the four functions with `describe('shared org-unit rights cases')` running `it.each` per array.
  - The lib imports the JSON. Confirm that the lib's tsconfig resolves JSON, or read it with `readFileSync` and record which.
  - chat-api reads the JSON from the lib source path.
  - Side-specific cases stay.
- [x] 4.3 Verification (done: chat-api spec 26/26 rows, guard 1394/1394. Names left 15 and arrived 26, all inside the org-unit spec. Lib 75/75: left 18, arrived 26, all inside `org-unit.spec.ts`; the panel spec is unchanged. A temporary segment-boundary break in chat-api's `findOwningOrgUnit` failed exactly the "does not match a different name that shares a prefix" row. Typecheck chat-api 5 and lib spec 0, unchanged; lint clean):
  - every mirrored case from 1.3 maps to a row;
  - both specs pass;
  - the names outside the replaced blocks are `SAME`;
  - typecheck for chat-api and the lib spec program;
  - lint.
- [x] 4.4 Commit: `test(chat-api): run one org-unit rights case table against both implementations`.

## 5. Slice 5: `as string` (design D4–D5)

- [x] 5.1 Narrow the 36 casts of design D4, file by file, with no new runtime check.
  - Done. The normalizer's `requireThat` is now `asserts condition` and `hasEnglishLabel` is a type predicate. Map lookups on a not-yet-string key gained `typeof x === 'string' &&`, which gives the same `false`/`undefined` as before. `readPlacement` checks `isRecord` and the template in two `requireThat` calls with the same message.
  - `findPendingBackgroundMessage` returns `PendingBackgroundMessage` through a predicate loop with the same first-match semantics.
  - Responses image URLs come from `toImageUrl`. Its undefined filter cannot drop a valid attachment.
  - Also removed (found during apply; the audit listed them, but the design's grep filtered them out): 8 redundant `as string | undefined` casts, the `If-Match` header in `skills.controller` (5) and `projects.controller` (2) and the schema `$id` in `application-schemas.service`. Their declared types already are `string | undefined`.
  - `canonical-json.ts` keeps its `as string | undefined`, because it is a true widening: `JSON.stringify(undefined)` is `undefined`.
- [x] 5.2 (done; `toDialDescription` lives next to `toLocalizedValue` in `common/utils/compose-localized-fields.ts`, not in `applications/utils/`. `toUploadBody` is in `dial/upload-body.ts` and `readTextResponseData` in `toolsets/utils/text-response-data.util.ts`, typed `string | undefined`. The `eslint-disable` comments wait for slice 6) Add the three SDK-gap helpers of design D5, route the six casts through them, and give each helper its comment.
- [x] 5.3 Verification (done: `as string` remains only in `toDialDescription` and `toUploadBody`; guard 1394/1394 SAME; the specs of the controllers and schemas service 204/204; typecheck 5/4 unchanged, probes reported on `upload-body.ts`; lint clean):
  - `git grep -n "as string\b" -- 'apps/chat-api/src/*.ts' ':!*.spec.ts' ':!**/tests/**' ':!*.fixtures.ts'` shows only the three helpers, ignoring `as string[]` and prose;
  - the guard list gives `SAME`;
  - typecheck;
  - lint.
- [x] 5.4 Commit: `chore(chat-api): replace as string casts with narrowing and three SDK-gap helpers`.

## 6. Slice 6: lint guard (design D6)

- [x] 6.1 (done: #10193 is still open with changes requested, so 6.2–6.4 are deferred to 8.1; the delta spec and proposal no longer claim the guard) Check whether #10193 has merged. If it has, rebase onto `origin/development` and continue. If it has not, skip 6.2–6.4 and record the guard as a follow-up PR in section 8.
- [x] 6.2 (not applicable in this PR, per 6.1) Add the selector `TSAsExpression[typeAnnotation.type='TSStringKeyword']` to the existing `no-restricted-syntax` entry in `apps/chat-api/eslint.config.mjs`, with a message naming the `chat-api-code-conventions` requirement. Add an `eslint-disable-next-line no-restricted-syntax -- <gap>` to each helper.
- [x] 6.3 (not applicable in this PR, per 6.1) Verification:
  - ESLint over all of `apps/chat-api/src` is clean;
  - a temporary `as string` in a service is reported, then removed;
  - the logger-guard spec from #10193 still passes.
- [x] 6.4 (not applicable in this PR, per 6.1) Commit: `chore(chat-api): lint against as string outside the SDK-gap helpers`.

## 7. Slice 7: close-out

- [x] 7.1 (done: all three pass) Run `npm run validate:docs`, `npm run validate:specs` and `openspec validate backend-conventions-sweep --strict`.
- [x] 7.2 Final verification (done: the chat-api guard plus the controller and schema specs, the parity spec and the sink spec — 64 files, 1522/1522; chat-shared 75/75; typecheck chat-api 5/4 and chat-shared 0/0, unchanged from baseline; ESLint clean on every changed file):
  - the whole guard list and the lib spec once;
  - typecheck for chat-api and the lib;
  - lint every changed file.

  Record the counts.
- [x] 7.3 Update the local `refactoring-backend.md` B17 entry.

## 8. Follow-ups (recorded only)

- [x] 8.1 Done:
  - **Follow-up PR after #10193 merges:** add `TSAsExpression[typeAnnotation.type='TSStringKeyword']` to its `no-restricted-syntax` entry in `apps/chat-api/eslint.config.mjs`, put `eslint-disable-next-line no-restricted-syntax -- <SDK gap>` on `toDialDescription` and `toUploadBody`, and add the lint requirement back to `chat-api-code-conventions`.
  - **Not in scope:** `canonical-json.ts` keeps a correct `as string | undefined` widening.

  Record any part deferred by 6.1, and any `as string` the guard surfaced outside the original 42.
