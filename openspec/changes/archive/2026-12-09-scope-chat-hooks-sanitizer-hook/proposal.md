## Why

The focused F16 audit (2026-12-09, recorded in the local `refactoring-frontend.md`) found the root barrel of `@epam/ai-dial-chat-hooks` clean. It did find one real defect and three stale pieces of metadata. This change is slice F16a: small, no public API change.

1. **A global DOMPurify hook.**
   - `libs/chat-hooks/src/conversation/announcement-message.ts` runs `DOMPurify.addHook('afterSanitizeAttributes', …)` at module scope, on the one shared DOMPurify instance.
   - It is the only import-time effect in `chat-hooks`, and it is not in `sideEffects`. The packed-package audit cannot see it, because `SIDE_EFFECT_SYMBOLS` only knows `new EventTarget()` and `LRUCache`.
   - Once the module loads, every other DOMPurify user in the page inherits the hook: `sanitizeFooterHtml` in `chat-hooks` and `markdownToRichTextHtml` in `libs/chat-shared/src/utils/markdown-rich-text.ts`. Whether they do depends on module load order.
   - No sanitizer in `chat-hooks` has a unit test.
2. **Missing Vite aliases.** `apps/chat/vite.config.mts` aliases 19 of the 24 `chat-hooks` subpaths. Its comment says "18". It lacks `source-content`, `external-services`, `offline-credentials`, `preferences` and `usage-limits`. Importing any of these from `apps/chat` today would be rewritten onto `src/index.ts/<subpath>` and fail.
3. **An inaccurate README criterion.** The `chat-hooks` README says the two listed leaf modules are "the two that actually retain observable module-scope state". Other modules hold module-scope stores as well, such as the usage-limit banner dismissal, project sharing, the send-on-Enter preference and theme colours. The real criterion is the audited singletons plus their entry facades.

## What Changes

- **Private DOMPurify instance for announcements.** The announcement sanitizers (`sanitizeAnnouncementHtml`, `sanitizeAnnouncementMessageHtml`) use a private DOMPurify instance, created on first use, that carries the `rel="noopener noreferrer"` hook. The module then has no top-level effect.
  - `sanitizeFooterHtml` and `markdownToRichTextHtml` stop inheriting the hook. Footer links keep the `rel` the server injects (`apps/chat-api/src/app-config/html-sanitizer.ts`), so no visible output changes.
- **New tests in `libs/chat-hooks`:**
  - characterization tests for both announcement sanitizers and the footer sanitizer;
  - an isolation test showing that the shared instance stays unhooked;
  - a source guard that rejects a module-scope `.addHook(` call anywhere in `libs/chat-hooks/src`.
- **Vite aliases.** `apps/chat/vite.config.mts` gains the five missing subpath aliases, and its comment says 24. A new `apps/chat/tests/chat-hooks-subpath-aliases.spec.mjs` checks every subpath in `libs/chat-hooks/package.json#exports` against an alias that comes before the root one.
- **README.** The `sideEffects` paragraph in the `chat-hooks` README is reworded to the real criterion. It also states that no module runs an effect at import time.

**Not in scope:**

- moving consumers to subpaths (F16b);
- reshaping `./utils` or deprecating the root (F16c);
- any change to the `sideEffects` list;
- any change to the server sanitizers.

**Correction to the audit.** The audit also proposed adding `.addHook(` to `SIDE_EFFECT_SYMBOLS`. That is rejected (design D2): `verifySideEffectManifest` requires every packed file containing a marker to be listed in `sideEffects`. Adding the marker would force the announcement module into `sideEffects`, which is the opposite of the fix. A source test checks the same property without that conflict.

**Alternatives considered:**

- *List `announcement-message.js` in `sideEffects`.* This would pin the module for every root and `./conversation` consumer, and the hook would still leak. Rejected.
- *Keep the global hook and also apply it to the footer on purpose.* The server already guarantees `rel` on footer links, and the global hook would still leak into `chat-shared`. Rejected.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- **`announcement-banner`:** "Banner content is sanitized before rendering" states that the `rel` hook lives on a private DOMPurify instance, so it never reaches the shared one.
- **`chat-hooks-package-distribution`:**
  - "Verified tree shaking and accurate side-effect metadata" states that no module runs an effect at import time, and names the source guard.
  - A new requirement says the repository's own app resolves every published subpath, checked by the alias spec.

## Impact

- **Code:** `libs/chat-hooks/src/conversation/announcement-message.ts` and `apps/chat/vite.config.mts`.
- **Tests:**
  - new `libs/chat-hooks/src/conversation/tests/announcement-sanitizers.spec.ts`;
  - new `libs/chat-hooks/src/tests/no-import-time-effects.spec.ts`;
  - new `apps/chat/tests/chat-hooks-subpath-aliases.spec.mjs`;
  - existing specs unchanged.
- **Docs:** the `libs/chat-hooks/README.md` `sideEffects` paragraph.
- **Lib public API, `sideEffects`, peers, bundle:** unchanged. The announcement module was already kept whenever its sanitizers are used.
- **i18n, RTL, a11y, feature flags, backend:** none.
- **Rollback:** revert the branch.

## Acceptance criteria

- `rg "^[A-Za-z_.]+\.addHook\(" libs/chat-hooks/src` finds nothing, and the source guard spec fails when such a line is added.
- Both announcement sanitizers still add `rel="noopener noreferrer"` to `target="_blank"` links and keep their tag lists.
- After either announcement sanitizer has run, the shared `DOMPurify.sanitize` adds no `rel`.
- The alias spec passes, and it fails when a subpath alias is removed or moved after the root alias.
- The `chat-hooks` and `apps/chat` specs that touch announcements, the footer and the entry points pass. Typecheck and lint show nothing new.
- `openspec validate scope-chat-hooks-sanitizer-hook --strict`, `npm run validate:docs` and `npm run validate:specs` pass.
