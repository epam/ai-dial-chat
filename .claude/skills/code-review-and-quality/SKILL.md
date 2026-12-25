---
name: code-review-and-quality
description: Five-axis code review before merge, plus responsive-parity, documentation-accuracy and existing-spec conformance gates. Use for quality passes after implementation, before merge, and when asked to review a diff.
context: fork
---

# Code review and quality

## Overview

Review every non-trivial change before it lands on the main line. Use **five axes**: correctness, readability, architecture, security, performance — plus the repo-specific gates: OpenSpec alignment, existing-spec conformance, responsive parity and documentation accuracy.

**Approval bar:** Approve when the change clearly **improves or preserves** overall code health and matches project conventions. Do not block because you would have written it differently. Do block on real defects, security issues, or violations of agreed patterns.

## When to use

- Before merge / when asked to review a change
- After implementation (self-review or cross-review)
- After bugfixes (review fix **and** regression coverage)
- When evaluating code produced by another agent or author

## Review modes

Choose the review mode from the user's request and available context:

| Mode                | Use when                            | Required context                                                                               |
| ------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------- |
| **Local review**    | Reviewing uncommitted local changes | `git status`, `git diff`, full changed files, related OpenSpec artifacts if any                |
| **PR review**       | Reviewing a GitHub PR number or URL | PR metadata, PR diff, full changed files at PR head, related OpenSpec artifacts                |
| **Self-review**     | Finishing an implementation slice   | Touched files, completed task, tests run, remaining task status                                |
| **OpenSpec review** | Reviewing an OpenSpec-backed change | `proposal.md`, `design.md`, `tasks.md`, changed specs, implementation diff                     |
| **Pipeline review** | CI/bot review of a PR diff          | Base/head refs, PR diff, full changed files, related OpenSpec artifacts, relevant check output |

For PR review, read full changed files, not only diff hunks. Diffs show what changed; full files show whether the change fits the surrounding design.

## Pipeline review mode

In CI, a scheduled bot or any other non-interactive run, **read [`references/pipeline.md`](references/pipeline.md) before reviewing**. It limits the scope to the diff, defines the JSON result artifact every finding goes into, lists the fail rules and the comment-publishing rules. Never run Nx `build` targets in this mode.

## OpenSpec review gate

If the change is tied to OpenSpec, review the artifacts before judging the code:

1. Identify the change from the branch, PR description, user request, or `openspec list --json`.
2. Read the relevant artifacts under `openspec/changes/<change>/`:
   - `proposal.md` for problem, scope, non-goals
   - `design.md` for architecture and local patterns
   - `tasks.md` for promised implementation and verification
   - changed specs under `specs/**/spec.md` when present
3. Check the diff against the artifacts:
   - Implementation matches the accepted scope and does not add silent scope creep.
   - Completed task checkboxes correspond to real code and tests.
   - New requirements discovered during implementation are captured in specs/design/tasks, not only in code.
   - Non-goals are still respected.
4. If implementation reveals a design/spec gap, request an artifact update before or alongside code changes.

Block merge for OpenSpec-backed work when code behavior materially diverges from the artifacts, when tasks are marked complete without implementation, or when API/user-facing requirements were implemented without updating the relevant spec/design/task.

## Existing-spec conformance gate

Run this gate on **every** change that touches code, OpenSpec-backed or not. The OpenSpec gate above compares the diff with the change's own artifacts; this gate checks that the diff does not break a requirement of an already accepted capability in `openspec/specs/*/spec.md`.

1. **Pick the candidate specs.**
   - Run `node scripts/spec-impact.mjs --json --base <base>` with the review base (the PR base sha or the start of the diff range in CI, `origin/development` locally). Its `impacts[]` lists, ranked, the specs that cite a changed file while neither the spec nor a delta spec for it changed. It ignores hub files (`app.tsx`, `en.json`, …) and broad directories, so it is a starting set, not the full one.
   - Add specs it cannot see: `Grep` `openspec/specs` for the names of components, hooks, exported functions, endpoints (`/api/v1/...` paths and controller handler names) and i18n namespaces that the diff adds, renames, removes or changes the behavior of.
   - Check at most the **10** highest-ranked candidates in pipeline mode; name the rest in the summary as not checked.
