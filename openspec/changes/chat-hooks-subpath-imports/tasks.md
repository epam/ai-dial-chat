## Slicing strategy

Risk-first (design D3, with the deviation recorded there):

1. `apps/chat`: import rewrite and mock split in one commit;
2. `toolset-editor`;
3. lint rule;
4. docs and close-out.

Each step is one commit, compared against the baseline by full test names.

## Standard checks

**Worktree.** The worktree is junctioned, so never run `nx` or `npm install` here, and never touch `c:\projects\ai-dial-chat`.

**`<scratch>`** is `C:/Users/PalinaKryvasheyeva/AppData/Local/Temp/claude/3435ff383a8556b9/a288437a-62a5-487b-b273-e64431bdd926/scratchpad`.

**Tests:**

- `apps/chat` runs from `C:\tmp\f16b\apps\chat` with `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run --config vite.config.mts --reporter=json --outputFile=<scratch>/f16b-<step>.json`. Shard into 3 if the process crashes.
- `toolset-editor` runs from its folder in the same way.
- Compare runs with `compare-names.cjs`.

**Typecheck:**

- `apps/chat` uses a git-ignored config with `noEmitOnError: false`, `declaration: true` and `outDir` in the scratchpad.
- `toolset-editor` uses a git-ignored config of the same shape.
- After each typecheck, delete any stray `*.d.ts` that tsc writes next to the sources.

**Lint** runs on every touched file with `eslint --fix` for `import/order`, then a clean run.

**Commits** use explicit pathspecs. Each body ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## 1. Baseline

- [x] 1.1 Record the full `apps/chat` and `toolset-editor` test runs, both typecheck baselines, and an `apps/chat` `vite build` (chunk count and first-load JS). Record the numbers here.
  - `apps/chat`: 5273 tests; one random failure (`CelebrationHost`, New Year decor slot). Typecheck: 12 errors other than TS6059, all TS6196 in the generated client.
  - `toolset-editor`: 7 files, 203/203.
  - `vite build` of `apps/chat` at `a52e646d1`: 212 JS chunks, 17 164 131 B; first load is 4 scripts, 2 980 253 B.
- [x] 1.2 Write the codemod (design D1) and dry-run it. It must leave no root named import behind and change nothing but import lines.

## 2. Dual mocks (design D2, D3 step 1) — replaced

- [x] 2.1 Replaced by section 4: dual mocks would need one mock instance shared by the root factory and every entry factory, so the split lands with the import rewrite (design D3 deviation).

## 3. Import rewrites (design D1)

- [x] 3.1 Apply the codemod to all of `apps/chat/src`: 0 root named imports left.

## 4. Mocks follow the entries (design D2)

- [x] 4.1 Split every root `vi.mock`, namespace spy and root `typeof import` per entry (38 specs). Merge the converted `./utils` factory of `ScheduledTaskCreatePage.spec.tsx` into its existing one. `rg "'@epam/ai-dial-chat-hooks'" apps/chat/src` finds nothing.
- [x] 4.2 Verify: the full `apps/chat` run is `SAME` as the baseline (5273 names); the only failure is the baseline's random `CelebrationHost` case. Typecheck has only the baseline's 12 non-TS6059 errors. Lint is clean.
- [x] 4.3 Commit: `chore(chat): import chat-hooks through its scoped entries`.

## 5. toolset-editor (design D5)

- [x] 5.1 Rewrite its 12 files to `./oauth` and `./utils`. Update `vite.config.mts` (aliases, trimmed root-closure aliases, `external`).
- [x] 5.2 Verify: its full test run is `SAME` as the baseline (203/203 with 6 of the former 25 aliases), typecheck, lint, and `vite build` of the lib succeeds. Commit: `chore(toolset-editor): import chat-hooks through its oauth and utils entries`.

## 6. Lint rule (design D4)

- [x] 6.1 Add the `no-restricted-imports` block, and add cases to `tools/module-boundaries.spec.mjs`. Confirm once that a temporary root import is reported.
- [x] 6.2 Verify: ESLint over `apps/chat/src` and `libs/toolset-editor/src` is clean, and the module-boundaries spec passes. In this junctioned worktree the five `@nx/enforce-module-boundaries` cases fail at `HEAD` as well, for want of a project graph; every `no-restricted-imports` case passes. Commit: `chore: ban the chat-hooks root import in apps/chat and toolset-editor`.

## 7. Docs and close-out

- [x] 7.1 Update `libs/toolset-editor/README.md` and `docs/architecture.md`. Run `npm run validate:docs`, `npm run validate:specs` and `openspec validate chat-hooks-subpath-imports --strict`.
- [x] 7.2 Run a final `apps/chat` `vite build` and compare chunk count and first-load JS with the baseline. Record the result.
  - 212 JS chunks with the same names, 17 164 114 B (−17 B); first load is 4 scripts, 2 980 248 B (−5 B). The partition is unchanged.
- [ ] 7.3 Update the local `refactoring-frontend.md` F16 entry. Commit the close-out.
