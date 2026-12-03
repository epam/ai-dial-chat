# Proposal

## Why

The 2026-11-30 refactoring audit (plan item F21, P3, Knip 6.44) listed frontend
code that nothing reaches: one file, three exports and about 16 enum members.
Dead code costs little on its own. It does mislead, though. A reader who finds
`createToolset` in `apps/chat/src/server-api/toolsets.ts` assumes toolset
creation goes through it, when it goes through the generated client instead.
Two main specs also describe a wrapper or a translation key that no code uses.
The cleanup is cheap while the list is short and fully verified.

## Problem

Every finding was re-verified on `origin/development` (`ea7ade506`) with
`git grep` over code, tests, docs, scripts, tools and `openspec/specs`, and
with both Knip modes. `design.md` "Verified findings" holds the evidence for
each item. Summary:

| Item | Where | Verdict |
| --- | --- | --- |
| `session-storage.ts` (whole file) | `apps/chat/src/utils/` | Dead. No importer, no spec, no doc. |
| `createToolset` | `apps/chat/src/server-api/toolsets.ts` | Dead. `ToolsetApplicationEditor` calls `toolsetsApi.createToolset` from `api-client.ts`, and catalog saves go through `libs/chat-hooks/src/catalog/resource-save-adapters.ts`. No test covers the wrapper. |
| `signOutOfflineCredentials` | `apps/chat/src/server-api/offline-credentials.ts` | Dead. Sign-out runs in `useOfflineCredentialsAuth` (`libs/chat-hooks`), which gets the configured `offlineCredentialsApi` instance from `apps/chat/src/hooks/offlineCredentials/useOfflineCredentialsAuth.ts`. No test covers the wrapper. The `offline-credentials` spec still names the wrapper. |
| `getRootTokenKeys` | `libs/publish-panel/src/utils/folder-destination.ts` | Dead. It is not re-exported from `src/index.ts`, the package has no deep `exports`, and `folder-destination.spec.ts` does not test it. |
| `ScheduledTasksI18nKeys.TypeLabel` + `scheduledTasks.typeLabel` | `apps/chat/src/constants/i18n-keys/scheduled-tasks.ts`, `en.json` | Dead. The delete dialog shows the task without a type label, and `ScheduledTaskDeleteModal.spec.tsx` asserts that. A `scheduled-task-detail-page` scenario still says `en.json` contains the key. |
| `StorageKey.ConversationPanelWidth` | `apps/chat/src/types/storage-key.ts` | Dead since `f5ba910114` (Jul 2026). Nothing reads or writes `conversationPanelWidth`. |
| `ToolsetEditorQuery.Step` | `apps/chat/src/constants/toolsets.ts` | Dead. The archived `2026-09-03-editor-builder-lib` change planned its removal (task 7.2) but left the member behind. |
| 13 `UsageI18nKeys` members | `apps/chat/src/constants/i18n-keys/usage.ts` | **Used, so kept.** No app code reads them through the enum, but `libs/chat-hooks` passes the same key strings to `t()` (`USAGE_DATA_I18N_KEYS`, `USAGE_MODEL_LIMITS_I18N_KEYS`, `USAGE_RESET_I18N_KEYS`). The `usage-data-hook` and `usage-model-limits` specs require `UsageI18nKeys` to mirror those keys, and `.claude/rules/all-ts.md` pairs every `en.json` key with an enum member. These are Knip false positives. |

## Solution

Delete the dead file, exports and enum members by hand, together with the
`scheduledTasks.typeLabel` key in `en.json`, which is the only locale file.
Correct the two specs that still describe the removed wrapper and key. Every
other spec and doc stays true. Do not run `knip --fix`, as `knip.ts` warns.

## What Changes

- Delete `apps/chat/src/utils/session-storage.ts`.
- `apps/chat/src/server-api/toolsets.ts`: remove `createToolset` and its now
  unused `CreateToolsetBodyDto` type import.
- `apps/chat/src/server-api/offline-credentials.ts`: remove
  `signOutOfflineCredentials`. `getOfflineCredentials` and
  `signInOfflineCredentials` stay.
- `libs/publish-panel/src/utils/folder-destination.ts`: remove
  `getRootTokenKeys`. The private `toRootToken` helper stays, because
  `buildRootedFolderTree`, `joinRootedKeys` and the other helpers use it.
  Nothing is removed from the package's public API, so its README does not change.
- `apps/chat/src/constants/i18n-keys/scheduled-tasks.ts`: remove `TypeLabel`.
  `apps/chat/src/i18n/locales/en.json`: remove `scheduledTasks.typeLabel`.
- `apps/chat/src/types/storage-key.ts`: remove `ConversationPanelWidth`.
- `apps/chat/src/constants/toolsets.ts`: remove `ToolsetEditorQuery.Step`.
  Without it the remaining `Id` duplicated `EditorQuery.Id`, so review
  follow-up replaced its four call sites with `EditorQuery.Id` and deleted the
  file (`design.md` §7).
