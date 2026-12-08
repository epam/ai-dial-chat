# Tasks

Slicing strategy: risk-first, then one vertical slice. The risky claim is that the reproduced false cancel comes only from the borrowed control's transformed rect. Group 1 pins it with a failing test before any code changes. Group 2 fixes it and lands its tests and README sentence together. Group 3 only checks integration and the release pick. The whole change touches `libs/celebrations` and its own OpenSpec folder, nothing else.

## 1. Pin the reproduction

- [x] 1.1 In `libs/celebrations/src/new-year/components/NewYearPenguinStar/tests/NewYearPenguinStar.spec.tsx`, add a case built on the `withModelSelector` fixture:
  - stub the selector's `getBoundingClientRect` to return a translated rect once its `animate` has been called (design D4);
  - drive `enterFrame` past 5.1 × 60;
  - append an unrelated node to `document.body`;
  - assert that the player is not destroyed and the borrow's `cancel` is not called.

  Verification: `npm run test:file -- libs/celebrations/src/new-year/components/NewYearPenguinStar/tests/NewYearPenguinStar.spec.tsx` fails on that case only, with the scene stopped. That reproduces #9960 item 11 at the component level. Every existing case still passes.

## 2. Judge the borrowed control by its layout box

- [x] 2.1 In `libs/celebrations/src/new-year/utils/penguin-star-animation.ts`:
  - capture a layout baseline for `plan.targets.borrowed.element` in `onFrame`, immediately before `borrowPenguinStarElement` (design D1): `offsetParent`, that parent's client-rect origin or `(0, 0)` when there is none, and `offsetLeft`, `offsetTop`, `offsetWidth`, `offsetHeight`;
  - once that baseline exists, have `moved()` compare the borrowed element by the same formula: `offsetParent` identity, then the four values at the existing 0.5 px tolerance;
  - leave every other source, the pre-borrow path, the `MutationObserver` routing, the attribute filter and the `ResizeObserver` set unchanged (design D2, D3);
  - keep the interface module-local, with no new export.

  Verification: the case from 1.1 passes, and so do all existing cases in `NewYearPenguinStar.spec.tsx` and `libs/celebrations/src/new-year/utils/tests/penguin-star.spec.ts` (run both with `npm run test:file -- <path>`).
- [x] 2.2 Add the remaining cases from design D4 to `NewYearPenguinStar.spec.tsx`. Stub `offsetLeft`, `offsetTop`, `offsetWidth`, `offsetHeight` and `offsetParent` with `Object.defineProperty`, and stub the offset parent's `getBoundingClientRect`. The cases:
  - an ancestor `ResizeObserver` callback after the borrow does not cancel, and completion then restores the control once;
  - a 2 px `offsetTop` change plus an unrelated mutation stops the scene and cancels the borrow once;
  - a 2 px move of the offset parent's rect plus a `ResizeObserver` callback stops the scene;
  - a different `offsetParent` plus an unrelated mutation stops the scene;
  - removing the borrowed control after the borrow stops the scene and releases the player, observers and timers (`expectReleased`);
  - repeated `enterFrame` calls after the borrow do not grow the `getBoundingClientRect` or offset-getter call counts.

  Name each case after its observable outcome. Verification: `npm run test:file -- libs/celebrations/src/new-year/components/NewYearPenguinStar/tests/NewYearPenguinStar.spec.tsx` passes. Temporarily reverting 2.1 makes the unrelated-mutation and resize cases fail; restore it afterwards.
- [x] 2.3 Update the PenguinStar paragraph in `libs/celebrations/README.md` (the one starting "Typing, pointer/focus interaction…"). Add one sentence: a change elsewhere on the page that does not remove, change or move the composer, greeting, starter prompts or borrowed control leaves the scene playing, and the borrowed control is judged by its layout position, not by its own animation. Keep the rest of the paragraph as it is. Verification: `npm run validate:docs` passes.
- [x] 2.4 Architecture guard for `libs/celebrations`. The diff adds no host-owned knowledge: no `/api` path, generated client or `server-api` import, app context, auth, session or env access, feature flag, routing, telemetry or storage key, and no new export, prop, label, manifest or i18n string. Verification: the `git diff` touches only `penguin-star-animation.ts`, `NewYearPenguinStar.spec.tsx`, `README.md` and this change folder. `npm exec nx lint @epam/ai-dial-celebrations` and `npm exec nx typecheck @epam/ai-dial-celebrations` pass.

## 3. Integration and release check

- [x] 3.1 Run `npm exec nx test @epam/ai-dial-celebrations` once for the whole lib, then `npm run verify:changed`, then `npm run validate:specs` and `openspec validate fix-penguin-star-unrelated-mutations --strict`. All pass. Run `npm run format:check`, and report any failures in untracked local files outside this change without reformatting them.
- [ ] 3.2 Close with exactly one `npm run verify:full`, which passes.
  - Open: on 2026-12-07 this did not pass, for reasons outside this change.
  - First run: the consumer fixtures' git-ignored `.npm-cache` lacked `dompurify@3.5.0` after #10197 (`ETARGET` under `--prefer-offline`). The cache was cleared with the user's approval.
  - Second run: a transient Nx daemon project-graph error.
  - Third run: `typecheck:full` and lint pass. `format:check` fails only on 21 untracked local files outside this change, which were not reformatted.
  - `test:full:quiet` with `NX_DAEMON=false`: 89/90 Nx tasks pass. `@epam/chat-api:test` fails 214 of 10715 tests with `TypeError: fetch failed`. It fails the same way with this change stashed (14 files, 214 tests), and `app-config.controller.spec.ts` passes on its own (47/47).
  - Every `@epam/ai-dial-celebrations` target passes. Re-run once the `chat-api` failures and the untracked files are dealt with.
- [x] 3.3 Confirm the implementation commit still cherry-picks cleanly. `git diff origin/release-1.4 origin/development -- libs/celebrations/src/new-year/ openspec/specs/new-year-penguin-star/` is empty apart from this change's own edits, and `git cherry-pick --no-commit <commit>` onto a scratch branch from `origin/release-1.4` applies without conflicts; abort it afterwards. Record the release-line revision checked. Nothing is pushed.
  - Checked on 2026-12-07 against `origin/release-1.4` `1fc3e717e` and `origin/development` `105cbc315`. The diff under `libs/celebrations/src/new-year/`, `libs/celebrations/README.md` and `openspec/specs/new-year-penguin-star/` is empty.
  - No commit was authorized yet, so the uncommitted `libs/` diff was checked with `git apply --check` in a temporary detached worktree of `origin/release-1.4` instead of `cherry-pick --no-commit`. All three files apply cleanly, and the worktree was removed. Repeat the `cherry-pick --no-commit` check once the commit exists.

## Workflow follow-up

- Report what was not run: no browser reproduction of item 11 and no browser check of the fix. The Mummy drift (item 4, dropped) was measured in headless Chromium with mobile emulation, not on a real mobile device.
- Before any push, PR, issue comment or cherry-pick to `release-1.4`, show a draft and get an explicit go-ahead. Commits and PRs carry no Claude attribution.
- If decision D6 is answered "copy", stop before apply, or revert. A copied control supersedes this fix.
- Archive the change on `development` after review. That syncs the `new-year-penguin-star` delta into the main spec.
