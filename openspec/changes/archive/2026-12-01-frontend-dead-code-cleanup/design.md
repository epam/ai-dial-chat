# Design

## Context

Refactoring plan item F21 (P3) comes from the 2026-11-30 audit, which used Knip
6.44. The audit listed one unused file, three unused exports and about 16 unused
enum members in the frontend. This change removes the ones that really are
dead. It changes no behaviour. Its closest precedent is the archived B19
hygiene change, `openspec/changes/archive/2026-11-30-chat-api-dependency-cleanup`,
which also re-verified each audit finding before acting on it and corrected the
specs and docs that the removals made untrue.

Knip runs through two scripts in `package.json`:

- `npm run knip`: `knip --preprocessor ./tools/knip/drop-root-manifest-repeats.mjs`
- `npm run knip:production`: the same command with `--production`

Both were run with `-- --include files,exports,enumMembers --no-progress` on
`origin/development` `ea7ade506`. The baseline counts were:

| Mode | Unused files | Unused exports | Unused enum members |
| --- | --- | --- | --- |
| comprehensive | 1 | 229 | 18 |
| `--production` | 1274 | 364 | 22 |

After this change, the expected comprehensive counts are 0 / 226 / 15, from
removing `createToolset`, `signOutOfflineCredentials` and `getRootTokenKeys`,
and `TypeLabel`, `ConversationPanelWidth` and `Step`. The expected production
counts are 1273 / 362 / 19. The lib export is hidden there by the lib-wide gap. `knip.ts` warns never to run `knip --fix`,
because an export that the monorepo does not import can still be public API of
a published lib.

## Goals / Non-Goals

**Goals:**

- Remove every audit item that the evidence below shows to be dead.
- Keep every audit item that is in use, and record why.
- Leave no main spec, README or doc describing a removed symbol as current.

**Non-Goals:**

- The items listed in `proposal.md` "Non-goals", which include the monaco
  dependencies, `ApiEndpoints.MODELS`, the Knip `--production` lib-wide gap,
  file-local exports, `@nx/devkit`, and `ButtonsI18nKeys.Apply`/`Clear`.
- Tuning Knip, such as ignore rules for the `UsageI18nKeys` false positives.
  See "Open questions".

## Verified findings

The `git grep` searches cover the whole repo except
`openspec/changes/archive/**`, which is history. That includes code, tests,
`docs/`, `openspec/specs/`, `scripts/`, `tools/` and every README. "Knip" means
the comprehensive run. "Knip prod" means `--production`. In production mode
Knip reports every `libs/*` file as unused (the known config gap), so a lib
export never shows up there on its own.

### 1. `apps/chat/src/utils/session-storage.ts`: dead, delete it

- A 26-line file with three `try/catch` wrappers: `getFromSessionStorage`,
  `setToSessionStorage` and `removeFromSessionStorage`.
- `git grep -n "session-storage"` finds no import. The only hits are spec prose
  in `overlay-provider-auth-ui-mode` and `spa-auth-session` that says
  "session-storage" in the generic sense and does not name this file.
  `git grep` for the three function names finds only the file itself.
