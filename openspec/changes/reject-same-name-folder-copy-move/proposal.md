## Why

Issue #10053 asks the file manager to stop users from nesting a folder inside a folder of the same
name (`reports/reports`), because the identical names make the tree and the paths hard to read.
PR #10205 (merged 2026-12-07) enforced the rule where a folder is _named_: creating a folder and
renaming one. QA then failed the issue on 2026-12-09: **Copy to** and **Move to** still produce the
same result, because they never look at the name of the folder being copied or moved.

## Problem

- Copying `other/Reports` into `reports` succeeds and leaves `reports/Reports`. Moving `q1` into
  `reports/q1` succeeds and leaves `reports/q1/q1`. No error is shown in the panel, and the success
  toast reads "Copied to folder My files / reports".
- The cause is two missing checks, not one. `FileManagerDestinationPanel` only disables a
  destination that is the source folder or a moved folder's own subtree
  (`libs/chat-shared/src/file-manager/FileManagerDestinationPanel/FileManagerDestinationPanel.tsx`,
  `getDisabledReason`). And `onCopyFiles` / `onMoveToFiles` in
  `libs/chat-hooks/src/files/useDialFileMutations/useDialFileTransfer.ts` build DTOs and call the API
  with no name validation, so a cut-and-paste into a folder (the file manager documents
  `onMoveToFiles` as "cut-paste or rename") or any direct caller of the controller reaches the same
  result without going through the panel.
- PR #10205's description says the panels need "no change": the package validates the folder-name
  field when a folder is created inside the panel, which is true, but that field is not the path
  QA exercised.
- The rule lives in a private function of `chat-hooks` (`isSameAsParentName` in
  `libs/chat-hooks/src/files/useDialFileMutations/file-name-validation.ts`). `chat-shared`, which
  owns the panel, cannot import `chat-hooks`, so the panel cannot reuse it today.

## Solution

Apply the rule to the result of a transfer, at two layers that share one predicate:

1. **Selection time (the visible fix).** `FileManagerDestinationPanel.getDisabledReason` gets a
   third reason: when a folder among the copied or moved items has the same name as the destination
   folder (trimmed, case-insensitive), the destination is disabled and the panel's Copy or Move
   button stays unavailable, with the reason shown and announced by the kit as it already is for the
   other two reasons. The section root has no name and is never matched; files are never matched.
   The whole batch is disabled if any one folder conflicts, as the existing "moved into itself"
   reason already does.
2. **Execution time (defence in depth).** `onCopyFiles` and `onMoveToFiles` refuse a batch in which
   any folder would arrive under a parent of the same name, before any DTO is built or request is
   sent, and report it through a new `FileManagerNotificationReason`. This covers cut-and-paste and
   direct controller callers, the same way `useDialFileManagerSections` already refuses a
   cross-section transfer with a notification and no request.
3. **One predicate.** `isSameAsParentFolderName` moves to
   `libs/chat-shared/src/file-manager/path.ts`, which the `chat-shared` root already exports and
   `chat-hooks` already imports from (`getParentFolderPath`). The create/rename validators, the
   panel and the transfer guard all call it.

**Closest existing models.** The panel reason follows the two reasons beside it in
`libs/chat-shared/src/file-manager/FileManagerDestinationPanel/FileManagerDestinationPanel.tsx:84`
(`getDisabledReason`). The guard follows `refuseCrossSectionTransfer` in
`libs/chat-hooks/src/files/useDialFileManagerSections/useDialFileManagerSections.ts:187`, which
refuses a copy/move with a notification and no request. The predicate is the private
`isSameAsParentName` at `libs/chat-hooks/src/files/useDialFileMutations/file-name-validation.ts:50`.

## What Changes

- **`libs/chat-shared`:** new exported pure helper `isSameAsParentFolderName(name, parentName?)` in
  `src/file-manager/path.ts`; a third `getDisabledReason` reason in `FileManagerDestinationPanel`; a
  new optional `sameAsParentTooltip` field in `FileManagerDestinationPanelTexts`
  (`src/file-manager/labels.ts`) with an English default; README entry for the helper and the label.
- **`libs/chat-hooks`:** `file-name-validation.ts` imports the shared predicate instead of owning one;
  a new pure helper reports whether a `DialCopiedItem[]` batch would give a folder its new parent's
  name; `useDialFileTransfer` calls it at the top of `onCopyFiles` and `onMoveToFiles`; a new
  `FileManagerNotificationReason` member (Error variant); README entry.
- **`apps/chat`:** `getDestinationPanelTexts` (`apps/chat/src/utils/dial-file.ts`) fills
  `sameAsParentTooltip`; `file-manager-notification-adapter.ts` maps the new reason to the same
  message. Both hosts of the panel, `DialFileManagerModal` and `DialFileManagerPage`, already call
  `getDestinationPanelTexts`, so neither is edited.
