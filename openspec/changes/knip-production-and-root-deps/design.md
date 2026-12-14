## Context

`knip.ts` builds one workspace per app and lib. Its `project` patterns use the `!` suffix to mark the production scope. Two scripts run it, `npm run knip` and `npm run knip:production`, both through `tools/knip/drop-root-manifest-repeats.mjs`. It is advisory: nothing in CI runs it.

Findings on `development`, before this change:

| Run           |                   Unused files | Unused deps | Unlisted | Unresolved | Exports | Types |
| ------------- | -----------------------------: | ----------: | -------: | ---------: | ------: | ----: |
| production    |         1363 (1362 in `libs/`) |          92 |        0 |          0 |     411 |   104 |
| comprehensive | 4 (`tools/*-consumer-fixture`) |   1 + 6 dev |        2 |          1 |     260 |    96 |

With the Vite and Vitest plugins turned off for libs, the production run left only three files:

- `libs/attachment-canvas/src/utils/vite-external-matcher.ts`, imported only by that lib's `vite.config.mts`;
- `libs/publish-panel/src/utils/folder-destination.ts`, imported only by its spec;
- `apps/chat/src/server-api/custom-api.api.ts`, the spec-required adapter.

It also left one dependency, `micromark-extension-llm-math`. Exports and types read 488 and 115, the honest production numbers.

## Goals / Non-Goals

**Goals:**

- Make the production run analyze libs.
- Clear every file and dependency finding in both runs with a fix, a declaration or a documented ignore.

**Non-Goals:**

- Clearing unused exports, types, duplicates or enum members.
- Upgrading or patching Knip.
- Wiring Knip into CI.

## Decisions

### D1: Turn the Vite and Vitest plugins off for libs in the production run only

```ts
/* … why, as recorded in the proposal … */
const IS_PRODUCTION_RUN = process.argv.includes('--production');

const toWorkspaceConfig = (dir: string): WorkspaceProjectConfig => ({
  ...(IS_PRODUCTION_RUN && dir.startsWith('libs/') && { vite: false, vitest: false }),
  …
});
```

Knip loads `knip.ts` in the same process as its CLI, so `process.argv` carries `--production`. Both npm scripts pass it as a flag, and no other way of selecting production mode is used in the repo. In production, Knip needs only plugin production entries. For libs, those come from the manifest `exports` source mapping, which the debug log of the `libs/share` run confirms: `Source mapping (package.json)` → `src/index.ts`.

Apps keep their plugins. `apps/chat`'s Vite input is `index.html`, which yields production entries.

_Alternatives:_ explicit `!` entries (filtered out by the development matcher, as tested); turning the plugins off in both runs (the comprehensive run would lose spec discovery); a local Knip patch (lost on upgrade).

### D2: Per-workspace additions

- `libs/attachment-canvas`: `nonProduction: ['src/utils/vite-external-matcher.ts']`, using the existing `WorkspaceOverride.nonProduction` field.
- `apps/chat`: `entry: ['src/server-api/custom-api.api.ts!']`, with a comment naming `configured-core-api-operations`. Today `apps/chat` has no override, and its entries come from the Vite plugin. Adding `entry` replaces Knip's default entry patterns for that workspace but not the plugin entries, and the comprehensive count must confirm nothing else becomes unused.
- Root: entries `tools/*-consumer-fixture/vite.config.mts` and `tools/*-consumer-fixture/src/main.tsx`, beside the existing `tools/*-consumer-fixture/scripts/*.mjs`.

### D3: Declare what is loaded directly, ignore what is used invisibly

- **Declare:** add `tsconfig-paths-webpack-plugin` to the root `devDependencies` at `~4.2.0`, matching the installed `4.2.0` and the repo's tilde convention for tooling. `npm run start:api:dev` loads it. Update the lockfile with `npm install --package-lock-only --ignore-scripts`, with a copy of the shared `node_modules/.package-lock.json` kept first and restored if npm rewrote it: the junctioned worktree shares that file with the main checkout.
- **Remove:** the `@testing-library/jest-dom/vitest` import in `UserMenuActions.spec.tsx`. The package is not declared anywhere and no other spec uses it. Its one matcher there, `toHaveFocus()`, becomes `expect(document.activeElement).toBe(trigger)`, the form the other lib specs use, inside one `expectFocused` helper that carries the `testing-library/no-node-access` disable those specs also carry.
- **Ignore, with a reason per line,** in the root workspace's `ignoreDependencies`:
  - `micromark-extension-llm-math`: the Vite alias target in `apps/chat/vite.config.mts` and `libs/chat-shared/vite.config.mts`;
  - `@babel/core` and `@babel/preset-react`: peers of `@nx/react`, whose Babel preset `libs/usage-dashboard/.babelrc` uses;
  - `postcss`: a peer of `@nx/webpack`, `autoprefixer` and the CSS loaders;
  - `@nestjs/schematics`, `@nx/nest` and `@nx/node`: Nx and Nest generators, run through `nx g`, never imported.
- **Ignore unresolved** `*` in the root workspace. It is `tsconfig.base.json` `types: ["*"]`, the TypeScript 6 spelling for "all `@types`".

The preprocessor already drops root repeats of workspace dependencies. These entries apply to packages declared only at the root.

### D4: Delete the dead `publish-panel` util

`folder-destination.ts` (`toRootedPath`, `fromRootedPath`, `buildRootedFolderTree`, `joinRootedKeys`, `splitRootedKeys`) has no importer besides its spec. No spec, README or doc cites it, which `git grep` confirms. The models file of the same name stays: `src/index.ts` exports its types.

## Risks / Trade-offs

- **`process.argv` detection breaks if Knip changes how it loads the config.** Mitigation: the acceptance check, zero unused lib files in production, fails loudly. The comment names the upstream behaviour.
- **A documented ignore hides a dependency that later becomes truly unused.** Accepted: each line carries its reason, so a reviewer can re-check it. Removing the generators stays an owner question.
- **The lockfile update touches the shared `node_modules`.** Mitigation: `--package-lock-only` installs nothing, and the hidden lockfile is restored from a copy if it changed (D3).

## Migration Plan

No runtime impact. The PR is one branch. Rollback means reverting the PR.

## Open Questions

- Should `@nestjs/schematics`, `@nx/nest` and `@nx/node` be removed? This change keeps them documented.
- Should Knip's handling of `build.lib.entry` be reported upstream? That is a follow-up, outside this repo.
