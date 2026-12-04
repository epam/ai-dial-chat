**Slicing strategy: risk-first refactor slices.** Each slice is one commit, is green on its own and changes no behaviour.

- Slice 1 moves the production code and keeps every test file's assertions as they are. It proves the riskiest part, the constructor and DI change with the two write-to-read edges, against the full unchanged suite.
- Slice 2 moves the 30 read tests verbatim and proves their names.
- Slice 3 rewires `VersionStatusesService`, drops the temporary binding and adds the wiring test.

No slice edits an assertion. If one would need to, stop: the refactor has changed behaviour. Commits use `chore(chat-api)` or `test(chat-api)`; the PR title check rejects `refactor`. Commit with explicit paths only: `git add <new files>`, then `git commit -m … -- <paths>`. Do not push from the worktree unless asked.

**Standard checks.** This worktree's `node_modules` is a junction to `c:\projects\ai-dial-chat`, so `nx` is not used locally. Never run `npm install`/`npm ci` here. Define these once:

- `PROJ` = `C:\tmp\b22\apps\chat-api` (uppercase `C:`, so Vitest loads once).
- `SCRATCH` = `C:/Users/PALINA~1/AppData/Local/Temp/claude/3435ff383a8556b9/a288437a-62a5-487b-b273-e64431bdd926/scratchpad`.
- `TEST <files>`: from `PROJ`, `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run --config vitest.config.ts <files>`. Use `vitest.config.ts`, not `.mts` (design D2). For a JSON report, add `--reporter=json --outputFile=SCRATCH/<name>.json`.
- `TYPECHECK`: from `PROJ`, `node C:/projects/ai-dial-chat/node_modules/typescript/bin/tsc -p out-tsc/tsconfig.typecheck.json`, keeping only the lines that start with `src/`. The result must be exactly the five base lines (design "Constraints"): two in `src/net/proxy-agent.setup.ts`, and one each in `src/prompts/tests/prompt-name.dto.spec.ts`, `src/telemetry/nestjs-otel-logger.ts` and `src/user-budgets/user-budgets.service.ts`. Any line in `src/publish/` is a regression.
- `LINT <files>`: from `C:\tmp\b22`, `npx eslint <every file the slice touched>`.
- `NAMES`: `node SCRATCH/b22-compare-names.cjs <before.json> <after.json> [--map]` (design D6).
- When a check fails, run the same command on the base commit (`git stash` or `HEAD~1`). A failure that also appears on base is environmental. Record it in the commit body and continue.

## 0. Baseline (no commit)

- [x] 0.1 Confirm the branch is `chore/extract-publication-reader` and `git status` is clean. Run `openspec list` and check that no other active change has open tasks in `apps/chat-api/src/publish/`. While planning, `restore-publish-access-rules` had only review tasks open.
- [x] 0.2 Create the git-ignored `apps/chat-api/out-tsc/tsconfig.typecheck.json` (`out-tsc` is in `.gitignore`). It was already created and proven while planning, so recreate it only if it is missing:
  ```json
  {
    "extends": "../tsconfig.spec.json",
    "compilerOptions": {
      "noEmit": false, "composite": false, "declaration": true, "declarationMap": false,
      "emitDeclarationOnly": true,
      "outDir": "C:/Users/PALINA~1/AppData/Local/Temp/claude/3435ff383a8556b9/a288437a-62a5-487b-b273-e64431bdd926/scratchpad/dts-b22"
    },
    "include": ["../src/**/*.ts"],
    "references": []
  }
  ```
  Prove it: create `src/publish/tests/zz-probe.spec.ts` containing `const probe: number = 'x'; export { probe };`. `TYPECHECK` must report it as `TS2322` next to the five base lines. Delete the probe afterwards.
- [x] 0.3 Write `SCRATCH/b22-compare-names.cjs` (design D6). Without `--map` it compares full names. With `--map` it rewrites the before names `^PublishService(?= > |\.getPublishHistory )` to `PublicationReaderService`. It takes an optional `--only-moved` / `--only-kept` filter, matching `^PublishService > (getPublishHistory|getBucketPublications) > ` and `^PublishService\.getPublishHistory `. It prints `<before> <after> SAME|DIFF` and the first differing names.
- [x] 0.4 `TEST src/publish --reporter=json --outputFile=SCRATCH/b22-before.json`. It must show 26 files and 630 tests, all passing (design "Specs"). Record `wc -l` of `src/publish/publish.service.ts` (1121), `src/publish/publish-target.util.ts` (416), `src/publish/tests/publish.service.spec.ts` (2274) and `src/publish/tests/unpublish.service.spec.ts` (933). Also record the `it` occurrences (`grep -cE "^\s*it(\.each)?[(\x60]"`), which should be 81 and 32.

