## Slicing strategy

Vertical, one commit per part (design D7), with no code dependency between parts. The archive comes first, because F22.1 depends on the spec it updates.

## Standard checks

**Worktree.** `C:\tmp\f19` has `node_modules` junctioned. Never run `nx`, `npm install` or `npm ci` here. The one exception is `npm install --package-lock-only --ignore-scripts` (design D6).

**`<scratch>`** is `C:/Users/PalinaKryvasheyeva/AppData/Local/Temp/claude/3435ff383a8556b9/a288437a-62a5-487b-b273-e64431bdd926/scratchpad`.

**Tests:**

- Run from the project folder with `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run --config <cfg> --reporter=json --outputFile=<scratch>/f19-<project>-<step>.json`.
- Compare runs with `compare-names.cjs`.
- The full `apps/chat` run is sharded into 3.

**Typecheck:** `tsc` on git-ignored `out-tsc/tsconfig.typecheck.json` configs. Compare only errors other than TS6059, TS6196 and TS4113.

**Lint:** run ESLint from each project folder on the touched files.

**Commits:** explicit pathspecs. Each body ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## 1. Baseline

- [x] 1.1 Record test runs for `apps/chat` (full), `libs/catalog`, `libs/usage-dashboard` and `libs/publish-panel`, plus the typecheck baseline for each. Record the numbers here.
  - Baseline at `a5ef4f3a2`: `apps/chat` 5275 tests, `libs/catalog` 1291, `libs/usage-dashboard` 87, `libs/publish-panel` 392; typecheck 0 errors in each. Timeouts under parallel load (7 editor-page cases in `apps/chat`, 2 file-preview cases in `libs/catalog`) pass when their files run alone.

## 2. Archive `catalog-topic-filter-and-folders` (design D1)

- [x] 2.1 Tick its task 7.4, with a note citing #10066's CI and this change's `validate:specs` run. Then run `openspec archive catalog-topic-filter-and-folders -y` and format the touched specs.
- [x] 2.2 Verify: `openspec/specs/catalog-mobile-browse-settings/spec.md` no longer names `ButtonsI18nKeys.Apply` or `ButtonsI18nKeys.Clear`. `npm run validate:specs` reports 0 errors. Commit.

## 3. `useDetailsConfirmation` table (design D2)

- [x] 3.1 Add `libs/catalog/src/components/Details/hooks/details-confirmation-table.tsx`. It holds `ConfirmationRunContext`, `ConfirmationContentContext`, `ConfirmationEntry` and `CONFIRMATIONS: Record<DetailsConfirmationKind, ConfirmationEntry>`, with each kind's runner and copy moved verbatim.
- [x] 3.2 Rewrite `useDetailsConfirmation.tsx` to dispatch through the table, with `resetPendingConfirmation()`. Keep the return shape and the dependency lists. Do not export the new module from `libs/catalog/src/index.ts`.
- [x] 3.3 Verify:
  - the `libs/catalog` run is `SAME` as the baseline;
  - typecheck and lint pass;
  - `grep -n "switch" useDetailsConfirmation.tsx` is empty;
  - both files are under about 450 lines;
  - architecture guard: the new file imports no `/api` path, app module or generated client.

  Result: catalog 1291 tests `SAME` by name; the hook is 253 lines and the table 314. Four file-preview/`Card` cases failed only while the `apps/chat` baseline ran in parallel (two of them in the baseline too) and pass on their own (73/73).

  Commit.

## 4. PDF preview through `server-api`, and the lint rule (design D3, D4)

- [x] 4.1 Add `apps/chat/src/server-api/pdf-preview.api.ts` with `fetchPdfPreviewBlob`, and its spec in `apps/chat/src/server-api/tests/pdf-preview.api.spec.ts`. Cover both option sets and the `HTTP <status>` error.
- [x] 4.2 Switch `apps/chat/src/hooks/attachment/usePdfPreviewLoader.ts` to the adapter. Its spec stays unchanged and passes.
- [x] 4.3 Add the `no-restricted-globals`/`no-restricted-properties` block to `eslint.config.mjs`. Add the two probe cases to `tools/module-boundaries.spec.mjs`.
- [x] 4.4 Verify:
  - ESLint over all of `apps/chat/src`, run from `apps/chat`, reports no `no-restricted-globals`;
  - a temporary `fetch(` in a hook is reported;
  - the new module-boundaries cases pass;
  - the `apps/chat` attachment and app specs pass.

  Commit.

