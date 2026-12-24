# Pipeline review mode

Part of the `code-review-and-quality` skill: read it whenever the review runs in CI, a scheduled bot or any other non-interactive automation. Everything in `SKILL.md` still applies; this file adds the scope limits, the output artifact, the fail rules and the publishing rules.

Use this mode when the review is executed by CI, a scheduled bot, or any non-interactive automation. Keep the normal five-axis review, but make the result deterministic and machine-readable.

## Scope

- Review only the PR/diff scope. Do not fail the pipeline for pre-existing issues unless the PR worsens them or makes them newly reachable.
- Read full changed files and related artifacts for context, but comments/findings must point to changed lines or changed artifacts whenever possible.
- Do not run Nx `build` targets from this review pipeline. Treat build as a separate CI concern and only record its status when an existing CI check already provides it.
- Separate review from publishing:
  - Review step produces a structured result artifact.
  - Comment-publishing step may post inline comments and one top-level summary, but only from the structured result.

## Output artifact

Emit a JSON object with this shape:

```json
{
  "verdict": "pass | warn | fail",
  "summary": "Short human-readable summary.",
  "findings": [
    {
      "severity": "critical | required | warning | nit | optional | fyi",
      "category": "correctness | readability | architecture | security | performance | responsive | documentation | openspec | verification",
      "file": "path/from/repo/root",
      "line": 123,
      "side": "RIGHT | LEFT",
      "startLine": null,
      "startSide": null,
      "anchorable": true,
      "message": "Review comment body.",
      "blocking": true
    }
  ],
  "verification": [
    {
      "command": "npm exec nx test @epam/chat",
      "status": "passed | failed | skipped",
      "reason": "Only for failed/skipped or notable context."
    }
  ],
  "topLevelComment": "Markdown summary suitable for a PR conversation comment."
}
```

Use `verdict: "fail"` when any finding is blocking or a required verification command failed. Use `verdict: "warn"` only for non-blocking risks or skipped verification. Use `verdict: "pass"` when there are no blocking findings and required verification is green or explicitly covered by trusted CI.

`file`, `line`, `side`, `startLine`, and `startSide` are intended to be compatible with GitHub pull request review comments. Use `side: "RIGHT"` for new/head lines and `side: "LEFT"` only when the finding must anchor to a removed/base line. Use `startLine`/`startSide` only for multi-line comments; otherwise set them to `null`.

Set `anchorable: true` only when the finding points to a line present in the PR diff. If the issue is real but cannot be anchored to a changed line, set `anchorable: false`, keep `file`/`line` as best-effort context if known, and include the finding in `topLevelComment` instead of attempting an inline comment.

Every finding must include a non-empty `message` containing the full review comment body. Do not put the explanation only in custom fields, summary text, or the top-level comment; pipeline publishers use `message` for both inline review comments and the sticky summary table.

## Pipeline fail rules

Fail the pipeline for:

- Any `critical` or `required` finding.
- Relevant non-build Nx target failure run by this review pipeline, such as test, lint, OpenAPI, or generated-client checks.
- OpenSpec drift: implementation materially diverges from proposal/design/tasks/specs.
- A requirement of an existing `openspec/specs/*/spec.md` broken by the diff without a delta spec that modifies or removes it (see the Existing-spec conformance gate in `SKILL.md`).
- API/OpenAPI/generated-client contract mismatch.
- Hand-authored `libs/*` leaking host/external integration details.
- A `scripts/validate-lib-theming.mjs` finding or a confirmed `validate-i18n` finding, a `ui-kit-review` loading finding (one of the signals the Architecture axis lists), or a `ui-kit-review` typography finding in `libs/*`, on an added line, and a new surface that renders server data without its skeleton (see the Architecture axis in `SKILL.md`).
- Security, authz, secret exposure, data loss, or broken public contract risks.
- `npm run validate:docs` failure, or a lib's public API changing without its README, when the diff touches `libs/*/src/index.ts`, any README, or `docs/**`.

The three scanners (`scripts/validate-lib-theming.mjs`, `scripts/validate-i18n.mjs`, `ui-kit-review` `scan-diff.mjs`) need `node`. When the environment does not allow it, for example the CI `code-review` agent, whose Bash allows only `git diff`, `git log` and `git show`, check the diff by hand against each scanner's signal list instead (for theming, the `Signals` header of `scripts/validate-lib-theming.mjs` and `.claude/rules/libs.md` "Typography and color utility classes as props"; for i18n, `.claude/rules/all-tsx.md` "User-visible strings go through i18n"; for the kit, the `ui-kit-review` skill), and list every scanner that did not run as skipped in `verification`. A finding confirmed by hand fails the pipeline like a scanner hit; a skipped scanner with no confirmed finding gives at most `verdict: "warn"`, never `"pass"`.

Do not fail the pipeline for `nit`, `optional`, or `fyi` findings. Use `warning` for non-blocking risk, missing non-critical evidence, or human-follow-up items.

Simplification and extraction findings usually use `nit` or `optional`. Use `warning` only when duplication or missing extraction creates meaningful maintenance risk, repeated bug-prone logic, expensive test setup, or an ownership-boundary concern. Use `required` only when the structure causes a concrete defect, violates library isolation, or breaks a documented architecture rule.

## Comment publishing

If a pipeline job is configured to publish comments:

- Post inline comments only for `critical`, `required`, and high-signal `warning` findings with `anchorable: true`.
- Do not post inline comments for `nit` by default unless explicitly configured.
- Do not attempt inline comments for findings with `anchorable: false`; summarize them in the top-level PR comment.
- Always post one top-level PR conversation comment.
- If everything is good, post a concise positive summary instead of staying silent, for example:

```markdown
Automated review passed.

- No blocking findings.
- Verification: `npm exec nx affected --target=test --base=origin/development` passed.
- Scope checked: correctness, architecture boundaries, security, performance, responsive parity, documentation accuracy, OpenSpec alignment, and existing-spec conformance (N specs checked).
```

If there are findings, the top-level comment must summarize the verdict, count blocking/non-blocking findings, and list verification status. Inline comments carry the detailed code-specific feedback.

GitHub publishing step requirements:

- Add the PR head SHA as `commit_id` at publish time; do not require the review agent to hardcode it into findings.
- For individual inline comments, use GitHub's pull request review comment API with `path`, `line`, `side`, optional `start_line`/`start_side`, `body`, and `commit_id`.
- If the API rejects an inline comment because the line is not in the diff, retry once as a top-level PR comment entry and mark the finding as not anchored in the publishing log.
- For the top-level summary, use a PR conversation comment or a review body, depending on the CI integration.
