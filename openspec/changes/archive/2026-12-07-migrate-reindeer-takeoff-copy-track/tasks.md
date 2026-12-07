# Tasks

Slicing: **risk-first**. The gate proved the riskiest part first, start-page reachability. It failed, and the user chose no-go on 2026-12-07 (`design.md` "Gate result"). The tasks that only apply on go are listed at the end, untracked, as not run.

## 1. Baseline

- [x] 1.1 On the base revision `ab9290279`, run `npm run verify:full` and record the failing suites in `evidence/baseline.md`. Compare them with the known failures, re-measuring after #10062/#10069. Report `format:check` failures in untracked local files without reformatting them. Verify: the file names the revision and lists every failing target.
- [x] 1.2 Confirm in `evidence/baseline.md` that `git diff origin/release-1.4 origin/development` over the celebrations library, the BFF celebrations module and the host adapters is empty. Verify: the command and its empty output are recorded with both revisions.

## 2. Spike and go/no-go gate (design D4)

- [x] 2.1 Measure the real `ConversationInput` start page at 1024/1280/1440/1920 desktop and 360/390 mobile, LTR and RTL, with the placeholder and a draft:
  - the greeting, the composer and the starter rects;
  - the word rects from `findTextRun`;
  - the sections `chooseCopyTrackSection` picks at scales 0.40–1.05.

  Verify: the values are in `evidence/spike.md`, with the result for D4 row 2. Row 2 failed, so the per-variant scale and the word-width band were not chosen.
- [x] 2.5 Record the gate result under "Gate result" in `design.md`: no-go, the measured row, the rows not run, and the revisions. Verify: the section is present.
- [x] 2.6 No-go clean-up:
  - no spike fixture or gate spec was committed;
  - `specs/celebration-migration-portfolio/spec.md` keeps the row `retain`, `adapter-pending`, with the measured reason and the new reopen condition;
  - `specs/new-year-reindeer-takeoff/spec.md` is deleted;
  - the #9226 comment is drafted in `evidence/issue-comment.md`.

  Verify: `git status` shows no change under `libs/`, and `openspec validate migrate-reindeer-takeoff-copy-track --strict` passes.

## 3. Closing checks

- [x] 3.1 Run `openspec validate migrate-reindeer-takeoff-copy-track --strict`, `npm run validate:specs` and `npm run validate:docs`. Verify: all pass.
- [x] 3.2 Show the draft in `evidence/issue-comment.md` to the user. After explicit approval, post it on #9226 with no Claude attribution, hostnames or emails, and record the comment link in the file. Verify: the link is recorded.

## Not run after the no-go

These were the go-path tasks of the proposed plan. They are kept here for the batch that reopens the row:

- 2.2–2.4: the spike fixture, the data-level gate spec, and the "no Chat change needed" evaluation.
- 3.x: the full asset, the fixtures with sha256 tests, the asset budgets, the secret-pool tests, the stories.
- 4.x: moving `reindeer-takeoff.browser.spec.mjs` onto `storybook-harness.mjs` with a `test-reindeer-takeoff-browser` target, the README update, the browser evidence.
- 5.x: the Themes publication diff. The retirement of `new-year-default` 1.2.0/1.3.0 and the removal of the four-version exception (owner decision of 2026-12-07) go ahead as a separate Themes pull request, outside this change.
- 6.x: the local stand and rollback.
- 7.x: accounting with the merged counting map. No code changed, so there is nothing to count.
- 8.x: the `new-year-reindeer-takeoff` delta and the `docs/architecture.md` update. Delivered behaviour does not change.
- 9.x: the final `verify:full`. No source changed; the baseline in `evidence/baseline.md` stands.

## Workflow follow-up

- Do not link or name the local plan folder in tracked files, commits, PRs or issues.
- Commits and PRs carry no Claude attribution. No push, PR or GitHub comment without an explicit go-ahead and an approved draft.
- Archive the change after review. The archive syncs the portfolio delta into `openspec/specs/celebration-migration-portfolio/spec.md`.
