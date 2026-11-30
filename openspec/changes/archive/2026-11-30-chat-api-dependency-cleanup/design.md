# Design

## Context

`proposal.md` lists what changes and why. This document records the evidence for
each finding, the lockfile procedure that keeps the shared `node_modules` out of
it, and the decisions that are less obvious than "delete the line".

Relevant mechanics, confirmed while planning:

- **npm workspaces.** The root `package.json` `workspaces` field covers
  `apps/*`, `libs/*`, `packages/*` and `tools/publish-lib`, and there is one
  root `package-lock.json`. The root manifest also repeats most workspace
  dependencies so that the install is a single flat tree.
- **Knip.** It runs through `npm run knip` (comprehensive mode) and
  `npm run knip:production`. Both pass `tools/knip/drop-root-manifest-repeats.mjs`
  as a preprocessor. The preprocessor drops a root "unused dependency" finding
  only when a workspace manifest also declares that package. Knip is advisory,
  and no CI job runs it (header comment in `knip.ts`).
- **Runtime images.** `Dockerfile`, `apps/chat-api/Dockerfile` and
  `apps/mcp-app-sandbox/Dockerfile` all copy every `package.json` plus
  `package-lock.json` and run `npm ci --ignore-scripts`. Each then builds and
  runs the app's `prune` target, and finally runs `npm ci --omit=dev` inside the
  app's `dist`. `@nx/js:prune-lockfile` writes the **project's own**
  `package.json` into `dist` unchanged, including its `overrides`. Inside that
  install root, a workspace manifest's `overrides` therefore take effect, even
  though npm ignores them in the monorepo install.
- **Validate-docs scope.** The range checks in `scripts/validate-docs.mjs`
  (upper bounds, one range per external package, README citations) and
  `scripts/generate-install-matrix.mjs` read only `libs/*` manifests. App
  manifests are outside both, so `docs/host-install-matrix.md` is not affected.
  `npm run validate:docs` is still run, because the change edits two docs.

## Verified findings

Searched `apps/*/src`, the webpack, vite and vitest configs, the `nx` blocks in
the manifests, all three Dockerfiles, `scripts/`, `tools/`, `.github/` and every
`*.md`/`*.yaml` outside `node_modules` and the archived changes. Both Knip
modes were run on `850fa1472`.

| Package                          | Imports found                                                                                                                                                                                       | Other evidence                                                                                                                                                                                                                                                                   | Verdict                            |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `@opentelemetry/sdk-trace-node`  | none                                                                                                                                                                                                | Declared only in `apps/chat-api/package.json`, not in root. The lockfile shows it is a dependency of `@opentelemetry/sdk-node` (`2.12.0`), so it stays installed.                                                                                                                | Remove from chat-api               |
| `@nestjs/serve-static`           | none                                                                                                                                                                                                | Declared in chat-api and root. The SPA is served by `createFrontendMiddleware` (`apps/chat-api/src/app/static-assets.ts`). No lockfile entry depends on it.                                                                                                                     | Remove from chat-api **and root**  |
| `@nestjs/throttler`              | none                                                                                                                                                                                                | Declared in chat-api and root. `openspec/specs/skills-bff-api/spec.md` states that no `ThrottlerModule` exists. `docs/architecture.md` still lists it as the rate limiter (stale).                                                                                            | Remove from chat-api **and root**  |
| `multer` (sandbox)               | none in `apps/mcp-app-sandbox`                                                                                                                                                                      | Used by `apps/chat-api` upload interceptors and `skills.module.ts`, and by `tsconfig.spec.json` `types`. The chat-api and root declarations and `overrides` stay. `@nestjs/platform-express` depends on `multer`, so the sandbox still installs it transitively.            | Remove from sandbox `dependencies` |
| `@nestjs/testing` (sandbox)      | none in `apps/mcp-app-sandbox`                                                                                                                                                                      | 80 `apps/chat-api/src` spec files import it. The chat-api devDependency and the root declaration stay.                                                                                                                                                                         | Remove from sandbox devDependencies |
| `@opentelemetry/instrumentation` | `import type { Instrumentation }` in both `apps/*/src/telemetry/otel-sdk.ts`. `registerInstrumentations` (a value import) in `apps/chat-api/src/telemetry/tests/trace-propagation.spec.ts`. | Not declared anywhere. The lockfile resolves `0.223.0` through `sdk-node` and `instrumentation-http`. Knip reports it as unlisted in both apps.                                                                                                                                | Declare in both apps               |
| `swagger-ui-express`             | none                                                                                                                                                                                                | Declared only in root, since the initial commit. `@nestjs/swagger@11.4.7` depends on `swagger-ui-dist`, and no file in its package references `swagger-ui-express`. No lockfile entry depends on it.                                                                         | Remove from root                   |
| `resource-version.corpus.ts`     | Imported by six chat-api DTO/pattern specs. Read by file name from `libs/chat-shared/src/utils/tests/resource-version-pattern.spec.ts`.                                                           | `--production` reports it as an unused file, because its only importers are specs. Comprehensive mode does not report it.                                                                                                                                                      | Mark non-production in `knip.ts`   |

