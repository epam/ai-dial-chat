## Why

Three chat-api follow-ups were waiting on PRs that have now merged:

- #10234 (B17) deferred its `as string` lint guard until #10193 merged, because both must share one `no-restricted-syntax` entry.
- #10225 split the large generation specs into `conversations/generation/tests/` but left 11 smaller specs next to their sources.
- `publish/tests/publish.service.spec.ts` (1689 lines) was held back from the split waves while #10201 edited it.

## What Changes

- **The lint guard.**
  - The selector `TSAsExpression[typeAnnotation.type='TSStringKeyword']` joins the existing `no-restricted-syntax` entry in `apps/chat-api/eslint.config.mjs`.
  - `toDialDescription` and `toUploadBody`, the two SDK-gap helpers that cast to `string`, each get an `eslint-disable-next-line` with the gap as the reason.
  - The `chat-api-code-conventions` requirement names the rule.
- **The publish service spec split.** `publish.service.spec.ts` is split verbatim into four per-concern files in `publish/tests/` and a `publish-service.fixtures.ts`, by the method of the earlier waves:
  - `publish-request`;
  - `publish-target`;
  - `check-target`;
  - `dependencies`.

  Full test names are identical (69), and so is the `it` count (62). Each file passes alone, and every exported fixture function declares its return type.
- **The generation specs move.** The 11 remaining specs of `conversations/generation/` move to `conversations/generation/tests/`, with their relative imports rebased. Test names are identical (116).
  - `background-responses-generation` no longer says helper tests sit next to their module.
  - `docs/responses-api-integration.md` points to the new path.

**Not in scope:** `conversation-listing`, which needs a reordering change. No runtime behaviour changes.

## Capabilities

### Modified Capabilities

- `chat-api-code-conventions`: the `as string` requirement now names the lint rule.
- `background-responses-generation`: helper tests live in `conversations/generation/tests/`.
- `catalog-publish-api`: a new requirement lists the per-concern publish service specs.

## Impact

- `apps/chat-api/eslint.config.mjs`, two helper files, and test files only.
- One doc line in `docs/responses-api-integration.md`.
- No API, OpenAPI, frontend, i18n or env change.
- Rollback: revert the branch.
