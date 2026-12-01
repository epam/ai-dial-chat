# Proposal

## Why

The 2026-11-30 refactoring audit (plan item B19, P2) found that the two NestJS
apps' manifests no longer match their imports. `apps/chat-api/package.json`
declares three packages that nothing imports, `apps/mcp-app-sandbox/package.json`
declares two more, and both apps import `@opentelemetry/instrumentation` without
declaring it. They get it only because `@opentelemetry/sdk-node` happens to depend
on it. A dead declaration widens the runtime image and the CVE surface for no
gain. An undeclared import breaks as soon as the transitive path changes. The
fix is cheap now, and the sibling change `share-telemetry-bootstrap` (B21) is
about to move the OTEL bootstrap that holds the undeclared import, so B19 lands
first and B21 starts from correct manifests.

## Problem

Findings re-verified on `origin/development` (`850fa1472`). The evidence is in
`design.md` "Verified findings":

| Package                         | Manifest                                         | Finding                                                                                                                                                                                         |
| ------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@opentelemetry/sdk-trace-node` | `apps/chat-api` dependencies                     | Dead. It is not imported anywhere. It stays installed as a dependency of `@opentelemetry/sdk-node`.                                                                                             |
| `@nestjs/serve-static`          | `apps/chat-api` dependencies + root dependencies | Dead in the whole workspace. The SPA is served by `createFrontendMiddleware` (`apps/chat-api/src/app/static-assets.ts`).                                                                        |
| `@nestjs/throttler`             | `apps/chat-api` dependencies + root dependencies | Dead in the whole workspace. `openspec/specs/skills-bff-api/spec.md` already states that there is no `ThrottlerModule`.                                                                         |
| `multer`                        | `apps/mcp-app-sandbox` dependencies              | Dead in the sandbox. It is still used by `apps/chat-api`, which keeps it, and the root keeps it.                                                                                                |
| `@nestjs/testing`               | `apps/mcp-app-sandbox` devDependencies           | Dead in the sandbox, which has no `@nestjs/testing` import. It is still used by 80 `apps/chat-api` spec files.                                                                             |
| `@opentelemetry/instrumentation` | not declared                                    | Used: `apps/chat-api/src/telemetry/otel-sdk.ts` and `apps/mcp-app-sandbox/src/telemetry/otel-sdk.ts` import its type, and `apps/chat-api/src/telemetry/tests/trace-propagation.spec.ts` imports its value. |
| `swagger-ui-express`            | root dependencies                                | Dead, not a Knip false positive as the audit assumed. `@nestjs/swagger` 11 serves the UI from `swagger-ui-dist` and has no reference to `swagger-ui-express`, and nothing else depends on it.   |

Knip also reports `apps/chat-api/src/common/validators/resource-version.corpus.ts`
as an unused file in `--production` mode. That report is a real false positive:
the file is a test corpus that only specs import, and
`libs/chat-shared/src/utils/tests/resource-version-pattern.spec.ts` reads it by
file name. `docs/architecture.md` "Key external dependencies" still lists
`@nestjs/throttler` as the rate limiter, and
`docs/auth/auth-bff-encrypted-cookie.md` says the SPA is served "via
`ServeStaticModule`". Neither statement is true today.

## Solution

Edit the manifests by hand and regenerate `package-lock.json` with
`npm install --package-lock-only`. That writes only the lockfile, and it never
touches `node_modules`, which in the worktree is a junction to the shared main
checkout. Mark the corpus file as non-production in `knip.ts`, following the
existing `nonProduction` entries for `apps/chat-api`. Correct the two stale doc
statements in the same commit.

## What Changes

- `apps/chat-api/package.json`: remove `@nestjs/serve-static`,
  `@nestjs/throttler` and `@opentelemetry/sdk-trace-node` from `dependencies`,
  and add `"@opentelemetry/instrumentation": "^0.223.0"` to `dependencies`. The
  range matches the other `0.223.x` OTEL packages in the same manifest and the
  `0.223.0` the lockfile already resolves.
- `apps/mcp-app-sandbox/package.json`: remove `multer` from `dependencies` and
  `@nestjs/testing` from `devDependencies`, and add
  `"@opentelemetry/instrumentation": "^0.223.0"` to `dependencies`. The
  `overrides.multer` pin **stays**: `@nestjs/platform-express` still pulls
  `multer` transitively, and the pruned `dist/package.json` that the runtime
  image installs from carries this manifest's `overrides`.
- Root `package.json`: remove `@nestjs/serve-static`, `@nestjs/throttler` and
  `swagger-ui-express` from `dependencies`. Keep `multer` (used by
  `apps/chat-api`), `@nestjs/testing` (used by chat-api specs) and the root
  `overrides.multer`.
- `package-lock.json`: regenerated lockfile-only. Expected diff: the
  `apps/chat-api`, `apps/mcp-app-sandbox` and root `""` package entries change,
  and the `node_modules/@nestjs/serve-static`, `node_modules/@nestjs/throttler`
  and `node_modules/swagger-ui-express` entries are dropped.
  `node_modules/@opentelemetry/sdk-trace-node`, `node_modules/multer` and
  `node_modules/@opentelemetry/instrumentation` stay, because other packages
  still require them.
- `knip.ts`: add `src/common/validators/resource-version.corpus.ts` to the
  `apps/chat-api` `nonProduction` list.
- `docs/architecture.md`: drop the `@nestjs/throttler` row from "Key external
  dependencies". `docs/auth/auth-bff-encrypted-cookie.md`: name
  `createFrontendMiddleware` instead of `ServeStaticModule`.

## Non-goals

- Moving or merging telemetry code. `share-telemetry-bootstrap` (B21) owns that.
  B19 touches only manifests, the lockfile, `knip.ts` and the two doc lines.
- The `--production` Knip report that lists every lib file as unused. A trial
  that added each lib's `@epam/source` export targets as production entries did
  not change the count (1275 files both times). The cause needs its own
  investigation, so it is out of scope (`design.md` "Out of scope").
- Other Knip findings: root `@monaco-editor/react`, `monaco-editor`,
  `micromark-extension-llm-math`, root devDependencies, the unlisted
  `tsconfig-paths-webpack-plugin` and `@nx/devkit`, and the unused
  `apps/chat` files. They are reported in `design.md` for a later item.
- Upgrading any dependency version.

## Alternatives considered

- **Ignore `swagger-ui-express` in `knip.ts`** (what the audit suggested):
  rejected, because the package is really unused. An ignore would hide a dead
  install.
- **Declare `@opentelemetry/instrumentation` in `devDependencies`**, as chat-api
  does for the spec-only `@opentelemetry/core` and
  `@opentelemetry/context-async-hooks`: rejected, because production source
  (`otel-sdk.ts`) imports it, and every other OTEL package that production
  source imports is in `dependencies`. The import is type-only, so the
  runtime image's contents do not change either way.
- **Remove only the app-manifest entries and leave the root copies**: rejected.
  The Knip preprocessor `tools/knip/drop-root-manifest-repeats.mjs` hides a root
  entry only while a workspace also declares it, so root `@nestjs/serve-static`
  and `@nestjs/throttler` would start showing up as unused, and nothing in the
  workspace imports them.
- **Run `npm install` / `npm uninstall --workspace`**: rejected inside the
  worktree, because `node_modules` is a junction to the shared checkout and an
  install would rewrite it for everyone.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `observability-telemetry`: ADDED requirement "OpenTelemetry packages
  declared where they are imported". Each project declares the `@opentelemetry/*`
  packages it imports, including `import type`, and declares none that it does
  not import. No runtime behaviour changes. The archived chore
  `openspec/changes/archive/2026-11-25-bump-typescript-sdk-0-3-1` skipped specs
  entirely, but OpenSpec CLI 1.3.1 does not honour `skip_specs`, and
  `openspec validate` requires at least one delta. This requirement is the part
  of B19 that is worth guarding. B21 (`share-telemetry-bootstrap`) also modifies
  this capability, with requirements of different names, so the two deltas do
  not collide.

The non-telemetry removals change no requirement. Two existing specs stay true
and back them: `openspec/specs/skills-bff-api/spec.md`
already states that `apps/chat-api` declares no `ThrottlerModule`, and
`openspec/specs/bff-docker-image/spec.md` requires `npm ci --omit=dev` from the
pruned lockfile, which this change keeps working.

## Impact

- **Code:** `apps/chat-api/package.json`, `apps/mcp-app-sandbox/package.json`,
  root `package.json`, `package-lock.json`, `knip.ts`, `docs/architecture.md`,
  `docs/auth/auth-bff-encrypted-cookie.md`. No source file under `apps/*/src`
  or `libs/*` changes.
- **Libs:** none. The lib manifests, `docs/host-install-matrix.md` and the
  validate-docs range checks cover only `libs/*`, so the install matrix is not
  regenerated.
- **Docker:** all three Dockerfiles (`Dockerfile`, `apps/chat-api/Dockerfile`,
  `apps/mcp-app-sandbox/Dockerfile`) run `npm ci` from the copied manifests and
  lockfile, so the lockfile must stay in sync. The runtime images become
  slightly smaller, and their behaviour does not change.
- **APIs / OpenAPI:** none. Swagger UI at `/api/docs` keeps working through
  `swagger-ui-dist`.
- **i18n:** no user-visible strings.
- **Coordination:** B19 and B21 (`share-telemetry-bootstrap`) share one PR, and
  B19's commits go first. If B21 moves `otel-sdk.ts` into a new workspace
  project, B21 also moves the `@opentelemetry/instrumentation` declaration with
  it.
- **Rollback:** not breaking. Revert the commit and run `npm ci`.

## Acceptance criteria

- Neither app manifest declares a package that its `src/` and configs do not
  import, apart from the documented `overrides.multer` pin. Both declare
  `@opentelemetry/instrumentation` at `^0.223.0`.
- `npm run knip` and `npm run knip:production` no longer list any of the seven
  packages in the table above, and `--production` no longer lists
  `resource-version.corpus.ts`.
- A second `npm install --package-lock-only --ignore-scripts` leaves the
  lockfile unchanged, `npm ls --package-lock-only --all` reports no missing or
  invalid entry, and `git diff package-lock.json` changes only the entries
  listed above.
- Build, test and lint pass for `@epam/chat-api` and `mcp-app-sandbox`, and
  `npm run validate:docs` and `npm run validate:specs` pass.
