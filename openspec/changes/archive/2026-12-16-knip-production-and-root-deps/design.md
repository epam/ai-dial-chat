## Context

`knip.ts` builds one workspace per app and lib. Its `project` patterns use the `!` suffix to mark the production scope. Two scripts run it, `npm run knip` and `npm run knip:production`, both through `tools/knip/drop-root-manifest-repeats.mjs`. It is advisory: nothing in CI runs it.

Findings on `development`, before this change, measured on Windows 11 with Node 24.12, Knip 6.44.1 and a fresh `npm ci`:

| Run           |                   Unused files | Unused deps | Unlisted | Unresolved | Exports | Types |
| ------------- | -----------------------------: | ----------: | -------: | ---------: | ------: | ----: |
| production    |         1363 (1362 in `libs/`) |          92 |        0 |          0 |     411 |   104 |
| comprehensive | 4 (`tools/*-consumer-fixture`) |   1 + 6 dev |        2 |          1 |     260 |    96 |

With the Vite and Vitest plugins turned off for libs, the production run left only three files:

- `libs/attachment-canvas/src/utils/vite-external-matcher.ts`, imported only by that lib's `vite.config.mts`;
- `libs/publish-panel/src/utils/folder-destination.ts`, imported only by its spec;
- `apps/chat/src/server-api/custom-api.api.ts`, the spec-required adapter.

It also left one dependency, `micromark-extension-llm-math`. Exports and types read 488 and 115, the honest production numbers.

The symptom depends on the platform. On macOS the same base commit reports 3 unused files and no lib dependency, but about 1170 unused exports and 958 types: Knip keeps the lib files, yet stops treating their entry points as public API. On both platforms the fix gives the same result, 0 lib files and roughly 488 exports and 115 types. The spec therefore checks the export counts as well as the file counts.

The production flag comes from Knip's parsed CLI arguments: `knip.ts` exports the function form of `KnipConfig`. Reading `process.argv` would miss the `-p` alias and `--strict`, which implies production, and leave the plugins on.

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
const toWorkspaceConfig = (dir: string, isProductionRun: boolean): WorkspaceProjectConfig => ({
  ...(isProductionRun && dir.startsWith('libs/') && { vite: false, vitest: false }),
  …
});

const config: KnipConfig = ({ production, strict }) => ({
  …
  workspaces: { …, ...toPackageWorkspaces(Boolean(production || strict)) },
});
```

Knip calls a config that exports a function with its parsed CLI arguments, so `--production`, `-p` and `--strict` all select production. A first version read `process.argv` and missed `-p` and `--strict`. In production, Knip needs only plugin production entries. For libs, those come from the manifest `exports` source mapping, which the debug log of the `libs/share` run confirms: `Source mapping (package.json)` → `src/index.ts`.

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
  - `@nestjs/schematics`, `@nx/nest` and `@nx/node`: Nx and Nest generators, run through `nx g`, never imported.
- **Remove** `@babel/core`, `@babel/preset-react` and `postcss` from the root `devDependencies`, and delete `libs/usage-dashboard/.babelrc`. `@nx/react` 24.1.0 has no Babel peers, `@babel/core` and `postcss` are regular dependencies of `@nx/js` and `@nx/webpack`, and `@vitejs/plugin-react` 6 compiles with Oxc, so no build reads the `.babelrc`. The packages stay installed transitively.
- **Ignore unresolved** `*` in the root workspace. It is `tsconfig.base.json` `types: ["*"]`, the TypeScript 6 spelling for "all `@types`".

The preprocessor already drops root repeats of workspace dependencies. These entries apply to packages declared only at the root.

### D4: Delete the dead `publish-panel` util

`folder-destination.ts` (`toRootedPath`, `fromRootedPath`, `buildRootedFolderTree`, `joinRootedKeys`, `splitRootedKeys`) has no importer besides its spec. No spec, README or doc cites it, which `git grep` confirms. The models file of the same name stays: `src/index.ts` exports its types.

## Risks / Trade-offs

- **Knip changes the arguments it passes to a config function.** Mitigation: the spec checks both unused files and unused exports from lib entry points, so the regression shows on every platform. The comment names the upstream behaviour.
- **A documented ignore hides a dependency that later becomes truly unused.** Accepted: each line carries its reason, so a reviewer can re-check it. Removing the generators stays an owner question.
- **The lockfile update touches the shared `node_modules`.** Mitigation: `--package-lock-only` installs nothing, and the hidden lockfile is restored from a copy if it changed (D3).

## Migration Plan

No runtime impact. The PR is one branch. Rollback means reverting the PR.

## Open Questions

- Should `@nestjs/schematics`, `@nx/nest` and `@nx/node` be removed? This change keeps them documented.
- Should Knip's handling of `build.lib.entry` be reported upstream? That is a follow-up, outside this repo.