- **Specs and docs:** deltas for the three capabilities below; `validate:docs`.

No **BREAKING** change: the new label is optional, the helper and enum member are additive, and no
signature changes.

## Alternatives considered

| Option | Correctness | Complexity / risk | Verdict |
| --- | --- | --- | --- |
| A. Panel reason only | Fixes the QA path; leaves cut-paste and direct callers open | Smallest | Rejected: the rule is about the result path, and the panel is not the only way to produce it |
| B. Hook guard only, with a toast | Closes every path | Small, but the user learns only after pressing Copy/Move, and the panel offers a destination it knows is invalid | Rejected: the panel already has a mechanism for exactly this and uses it for two sibling rules |
| **C. Panel reason + hook guard + shared predicate (chosen)** | Closes both entry points; the predicate cannot drift between them | Slightly larger; one predicate moves between libs | **Chosen** |
| D. Server-side check in `apps/chat-api` | Authoritative | Rejects requests from other API clients and overlay hosts for a rule the issue calls technically valid; create-folder and rename are client-only, so it would be inconsistent | Rejected |
| E. Declare Copy/Move out of scope | None | None | Rejected: leaves `reports/reports` reachable. Still the fallback if Product narrows the rule to folder naming only |

## Non-goals

- Same-name nesting that already exists, or that sits inside a copied tree (`Foo/Foo` inside the
  source): only the folder being placed is compared with its new direct parent.
- Server-side enforcement, and any change to `libs/chat-api-client` or `apps/chat-api`.
- Same-parent operations: Duplicate (auto-named by the kit) and rename (already validated by
  `onRenameValidate`). See design D4.
- Files: only folders are compared.
- Other panels that choose a folder (publish, save, prompt folder field): they have their own
  `sameAsParent` handling in `libs/publish-panel`.

## Capabilities

### Modified Capabilities

- `file-manager-folder-picker`: "Copy and Move disable unusable destinations" gains the same-name
  reason, its label and its scenarios.
- `file-manager-copy-move`: `onCopyFiles` / `onMoveToFiles` refuse a batch that would give a folder
  its new parent's name; new notification reason.
- `file-manager-folder-creation`: documents the same-name-as-parent rule for create and rename that
  PR #10205 shipped without a spec, and the shared predicate all three call sites use.

## Acceptance criteria

- Copying `other/Reports` to `reports`, and moving `q1` to `reports/q1`, are unavailable in the
  panel with the reason shown, and nothing is copied or moved. Both QA scenarios are covered by
  tests.
- The comparison ignores case and surrounding spaces; the section root is always allowed; a file with
  the same name is allowed; a batch with one conflicting folder is disabled as a whole.
- `onCopyFiles` and `onMoveToFiles` called directly with such a batch make no API call and emit one
  Error notification with the same message; a batch without a conflict behaves exactly as before.
- Duplicate, rename, and a copy or move into any other folder are unchanged.
- The panel, the create/rename validators and the guard call one `isSameAsParentFolderName`.
- No new translation key; no change to `apps/chat-api` or the generated client.
- `npm run validate:docs` and `npm run verify:full` pass.

## Impact

- **Libs:** `libs/chat-shared` (panel, labels, `path.ts`, README), `libs/chat-hooks`
  (`useDialFileMutations`, `dial-file-manager.types.ts`, README).
- **Library isolation:** the lib changes carry no host knowledge. The reason text arrives as a
  `*Texts` label filled by `apps/chat` with `t()`; the notification reason is a library-owned enum
  member the app translates; the predicate is a pure string function. `chat-hooks` keeps importing
  `chat-shared` through its root entry, which it already does, so no entry point, peer or boundary
  rule changes.
- **App:** `apps/chat/src/utils/dial-file.ts`,
  `apps/chat/src/components/DialFileManagerShell/file-manager-notification-adapter.ts`.
- **i18n:** none new. The tooltip and the toast reuse `conversationPublish.sameAsParentFolderNameError`
  ("A folder cannot have the same name as its parent folder."), as the create and rename paths do.
- **Loading, RTL, accessibility:** no new server-loaded UI, so no skeleton. Text only; direction
  follows the kit tooltip and toast. The disabled reason is exposed through the kit's existing
  `getDisabledReason` handling (tooltip plus `aria-describedby`, announced in the panel's main view).
- **Bundle:** the helper is a few lines in a module `chat-hooks` already imports; the panel is
  already in the lazy `./file-manager` entry.
- **Rollback:** additive and client-only. Reverting the change restores today's behaviour with no
  data or API migration; folders already nested by a past copy or move are left as they are.
- **Open:** Product has not confirmed that the restriction is wanted (issue #10053, "Note"). The
  change is small and revertible, but the follow-up PR should carry that question.