## 1. Slice 1: `PublicationReaderService` with the read code (production, fixture edits only)

- [x] 1.1 Move `splitEntityNameAndVersion` unchanged into `apps/chat-api/src/publish/publish-target.util.ts` as an exported `const` arrow function, placed next to `getVersionedTargetResourceName`. Fix its JSDoc pointer (design D3). Import it in `publish.service.ts`.
- [x] 1.2 Create `apps/chat-api/src/publish/publication-reader.service.ts` (design D1). Move these verbatim, with their JSDoc and comments: `getPublishHistory`, `getBucketPublications`, `listSourcePublications`, `listResolvedPublications` (now public), `listPublications`, `findPublishedTargetUrl` (now public) and `fetchPublication`. Also move the module-level `getPublishedVersion`, `BUCKET_PUBLICATIONS_TTL_MS` and the exported `historyCacheKey` and `bucketPublicationsCacheKey`, with their comments. Add a class JSDoc, `new Logger(PublicationReaderService.name)`, and a constructor of `DialClientService` and `@Inject(CACHE_MANAGER) cacheManager: Cache`. Use extensionless relative imports. Check that the file does not import `./publish.service`.
- [x] 1.3 In `apps/chat-api/src/publish/publish.service.ts`:
  - delete the moved code;
  - import the two key builders and the reader class;
  - append `private readonly publicationReader: PublicationReaderService` as the last constructor parameter;
  - route `canUnpublish` and `resolveUnpublishTarget` through it (design D2);
  - add the bound `getPublishHistory`, and also a bound `getBucketPublications` marked "removed in slice 3";
  - drop the imports that are now unused;
  - update the class JSDoc.

  Do not edit any other method body.
- [x] 1.4 Register `PublicationReaderService` in `providers` of `apps/chat-api/src/publish/publish.module.ts`.
- [x] 1.5 Fixture edits only. Append `new PublicationReaderService(dialClient, cacheManager as never)`, built from the mocks already in scope, to every `new PublishService(…)`:
  - `apps/chat-api/src/publish/tests/publish.service.spec.ts`: `makeService`, and the construction in `PublishService, publishing an application with its dependencies`;
  - `apps/chat-api/src/publish/tests/unpublish.service.spec.ts`: `makeService`;
  - `apps/chat-api/src/publish/tests/unpublish-access.service.spec.ts`: `makeService`;
  - `apps/chat-api/src/publish/tests/publish.controller.spec.ts`: the integration `beforeEach`. Lift the inline cache-manager object into a `const` shared by both services.
- [x] 1.6 Verification:
  - `TEST src/publish --reporter=json --outputFile=SCRATCH/b22-s1.json`, then `NAMES SCRATCH/b22-before.json SCRATCH/b22-s1.json`. It must print `630 630 SAME`, with all tests passing.
  - `TYPECHECK` prints only the five base lines.
  - `LINT` on the four production files and the four specs is clean.
  - `git diff -U0` of the four specs shows only constructor and import lines.
  - `wc -l` of `publish.service.ts`, `publication-reader.service.ts` and `publish-target.util.ts` is within the targets of design D8 (830 / 330 / 440). Otherwise record the measured numbers in the commit body. Measured: 832 / 321 / 439; `publish.service.ts` is 2 over only because of the temporary 5-line `getBucketPublications` binding that slice 3 removes.
  - `git diff --color-moved=zebra` of `publish.service.ts` against `publication-reader.service.ts` shows the method bodies as moved, not rewritten.
- [x] 1.7 Commit: `chore(chat-api): extract the publication reader from PublishService`. List the measured line counts in the body.

## 2. Slice 2: move the read-side tests verbatim (tests only)

