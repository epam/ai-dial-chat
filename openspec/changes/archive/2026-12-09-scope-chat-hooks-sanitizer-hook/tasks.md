## Slicing strategy

Risk-first. The tests that pin current sanitizer output come first, then the fix, then the alias and README work. Each slice is one commit and green on its own.

## Standard checks

The worktree is junctioned.

- **Off-limits.**
  - Never run `nx`, `npm install` or `npm run openapi` here.
  - Never touch `c:\projects\ai-dial-chat`.
  - CI runs the full `nx` suite, including `test-packed-smoke` and the cold-load probes.
- **`<scratch>`** is `C:/Users/PalinaKryvasheyeva/AppData/Local/Temp/claude/3435ff383a8556b9/a288437a-62a5-487b-b273-e64431bdd926/scratchpad`.
- **Tests.**
  - chat-hooks: from `C:\tmp\f16a\libs\chat-hooks`, run `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run --config vitest.config.mts <files> --reporter=json --outputFile=<scratch>/f16a-<name>.json`.
  - apps/chat: from `C:\tmp\f16a\apps\chat`, run the same command with `--config vite.config.mts`.
- **Typecheck.**
  - Use git-ignored configs: `libs/chat-hooks/out-tsc/tsconfig.{typecheck,lib-typecheck}.json`. Copy them from `C:\tmp\b17\libs\chat-shared\out-tsc\`, then switch `extends` to this lib and set `outDir` to `<scratch>/dts-f16a-*`.
  - Run `node C:/projects/ai-dial-chat/node_modules/typescript/bin/tsc -p <config>` from `C:\tmp\f16a`.
  - Record the baseline and prove each new file once with a TS4094 probe.
- **Lint.** Run `node C:/projects/ai-dial-chat/node_modules/eslint/bin/eslint.js <files>` from the project folder.
- **Commits.**
  - `git add <new files>`, then `git commit -m "…" -- <paths>`.
  - The body ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - Never push without the user's request.

## 1. Slice 1 — baseline and characterization

- [x] 1.1 (done: 45 errors in each program, all in chat-api-client sources resolved from the main checkout) Record the typecheck baselines for the chat-hooks spec and lib programs.
- [x] 1.2 (done: chat-hooks 4 specs 31/31; apps/chat 12 specs 202/202) Build the guard list and record its baseline. It is:
  - every chat-hooks spec that imports `announcement-message`, `footer-message` or `entry-points`;
  - every apps/chat spec that imports `sanitizeAnnouncement*` or `sanitizeFooterHtml`, or renders `AnnouncementBanner`, `AnnouncementsPopover` or `FooterMessage`;
  - `apps/chat/tests/csp-build.spec.mjs`.
- [x] 1.3 (done: 11 pass on base; the isolation case received rel="noopener noreferrer" from the shared instance) Add `libs/chat-hooks/src/conversation/tests/announcement-sanitizers.spec.ts` with the cases of design D3.
  - Run it on the base. Every case except the isolation case must pass.
  - The isolation case must fail with a `rel` in the shared instance's output, which proves the leak. Record that failure here.
  - Mark the isolation case `it.fails` only for this commit, with a comment pointing at slice 2.
- [x] 1.4 Verification: the new spec runs; the guard list is `SAME` as baseline; lint is clean.
- [x] 1.5 Commit: `test(chat-hooks): characterize the announcement and footer sanitizers`.

## 2. Slice 2 — private DOMPurify instance and the source guard

- [x] 2.1 In `libs/chat-hooks/src/conversation/announcement-message.ts`:
  - replace the module-scope `DOMPurify.addHook(…)` with a module-local `getAnnouncementPurifier()` that creates `DOMPurify()` once, adds the same hook and caches the instance (design D1);
  - make both announcement sanitizers call it with their existing configs.
- [x] 2.2 Turn the isolation case from `it.fails` into `it`.
- [x] 2.3 (done: a temporary top-level hook in footer-message.ts failed it with conversation/footer-message.ts:22) Add `libs/chat-hooks/src/tests/no-import-time-effects.spec.ts` (design D2). Confirm once that a temporary top-level `DOMPurify.addHook(() => undefined);` line makes it fail with the file and line, then remove that line.
- [x] 2.4 (done: sanitizer spec 12/12 plus the guard 1/1; chat-hooks guard 31/31 SAME; no module-scope addHook; typecheck identical to baseline, TS4094 and TS2322 probes reported on announcement-message.ts; lint clean) Verification:
  - the sanitizer spec passes in full;
  - the guard list is `SAME`;
  - `rg "^[A-Za-z_.]+\.addHook\(" libs/chat-hooks/src` finds nothing;
  - typecheck for both chat-hooks programs, with probes;
  - lint.
- [x] 2.5 Commit: `fix(chat-hooks): keep the announcement link hook off the shared DOMPurify instance`.

## 3. Slice 3 — apps/chat subpath aliases and the README

- [x] 3.1 Add the five missing `@epam/ai-dial-chat-hooks/<subpath>` aliases to `apps/chat/vite.config.mts`, before the root alias, and change the comment's "18" to "24" (design D4).
- [x] 3.2 (done: dropping the usage-limits alias and moving it after the root alias each failed one case; config restored) Add `apps/chat/tests/chat-hooks-subpath-aliases.spec.mjs` (design D4).
  - Confirm once that it fails, naming the subpath, when one alias is removed.
  - Confirm once that it fails when an alias is moved after the root alias.
  - Restore the config after each check.
- [x] 3.3 Reword the `sideEffects` paragraph of `libs/chat-hooks/README.md` (design D5).
- [x] 3.4 (done: alias spec 25/25; apps/chat guard 202 unchanged, 227 with the new spec; lint clean; validate:docs passes) Verification:
  - the alias spec passes;
  - the apps/chat part of the guard list is `SAME`;
  - lint the config and the spec;
  - `npm run validate:docs`.
- [x] 3.5 Commit: `chore(chat): alias every chat-hooks subpath and state the real sideEffects criterion`.

## 4. Slice 4 — close-out

- [x] 4.1 (done: both pass) Run `npm run validate:specs` and `openspec validate scope-chat-hooks-sanitizer-hook --strict`.
- [x] 4.2 (done: chat-hooks 44/44 = 31 guard + 13 new; apps/chat 227/227 = 202 guard + 25 new; typecheck identical to baseline; lint clean on every changed file) Final run:
  - the whole guard list plus the three new specs;
  - typecheck for chat-hooks;
  - lint every changed file.

  Record the counts here.
- [x] 4.3 Update the local `refactoring-frontend.md` F16 entry: F16a done, and the correction to the audit's `.addHook(` marker idea (design D2).
- [x] 4.4 Commit the close-out.