The audit's "swagger-ui-express false positive" is therefore corrected: Knip
was right.

## Goals / Non-Goals

**Goals:** app and root manifests match imports for the seven packages above.
The lockfile stays in sync without touching the shared `node_modules`. Knip no
longer reports these items. The two docs that describe removed packages are
corrected.

**Non-Goals:** telemetry code changes (B21). Other Knip findings (see "Out of
scope"). Version bumps.

## Decisions

### 1. Declare `@opentelemetry/instrumentation` in `dependencies` at `^0.223.0`

The other experimental (`0.x`) OTEL packages in both manifests are declared at
`^0.223.0`, and the lockfile already resolves `node_modules/@opentelemetry/instrumentation`
to `0.223.0`. `sdk-node` and `instrumentation-http` pin it exactly at `0.223.0` and
`instrumentation-undici` requires `^0.223.0`, so the new declaration adds no new resolution, and a
caret range on `0.x` is upper-bounded. `dependencies` and not
`devDependencies`, because production source imports it, and chat-api keeps
`devDependencies` for packages that only specs import (`@opentelemetry/core`,
`@opentelemetry/context-async-hooks`). Since the import is type-only, the
runtime images are the same either way.

*Alternative:* `devDependencies`. Rejected for the reason above. If
`knip:production` reports it as unused in production (a type-only import), the
implementer keeps `dependencies`, records the finding here, and does not add a
Knip ignore.

### 2. Remove the dead root declarations too

`@nestjs/serve-static` and `@nestjs/throttler` exist in root only to repeat the
chat-api declaration, and nothing in the workspace imports them. Leaving them
would turn them into new root findings, because the Knip preprocessor stops
hiding a root entry once no workspace declares it. `swagger-ui-express` exists
only in root and is dead. Root `multer` and `@nestjs/testing` stay, because
`apps/chat-api` uses both.

### 3. Keep the sandbox `overrides.multer`

Removing a direct dependency does not remove the package: `@nestjs/platform-express`
still installs `multer`. The sandbox runtime image installs from the pruned
`dist/package.json`, which carries the sandbox manifest's `overrides`, so this
entry is what pins the patched `multer@2.5.0` in that image. Deleting it would
silently undo a CVE pin. npm allows an override for a package that is not a
direct dependency.

### 4. Lockfile-only regeneration

Edit the three manifests by hand, then run
`npm install --package-lock-only --ignore-scripts` from the worktree root.
`--package-lock-only` updates only `package-lock.json`: it neither reads nor
writes `node_modules`, so the junctioned shared tree stays untouched. Do not run
`npm install`, `npm uninstall`, `npm ci` or `npm prune` in the worktree.
Checks:

- `git diff --stat` shows `package-lock.json` among the changed files.
  `git diff package-lock.json` only edits the root `""`, `apps/chat-api` and
  `apps/mcp-app-sandbox` package entries, and deletes
  `node_modules/@nestjs/serve-static`, `node_modules/@nestjs/throttler`,
  `node_modules/swagger-ui-express`, and any dependency that only those three
  used (for example a separate `path-to-regexp` copy, if no other package needs
  it). Any other version movement means the run re-resolved: restore the
  lockfile from `HEAD` and retry with the same npm major version the lockfile
  was last written with.
- A second `npm install --package-lock-only --ignore-scripts` produces no diff.
- `npm ls --package-lock-only --all` reports no `missing` or `invalid`.

*Alternative:* `npm uninstall <pkg> --workspace apps/chat-api`. Rejected,
because it reifies `node_modules`.

### 5. Knip: one `nonProduction` entry, no ignores

Add `src/common/validators/resource-version.corpus.ts` to the existing
`WORKSPACE_OVERRIDES['apps/chat-api'].nonProduction` list in `knip.ts`.
`packageProject` turns it into `!…!`, so the file leaves the `--production`
scope only and comprehensive mode still checks it. This is the mechanism
`knip.ts` already uses for `src/openapi-spec.ts` and
`src/managed-config-schema.ts`. No `ignoreDependencies` entry is needed,
because every dependency finding is fixed at its manifest.

### 6. Doc corrections in the same commit

Per `.claude/rules/docs.md`, change the doc in the same commit as the code:

- `docs/architecture.md` "Key external dependencies": delete the
  `@nestjs/throttler | Rate limiting` row.
- `docs/auth/auth-bff-encrypted-cookie.md`: replace "via `ServeStaticModule`"
  with "via `createFrontendMiddleware`
  (`apps/chat-api/src/app/static-assets.ts`)".

## Commit plan (shared PR with B21)

B19 commits go first in the shared PR, before any `share-telemetry-bootstrap`
commit:

1. `chore(chat-api): drop unused dependencies and declare @opentelemetry/instrumentation`:
   the chat-api and sandbox manifests, root `package.json`, `package-lock.json`,
   and the two docs.
2. `chore(tooling): mark the resource-version corpus as non-production in Knip`:
   `knip.ts` only.

If B21 moves `otel-sdk.ts` into a new workspace project, B21 moves the
`@opentelemetry/instrumentation` declaration with it. If the code moves inside
the apps, the B19 declarations stay as they are.

## Risks / Trade-offs

- **The lockfile run re-resolves unrelated packages** (npm `11.7.0` locally,
  `12.1.0` in the Dockerfiles) → check the diff (Decision 4). If unrelated
  entries move, restore from `HEAD` and rerun with the npm major that wrote the
  current lockfile.
- **A package removed from the lockfile is still present in the shared
  `node_modules`** → harmless: it becomes extraneous there until the main
  checkout's next `npm install`. The worktree build cannot detect a missing
  package. The Docker build, or CI's clean `npm ci`, is the authoritative check,
  so run the image builds or rely on the PR pipeline.
- **Something loads a removed package dynamically** → excluded by the search
  above (no string reference outside the manifests and the lockfile). The
  Docker smoke run in `tasks.md` covers the runtime path.
- **Nx in a worktree resolves plugin workers to the main checkout** → set
  `NX_WORKSPACE_ROOT_PATH=C:/tmp/b19` and use `--skip-nx-cache`. Fall back to
  running vitest, tsc and webpack directly (`tasks.md`).

## Migration Plan

No runtime migration. Deploy as usual. Rollback: revert the commits and run
`npm ci`.

## Out of scope (recorded for a later item)

- **Knip `--production` reports every lib file as unused** (1275 unused files,
  1272 of them under `libs/`). A trial copy of `knip.ts` (not committed) added
  each lib's `@epam/source` export targets as `!` production entries, and the
  report was unchanged. So missing entries are not the cause, and the fix is
  not small.
- Root dependencies `@monaco-editor/react`, `monaco-editor`,
  `micromark-extension-llm-math`. Root devDependencies `@babel/core`,
  `@babel/preset-react`, `@eslint/js`, `@nestjs/schematics`, `@nx/nest`,
  `@nx/node`, `postcss`, `typescript-eslint`. These may be used by tooling that
  Knip cannot see, and need a separate check.
- Unlisted `tsconfig-paths-webpack-plugin` (`apps/chat-api/webpack.hmr.config.js`)
  and `@nx/devkit` (`tools/*.mjs`).
- Unused files `apps/chat/src/utils/session-storage.ts` and (production)
  `apps/chat/src/server-api/custom-api.api.ts`.

## Open Questions

- Which npm major wrote the current `package-lock.json`? The Dockerfiles pin npm
  `12.1.0`, while the local npm is `11.7.0`. If the lockfile-only run produces
  churn, run it with `npx npm@12.1.0 install --package-lock-only --ignore-scripts`.

## Implementation notes

- The lockfile was regenerated with npm 11.7.0 (`npm install --package-lock-only --ignore-scripts`). The diff touches only the three manifest entries and the removed `@nestjs/serve-static`, `@nestjs/throttler` and `swagger-ui-express` packages. A second run produced no diff. `npm ls --package-lock-only --all` reports the same pre-existing `invalid` entries (`glob`, `readdir-glob`'s `minimatch`) as on the base commit, and nothing new. So the npm 12.1.0 retry was not needed.
- `--package-lock-only` does not touch installed packages, but npm still rewrites the hidden lockfile `node_modules/.package-lock.json`. In a worktree whose `node_modules` is a junction, that file belongs to the shared checkout, and the rewritten copy would make npm there treat the removed packages as uninstalled. It was deleted after each run. npm reads the real tree when the file is absent and recreates it on the next install.
