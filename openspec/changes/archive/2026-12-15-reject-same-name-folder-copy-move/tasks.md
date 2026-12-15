# Tasks

Slicing strategy: **vertical, user-visible fix first.** Slice 1 is a small contract-first step: one
shared predicate that every later slice calls, with the existing validators switched over so nothing
else changes. Slice 2 fixes the path QA failed (the destination panel) end to end, including the app
label, so it can ship on its own. Slice 3 adds the execution-time guard for the paths that skip the
panel. Slice 4 closes specs and docs. Each slice ends green on `npm run verify:changed`.

Work on the current branch `fix/10053-file-manager-fix`. The PR title ends with `(Issue #10053)`.

Architecture guard for every lib task: the touched lib (`libs/chat-shared`, `libs/chat-hooks`)
contains no `/api` path, no generated-client or `server-api` import (except `chat-hooks`' allowed
client types), no app context, no i18n or `t()`, no auth/session/env access, no feature flag, no
route, no storage key and no telemetry. The reason text reaches `chat-shared` as a `*Texts` label and
`chat-hooks` as a library-owned enum member; `apps/chat` translates both. Relative imports are
extensionless; Vite projects keep `moduleResolution: bundler`. `chat-hooks` imports `chat-shared`
only through its root entry, as it does today, so no entry point, peer or boundary rule changes.

## 1. Shared predicate

- [x] 1.1 Add `isSameAsParentFolderName(name: string, parentName?: string): boolean` to
      `libs/chat-shared/src/file-manager/path.ts` with a one-sentence JSDoc: true when `parentName` is
      set and equals `name` after trimming `name` and ignoring case. Confirm it is reachable from
      `@epam/ai-dial-chat-shared` (`src/index.ts` → `file-manager/index.ts` → `path.ts`); add no new
      export line unless it is not.
- [x] 1.2 Tests in a new `libs/chat-shared/src/file-manager/tests/path.spec.ts`: equal names, different
      case, surrounding spaces on `name`, different names, empty `name`, `parentName` omitted returns
      `false`.
  - Verification: `npm run test:file -- libs/chat-shared/src/file-manager/tests/path.spec.ts`
- [x] 1.3 In `libs/chat-hooks/src/files/useDialFileMutations/file-name-validation.ts`, delete the private
      `isSameAsParentName` and import `isSameAsParentFolderName` from `@epam/ai-dial-chat-shared`
      for `getNewFolderNameError` and `getRenameNameError`. No behaviour change.
  - Verification: `npm run test:file -- libs/chat-hooks/src/files/useDialFileMutations/tests/file-name-validation.spec.ts`,
    `npm run test:file -- libs/chat-hooks/src/files/useDialFileMutations/tests/useDialFileMutations.folder-creation.spec.tsx`,
    `npm run test:file -- libs/chat-hooks/src/files/useDialFileMutations/tests/useDialFileMutations.rename.spec.tsx`
- [x] 1.4 Slice check: `npm run verify:changed`: typecheck and lint pass; see 3.7 for the one unrelated test failure.

## 2. Destination panel: disable a same-name destination

- [x] 2.1 Add optional `sameAsParentTooltip?: string` to `FileManagerDestinationPanelTexts` in
      `libs/chat-shared/src/file-manager/labels.ts`, with a JSDoc that states the English default
      verbatim (`A folder cannot have the same name as its parent folder.`) per `.claude/rules/libs.md`.
- [x] 2.2 In `libs/chat-shared/src/file-manager/FileManagerDestinationPanel/FileManagerDestinationPanel.tsx`:
      derive `movedFolderNames` with `useMemo` over `request.items` (folders only, next to
      `movedFolderPaths`), add a module constant for the English default, and extend
      `getDisabledReason` so that after the existing two reasons it returns
      `labels.sameAsParentTooltip ?? DEFAULT` when the destination's last segment
      (`path[path.length - 1]`, `undefined` for the root) matches any `movedFolderNames` entry through
      `isSameAsParentFolderName`. Keep it one `useCallback` and add the new inputs to its dependency
      list. Nothing in the shell needs plumbing: `DialFileManagerShell` already spreads
      `labels.destinationPanelTexts` into the panel labels.
