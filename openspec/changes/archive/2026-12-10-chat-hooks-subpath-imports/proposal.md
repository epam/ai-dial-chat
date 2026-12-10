## Why

This is refactoring item F16b. Its definition comes from the focused F16 audit (2026-12-09, local `refactoring-frontend.md`), and it builds on F16a (#10248, merged), which added the five missing `apps/chat` subpath aliases.

Today, 260 files in `apps/chat` and `libs/toolset-editor` import `@epam/ai-dial-chat-hooks` from its root barrel: 767 named imports, and every one resolves to a scoped entry. The audit's A/B build showed that this changes nothing in the `apps/chat` production bundle, because Rollup tree-shakes the barrel. It still costs in two places:

- **Tests.** Tests do not tree-shake. A root import loads the whole `chat-hooks` graph and the source of every lib it depends on. On eight sampled specs, moving to subpaths cut import time by 46–53% and transform time by 54–60%.
- **`toolset-editor` hosts.** `toolset-editor` uses only `./oauth` and `./utils` names, yet its root import forces every host to install all 20 optional `chat-hooks` peers. Its spec currently *requires* the root barrel, and no reason for that is recorded.

The root stays published, because external hosts such as `pg-ai-chat` import it.

## What Changes

- **Imports.** Every named root import in `apps/chat/src` and `libs/toolset-editor/src` is rewritten to the scoped entry that exports the name. A file that needs several entries gets one import per entry. The mapping comes from the TypeScript checker over `libs/chat-hooks/src/entry-points/*.ts` (design D1).
- **Mocks.** The 36 specs that `vi.mock` the root, the 11 that spy through `import * as`, and the 34 `typeof import('@epam/ai-dial-chat-hooks')` annotations move to the same entries as their subjects. Mocked functions are shared through `vi.hoisted`, so each mocked name is one function whichever specifier imports it (D2).
- **`toolset-editor`.**
  - It imports `@epam/ai-dial-chat-hooks/oauth` and `/utils`.
  - Its Vite config gains those two aliases and drops the aliases that existed only for the root closure.
  - Its build `external` list adds the two subpaths.
  - The `toolset-editor-library` requirement flips from "root barrel only" to "scoped entries only".
  - The README and `docs/architecture.md` follow.
- **Lint rule.** A `no-restricted-imports` `paths` entry bans the bare root specifier in `apps/chat/src/**` and `libs/toolset-editor/src/**`, tests included. It keeps the base pattern that this block would otherwise override (D4). `tools/module-boundaries.spec.mjs` proves the rule.

**Not in scope:**

- reshaping `./utils` or deprecating the root (F16c);
- any change to `chat-hooks` itself;
- external hosts.

**Alternatives considered:**

- *Rewrite imports per folder and fix mocks as they break.* Any intermediate commit would leave some specs mocking a specifier their subject no longer uses. These failures are silent: the real hook runs, and the spec may still pass for the wrong reason. Rejected in favour of making mocks cover both specifiers first (D3).
- *Pre-bundle the root for tests.* The audit rejected this: it would duplicate module-level state in `apps/chat`.

## Capabilities

### Modified Capabilities

- `toolset-editor-library`: "No host, REST, or i18n dependency" allows only the `./oauth` and `./utils` entries of `chat-hooks`, never its root.
- `chat-hooks-package-distribution`: a new requirement says in-repo consumers import scoped entries only, enforced by lint.

## Impact

- **Code:**
  - about 240 `apps/chat` files and 12 `toolset-editor` files, import lines only;
  - `apps/chat` specs: mocks move to subpaths;
  - `libs/toolset-editor/vite.config.mts`, `eslint.config.mjs` and `tools/module-boundaries.spec.mjs`.
- **Docs:** the `libs/toolset-editor/README.md` dependency note, and one sentence and one table row in `docs/architecture.md`.
- **Runtime:** no behaviour change. Module instances are shared between the root and the scoped entries, so state such as the OAuth `EventTarget` stays single.
- **Bundle:** the `apps/chat` partition is expected to be unchanged, as in the audit's A/B build. It is re-checked once.
- **Rollback:** revert the branch. The root export stays available throughout.
