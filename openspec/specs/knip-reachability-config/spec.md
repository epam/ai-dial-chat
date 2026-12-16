# knip-reachability-config Specification

## Purpose

Knip configuration that lets both the comprehensive (`npm run knip`) and production (`npm run knip:production`) runs reach every lib through its manifest exports and report no unexplained file or dependency findings.
## Requirements
### Requirement: The production Knip run analyzes every lib from its manifest exports

`knip.ts` SHALL configure the `npm run knip:production` run so that each `libs/*` workspace is reached through the production entries Knip derives from that lib's `package.json` `exports`. Because Knip's Vite/Vitest plugin registers `build.lib.entry` as a development entry, and `--production` removes every path that matches a development entry, the production run SHALL disable the `vite` and `vitest` plugins for `libs/*` workspaces. The comprehensive run (`npm run knip`) SHALL keep both plugins enabled. The reason SHALL be documented beside the setting in `knip.ts`.

Files under a lib's `src/` that only build tooling imports SHALL be listed as non-production for that workspace. An app-edge adapter that a spec requires before any screen calls it SHALL be a production entry of its app, with the spec named beside the entry.

#### Scenario: Lib files are reachable in production

- **WHEN** `npm run knip:production` runs on a clean `development` checkout
- **THEN** it reports no unused file under `libs/` and no unused dependency in any `libs/*/package.json`

#### Scenario: The comprehensive run still discovers specs

- **WHEN** `npm run knip` runs
- **THEN** no `*.spec.ts`/`*.spec.tsx` file is reported unused

### Requirement: Both Knip runs report no unexplained dependency or file findings

On a clean checkout, `npm run knip` and `npm run knip:production` SHALL report:

- no unused files;
- no unused dependencies or devDependencies;
- no unlisted dependencies;
- no unresolved imports.

A package that is used where Knip cannot see it SHALL be listed in the owning workspace's `ignoreDependencies`, or in the root workspace's, with the reason written beside the entry. Examples are a Vite alias string, a peer dependency of an installed plugin, and generator tooling. A package that a script or config loads directly SHALL be declared in a manifest rather than ignored.

Unused exports, types, duplicate exports and enum members stay advisory, and this requirement SHALL NOT require them to be zero.

#### Scenario: A directly loaded build dependency is declared

- **WHEN** `apps/chat-api/webpack.hmr.config.js` requires `tsconfig-paths-webpack-plugin`
- **THEN** the package is declared in the root `devDependencies`, and Knip reports it neither as unlisted nor as unused

#### Scenario: An alias-only dependency is ignored with its reason

- **WHEN** `micromark-extension-llm-math` is used only through the Vite alias for `micromark-extension-math`
- **THEN** it appears in `ignoreDependencies` with a comment naming the alias, and Knip does not report it
