## Context

The baseline is `origin/development` at `a6ebde20e`, in worktree `C:\tmp\f16a`.

- **The global hook.** `announcement-message.ts` registers `DOMPurify.addHook('afterSanitizeAttributes', …)` at module scope. The hook sets `rel="noopener noreferrer"` on every `<a target="_blank">`.
- **Who uses DOMPurify in the frontend:**
  - `sanitizeAnnouncementHtml` and `sanitizeAnnouncementMessageHtml` in the same module;
  - `sanitizeFooterHtml` in `libs/chat-hooks/src/conversation/footer-message.ts`;
  - `markdownToRichTextHtml` in `libs/chat-shared/src/utils/markdown-rich-text.ts`.

  All of them use the default export, which is one instance bound to the page's `window`.
- **The server sanitizers** in `apps/chat-api/src/app-config/` already inject `target="_blank"` and `rel="noopener noreferrer"` into footer and announcement links (`footer-message` and `announcement-banner` specs). The client passes keep `rel` because it is allowlisted.
- **The packed-package audit:**
  - `libs/chat-hooks/e2e-fixtures/harness.mjs` `verifySideEffectManifest` fails when a packed file that contains any `SIDE_EFFECT_SYMBOLS` marker is not covered by `sideEffects`;
  - `run.mjs` also requires the minimal fixture's bundle to contain none of the markers.
- **The aliases.** `apps/chat/vite.config.mts` lists one alias per subpath ahead of the root alias, because Vite's string alias is a prefix match. Five of the 24 subpaths have no alias.

## Goals / Non-Goals

**Goals:**

- No import-time effect in `chat-hooks`.
- Announcement output unchanged.
- No other sanitizer inherits the announcement hook.
- A test fails if a module-scope hook comes back.
- `apps/chat` resolves every published subpath, and a test keeps it that way.
- The README states the real `sideEffects` criterion.

**Non-Goals:**

- F16b and F16c.
- Changing the `sideEffects` list, the server sanitizers or `chat-shared`.

## Decisions

### D1 — A private DOMPurify instance, created on first use

`announcement-message.ts` gains a module-local `getAnnouncementPurifier()` that creates `DOMPurify()` once, adds the same `afterSanitizeAttributes` hook to that instance, and caches it. Both announcement sanitizers call `getAnnouncementPurifier().sanitize(...)`, with their existing configs and casts. Nothing runs at import.

- *Alternative: an eager private instance (`const purifier = DOMPurify(); purifier.addHook(...)` at module scope).* This would also stop the leak, but it keeps a top-level statement. The guard in D2 would then need an exception. Rejected.
- *Alternative: give the footer the same private instance.* The server already guarantees `rel` there, and the `footer-message` spec does not require a client hook. Not needed.

### D2 — A source guard, not a new packed-audit marker

`libs/chat-hooks/src/tests/no-import-time-effects.spec.ts` reads every non-test `.ts` file under `libs/chat-hooks/src`. It fails with the file and line when a line matches `^[A-Za-z_$][\w$.]*\.addHook\(`, which is a call at column 0, so at module scope. The pattern is the audit's own done-when check.

*Rejected: adding `.addHook(` to `SIDE_EFFECT_SYMBOLS`.* `verifySideEffectManifest` would then require the packed announcement module to be listed in `sideEffects`, because a lazily created instance still contains the text `.addHook(`. That would pin the module into every root and `./conversation` bundle.

### D3 — Characterization and isolation tests

`libs/chat-hooks/src/conversation/tests/announcement-sanitizers.spec.ts` covers four things:

- **Both announcement sanitizers:**
  - add `rel="noopener noreferrer"` to a `target="_blank"` link and replace an operator `rel`;
  - leave a link without `target` alone;
  - keep and strip tags per their configs.
- **The footer sanitizer:** keeps a server-supplied `rel` and adds none of its own.
- **Isolation:** after both announcement sanitizers have run, `DOMPurify.sanitize('<a href="https://x.test" target="_blank">x</a>', { ADD_ATTR: ['target'] })` on the shared instance has no `rel`.
- **Base behaviour first.** The tests that pass on the base code are written and run before the change. The isolation case fails on the base, which proves the leak, and passes after it.

### D4 — Aliases and their guard

`apps/chat/vite.config.mts` gains aliases for `source-content`, `external-services`, `offline-credentials`, `preferences` and `usage-limits`, each pointing to `libs/chat-hooks/src/entry-points/<subpath>.ts` and placed before the root alias. The comment says 24.

`apps/chat/tests/chat-hooks-subpath-aliases.spec.mjs` reads `libs/chat-hooks/package.json#exports` and the config text. For every subpath except `./package.json` it expects an alias key `@epam/ai-dial-chat-hooks/<subpath>` with the matching entry file, appearing before the root key. Nothing changes at runtime for existing imports.

### D5 — README wording

The `sideEffects` paragraph of `libs/chat-hooks/README.md` keeps its list and reasoning, with three changes:

- "the two that actually retain observable module-scope state" becomes the actual criterion: the two leaf modules whose module-scope singletons the packed-package audit verifies, plus their entry facades.
- It adds that no module in the package runs an effect at import time. Modules that keep module-scope stores, such as the usage-limit dismissal or the send-on-Enter preference, only allocate state and are tree-shakeable.
- It adds that the announcement sanitizers hook a private DOMPurify instance.

## Risks / Trade-offs

- **[A private instance behaves differently from the shared one, for example in config defaults]** → `DOMPurify()` creates the same kind of instance as the default export. The configs are passed per call. The characterization tests cover tags, attributes and `rel`.
- **[Footer links lose a `rel` they used to get]** → The server injects `rel` on every footer link, and the client keeps it. The footer test pins this.
- **[The alias spec is brittle against config formatting]** → It matches alias keys and `entry-points/<subpath>.ts` targets by text, and compares their positions. A reorder of unrelated keys does not affect it.

## Migration Plan

None. A normal release. Rollback is a revert.

## Open Questions

None blocking. Resolved by default:

- **OQ1:** create the private instance on first use (D1).
- **OQ2:** use a source guard instead of a packed marker (D2).
