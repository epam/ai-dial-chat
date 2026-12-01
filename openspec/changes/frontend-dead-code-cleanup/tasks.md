# Tasks

**Slicing strategy: vertical, one area per slice.** Each slice removes one
group of dead code, syncs the spec delta that the removal makes necessary, and
proves the removal with `git grep`, the affected specs, ESLint, a typecheck and
Knip. Slices 2–4 do not depend on each other. Do slice 1 first.

**Worktree rules for every task.** Work in the worktree root
(`cd /C/tmp/f21`, using `C:` paths for Vitest). `node_modules` is a junction to
the shared main checkout: never delete it, and never run
`npm install`/`ci`/`uninstall`. This change needs no lockfile edit. Do not run
`knip --fix`. Commit only your own paths with `git commit -- <paths>`, and use
the `chore(...)` type, because the PR-title check rejects `refactor`. Follow
the `lean-verification` skill for output size.

**Typecheck recipe (T).** Nx typecheck is unreliable in a junctioned worktree,
so use a throwaway config in the session scratchpad,
`C:\Users\PALINA~1\AppData\Local\Temp\claude\3435ff383a8556b9\a288437a-62a5-487b-b273-e64431bdd926\scratchpad\tsconfig.f21-<project>.json`:

- `apps/chat`: `"extends": "C:/tmp/f21/apps/chat/tsconfig.spec.json"`, plus
  `"compilerOptions": { "noEmit": true, "composite": false, "rootDir": "C:/tmp/f21" }`,
  `"include": ["C:/tmp/f21/apps/chat/src/**/*.ts", "C:/tmp/f21/apps/chat/src/**/*.tsx"]`
  and `"references": []`.
- `libs/publish-panel`: the same, extending
  `C:/tmp/f21/libs/publish-panel/tsconfig.spec.json` and including
  `C:/tmp/f21/libs/publish-panel/src/**/*.ts` and `C:/tmp/f21/libs/publish-panel/src/**/*.tsx`.

Run `npx tsc -p <that file>` from `C:\tmp\f21`. **Coverage proof:** add
`--listFilesOnly` once and confirm the list contains a `tests/*.spec.ts(x)`
file from the project. The includes take in both source and spec files.
**Filter:** pipe the output through `grep -E "<touched paths>|TS2305|TS2339|TS2724"`,
because the base may carry unrelated errors from the junctioned
`node_modules`. Compare against a run on the unmodified base when in doubt.
Delete the throwaway config afterwards.

## 1. Freshness check

- [x] 1.1 On the current HEAD, re-run the searches from design.md "Verified
      findings":
      `git grep -nw -e getFromSessionStorage -e setToSessionStorage -e removeFromSessionStorage -e getRootTokenKeys -e signOutOfflineCredentials -- apps/chat libs/publish-panel`,
      `git grep -n "session-storage'" -- apps libs`,
      `git grep -nE "ScheduledTasksI18nKeys\.TypeLabel|scheduledTasks\.typeLabel|ConversationPanelWidth|conversationPanelWidth|ToolsetEditorQuery\.Step" -- ':!openspec/changes'`,
      and `git grep -nw createToolset -- apps/chat/src` (expect only
      `toolsetsApi.createToolset` on the `api-client` instance, the label
      field, and the wrapper definition).
      **Verify:** the hits match design.md items 1–7. If a new real consumer
      appears, drop that item from the change and update proposal.md and
      design.md before continuing.

## 2. Server-api wrappers and the unused session-storage file — `chore(chat)`

- [x] 2.1 Delete `apps/chat/src/utils/session-storage.ts`.
- [x] 2.2 In `apps/chat/src/server-api/toolsets.ts`, remove `createToolset`
      and the `CreateToolsetBodyDto` type import that only it uses.
- [x] 2.3 In `apps/chat/src/server-api/offline-credentials.ts`, remove
      `signOutOfflineCredentials`. Keep `getOfflineCredentials` and
      `signInOfflineCredentials`, and keep the `OfflineCredentialsAuthResultDto`
      import, which `signInOfflineCredentials` still uses.
- [x] 2.4 Sync the `offline-credentials` delta into
      `openspec/specs/offline-credentials/spec.md`: replace the
      "Offline-credentials signout endpoint" and "Offline-credentials generated
      client" requirement blocks with the MODIFIED blocks from
      `openspec/changes/frontend-dead-code-cleanup/specs/offline-credentials/spec.md`,
      by hand or with the `openspec-sync-specs` skill.
      **Verify:** `openspec validate offline-credentials --type spec`.