- [x] 2.1 Create `apps/chat-api/src/publish/tests/publication-reader.service.spec.ts`. Copy the header helpers of `publish.service.spec.ts` that the moved blocks use (`TEST_BUCKET`, `okResponse`, `errResponse`, `makeCacheManager`). Its `makeService` builds `{ dialClient: { client: { getPublication: vi.fn(), getPublications: vi.fn() } }, cacheManager, service: new PublicationReaderService(…) }`. Wrap the moved code in `describe('PublicationReaderService', () => { beforeEach(() => { vi.restoreAllMocks(); }); … })`. Move `describe('getPublishHistory')` and `describe('getBucketPublications')` verbatim, comments included, and delete them from `publish.service.spec.ts`.
- [x] 2.2 Create `apps/chat-api/src/publish/tests/publication-reader-history.service.spec.ts`. Copy the helpers of `unpublish.service.spec.ts` that the moved blocks use (`TEST_BUCKET`, `TOOLSET_ID`, `okResponse`, `makeCacheManager`, plus any other the blocks reference). Its `makeService` keeps the source's `dialClient` mock shape (`createPublication`, `getPublications`) and builds the reader. Move the four blocks `PublishService.getPublishHistory with pending removals`, `… with approved removals`, `… list scope` and `… response shape` verbatim, with their leading comments. Rename only the class token in each top-level title to `PublicationReaderService.getPublishHistory …`. Delete the blocks from `unpublish.service.spec.ts`.
- [x] 2.3 Remove the imports and helpers that the two shrunken specs no longer use (`noUnusedLocals`). Do not touch any other line.
- [x] 2.4 Verification:
  - `TEST src/publish --reporter=json --outputFile=SCRATCH/b22-s2.json`. It must show 630 tests, all passing.
  - `NAMES SCRATCH/b22-before.json SCRATCH/b22-s2.json --map --only-moved` prints `30 30 SAME`, and `--only-kept` prints `600 600 SAME`.
  - `it` occurrences: 19 and 9 in the new files, 62 in `publish.service.spec.ts` (from 81) and 23 in `unpublish.service.spec.ts` (from 32).
  - Run each new file once on its own with `TEST <file>`.
  - `git diff --color-moved=zebra --stat` shows only moved lines apart from the headers, the factories and the renamed titles.
  - `TYPECHECK` and `LINT` on the four spec files.
  - `git diff --stat` lists no production file.
- [x] 2.5 Commit: `test(chat-api): move the publication reader cases into their own specs`. Put the `NAMES` output and the per-file line counts in the body.

## 3. Slice 3: `VersionStatusesService` injects the reader; wiring test

- [x] 3.1 In `apps/chat-api/src/publish/version-statuses.service.ts`, replace the `PublishService` import and the constructor field with `private readonly publicationReader: PublicationReaderService`, and call `this.publicationReader.getBucketPublications(…)`. `apps/chat-api/src/publish/tests/version-statuses.service.spec.ts` stays unedited (design D4).
- [x] 3.2 Remove the temporary `getBucketPublications` binding from `apps/chat-api/src/publish/publish.service.ts`. `grep -rn "getBucketPublications" apps/chat-api/src` must show only the reader, `version-statuses.service.ts`, the reader spec and `version-statuses.service.spec.ts`.
- [x] 3.3 Add the wiring test (design D5) to `apps/chat-api/src/publish/tests/publication-reader.service.spec.ts`, as `describe('PublishModule reader wiring')` with one `it` that describes the behaviour: `serves publish history and version statuses from one reader`.
- [x] 3.4 Verification:
  - `TEST src/publish`. It must show 631 tests, all passing.
  - `NAMES SCRATCH/b22-s2.json <after>` lists exactly one added name, the wiring test.
  - `TEST src/publish/tests/version-statuses.service.spec.ts src/publish/tests/publication-reader.service.spec.ts`.
  - `TYPECHECK` and `LINT` on the touched files.
  - `git diff origin/development --stat -- apps/chat-api/src/publish/publish.controller.ts apps/chat-api/src/publish/tests/version-statuses.service.spec.ts apps/chat-api/src/publish/tests/unpublish.controller.spec.ts apps/chat-api/src/publish/tests/org-unit-copy.controller.spec.ts` is empty.
  - `grep -rn "PublishService" apps/chat-api/src --include=*.ts` shows no injector other than `PublishController`.
- [x] 3.5 Commit: `chore(chat-api): inject the publication reader into VersionStatusesService`.

## 4. Close-out

- [x] 4.1 Check the proposal's acceptance criteria. Record the before and after line counts (design D8 table) and the test counts (630 → 631) in the PR description.
  - Lines (before -> after; target): `publish.service.ts` 1121 -> 827 (830), `publication-reader.service.ts` 321 (330), `publish-target.util.ts` 416 -> 439 (440), `tests/publish.service.spec.ts` 2274 -> 1679 (2277 after slice 1), `tests/unpublish.service.spec.ts` 933 -> 682 (936 after slice 1), `tests/publication-reader.service.spec.ts` 743, `tests/publication-reader-history.service.spec.ts` 282. Tests 630 -> 631. `PublishController`, `version-statuses.service.spec.ts` and `openapi.json` have no diff; only `PublishController` injects `PublishService`.
