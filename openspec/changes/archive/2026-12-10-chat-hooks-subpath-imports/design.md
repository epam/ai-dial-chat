## Context

- **Baseline.** `origin/development` at `a52e646d1`.
- **Map.** A name-to-entry map was built with the TypeScript checker by a one-off script that is not kept in the repo.
  - 24 entries export 1205 names.
  - Four names come from two entries each: `SaveDestinationRoot` (`catalog`, `utils`), and `getUrlFileName`, `resolveExternalSourceContentType` and `isExternalSourcePreviewable` (`file-manager`, `source-content`).
  - All 767 named root imports resolve.
- **Importers.** 260 files: `apps/chat/src/hooks` 81, `components` 71, `pages` 44, `utils` 21, `context` 15, `server-api` 14, two others, and `libs/toolset-editor` 12.
  - Per file: 166 need one entry, 44 need two, 22 need three and 3 need five.
  - 25 files only mock, spy or type the root.
- **ESLint.** The base block sets `no-restricted-imports` to `{ patterns: [relativeImportExtensionPattern] }`. The later project blocks that set it again (consumer fixtures, `chat-hooks`, the feature libs other than `toolset-editor`) do not match `apps/chat` or `toolset-editor`.

## Decisions

### D1 — The import codemod

The codemod is a one-off script driven by the map; it is not kept in the repo.

- For each import declaration from the root, it groups the specifiers by entry and replaces the declaration with one import per entry.
- It keeps `type` modifiers, aliases (`a as b`) and the order of names.
- `import/order` is fixed with `eslint --fix` afterwards.
- **Names in two entries.** `SaveDestinationRoot` goes to `./utils`, its defining module's entry. The three source-content helpers go to `./source-content`, their canonical entry; `./file-manager` only forwards them.
- **Other root uses.** Namespace imports, `vi.mock` calls and `typeof import` annotations are not rewritten by the codemod. They are handled by D2.

### D2 — Mocks follow the entries

Each spec that mocks the root keeps its factory's behaviour, split per entry:

- The overridden names are grouped by entry.
- Each entry gets `vi.mock('@epam/ai-dial-chat-hooks/<entry>', async (importOriginal) => ({ ...(await importOriginal<typeof import('@epam/ai-dial-chat-hooks/<entry>')>()), ...overrides }))`.
- Mock functions that a spec reads (`vi.mocked(x)`) or reassigns are declared once with `vi.hoisted` and referenced by every factory.
- A namespace spy (`import * as hooks from root` plus `vi.spyOn(hooks, 'x')`) becomes a namespace import of the entry that exports `x`.

### D3 — Order keeps every commit green

1. **Dual mocks.** Every root mock and namespace spy also mocks or spies the subpath entries of its overridden names, through the shared `vi.hoisted` functions. Subjects still import the root, so nothing changes yet. The full `apps/chat` test run must give the same names and results as the baseline.
2. **Import rewrite per folder.** One commit each for `hooks`, `components`, `pages` and the rest. After each commit the full `apps/chat` run must give the same names as step 1, with every test passing.
3. **Remove the root mocks.** Nothing imports the root any more. The run is compared again.
4. **`toolset-editor`**, then **the lint rule**.

**Deviation during apply: one atomic `apps/chat` commit.** Steps 1–3 were not kept apart.

- A dual mock would need one mock instance shared by the root factory and every entry factory. Under `vi.mock` hoisting that means rewriting most factories twice, and the intermediate state would test a setup nothing ships.
- So the import rewrite (D1) and the mock split (D2) land together in one `apps/chat` commit.
- The safety net is unchanged: the full `apps/chat` run is compared by test names and results against the baseline before the commit.
- The split surfaced one spec, `ScheduledTaskCreatePage.spec.tsx`, that already mocked `./utils`. Its two factories were merged into one, because a second `vi.mock` of the same specifier replaces the first.

### D4 — The lint rule

A new block follows the base block:

- `files`: `apps/chat/src/**/*.{ts,tsx}` and `libs/toolset-editor/src/**/*.{ts,tsx}`;
- rule: `no-restricted-imports: ['error', { patterns: [relativeImportExtensionPattern], paths: [{ name: '@epam/ai-dial-chat-hooks', message: … }] }]`.

`paths` matches only the bare specifier, so subpaths stay allowed. The block repeats `relativeImportExtensionPattern` because flat config replaces the options.

`tools/module-boundaries.spec.mjs` gains cases: a root import in `apps/chat` is reported, a subpath import is allowed, and the relative-extension pattern is still reported in the same files.

### D5 — `toolset-editor`

- **Imports.** Its 12 files import `./oauth` (`ToolsetAuthTypes`, `WithLogin`, `ToolsetCredentialsLevel`) and `./utils` (`getApiErrorDetails`).
- **`vite.config.mts`:**
  - gains aliases for those two entries, before any root alias;
  - drops the root alias and the aliases that only the root closure needed;
  - adds the two subpaths to `rolldownOptions.external`.
- **Packaging.** `peerDependencies` stays `@epam/ai-dial-chat-hooks`. With the narrower closure, the optional peers it no longer reaches are simply not needed.
- **Docs.** The README sentence and the `docs/architecture.md` sentence and row change from "root barrel only" to "scoped entries `./oauth` and `./utils` only".

## Risks / Trade-offs

- **[A mock stops applying silently]** → Every spec that mocked the root was split per entry in the same commit as the import rewrite (see the D3 deviation). Every step compares the full `apps/chat` run by test names and results against the baseline. Each spec that had a root mock is also reviewed for factories that override nothing on an entry.
- **[A large diff conflicts with parallel work]** → The diff is import lines and mock factories only,. A conflicting rebase is resolved by hand; the `no-restricted-imports` and `no-restricted-syntax` guards in `eslint.config.mjs` flag any root import it brings back.
- **[The `toolset-editor` alias trim breaks its tests or build]** → Its spec suite and `vite build` run after the trim. Aliases are dropped only when the suite stays green.
- **[A bundle regression in `apps/chat`]** → `vite build` is run once on the base and once at the end, and the chunk count and first-load JS size are compared. The partition is expected to be unchanged.

## Migration Plan

None for consumers. External hosts keep the root. Rollback is a revert.

## Open Questions

None blocking. Resolved by default:

- **OQ1:** how to place names that two entries export (D1).
- **OQ2:** dual mocks first (D3), replaced during apply by one atomic commit (see the D3 deviation).