- [x] 2.5 Verification:
      - `git grep -nw -e signOutOfflineCredentials -- apps/chat/src` is empty,
        and `git grep -n "createToolset = " -- apps/chat/src` is empty.
      - `cd C:/tmp/f21/apps/chat && npx vitest run src/server-api/tests/toolsets.api.spec.ts src/pages/ApplicationEditor/tests/toolsetDefinition.spec.tsx src/pages/ToolsetAuthCallback/tests/ToolsetAuthCallback.spec.tsx src/hooks/externalServices/tests/useExternalServiceLogin.spec.ts src/components/ApplicationCredentials/tests/ApplicationCredentials.spec.tsx src/components/CatalogView/tests/CatalogView.spec.tsx src/context/tests/DeploymentsContext.spec.tsx`
        passes. These are every spec that imports or mocks the two wrapper
        modules.
      - `npx eslint apps/chat/src/server-api/toolsets.ts apps/chat/src/server-api/offline-credentials.ts`.
      - Typecheck (T) for `apps/chat`, with no error in the touched files and
        no `TS2305` naming a removed export.
- [x] 2.6 Commit: `chore(chat): remove the unused session-storage helper and server-api wrappers`,
      with the three source paths, `openspec/specs/offline-credentials/spec.md`
      and `openspec/changes/frontend-dead-code-cleanup/` (the change artifacts
      go in this first commit).

## 3. Unused enum members and translation key — `chore(chat)`

- [x] 3.1 Remove `TypeLabel` from `apps/chat/src/constants/i18n-keys/scheduled-tasks.ts`,
      and remove the `"typeLabel": "Scheduled task"` entry directly under
      `scheduledTasks` in `apps/chat/src/i18n/locales/en.json`. `en.json` is
      the only locale file (`ls apps/chat/src/i18n/locales/`). If another locale
      has appeared, remove the key there too. Keep the JSON valid and formatted
      (`npx prettier --check apps/chat/src/i18n/locales/en.json`).
- [x] 3.2 Remove `ConversationPanelWidth` from `apps/chat/src/types/storage-key.ts`.
      Add no `localStorage` cleanup (design.md Decision 3).
- [x] 3.3 Remove `Step` from `ToolsetEditorQuery` in `apps/chat/src/constants/toolsets.ts`.
- [x] 3.4 Do **not** touch `UsageI18nKeys` or `ButtonsI18nKeys` (design.md
      item 8 and "Open questions").
- [x] 3.5 Sync the `scheduled-task-detail-page` delta into
      `openspec/specs/scheduled-task-detail-page/spec.md`: replace the "Detail
      page strings flow through react-i18next" block with the MODIFIED block
      from the change. This must be in the same commit as 3.1, or
      `npm run validate:specs` fails on the cited key (design.md "Risks").
      **Verify:** `openspec validate scheduled-task-detail-page --type spec`.
- [x] 3.6 Verification:
      - `git grep -nE "ScheduledTasksI18nKeys\.TypeLabel|scheduledTasks\.typeLabel|StorageKey\.ConversationPanelWidth|ToolsetEditorQuery\.Step" -- apps libs openspec/specs docs`
        lists only `ScheduledTaskDeleteModal.spec.tsx` (its negative
        assertion, which stays) and the historical sentence in the synced spec.
      - `cd C:/tmp/f21/apps/chat && npx vitest run src/components/ScheduledTaskDeleteModal/tests/ScheduledTaskDeleteModal.spec.tsx src/components/CatalogView/tests/CatalogView.spec.tsx src/pages/ApplicationEditor/tests/toolsetDefinition.spec.tsx src/i18n/tests/url-preselection-keys.spec.ts`
        passes. Add any spec that `git grep -l "StorageKey\b\|ToolsetEditorQuery\b" -- 'apps/chat/src/**/tests/*'`
        lists.
      - `npx eslint apps/chat/src/constants/i18n-keys/scheduled-tasks.ts apps/chat/src/types/storage-key.ts apps/chat/src/constants/toolsets.ts`.
      - Typecheck (T) for `apps/chat`.
      - `npm run validate:specs` passes.