2. **Read the requirements.** For each candidate read the `### Requirement:` blocks and their `#### Scenario:` items that concern the changed code. Skip requirements unrelated to the diff.
3. **Compare.** A requirement is violated when, after the change, a `SHALL`/`MUST` statement or a scenario's `THEN` no longer holds for the code: a removed or renamed prop, endpoint, status code, event or label the spec requires; changed default or ordering; a dropped error, empty or loading state; a weakened a11y, RTL, i18n or security guarantee the spec states.
4. **Classify each violation.**
   - The change intends the new behavior and the PR carries a delta spec (`openspec/changes/<change>/specs/<capability>/spec.md`) whose `MODIFIED` or `REMOVED` section covers that requirement → not a violation; the OpenSpec gate reviews the delta.
   - The change intends the new behavior but has no such delta → **blocking** (`required`, category `openspec`): ask for a delta spec that modifies or removes the requirement, or for the code to keep the specified behavior.
   - The behavior change is unintended → **blocking** (`required`, category `openspec`): the code must keep the specified behavior.
   - The spec already disagreed with the code before this diff → `warning`, not blocking: name the stale requirement so a follow-up updates it.
5. **Write the finding.** Anchor it to the changed line that breaks the requirement. The `message` quotes the requirement name and the spec path (`openspec/specs/<capability>/spec.md` → `Requirement: <name>`), says what no longer holds, and gives both ways out (keep the behavior, or add the delta spec). In the pipeline output also set `requirement_ref` to `<capability>: <requirement name>`.

When no candidate spec is found, or none of their requirements is affected, say so in the summary ("Existing specs: N checked, no violation").

## Five-axis review

### 1. Correctness

- Matches spec, task, or PR description
- Edge cases: null, empty, boundaries, errors — not only happy path
- Tests exist, assert **behavior**, and would catch regressions
- Watch for off-by-one, races, inconsistent state

### 2. Readability and simplicity

- Names are specific; avoid meaningless `data`, `result`, `temp`
- Control flow is easy to follow; avoid unnecessary cleverness
- Abstractions **earn** their complexity; prefer duplication over wrong abstraction until patterns repeat
- Flag simplification opportunities: repeated logic, deeply nested code, broad functions, or verbose conditionals that would become clearer as a focused helper, hook, component, utility, or method.
- Recommend extracting reusable utilities, hooks, components, or methods when the same behavior appears in multiple places, when a local helper would clarify a complex block, or when nearby features are likely to reuse the behavior.
- Do not request extraction just because code could be abstracted; require a concrete readability, testability, reuse, or ownership-boundary benefit.
- Comments only where intent is non-obvious; remove dead code and noise

### 3. Architecture

- Fits existing Nx boundaries (`apps/*`, `libs/*`) and import direction
- Libraries stay host-agnostic and receive host behavior through props, callbacks, resolved values or narrow interfaces — check the change against `AGENTS.md` "Library isolation", including its `chat-api-client` / `chat-hooks` exceptions and the narrow ones in `.claude/rules/libs.md`; block hand-authored behavior in the generated `libs/chat-api-client`
- Every color in `libs/*` comes from a `*Colors` prop through a CSS custom property — `var(--<prefix>-x, var(--theme-token, #hex))` in the component's `.module.scss`, set with `buildCssVars` — never a Tailwind color utility in lib JSX (`text-secondary`, `bg-layer-raised`, `border-tertiary`, `hover:bg-*`), a literal hex in lib CSS, or a bare theme token no prop can override. Typography follows the same rule: every `dial-*-text` class comes from a `*ClassName` prop (or `*Typography` field) default, never written straight into JSX, a module constant, or a hardcoded `*ClassName` passed to a child. `npm run validate:lib-theming` (part of `apps/chat` lint) fails on any hit; run `node scripts/validate-lib-theming.mjs --base <base>` on a diff that touches `libs/*`, and see `.claude/rules/libs.md` for the fix and what is not a finding. An added line is `required`; a `lib-theming-ignore` without a kit bug or a computed-key setter (`computed key set in <file>`) behind it is `required` too.
- Typography stays on the kit `dial-*-text` scale in `apps/*` and `libs/*` alike — no raw Tailwind font utilities, font CSS or unknown scale classes. Lint fails on it (`npm run validate:kit-typography`, rule in `.claude/rules/all-tsx.md`); a hit is `required`, and so is a `kit-typography-ignore` with no real kit gap behind it.
- Every user-visible string is translated: in `libs/*` it comes from a `*Labels` prop with an English default (no `react-i18next` in libs), and `apps/chat` passes every `*Labels` field of a lib component it renders, built with `t()` and a `translation-keys.ts` enum member. `npm run validate:i18n` gates this (it runs before `nx lint` of `@epam/chat`, so CI lint fails on it); run it, and `node scripts/validate-i18n.mjs --base <base>` to list the branch's candidates. A literal string or an untranslated label on an added line is `required`, and so is a new `scripts/i18n.allow.json` entry whose `reason` does not hold (`.claude/rules/all-tsx.md` lists the valid ones).
- UI that renders server-loaded data ships its loading skeleton in the same change (`AGENTS.md` "Cross-cutting UI rules", `.claude/rules/loading-skeleton.md`): a new panel, page, list, card grid, popup or dropdown that fetches data without one is `required`. The `ui-kit-review` scanner (`node .claude/skills/ui-kit-review/scan-diff.mjs --base <base>`) reports the loading signals on added lines — `spinner-for-loading`, `nothing-while-loading`, `null-fallback-in-overlay`, `non-compliant-skeleton`, `missing-loading-gate`; verify each per its table in `.claude/skills/ui-kit-review/SKILL.md`. A confirmed hit is `required`. The scanner sees only added lines, so also read the loading branches of every touched surface: a diff that removes or changes a gate (deleting `!isLoading &&`) makes an unchanged empty state show before the data — `required` too. Compare with the file at the base (`git show <base>:<file>`) when unsure.
- No unjustified new patterns; justified new ones are called out
- No sneaky circular deps or leaky module APIs
- Reusable helpers live at the right ownership level: app-specific helpers stay in `apps/*`, host-agnostic helpers/components may move to `libs/*`, and shared types stay in `libs/chat-shared`
- Relative `.ts`/`.tsx` imports and re-exports omit `.js`, `.jsx`, `.ts`, and `.tsx`; Vite projects use bundler resolution rather than Node ESM source specifiers
- Named finite sets of statuses, modes, variants, or lifecycle states use string enums instead of string-literal unions when exported, reused, or compared
- Duplication: only consolidate when the rule of three (or team norm) says so

