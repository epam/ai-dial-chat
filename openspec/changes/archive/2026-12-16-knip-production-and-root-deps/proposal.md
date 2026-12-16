## Why

Refactoring item B23, the follow-up of B19 (`chat-api-dependency-cleanup`). Both Knip runs are noisy enough that nobody reads them.

- **`npm run knip:production` reports almost all lib code as unused:** 1363 unused files (1362 under `libs/`), 92 unused lib dependencies, 411 exports and 104 types on `development`. The B19 design recorded that adding each lib's `src/index.ts` as a `!` production entry did not help.

  The cause, traced in this audit through `node_modules/knip/dist/graph/build.js` and `plugins/vitest/index.js`:
  - Knip's Vite/Vitest plugin turns `build.lib.entry` from each lib's `vite.config.mts` into a **development** entry (`toEntry`). By contrast, it turns `rollupOptions.input` into a production entry (`toProductionEntry`).
  - In `--production`, Knip builds "development matchers" from every development entry pattern. It then removes every entry path and project path that matches one.
  - So the lib entries (`src/index.ts`, `src/entry-points/*.ts`) are filtered out even when the manifest `exports` or an explicit `!` entry name them. Nothing is left to reach the lib files.
  - With the Vite and Vitest plugins turned off for `libs/share` in a production run, its report went from 12 unused files and 2 unused dependencies to none.

- **`npm run knip` still reports items left over from B19 and later work:**
  - unused files: the two consumer-fixture apps under `tools/`;
  - a root dependency used only through a Vite alias string (`micromark-extension-llm-math`);
  - root devDependencies with no import: `@babel/core`, `@babel/preset-react`, `@nestjs/schematics`, `@nx/nest`, `@nx/node`, `postcss`;
  - two unlisted imports: `tsconfig-paths-webpack-plugin` in `apps/chat-api/webpack.hmr.config.js`, and `@testing-library/jest-dom` in one `navigation-panel` spec;
  - an unresolved `*` from `tsconfig.base.json` `types`.

## What Changes

**Production run (`knip.ts`)**

- Turn off the `vite` and `vitest` plugins for `libs/*` workspaces in the production run only, detected from the parsed CLI arguments Knip passes to the config function. Each lib's production entries still come from its manifest `exports`, through Knip's source mapping. The comprehensive run keeps both plugins, which it needs to discover specs and configs.
- Mark `libs/attachment-canvas/src/utils/vite-external-matcher.ts` as non-production. Only that lib's `vite.config.mts` imports it.
- Make `apps/chat/src/server-api/custom-api.api.ts` a production entry of `apps/chat`. The `configured-core-api-operations` spec requires this adapter as the extension point for host features, and no screen calls it yet.

**Dead code**

- Delete `libs/publish-panel/src/utils/folder-destination.ts` and its spec. Its five exports are used only by that spec, and `src/index.ts` does not export them.

**Comprehensive run and manifests**

- Add `tools/*-consumer-fixture/vite.config.mts` and `tools/*-consumer-fixture/src/main.tsx` as root entries. The fixtures' scripts run Vite on them.
- Declare `tsconfig-paths-webpack-plugin` in root `devDependencies`, at the version already installed. `npm run start:api:dev` loads it through `webpack.hmr.config.js`, and today it arrives only transitively.
- Remove `import '@testing-library/jest-dom/vitest'` from `libs/navigation-panel/src/components/UserMenu/tests/UserMenuActions.spec.tsx`, and replace its one matcher, `toHaveFocus()`, with `expect(document.activeElement).toBe(trigger)` as the other lib specs do. The package is installed only through `storybook`, and no other spec uses it.
- Remove `@babel/core`, `@babel/preset-react` and `postcss` from root `devDependencies`, and delete `libs/usage-dashboard/.babelrc`. `@nx/react` has no Babel peers, `@nx/js` and `@nx/webpack` install `@babel/core` and `postcss` as regular dependencies, and `@vitejs/plugin-react` 6 compiles with Oxc, so no build reads the `.babelrc`.
- Add documented root `ignoreDependencies` entries for the packages that are used where Knip cannot see:
  - `micromark-extension-llm-math`: a Vite alias in `apps/chat` and `libs/chat-shared`;
  - `@nestjs/schematics`, `@nx/nest` and `@nx/node`: generator tooling. Each reason is recorded beside the entry.
- Ignore the unresolved `*` of `tsconfig.base.json` `types`, which means all `@types` packages.

## Non-goals

- The remaining unused exports and types: about 490 exports and 115 types in production, 260 and 96 in the comprehensive run. Most are public API of published libs, and Knip's config warns never to `--fix` them. They stay advisory.
- Duplicate exports and unused enum members. They are separate items.
- Removing the generator devDependencies (`@nestjs/schematics`, `@nx/nest`, `@nx/node`). That is an owner decision, so they stay documented instead.
- CI wiring. Knip stays advisory, as `knip.ts` says.

## Capabilities

### New Capabilities

- `knip-reachability-config`: what each Knip run must report on a clean tree, and how production entries and documented ignores are declared.

### Modified Capabilities

None.

## Impact

- **Files:**
  - `knip.ts` and the root `package.json`;
  - `package-lock.json`: one devDependency declaration, with no new package;
  - one `navigation-panel` spec;
  - the deleted `publish-panel` util and its spec.
- **Runtime and bundles:** none. No production source changes besides deleting a file that no production code imports.
- **Library isolation:** unaffected.
- **Rollback:** revert the PR.

## Alternatives considered

- **Patch Knip** to treat `build.lib.entry` as a production entry. Rejected for now: it is an upstream fix, and a local patch would be lost on upgrade. Reporting it upstream is a follow-up.
- **Explicit `!` entries per lib.** Rejected: the development matcher still filters them out, as both B19 and this audit confirmed.
- **Turn the Vite and Vitest plugins off in both runs.** Rejected: the comprehensive run would lose spec and config discovery and would report every spec as an unused file.

## Acceptance criteria

- `npm run knip:production` reports no unused files and no unused or unlisted dependencies.
- `npm run knip` reports no unused files and no unused, unlisted or unresolved dependencies.
- In both runs, the counts of unused exports and types do not rise in the comprehensive run, and drop from inflated in production. The counts are recorded in `tasks.md`.
- `npm run knip:test` passes.
- The `publish-panel` and `navigation-panel` tests pass. ESLint and Prettier are clean on the touched files. `validate:docs` and `validate:specs` pass.