- [x] 2.3 Tests in `libs/chat-shared/src/file-manager/FileManagerDestinationPanel/tests/FileManagerDestinationPanel.spec.tsx`
      (role and name queries): Copy and Move are unavailable with the tooltip for QA scenario 1
      (copy `other/Reports` into `reports`) and QA scenario 2 (move `q1` into `reports/q1`); case and
      surrounding-space insensitivity; one conflicting folder disables the whole batch and another
      destination re-enables it; the section root is never disabled by the new reason; a file with the
      destination's name is allowed; the English default shows when the label is unset; the existing
      source-folder and moved-into-itself cases still win over the new reason.
  - Verification: `npm run test:file -- libs/chat-shared/src/file-manager/FileManagerDestinationPanel/tests/FileManagerDestinationPanel.spec.tsx`
- [x] 2.4 Fill the label in `getDestinationPanelTexts` in `apps/chat/src/utils/dial-file.ts`:
      `sameAsParentTooltip: t(ConversationPublishI18nKeys.SameAsParentFolderNameError)`. Add no
      `en.json` key and no enum member (the key exists). Test in
      `apps/chat/src/utils/tests/dial-file.spec.ts`: the returned texts carry the translated string.
  - Verification: `npm run test:file -- apps/chat/src/utils/tests/dial-file.spec.ts`
- [x] 2.5 Docs: in `libs/chat-shared/README.md` add `isSameAsParentFolderName` next to
      `getParentFolderPath` (with a compiling example) and add `sameAsParentTooltip` to the
      `destinationPanelTexts` description in the `DialFileManagerShell` section.
- [x] 2.6 Slice check: `npm run verify:changed`, `npm run validate:docs`. Typecheck, lint and 285 of 286 `chat-hooks` test files pass; `libs/chat-hooks/src/catalog/tests/deployment-endpoint-url.spec.ts` fails 3 tests on Windows because it spawns `/bin/sh` (untouched by this change).

## 3. Execution guard in `chat-hooks`

- [x] 3.1 In `libs/chat-hooks/src/files/useDialFileMutations/file-name-validation.ts` extract the path
      reading into `getPathParentFolderName(path, rootLabel)` (design D6; `onRenameValidate` calls it
      with `item.path`, and the one-line `getItemParentFolderName` alias is removed). Add an exported pure helper that takes
      `DialCopiedItem[]` and `rootLabel` and returns whether any folder item whose path changes
      (`sourceUrl` differs from `destinationUrl` after trailing slashes are dropped, design D4)
      would sit under a parent whose
      name `isSameAsParentFolderName` matches: the folder's name is the last non-empty segment of
      `destinationUrl`, its parent from `getPathParentFolderName(destinationUrl, rootLabel)`, the
      section root never matching. JSDoc on every export.
- [x] 3.2 Unit tests in `libs/chat-hooks/src/files/useDialFileMutations/tests/file-name-validation.spec.ts`:
      conflicting folder; case and trailing-slash forms; both the virtual (`/My files/...`) and API path
      forms; destination parent is the root (allowed, including a folder named like the root label);
      file item ignored; unchanged path ignored; rename or copy within the parent to the parent's name
      flagged; mixed batch with one conflict;
      grandparent name allowed; `getPathParentFolderName` results unchanged.
  - Verification: `npm run test:file -- libs/chat-hooks/src/files/useDialFileMutations/tests/file-name-validation.spec.ts`