- No test case is deleted: no test covers any removed export. The one test that
  names `scheduledTasks.typeLabel` (`ScheduledTaskDeleteModal.spec.tsx`) checks
  that the key is not rendered. It stays valid and keeps guarding that.

## Non-goals

- The 13 `UsageI18nKeys` members above (kept, see Problem).
- `ButtonsI18nKeys.Apply` / `Clear`, which Knip reports as unused now. The
  `catalog-mobile-browse-settings` spec says `CatalogView` uses them, so the
  code or the spec is wrong. That needs an owner decision (`design.md` "Open
  questions").
- Root `@monaco-editor/react` and `monaco-editor` dependencies, and
  `ApiEndpoints.MODELS` in `apps/chat/src/server-api/base.ts`. Both need owner
  confirmation.
- The `--production` Knip config gap that reports every lib file as unused,
  file-local exports, and the unlisted `@nx/devkit`.
- Knip findings outside the F21 list (`apps/chat-api`, `libs/celebrations` and
  other constants).

## Alternatives considered

- **Also remove the unused `UsageI18nKeys` members and keep their `en.json`
  keys**: rejected. That breaks the enum-key pairing rule and two specs, and
  `en.json` keys that `chat-hooks` passes to `t()` must stay anyway.
- **Keep `signOutOfflineCredentials` so the wrapper matches the spec**:
  rejected. An unused wrapper keeps a false trail. The spec should describe the
  real call path, which is the configured generated client passed into the
  `chat-hooks` hook.
- **Keep `scheduledTasks.typeLabel` for a possible future type label**:
  rejected. Dead keys cost translators work, and adding one back is a one-line
  change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `offline-credentials`: MODIFIED "Offline-credentials signout endpoint" and
  "Offline-credentials generated client". The frontend calls
  `signOutOfflineCredentials` on the configured `OfflineCredentialsApi`
  instance that `apps/chat` passes into `useOfflineCredentialsAuth`
  (`@epam/ai-dial-chat-hooks`), not through a wrapper in
  `apps/chat/src/server-api/offline-credentials.ts`. That file keeps only
  `getOfflineCredentials` and `signInOfflineCredentials`.
- `scheduled-task-detail-page`: MODIFIED "Detail page strings flow through
  react-i18next". The delete-keys scenario no longer lists
  `scheduledTasks.typeLabel`, and it states that the dialog shows no type label.

Following the B19 precedent
(`openspec/changes/archive/2026-11-30-chat-api-dependency-cleanup`), the
other removals change no requirement, so they get no delta. No main spec cites
`session-storage.ts`, `createToolset` in `server-api/toolsets.ts`,
`getRootTokenKeys`, `ConversationPanelWidth` or `ToolsetEditorQuery.Step`.
`openspec/specs/toolset-write-api/spec.md` says callers use the normal
`createToolset` method "through `apps/chat/src/server-api`". That stays true,
because `ToolsetApplicationEditor` uses `toolsetsApi` from
`apps/chat/src/server-api/api-client.ts`.

## Impact

- **Code:** `apps/chat` (one file deleted, five files edited, `en.json`) and
  `libs/publish-panel/src/utils/folder-destination.ts`. Nothing user-visible
  changes.
- **Libs:** `libs/publish-panel` loses one internal export that was never
  public. The lib's `src/index.ts`, README, manifest and `exports` stay the same,
  and so does the library-isolation picture.
- **i18n:** removes one unused English string. No string is added. `en.json`
  is the only locale file.
- **Persistence:** browsers that stored `conversationPanelWidth` before July
  2026 keep a small orphaned `localStorage` entry. Nothing has read it since
  `f5ba910114`, so removing the enum member changes nothing. No migration and
  no cleanup code are needed (`design.md` Decision 3).
- **URLs:** a bookmarked toolset-editor URL with `?step=…` still opens. The
  parameter has been ignored since the editor-builder change.
- **Rollback:** not breaking. Revert the commits.

## Acceptance criteria

- `npm run knip -- --include files,exports,enumMembers` no longer reports
  `apps/chat/src/utils/session-storage.ts`, `createToolset`,
  `signOutOfflineCredentials`, `getRootTokenKeys`, `TypeLabel`,
  `ConversationPanelWidth` or `Step`. The `UsageI18nKeys` and
  `ButtonsI18nKeys` reports stay as they are.
- `npm run knip:production -- --include files,exports,enumMembers` no longer
  reports the `apps/chat` items above.
- The affected `apps/chat` and `libs/publish-panel` specs, ESLint on the
  touched files and a typecheck that covers both source and spec files all pass.
- `npm run validate:specs`, `npm run validate:docs` and
  `openspec validate frontend-dead-code-cleanup --strict` pass, and the two
  modified main specs still pass `openspec validate <name> --type spec` after
  sync.
