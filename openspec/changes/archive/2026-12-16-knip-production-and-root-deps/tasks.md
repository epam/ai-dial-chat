Branch: `chore/knip-production-and-root-deps`, in the worktree `C:\tmp\knip`.

Per-slice check:

- run `npm run knip` and `npm run knip:production` (both with the repo preprocessor, `--reporter json`), and compare the counts with the baseline below;
- run ESLint and Prettier on the touched files.

Architecture guard: no lib source changes besides deleting the dead `publish-panel` util. No runtime or bundle change.

## 1. Baseline

- [x] 1.1 Record both runs' counts on the unchanged branch, matching the table in `design.md`.
  - Production: files 1363, dependencies 92, exports 411, types 104.
  - Comprehensive: files 4, dependencies 1, devDependencies 6, unlisted 2, unresolved 1, exports 260, types 96.

## 2. Production run

- [x] 2.1 Add `IS_PRODUCTION_RUN` with its comment to `knip.ts`, and turn off `vite` and `vitest` for `libs/*` in the production run (design D1).
- [x] 2.2 Add `nonProduction: ['src/utils/vite-external-matcher.ts']` for `libs/attachment-canvas`, and the `custom-api.api.ts!` entry for `apps/chat` with its spec reference (design D2).
- [x] 2.3 Delete `libs/publish-panel/src/utils/folder-destination.ts` and `libs/publish-panel/src/utils/tests/folder-destination.spec.ts` (design D4). Run the `publish-panel` tests.
- [x] 2.4 Confirm that `npm run knip:production` reports no unused files and no unused or unlisted dependencies except `micromark-extension-llm-math`, which slice 3 handles. Confirm the comprehensive counts did not rise.

## 3. Comprehensive run and manifests

- [x] 3.1 Add the two consumer-fixture entry patterns to the root workspace (design D2).
- [x] 3.2 Declare `tsconfig-paths-webpack-plugin` `~4.2.0` in root `devDependencies`. Update the lockfile with `npm install --package-lock-only --ignore-scripts`, keeping a copy of `node_modules/.package-lock.json` to restore if it changes, and confirm that the lockfile diff touches only that declaration (design D3).
- [x] 3.3 Remove the jest-dom import from `UserMenuActions.spec.tsx`, replace its `toHaveFocus()` with an `expectFocused` helper over `document.activeElement`, and run that spec.
- [x] 3.4 Add the documented root `ignoreDependencies` entries and the `*` `ignoreUnresolved` entry (design D3).
- [x] 3.5 Confirm that both runs report no unused files and no unused, unlisted or unresolved dependencies. Record the final export and type counts.
  - Production: exports 488, types 115. Comprehensive: exports 260, types 96.
  - Run Knip from a path with an upper-case drive letter (`C:\tmp\knip`), not a lower-case one (`c:\tmp\knip`): with a lower-case drive letter Knip misses the cross-workspace `globalSetup` reference and reports `tools/vite/vitest-utc-global-setup.mjs` as unused.

## 4. Close

- [x] 4.1 Run `npm run knip:test`, ESLint and Prettier on `knip.ts`, `npm run validate:docs` (the dependency change affects the host install matrix only if a lib manifest changed, and none does), `npm run validate:specs`, and `openspec validate knip-production-and-root-deps --strict`.
- [x] 4.2 Update `refactoring-backend.md` (local, git-excluded): mark B23 done. Add follow-ups: the generator devDependencies question, and reporting Knip's `build.lib.entry` handling upstream.