- It has no test file. Knip and Knip prod both list it under "Unused files".
- History: the file arrived with the onboarding-tour prototype (`9d8f46618a`).
  Its only consumer (`OnboardingHints`) stopped importing it in the QA rework
  `8a86f49764` (#9933), and the file was left behind.

### 2. `createToolset` in `apps/chat/src/server-api/toolsets.ts`: dead, remove it

- `git grep -nw createToolset` outside `apps/chat-api` and the generated client
  finds these callers:
  - `apps/chat/src/pages/ApplicationEditor/toolset/ToolsetApplicationEditor.tsx`
    calls `toolsetsApi.createToolset(...)` on the generated-client instance from
    `apps/chat/src/server-api/api-client.ts`, not the wrapper.
  - `libs/chat-hooks/src/catalog/resource-save-adapters.ts` calls the same
    method on a client that the host passes in.
  - The `createToolset` label field of `useCatalogEditNavigation` and
    `CatalogView.tsx` is a translated string and is unrelated.
- Tests: `apps/chat/src/server-api/tests/toolsets.api.spec.ts` imports only
  `getToolset` and `listToolsets`. `toolsetDefinition.spec.tsx` mocks
  `api-client`'s `toolsetsApi.createToolset`, which is the generated method and
  not the wrapper. No `vi.mock('…/server-api/toolsets')` factory names
  `createToolset`. So no test case goes with it.
- Knip and Knip prod list it, and so does Knip's `toolsetsApi` namespace view.
- Its `CreateToolsetBodyDto` type import becomes unused. Remove that too, or
  `noUnusedLocals` and lint fail.
- Specs: `toolset-write-api` says callers use `createToolset` "through
  `apps/chat/src/server-api`". That stays true through `api-client.ts`. The
  `catalog-toolsets`, `toolset-listing`, `toolset-lookup` and
  `catalog-shared-with-me` specs cite `server-api/toolsets.ts` only for
  `listToolsets`/`getToolset`, which stay. `prompts-frontend-api` and
  `client-channel-protocol` cite the file as a shape model, and it keeps that
  shape.

### 3. `signOutOfflineCredentials` in `apps/chat/src/server-api/offline-credentials.ts`: dead, remove it

- Sign-out runs in `libs/chat-hooks/src/offline-credentials/useOfflineCredentialsAuth/useOfflineCredentialsAuth.ts`,
  which calls `offlineCredentialsClient.signOutOfflineCredentials()`. The app
  passes the configured `offlineCredentialsApi` from `api-client.ts` in from
  `apps/chat/src/hooks/offlineCredentials/useOfflineCredentialsAuth.ts` and from
  `ApplicationCredentials.tsx`.
- `git grep signOut -- apps/chat/src` finds only `signOutExternalService`, which
  is a different domain. The only `vi.mock('…/server-api/offline-credentials')`
  factories (`ToolsetAuthCallback.spec.tsx`, `useExternalServiceLogin.spec.ts`)
  mock `signInOfflineCredentials`/`getOfflineCredentials`. No test goes with it.
- Knip and Knip prod list it.
- Specs: `offline-credentials` "Offline-credentials signout endpoint" and
  "Offline-credentials generated client" say the frontend goes "through the
  thin wrapper in `apps/chat/src/server-api/offline-credentials.ts`". That was
  already untrue for sign-out, so both requirements are MODIFIED (Decision 2).
  `settings-extensions` and `scheduled-tasks-offline-credentials-signout` cite
  the `signOutOfflineCredentials()` call, which still happens on the generated
  client, so they stay true. `libs/chat-hooks/README.md` already describes the
  host-configured client.

### 4. `getRootTokenKeys` in `libs/publish-panel/src/utils/folder-destination.ts`: dead, remove it

- `git grep -n getRootTokenKeys` finds only its definition.
- `libs/publish-panel/src/index.ts` does not re-export it, and the
  `package.json` `exports` map has only `.`, `./package.json` and
  `./styles.css`, so no host can reach it.
- `libs/publish-panel/src/utils/tests/folder-destination.spec.ts` imports
  `buildRootedFolderTree`, `fromRootedPath`, `joinRootedKeys`,
  `splitRootedKeys` and `toRootedPath`, but not `getRootTokenKeys`. No test
  goes with it.
- Knip lists it. Knip prod does not, because of the lib-wide gap.
- `toRootToken`, which Knip also lists as an unused *export*, stays: the
  module's other helpers call it. Dropping its `export` keyword is a file-local
  export clean-up and out of scope.
- README, `index.ts`, manifest and install matrix are unchanged, because the
  public API is unchanged.

### 5. `ScheduledTasksI18nKeys.TypeLabel` and `scheduledTasks.typeLabel`: dead, remove both

- `git grep "ScheduledTasksI18nKeys.TypeLabel"` finds nothing.
  `git grep "scheduledTasks.typeLabel"` finds the enum, `en.json` and one test:
  `ScheduledTaskDeleteModal.spec.tsx` "identifies the task by name only,
  without a type label", which asserts that the key is not rendered. That test
  stays and still guards the behaviour.
- `ScheduledTaskDeleteModal.tsx` passes no `typeLabel` to
  `ScheduledTaskDeleteConfirmation`. The lib prop stays optional and keeps its
  own tests with a literal value.
- No `libs/*` key constant (`*_I18N_KEYS`) contains the string. `en.json` is the
  only file in `apps/chat/src/i18n/locales/`, so only it loses the key.
- Spec: `scheduled-task-detail-page` "Detail page strings flow through
  react-i18next" has a scenario that says `en.json` contains
  `scheduledTasks.typeLabel`. `validate:specs` would fail once the key is gone,
  because the `scheduledTasks` namespace exists. So the requirement is MODIFIED
  (Decision 2). The `ScheduledTaskDeleteConfirmation` requirement in the same
  spec mentions a host-supplied `typeLabel` *prop* and cites no key, so it stays.
- Knip and Knip prod list the member.

### 6. `StorageKey.ConversationPanelWidth`: dead, remove it

- `git grep "conversationPanelWidth\|ConversationPanelWidth"` finds only the
  enum member. The last reader, `useLocalStorage(StorageKey.ConversationPanelWidth, 325)`
  in `ConversationPanelView.tsx`, was removed in `f5ba910114` (Jul 2026).
- Nothing iterates `StorageKey` (`Object.values(StorageKey)` and similar give
  no hit). `public/theme-init.js` reads only `theme`/`themeColors`.
- Knip and Knip prod list it.

### 7. `ToolsetEditorQuery.Step`: dead, remove it

- `git grep "ToolsetEditorQuery.Step"` finds only archived changes. The archived
  `2026-09-03-editor-builder-lib` task 7.2 says the member was removed, but it
  was not.
- Knip and Knip prod list it.
- Review follow-up: without `Step`, `ToolsetEditorQuery.Id = 'id'` only
  duplicated the shared `EditorQuery.Id` (`apps/chat/src/types/editor-query.ts`),
  and `CatalogView.tsx` mixed both for the same `id` parameter. The four call
  sites (`CatalogView.tsx`, `customAppDefinition.tsx`, `toolsetDefinition.tsx`,
  `ToolsetApplicationEditor.tsx`) now use `EditorQuery.Id`, and the former
  `apps/chat/src/constants/toolsets.ts` is deleted. The URL parameter name does
  not change. The `application-editor-registry`, `custom-app-editor` and
  `chat-hooks-oauth-popup-flow` specs cite `EditorQuery.Id` instead.

### 8. `UsageI18nKeys` members: used, keep them

- Knip lists 9 members: `UnlimitedProgressAriaLabel`, `ProgressAriaLabel`,
  `ResetsAtLabel`, `ResetsAtAriaLabel`, `SpentLabel`, `FollowsCostLimitLabel`,
  `FollowsCostLimitAriaLabel`, `OverallCostLimitRunningLowTooltip` and
  `OverallCostLimitReachedTooltip`. Knip prod adds 4 that only specs reference:
  `ApplicationTypeLabel`, `IncludesCalledModelsLabel`, `BudgetsAllModels` and
  `BudgetsCoveredModels`. That makes 13, which matches the audit's "11–13".
- No app code reads them as `UsageI18nKeys.X`. Their key strings are still
  translated at runtime: `libs/chat-hooks` passes them to the host `t()`
  through `USAGE_DATA_I18N_KEYS` (`src/usage/map-usage-data-to-dashboard.ts`),
  `USAGE_MODEL_LIMITS_I18N_KEYS` (`src/usage/map-user-usage-to-model-limits.ts`)
  and `USAGE_RESET_I18N_KEYS` (`src/usage/usage-reset-time.ts`).
  `UsageLimitsControl.spec.tsx` asserts the rendered `usage.resetsAtLabel`.
- The specs require the mirror. `usage-data-hook` says `USAGE_DATA_I18N_KEYS`
  reuses "the exact same … path strings `UsageI18nKeys` declares".
  `usage-model-limits` says the keys are "defined in `en.json`, mirrored in
  `UsageI18nKeys`, and listed in `USAGE_MODEL_LIMITS_I18N_KEYS`".
  `.claude/rules/all-ts.md` requires an enum member for every `en.json` key.
- Verdict: these are Knip false positives. Removing the members would break the
  pairing rule and the two specs, and the `en.json` keys could not be removed in
  any case.

## Decisions

### Decision 1: Remove by hand and verify every removal

Delete each item by hand and never run `knip --fix`. Each slice is checked
with `git grep` (no references remain), the affected Vitest specs, ESLint on
the touched files, and a typecheck. The typecheck is the real guard. Under
`noUnusedLocals`, a removed export that something still used fails with
`TS2305`/`TS2339`.

*Alternative:* trust Knip alone. Rejected, because Knip misses string-key
consumers, which item 8 proves.

### Decision 2: Spec deltas follow B19

B19 added one requirement because none of its main specs cited what it
removed. Here two main specs do cite removed items, so the honest delta is to
MODIFY those requirements rather than invent a new one:

- `offline-credentials`: two requirements now describe the real sign-out path,
  the configured generated client passed into the `chat-hooks` hook, and say
  the wrapper module exports only `getOfflineCredentials` and
  `signInOfflineCredentials`. A new scenario pins that.
- `scheduled-task-detail-page`: the delete-keys scenario drops
  `scheduledTasks.typeLabel` and states that the dialog shows the name only.

Both main specs pass `openspec validate <name> --type spec` on base, so no
pre-fix task is needed. Removing items 1, 2, 4, 6 and 7 changes no requirement
text, so they get no delta.

*Alternative:* an ADDED "no dead code" requirement in a conventions
capability. Rejected, because no such capability exists, and a requirement that
no tool enforces would be an untestable promise.

### Decision 3: Leave orphaned `localStorage` data alone

Browsers that stored `conversationPanelWidth` before July 2026 still hold the
value. Nothing has read it since `f5ba910114`, so removing the enum member
changes no runtime behaviour. A one-off `localStorage.removeItem` would be new
behaviour, for a value of a few bytes, and the app has no stale-key cleanup
mechanism to add it to.

*Alternative:* add a cleanup on startup. Rejected as scope creep with no user
benefit.

### Decision 4: One commit per area

- `chore(chat)`: the unused `session-storage.ts` and the unused server-api
  wrappers (items 1–3), plus the `offline-credentials` spec delta.
- `chore(chat)`: the unused enum members and the `scheduledTasks.typeLabel`
  key (items 5–7).
- `chore(publish-panel)`: `getRootTokenKeys` (item 4).

These are `chore` because the PR-title check rejects `refactor`. The OpenSpec
artifacts go in a first `chore(openspec)`-style commit, or with the first
slice, whichever the PR flow prefers.

## Risks / Trade-offs

- [A dynamic or string-based consumer that `git grep` misses] → Every removed
  name was searched as a bare word, and every removed key as its full dotted
  string. The typecheck and the full Vitest run in CI catch static uses.
- [The publish-panel change is invisible to local `apps/chat` specs] →
  In this worktree, `node_modules` is a junction to the main checkout, so
  `apps/chat` Vitest resolves `@epam/ai-dial-publish-panel` to the main
  checkout's source and not to the edited one. `apps/chat` imports nothing that
  was removed, but only CI proves that end to end. The publish-panel slice is
  verified with the lib's own specs and a worktree-local typecheck, which
  resolves through `tsconfig.base.json` paths to the worktree's `libs/`.
- [Spec drift elsewhere] → `npm run validate:specs` fails on a cited
  translation key that no longer exists. Of the removed items, only
  `scheduledTasks.typeLabel` is cited, and its delta removes the citation. The
  delta takes effect only on sync or archive. A dry run of
  `checkSpec` from `scripts/validate-spec-references.mjs`, with the key deleted
  from an in-memory `en.json`, reports exactly one error on the current main
  spec (`translation key scheduledTasks.typeLabel is not in …en.json`) and none
  on either delta file. tasks.md therefore syncs each delta into its main spec
  in the same commit that removes the code. A later `openspec archive`
  re-applies the same MODIFIED text, so archiving stays a no-op.

## Migration Plan

None. Nothing user-visible or persisted changes. Rollback is `git revert` of
the slice commits.

## Open questions

- **`ButtonsI18nKeys.Apply` / `ButtonsI18nKeys.Clear`.** Knip now reports both
  as unused (the audit did not list them). `openspec/specs/catalog-mobile-browse-settings/spec.md`
  says `CatalogView` translates its sheet with them, but no code uses them.
  Either the sheet regressed to other keys or the spec is stale. The owner of the
  mobile browse-settings sheet should decide. Out of scope here.
- **Knip noise from `UsageI18nKeys`.** Should `knip.ts` ignore enum members
  whose keys are consumed through `chat-hooks` key constants? For example, an
  `ignoreMembers` entry, or a JSDoc tag that Knip honours. Out of scope here.
- **Root `@monaco-editor/react` and `monaco-editor`.** No import was found in
  the audit. Needs owner confirmation that no runtime or worker loads them by
  name.
- **`ApiEndpoints.MODELS`** in `apps/chat/src/server-api/base.ts`. Needs
  owner confirmation before removal, because `base.ts` is legacy/infrastructure
  support.
- **Also out:** the Knip `--production` lib-wide config gap, file-local exports
  such as `toRootToken`, and the unlisted `@nx/devkit`.