### 4. Security

- User and external input validated at boundaries; treat external data as untrusted
- No secrets in code, logs, or repo; authz where required
- Injection-safe queries and APIs; XSS-aware rendering in UI code
- New dependencies: necessity, maintenance, size, license, `npm audit` awareness

### 5. Performance

- N+1, unbounded loops/fetches, missing pagination on lists
- UI: avoidable re-renders, huge props, sync work on hot paths
- Only flag with **measurable or clear scaling** reasoning when possible

### 6. Responsive parity

Apply the `responsive-design` skill's mobile-first checklist and anti-patterns: named `mobile:` / `desktop:` prefixes only (scoped `phone:` / `tablet:` / `tablet-up:` for menus and right overlays), `useIsMobile` instead of `window.innerWidth`, 44×44 touch targets, no hover-only affordances, no horizontal scroll at 360px. A user-facing change whose verification names no breakpoints ("desktop verified only") is a request-changes signal.

### 7. Documentation accuracy

Docs drift silently — no build breaks when a README documents a component that
was renamed two releases ago. Nothing in `lint`/`test`/`build` covers it, so the
review is the only gate.

- `npm run validate:docs` is green (what it checks is listed in `.claude/rules/docs.md`). Treat a failure as `required`.
- A change to a lib's `src/index.ts` — added, renamed, or removed export — carries a matching README change in the same diff.
- A renamed prop, a changed prop type, or a newly required prop is reflected in every README example that passes it.
- README code fences name only symbols that exist, with the required props present, the right value types, and imports from the package that actually exports the name (`CatalogEntityType` is `@epam/ai-dial-chat-shared`, not `@epam/ai-dial-catalog`).
- Prose describes what the code does today, not an intended capability. A claimed feature the component lacks is `required`, not a nit — readers act on it.
- Structural additions (lib, app, backend domain, context, route, `ApiEndpoints` entry) update `docs/architecture.md`; new or removed environment variables update `apps/chat-api/README.md` **and** `.env.template`.
- Deleting a doc means fixing every link to it, including its row in the `docs/README.md` index (`npm run validate:docs` checks the index).
- See `.claude/rules/docs.md` for the same-change update matrix and the drift classes already found here.

## Repo-specific routing

Use the repository skills and rules as the source of truth before applying generic advice:

| Change area                                                                           | Read / apply                                                                                                                                                                |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace structure, project ownership                                                | `openspec/config.yaml`, `AGENTS.md`, `.agents/skills/nx-workspace/SKILL.md`                                                                                                 |
| Multi-file implementation or refactor                                                 | thin vertical slices + per-slice verify (`openspec/config.yaml` task rules)                                                                                                 |
| HTTP API contract or generated client                                                 | `.claude/skills/api-design/SKILL.md`                                                                                                                                        |
| `apps/chat-api/**`                                                                    | `apps/chat-api/AGENTS.md`                                                                                                                                                   |
| `libs/*` React components                                                             | `openspec/config.yaml`, library isolation rules from `AGENTS.md`, `openspec/lib-styling-guide.md` plus exported-symbol JSDoc rules                                          |
| User-visible text, i18n                                                               | `.claude/rules/all-tsx.md` "User-visible strings go through i18n"; `npm run validate:i18n`                                                                                  |
| Server-loaded data, loading states                                                    | `.claude/rules/loading-skeleton.md`; `.claude/skills/ui-kit-review/SKILL.md` — its loading signals                                                                          |
| Colors and typography props in `libs/*`                                               | `.claude/rules/libs.md` — `node scripts/validate-lib-theming.mjs --base <base>`                                                                                             |
| Typography on the kit scale (`apps/*` and `libs/*`)                                   | `.claude/rules/all-tsx.md` — `npm run validate:kit-typography`                                                                                                              |
| UI kit components                                                                     | `.claude/skills/ui-kit-review/SKILL.md`; use the `@epam/ai-dial-ui-kit` MCP tools before recommending raw HTML primitives                                                   |
| Responsive / mobile parity                                                            | `.claude/skills/responsive-design/SKILL.md`                                                                                                                                 |
| MCP App adapters (`libs/mcp-apps/src/adapters/**`, `libs/chat-hooks/src/mcp-apps/**`) | `.claude/rules/mcp-apps-adapters.md` — kind-specific code stays in its adapter, no adapter imports another, the conformance suite has a sample and `docs/mcp-apps.md` a row |
| READMEs, `docs/**`, lib public API                                                    | `.claude/rules/docs.md` plus `npm run validate:docs`; `docs/README.md` indexes the authoritative docs                                                                       |
| CI status                                                                             | the PR's GitHub Actions checks (`gh pr checks <n>`); cite the run for the current head SHA, not an older one                                                                |

Do not import generic standards that conflict with these repo rules. For example, do not require a new REST response envelope, direct frontend REST helpers, raw HTML controls, or a generic project structure when local conventions say otherwise.

## Code quality standards

Use these as cross-cutting checks after applying repo-specific rules and the readability axis above:

- Avoid functions that mix validation, IO, transformation, and presentation unless the surrounding pattern already does so.
- Avoid magic numbers; name domain thresholds, debounce delays, limits, and TTLs.
- Avoid mutation of shared state. Local mutation is acceptable only when contained, intentional, and clearer or measurably faster.
- Comments should explain why a choice exists, not restate what the code does.
- The path-scoped `.claude/rules/*.md` for the changed files hold (TypeScript, TSX, event-handler naming, tests, a11y, RTL).
- No `console.log` in application code; use the app's logging pattern.
- No TODO/FIXME in merge-ready code unless linked to an accepted follow-up and non-blocking by design.

## Change sizing

| Size (approx.) | Expectation                                                               |
| -------------- | ------------------------------------------------------------------------- |
| ~100 lines     | Good — one focused review                                                 |
| ~300 lines     | OK if **one** logical change + tests                                      |
| ~1000+ lines   | Too large — ask to split (stack, vertical slices, or refactor vs feature) |

**Never mix** large refactor with new behavior in one changeset unless team explicitly allows.

## Comment severity

Use a prefix so authors know what is mandatory:

| Label                         | Meaning                                             |
| ----------------------------- | --------------------------------------------------- |
| _(none)_ or **Required:**     | Must fix before merge                               |
| **Critical:**                 | Blocks merge — security, data loss, broken contract |
| **Warning:**                  | Non-blocking risk or missing non-critical evidence  |
| **Nit:**                      | Optional — style, minor preference                  |
| **Optional:** / **Consider:** | Worth discussing, not blocking                      |
| **FYI:**                      | Context only                                        |

In pipeline JSON, use lowercase severity values: `critical`, `required`, `warning`, `nit`, `optional`, `fyi`.

## Review process

1. **Context** — What does this change do? Which spec/task? Expected behavior?
2. **OpenSpec gate** — If applicable, read artifacts and compare implementation to proposal/design/tasks/specs
3. **Existing-spec conformance** — Always: check the diff against the requirements of the existing specs it touches
4. **Tests first** — Coverage, names, edge cases, behavioral (not brittle implementation) assertions
5. **Implementation** — Walk files with the five axes
6. **Findings** — Every item labeled with severity above
7. **Verification story** — What was run, what still needs a human check (UI screenshots if relevant)
8. **Verdict** — Approve, comment, request changes, or block