## 5. `model-limits.ts` tables (design D5)

- [x] 5.1 Replace both switches in `libs/usage-dashboard/src/utils/model-limits.ts` with `Record<ModelLimitStatus, …>` tables.
- [x] 5.2 Verify: the `libs/usage-dashboard` run is `SAME`, and typecheck and lint pass. Commit.

## 6. Dead code and declarations (design D6)

Result: `apps/chat` 5278 tests, the base names plus the 3 `fetchPdfPreviewBlob` cases; `libs/publish-panel` 392 `SAME`; typecheck 0 errors. One `NewConversationComposer` timeout under load passes alone. The lockfile diff is exactly the Monaco entries (`monaco-editor`, `@monaco-editor/{react,loader}`, `marked@14.0.0`, `state-local`) and the root `@nx/devkit` line. Knip honours `@public` on an enum member, so all 13 mirrors are tagged; the full Knip run reports none of the targets. The `monaco-editor` markers in `application-mode.mjs`/`cold-load-probes.mjs` are forbidden-module guards and stay.

- [x] 6.1 Remove `ButtonsI18nKeys.Apply`/`Clear` from `apps/chat/src/constants/i18n-keys/buttons.ts`, and `buttons.apply`/`buttons.clear` from `apps/chat/src/i18n/locales/en.json`.
- [x] 6.2 Remove `ApiEndpoints.MODELS` from `apps/chat/src/server-api/base.ts`, its assertion in `apps/chat/src/server-api/tests/base.spec.ts`, and its row in the `docs/architecture.md` `ApiEndpoints` table.
- [x] 6.3 Drop `export` from `toRootToken` in `libs/publish-panel/src/utils/folder-destination.ts`. Verify the `libs/publish-panel` run is `SAME`.
- [x] 6.4 Monaco:
  - remove `monaco-editor` and `@monaco-editor/react` from the root `package.json`;
  - remove both from `UI_KIT_EDITOR_PEERS` in `libs/chat-hooks/e2e-fixtures/fixtures.mjs` and update its comment.
- [x] 6.5 Add `"@nx/devkit": "24.1.0"` to the root `devDependencies`. Run `npm install --package-lock-only --ignore-scripts`, then check the `package-lock.json` diff against design D6. Hand-edit instead if the diff is wider.
- [x] 6.6 `UsageI18nKeys` mirrors: check the `@public` tag on one member with Knip, then apply the chosen form (tag, or `ignoreMembers` in `knip.ts`) to all 13, with the explanatory comment.
- [x] 6.7 Verify:
  - the full `apps/chat` run is `SAME`, and typecheck passes;
  - `npm run validate:docs` passes, including the install matrix;
  - Knip no longer reports the 13 mirrors, `toRootToken` or `@nx/devkit`.

  Commit.

## 7. Docs and close-out

- [x] 7.1 Run `npm run validate:docs`, `npm run validate:specs` and `openspec validate frontend-p3-sweep --strict`. Commit the change folder.
- [x] 7.2 Update the local `refactoring-frontend.md`:
  - F19 done, with `scheduled-task-display.ts` closed as not applicable (proposal F19.4);
  - F22 done, with the `--production` gap pointed to B23.
- [x] 7.3 Follow-up, out of scope: CI's `test-packed` job confirms the consumer fixtures without Monaco. If it fails, restore the two names in `UI_KIT_EDITOR_PEERS` and the root manifest.
  - PR #10268: the "Packed library checks" job passed, including `test-packed-smoke`, whose three packed `chat-hooks` consumers install `UI_KIT_EDITOR_PEERS` without Monaco and typecheck with `skipLibCheck: false`. CI does not run the full `test-packed` matrix or the `tools/*-consumer-fixture` runs; a failure there means restoring the two names.
