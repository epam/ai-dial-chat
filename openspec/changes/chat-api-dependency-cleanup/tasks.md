# Tasks

**Slicing strategy: risk-first.** The only real risk is the lockfile: a
lockfile-only regeneration that re-resolves unrelated packages, or a run that
touches the shared `node_modules`. Group 2 proves the lockfile before any
build, Knip or doc work depends on it. Every later group can be verified on its
own.

**Worktree rules for every task.** Work in the worktree root
(`cd /C/tmp/b19`). `node_modules` is a junction to the shared main checkout:
never delete it, and never run `npm install`/`uninstall`/`ci`/`prune` without
`--package-lock-only`. For Nx, prefix
`NX_WORKSPACE_ROOT_PATH=C:/tmp/b19` and pass `--skip-nx-cache`. The Nx project
names are `@epam/chat-api` and `mcp-app-sandbox`. If Nx plugin workers resolve
to the main checkout, use the direct fallback named in each task. Follow the
`lean-verification` skill for output size.

## 1. Freshness check

- [x] 1.1 Re-run the evidence searches from design.md "Verified findings" on the
      current branch HEAD: `git grep -nE "@nestjs/serve-static|@nestjs/throttler|@opentelemetry/sdk-trace-node|swagger-ui-express" -- ':!package-lock.json' ':!openspec/changes/archive'`
      lists only manifest lines and docs. `git grep -n "multer\|@nestjs/testing" -- apps/mcp-app-sandbox`
      lists only `apps/mcp-app-sandbox/package.json`. `git grep -n "@opentelemetry/instrumentation'" -- apps`
      lists the two `otel-sdk.ts` files and `trace-propagation.spec.ts`.
      Confirm that `openspec/changes/share-telemetry-bootstrap` has not yet
      changed either app manifest. **Verify:** every check matches. If one
      does not, stop and update design.md before continuing.

## 2. Manifests and lockfile (risk slice)

- [x] 2.1 Edit `apps/chat-api/package.json` (design.md Decisions 1–2):
      remove `@nestjs/serve-static`, `@nestjs/throttler` and
      `@opentelemetry/sdk-trace-node` from `dependencies`. Add
      `"@opentelemetry/instrumentation": "^0.223.0"` to `dependencies` in
      alphabetical order. Leave `multer`, `overrides` and `devDependencies`
      unchanged.
- [x] 2.2 Edit `apps/mcp-app-sandbox/package.json`: remove `multer` from
      `dependencies`, delete the now-empty `devDependencies` block (it held only
      `@nestjs/testing`), and add `"@opentelemetry/instrumentation": "^0.223.0"`
      to `dependencies`. **Keep** `overrides.multer` and `overrides.proxy-addr`
      (design.md Decision 3).
- [x] 2.3 Edit root `package.json`: remove `@nestjs/serve-static`,
      `@nestjs/throttler` and `swagger-ui-express` from `dependencies`. Keep
      `multer`, `@nestjs/testing` and every `overrides` entry.