## This workspace (Nx)

When checking "tests / build / lint":

- Prefer `npm exec nx test <project>`, `npm exec nx lint <project>`, `npm exec nx build <project>` for touched projects (see `openspec/config.yaml` and `AGENTS.md`).
- For broad checks, use affected targets with the repository base branch: `npm exec nx affected --target=<target> --base=origin/development`.
- In CI pipeline review mode, do not run `npm exec nx build ...` or `npm exec nx affected --target=build ...`; rely on dedicated CI build jobs if build evidence is needed.
- Do not use `origin/main` as the affected base in this workspace.
- When unsure which project owns a path, use `npm exec nx show projects` or `npm exec nx show project <name> --json`.

## Validation matrix

**CI / pipeline review mode: never run `build` targets.** In CI, skip every `build` command in the table below regardless of change type. Rely on dedicated CI build jobs; record their status from existing CI check output instead.

Select the smallest validation set that proves the change:

| Change type                | Expected validation (interactive/local only — skip build rows in CI)                                                                                            |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend component / hook  | `npm exec nx test chat`, `npm exec nx lint chat`; build if route/bundling/shared imports changed                                                                |
| Backend `apps/chat-api/**` | `npm exec nx test chat-api`, `npm exec nx lint chat-api`, `npm exec nx build chat-api` when startup/module/config wiring changed                                |
| HTTP API contract          | Backend checks plus `npm run openapi`, `npm run openapi:check`, `npm exec nx build chat-api-client`, `npm exec nx lint chat-api-client`                         |
| Shared lib                 | Test/lint/build for the touched lib and any directly affected app when behavior is consumed, plus `npm run validate:docs` when its public API or README changed |
| README / `docs/**`         | `npm run validate:docs`; `npm run validate:agent-docs` as well when `.claude/**`, `.agents/**`, `AGENTS.md`, or `CLAUDE.md` changed                             |
| Broad cross-project change | `npm exec nx affected --target=lint --base=origin/development` and affected test/build targets as appropriate                                                   |
| CI-only review             | Read the PR's GitHub Actions checks for the current head; do not start build targets from the review job                                                        |

Record skipped checks with a reason. A review without a verification story is incomplete.

## Decision policy

Use a clear verdict:

| Verdict             | Use when                                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **Approve**         | No blocking issues; relevant verification is green or CI covers it                                                             |
| **Approve/comment** | Only optional or low-risk improvements remain                                                                                  |
| **Request changes** | Required issues, failing relevant checks, missing tests for risky behavior, OpenSpec drift, a broken existing-spec requirement |
| **Block**           | Security issue, data loss risk, broken public contract, secrets exposure, invalid auth flow                                    |
| **Comment only**    | Draft PR, exploratory review, or user explicitly asked for non-blocking feedback                                               |

For pipeline JSON, map these to `pass`, `warn`, or `fail`:

- `pass`: equivalent to Approve.
- `warn`: equivalent to Approve/comment or Comment only with non-blocking findings.
- `fail`: equivalent to Request changes or Block.

## Commit / PR description

Judge the commit subject and PR body against the `git-ship` skill's format (`examples/commit-messages.md`, `examples/pr-body.md`). Weak subjects ("Fix bug", "WIP", "Phase 1", "Small changes") are a finding.

## Review checklist

Write the review with [`references/review-template.md`](references/review-template.md) as a literal template.

## Rationalizations to reject

| Excuse                       | Response                                                                                                                  |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| "It works, ship it"          | Readability, security, and architecture debt still compound.                                                              |
| "I wrote it, it's fine"      | Second pass catches blind spots.                                                                                          |
| "We'll clean up later"       | Cleanup before merge unless true emergency + tracked follow-up.                                                           |
| "Tests pass, so it's good"   | Tests don't replace architecture or security review.                                                                      |
| "It's only a README"         | READMEs are the public contract; callers copy the examples. Nothing type-checks a code fence, so review is the only gate. |
| "I'll update the docs after" | Docs updated later are docs not updated. Same change or it drifts.                                                        |

## Red flags

- Merge with no real review or evidence
- Only glancing at tests, ignoring other axes
- Huge PR with "no time to split"
- Bugfix without regression test
- Comments without severity — author cannot prioritize
- Rubber-stamp "LGTM"

## After review

- [ ] All **Critical** / **Required** items closed or explicitly deferred with reason
- [ ] Tests and build (for touched scope) are green
- [ ] OpenSpec tasks/specs/design reflect the implementation state
- [ ] Verdict and severity-labeled notes are clear for the author