- [x] 3.3 Add `TransferSameAsParentFolder = 'transferSameAsParentFolder'` with a JSDoc to
      `FileManagerNotificationReason` in `libs/chat-hooks/src/files/dial-file-manager.types.ts`. In
      `libs/chat-hooks/src/files/useDialFileMutations/useDialFileTransfer.ts` call the helper in
      `onCopyFiles` and `onMoveToFiles` after the existing empty/in-flight checks and before
      `prepareCopyItems` / `prepareMoveRenameItems`; on a match emit one
      `onNotification({ variant: NotificationVariant.Error, reason: FileManagerNotificationReason.TransferSameAsParentFolder })`
      and return without touching `isCopying` / `isMoving` / `isRenaming`, the abort controller or the
      caches. Add the new `onNotification` / `rootLabel` inputs to the dependency lists only where not
      already present.
- [x] 3.4 Handler tests in `libs/chat-hooks/src/files/useDialFileMutations/tests/useDialFileMutations.copy.spec.tsx`
      and `useDialFileMutations.move.spec.tsx` (use `dial-file-mutations-harness.ts`): both QA
      scenarios as direct `onCopyFiles` / `onMoveToFiles` calls; no `copyFiles`/`moveFiles`/`renameFiles`
      call, no loader state, no cache invalidation, exactly one Error notification; a paste-shaped
      call (destination folder is not the browsed folder); one conflict refuses the whole batch; a
      compliant batch and a Duplicate / rename batch run as before; a keep-both `destinationUrl`
      that matches the destination parent (`reports (1)/reports (1)`) is refused. The paste finding (package 0.5.6 has no
      paste path of its own; the destination always comes from `onDestinationRequest`) is recorded in
      the design's Open Questions and the PR description.
  - Verification: `npm run test:file -- libs/chat-hooks/src/files/useDialFileMutations/tests/useDialFileMutations.copy.spec.tsx`,
    `npm run test:file -- libs/chat-hooks/src/files/useDialFileMutations/tests/useDialFileMutations.move.spec.tsx`
- [x] 3.5 Map the reason in `apps/chat/src/components/DialFileManagerShell/file-manager-notification-adapter.ts`:
      a `case FileManagerNotificationReason.TransferSameAsParentFolder` in the `switch` of
      `buildFileManagerNotificationOptions` returning `{ variant, message: t(ConversationPublishI18nKeys.SameAsParentFolderNameError) }`
      (design D5: no new key, no entry in the `DialFileManagerI18nKeys`-typed map). Test in
      `apps/chat/src/components/DialFileManagerShell/tests/file-manager-notification-adapter.spec.ts`:
      variant and message.
  - Verification: `npm run test:file -- apps/chat/src/components/DialFileManagerShell/tests/file-manager-notification-adapter.spec.ts`
- [x] 3.6 Docs: in `libs/chat-hooks/README.md` list `TransferSameAsParentFolder` wherever
      `FileManagerNotificationReason` members are described, and note that `onCopyFiles` /
      `onMoveToFiles` refuse such a batch.
- [x] 3.7 Slice check: `npm run verify:changed`, `npm run validate:docs`. Typecheck, lint and 285 of 286 `chat-hooks` test files pass; `libs/chat-hooks/src/catalog/tests/deployment-endpoint-url.spec.ts` fails 3 tests on Windows because it spawns `/bin/sh` (untouched by this change).

## 4. Specs, docs and close

- [x] 4.1 Confirm the three delta specs in this change still describe the behaviour as built (reason
      order, label name, enum member name, scenario wording), editing them in place if the
      implementation settled on different names.
- [x] 4.2 `npm run validate:specs` and `npm run validate:docs`. `docs/architecture.md` needs no edit:
      no lib, app, route, context or entry point is added.
- [ ] 4.3 Close with exactly one `npm run verify:full`; add `npm run build:quiet` only if a bundling
      concern appears (none expected: the panel is already in the lazy `./file-manager` entry).
- [x] 4.4 Open the PR with a title ending `(Issue #10053)`. State in its description that Product's
      confirmation of the rule is still open, and correct the earlier statement in PR #10205 that the
      Copy and Move panels needed no change.
- [x] 4.5 After merge, sync the delta specs into `openspec/specs/` and archive the change with
      `opsx:archive`.