- [x] 2.4 Regenerate the lockfile without touching `node_modules`:
      `npm install --package-lock-only --ignore-scripts`. **Verify:**
      - `git status --short` lists only the three manifests and
        `package-lock.json`. `git -C c:/projects/ai-dial-chat status --short node_modules`
        is empty, and the junction target is untouched.
      - `git diff package-lock.json` changes only the root `""`,
        `apps/chat-api` and `apps/mcp-app-sandbox` package entries, and deletes
        `node_modules/@nestjs/serve-static`, `node_modules/@nestjs/throttler`,
        `node_modules/swagger-ui-express` and dependencies used only by them.
        `node_modules/@opentelemetry/instrumentation` (`0.223.0`),
        `node_modules/@opentelemetry/sdk-trace-node` and `node_modules/multer`
        (`2.5.0`) remain.
      - A second `npm install --package-lock-only --ignore-scripts` produces no
        diff, and `npm ls --package-lock-only --all` reports no `missing` or
        `invalid`.
      - If unrelated versions moved: `git checkout HEAD -- package-lock.json`,
        then retry with `npx npm@12.1.0 install --package-lock-only --ignore-scripts`
        (the Dockerfiles' npm, design.md Open Questions). Record the npm version
        used in design.md.

## 3. Apps still build, test and lint

- [ ] 3.1 chat-api:
      `NX_WORKSPACE_ROOT_PATH=C:/tmp/b19 npm exec -- nx run-many -t build,test,lint -p @epam/chat-api --skip-nx-cache`.
      **Verify:** all three pass. Also run
      `npm run test:file -- apps/chat-api/src/telemetry/tests/trace-propagation.spec.ts`,
      the only value import of `@opentelemetry/instrumentation`. Fallbacks:
      `npx tsc -p apps/chat-api/tsconfig.app.json --noEmit`,
      `npx tsc -p apps/chat-api/tsconfig.spec.json --noEmit`,
      `npx vitest run --config apps/chat-api/vitest.config.ts`,
      `npx eslint apps/chat-api` and `cd apps/chat-api && npx webpack-cli build --config-node-env=production`.
      Run vitest from `C:\`-cased paths, not `c:\`.
- [ ] 3.2 mcp-app-sandbox:
      `NX_WORKSPACE_ROOT_PATH=C:/tmp/b19 npm exec -- nx run-many -t build,test,lint -p mcp-app-sandbox --skip-nx-cache`.
      **Verify:** all three pass, which confirms that removing `@nestjs/testing`
      broke no spec. Fallbacks: `npx tsc -p apps/mcp-app-sandbox/tsconfig.app.json --noEmit`,
      `npx tsc -p apps/mcp-app-sandbox/tsconfig.spec.json --noEmit`,
      `npx vitest run --config apps/mcp-app-sandbox/vitest.config.mts`,
      `npx eslint apps/mcp-app-sandbox` and `cd apps/mcp-app-sandbox && npx webpack-cli build --config-node-env=production`.
- [ ] 3.3 Deploy manifests:
      `NX_WORKSPACE_ROOT_PATH=C:/tmp/b19 npm exec -- nx run-many -t prune -p @epam/chat-api mcp-app-sandbox --skip-nx-cache`.
      **Verify:** `apps/chat-api/dist/package.json` and
      `apps/mcp-app-sandbox/dist/package.json` list
      `@opentelemetry/instrumentation` and none of the removed packages. The
      sandbox's `overrides.multer` is still `2.5.0`. Each
      `dist/package-lock.json` still contains `node_modules/multer` at `2.5.0`
      and `node_modules/@opentelemetry/sdk-trace-node`. Delete the generated
      `dist/` folders afterwards. They are build output and are never
      committed.
- [ ] 3.4 Container images, when Docker is available:
      `docker build -f apps/chat-api/Dockerfile .`,
      `docker build -f apps/mcp-app-sandbox/Dockerfile .` and
      `docker build -f Dockerfile .`. **Verify:** every `npm ci` step succeeds
      against the regenerated lockfile. Without Docker, the PR pipeline's image
      build is the check. Note in the PR description which one ran.

## 4. Knip

- [x] 4.1 In `knip.ts`, add `'src/common/validators/resource-version.corpus.ts'`
      to `WORKSPACE_OVERRIDES['apps/chat-api'].nonProduction`, next to
      `src/openapi-spec.ts` and `src/managed-config-schema.ts`, with a short
      comment that the file is a test corpus that the chat-api specs and
      `libs/chat-shared/src/utils/tests/resource-version-pattern.spec.ts` read
      (design.md Decision 5). **Verify:**
      `npx eslint knip.ts` and `npm run knip:test` pass.
- [x] 4.2 Run `npm run knip -- --include dependencies,devDependencies,unlisted,files`
      and `npm run knip:production -- --include dependencies,unlisted,files`.
      **Verify:** neither output lists `@nestjs/serve-static`,
      `@nestjs/throttler`, `@opentelemetry/sdk-trace-node`,
      `swagger-ui-express`, `@opentelemetry/instrumentation`, the sandbox
      `multer` or the sandbox `@nestjs/testing`, and the production run no
      longer lists `resource-version.corpus.ts`. No new finding appears for
      root `multer` or `@nestjs/testing`. The findings that design.md "Out of
      scope" lists stay as they are. If the production run reports
      `@opentelemetry/instrumentation` as a type-only use, apply the rule in
      design.md Decision 1.

## 5. Docs and spec gates

- [x] 5.1 `docs/architecture.md` "Key external dependencies": delete the
      `@nestjs/throttler` row and keep the table aligned (Prettier).
      `docs/auth/auth-bff-encrypted-cookie.md`: replace "via
      `ServeStaticModule`" with "via `createFrontendMiddleware`
      (`apps/chat-api/src/app/static-assets.ts`)". **Verify:**
      `npx prettier --check docs/architecture.md docs/auth/auth-bff-encrypted-cookie.md`
      and `npm run validate:docs` pass. `docs/host-install-matrix.md` is
      unaffected, because only `libs/*` manifests feed it, and
      `npm run validate:docs` confirms it is unchanged.
- [x] 5.2 `npm run validate:specs`, `npm run spec:impact` (advisory) and
      `openspec validate chat-api-dependency-cleanup`. **Verify:** the first and
      third pass. Read the `spec:impact` output and update the delta spec if it
      names `observability-telemetry` for a reason this change does not
      already cover.

## 6. Close and commit

- [ ] 6.1 Run `npm run verify:full` once. If Nx in the worktree cannot run it,
      record the fallback results from groups 3–5 instead.
- [x] 6.2 Commit in this order, at the start of the shared PR with
      `share-telemetry-bootstrap`. Stage paths explicitly with
      `git commit -- <paths>`.
      1. `chore(chat-api): drop unused dependencies and declare @opentelemetry/instrumentation`:
         `apps/chat-api/package.json`, `apps/mcp-app-sandbox/package.json`,
         `package.json`, `package-lock.json`, `docs/architecture.md`,
         `docs/auth/auth-bff-encrypted-cookie.md` and
         `openspec/changes/chat-api-dependency-cleanup/`.
      2. `chore(tooling): mark the resource-version corpus as non-production in Knip`:
         `knip.ts`.
      **Verify:** `git log --oneline` shows both commits before any B21 commit,
      and `git show --stat` for each lists only those paths.

## 7. Follow-ups (not in this change)

- [x] 7.1 Record the items in design.md "Out of scope" in the refactoring plan
      as a new item: the Knip `--production` lib-wide false positive, the
      remaining root dependency and devDependency findings,
      `tsconfig-paths-webpack-plugin` and `@nx/devkit` reported as unlisted,
      and the two unused `apps/chat` files. **Verify:** the item exists in the
      plan. No code changes in this change.

## Verification record (2026-11-30, worktree `C:\tmp\b19`)

- 1.1, 2.x: done (lockfile notes are in design.md "Implementation notes").
- 4.x: `knip.ts` lint, `knip:test` 4/4. Neither Knip mode lists any of the removed or declared packages, and `resource-version.corpus.ts` is gone from the production report.
- 5.x: `validate:docs` passed, `validate:specs` 0 errors, `spec:impact` clean, `openspec validate` valid.
- **3.1–3.4 and 6.1 are open and left to the PR's CI.** In this worktree, `node_modules` is a junction to a main checkout on an older base, so:
  - `@epam/ai-dial-chat-api-client` resolves to a stale generated client, and chat-api `tsc` and tests fail the same way on the unmodified base manifests;
  - Nx misreads the project graph ("workspace out of sync");
  - `NxAppWebpackPlugin` cannot build outside an Nx task.

  This change edits no source file and installs nothing, so the installed tree the apps compile against is the same as on the base. The mcp-app-sandbox app `tsc`, tests (26/26) and lint passed, and chat-api lint passed. Docker is not installed here.
- 7.1: recorded in the local refactoring plan as B23.