- [x] 4.2 Run the whole `chat-api` suite once with `TEST src` and compare with a base run. Only the wiring test is new. Any other difference must also appear on base.
  - `TEST src` on HEAD: 446 files, 10333 tests, 10332 passed. The one failure is `src/openapi/tests/user-usage-history-response.schema.spec.ts` (`UsageHistoryPeriod` `$ref` vs `allOf`); it fails alone too, and neither it nor anything it imports is in this branch's diff (environmental, Swagger version through the junction). A base run was not repeated, because checking out the base sources in the worktree was not permitted; `src/publish` is 630 -> 631 with only the wiring test added.
- [x] 4.3 OpenAPI: from `C:\tmp\b22`, run `npm run openapi && npm run openapi:check`, then `git diff --exit-code libs/chat-api-client`. While planning, the first step (`openapi-spec.ts` through `@swc-node/register`) exited 1 with no output on base in this worktree. If it does the same here, say so in the PR and rely on CI's `openapi` job, which also boots `AppModule` and so proves the real `PublishModule` DI. No diff is expected, because no controller or DTO changes.
  - `openapi-spec.ts` through `@swc-node/register` exits 1 with no output in this worktree, as on base, so byte identity is left to CI's `openapi` job. No controller or DTO file changed. Note: `npm run openapi` itself exits 0 but runs against `NX_WORKSPACE_ROOT_PATH` (the main checkout), so its output says nothing about this branch.
- [x] 4.4 `npm run validate:specs` and `npx openspec validate extract-publication-reader --strict`. `npm run spec:impact` (advisory) should list `publish-service-decomposition` and `project-unpublish-flow`, which this change covers with deltas, and possibly `catalog-publish-api` and `catalog-unpublish-api`. Their citations (`PublishService.getPublishHistory`, kept through the binding, and `PublishService.canUnpublish`, unmoved) stay true.
  - `validate:specs`: 498 specs, 0 errors (185 warnings, none new). `openspec validate --strict`: valid. `validate:docs`: passed. `spec:impact --base af3411a67` lists `catalog-publish-api`, `catalog-unpublish-api`, `publish-service-decomposition` (covered by a delta), `conversation-publish-api`, `conversation-share` and `dial-resource-path-encoding`; none cites a moved symbol, and `PublishService.getPublishHistory` (binding) and `PublishService.canUnpublish` stay true.
- [x] 4.5 Run the five-axis review (`code-review-and-quality` skill) on the branch diff.
  - Done: approve with comments, nothing blocking. Acted on: the wiring test now also asserts both reads run on the one resolved reader instance (`test(chat-api)` commit). Not acted on: the class-field binding order (accepted in D2, follow-up b), the verbose `Awaited<ReturnType<…>>` annotation (as D2 prescribes), and the bare `60 * 1000` history TTL (moved verbatim).
- [ ] 4.6 Leave `npm run verify:full`, `nx build chat-api` and the `openapi` job to CI on the PR, because they are not reliable in this junctioned worktree. Confirm each is green before merging.
  - Open: CI on the PR.
- [x] 4.7 Follow-ups, out of scope: add local refactoring-plan items for the publish-history cache-key scope (design Open Questions; a behaviour and spec change), for `PublishController` injecting the reader directly, and for moving `canUnpublish` or the unpublish flow to bring `publish.service.ts` below 800 lines.
  - Recorded (not implemented; the local refactoring plan is outside this worktree, so the items live here and in design Open Questions): (a) a `fix` change right after B22 for the unscoped publish-history cache key `publish-history:{entityType}:{entityId}` (`historyCacheKey`, `publication-reader.service.ts`, 60 s TTL): within the TTL any caller gets the first caller's history read from that caller's own bucket (folders, versions, display authors, `publishCredentials`) or an empty list; the fix adds the bucket to the key, decides how a publish/unpublish invalidates other callers' entries, and edits `catalog-publish-api`, `catalog-unpublish-api`, `application-publish-dependencies`, `project-unpublish-flow` and `publish-service-decomposition`; (b) `PublishController` injects `PublicationReaderService` directly and `PublishService` drops the `getPublishHistory` binding (controller plus its three controller specs); (c) move `canUnpublish` or the unpublish flow out of `PublishService` to bring it under 800 lines (827 today).