- [x] 3.7 Commit: `chore(chat): remove unused enum members and the scheduledTasks.typeLabel key`,
      with the four source paths and `openspec/specs/scheduled-task-detail-page/spec.md`.

## 4. publish-panel internal helper — `chore(publish-panel)`

- [x] 4.1 Remove `getRootTokenKeys` and its JSDoc from
      `libs/publish-panel/src/utils/folder-destination.ts`. Keep `toRootToken`,
      because the other helpers use it, and do not change its `export` (that is
      file-local cleanup, out of scope). Leave `src/index.ts`, `README.md` and
      `package.json` unchanged, because the public API is unchanged.
- [x] 4.2 Architecture guard: the diff only deletes code, and adds no import,
      host knowledge (`/api` paths, generated client, app context, storage,
      env, routing) or user-visible string to the lib.
- [x] 4.3 Verification:
      - `git grep -nw getRootTokenKeys` is empty.
      - `cd C:/tmp/f21/libs/publish-panel && npx vitest run src/utils/tests/folder-destination.spec.ts src/components/SaveToFolderPanel`
        passes.
      - `npx eslint libs/publish-panel/src/utils/folder-destination.ts`.
      - Typecheck (T) for `libs/publish-panel`.
      - Note in the PR that the `apps/chat` specs resolve
        `@epam/ai-dial-publish-panel` through the `node_modules` junction to the
        main checkout, so only CI runs the app specs against this edit.
        `apps/chat` never imported the removed helper.
- [x] 4.4 Commit: `chore(publish-panel): remove the unused getRootTokenKeys helper`,
      with that one path.

## 5. Close

- [x] 5.1 Run `npm run knip -- --include files,exports,enumMembers --no-progress`
      and `npm run knip:production -- --include files,exports,enumMembers --no-progress`.
      **Verify:** neither lists `apps/chat/src/utils/session-storage.ts`,
      `createToolset`, `signOutOfflineCredentials`, `TypeLabel`,
      `ConversationPanelWidth` or `Step`, and the comprehensive run no longer
      lists `getRootTokenKeys`. The `UsageI18nKeys` and `ButtonsI18nKeys`
      reports are unchanged and no new finding appears. Compare with the base
      counts recorded in design.md: comprehensive, 1 unused file and 18 unused
      enum members; production, 22 unused enum members.
- [x] 5.2 `npm run validate:specs` (no errors), `npm run validate:docs`,
      `npm run spec:impact` (advisory, read the output),
      `openspec validate frontend-dead-code-cleanup --strict`, and
      `openspec validate offline-credentials --type spec` /
      `openspec validate scheduled-task-detail-page --type spec`. There is no
      dedicated i18n validation script in `package.json`. The typecheck and
      `validate:specs` cover key/enum consistency.
- [x] 5.3 Leave `npm run verify:full` to the PR's CI, and say so in the PR
      description, together with the junction note from 4.3.

## 6. Follow-ups (not in this change)

- [x] 6.1 Record the design.md "Open questions" in the local refactoring plan:
      `ButtonsI18nKeys.Apply`/`Clear` against the
      `catalog-mobile-browse-settings` spec, the Knip ignore for the
      `UsageI18nKeys` mirror members, the monaco dependencies,
      `ApiEndpoints.MODELS`, the Knip `--production` lib-wide gap, file-local
      exports such as `toRootToken`, and `@nx/devkit`.
      **Verify:** the items exist in the plan. No code changes.

## Typecheck recipe correction (applied during slices 2–3)

The scratchpad config above does not check anything: from outside the repo `tsc` cannot resolve the `types` entries (TS2688), and the inherited `declarationMap`/`emitDeclarationOnly` options without `declaration` are config errors (TS5069), so no file error is reported. The working config is the git-ignored `apps/chat/out-tsc/tsconfig.typecheck.json` (and `libs/publish-panel/out-tsc/...`): `extends: ../tsconfig.spec.json`, `include: ../src/**/*.ts(x)`, `references: []`, `noEmit`, `composite: false`, `declaration: false`, `declarationMap: false`, `emitDeclarationOnly: false`. A deliberate `TS2322` in a probe file is reported. After slices 2 and 3, `apps/chat` has no error; the only output is `TS6196` in the main checkout's generated client, which the junction resolves.
