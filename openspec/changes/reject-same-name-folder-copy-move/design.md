## Context

PR #10205 added `FileNameValidationErrorReason.SameAsParent` and enforced it where a folder is named:
`getNewFolderNameError` and `getRenameNameError` in
`libs/chat-hooks/src/files/useDialFileMutations/file-name-validation.ts`, fed by
`getParentFolderName` / `getItemParentFolderName`, which return `undefined` for the listing root.
The comparison is a private `isSameAsParentName` in the same file.

A folder also acquires a new parent without being named, by Copy to, Move to and cut-and-paste. That
is the path QA failed:

- **Panel.** `FileManagerDestinationPanel` (`libs/chat-shared/src/file-manager/FileManagerDestinationPanel/FileManagerDestinationPanel.tsx`)
  passes `getDisabledReason` to the package's `FolderDestinationPanel`, which disables the tree row
  and the action button and announces the reason of the committed destination. Today it returns
  `movedIntoItselfTooltip` for a moved folder's subtree and `sourceFolderTooltip` for the source
  folder. The panel works with `FolderDestination.path`, an array of segments below the section root,
  so an empty array is the root and the destination's name is the last segment.
- **Handlers.** `onCopyFiles` and `onMoveToFiles` in `useDialFileTransfer.ts` receive
  `DialCopiedItem[]` (`sourceUrl`, `destinationUrl`, `nodeType`, `overwrite`) and go straight to
  `prepareCopyItems` / `prepareMoveRenameItems`. `useDialFileManagerSections` already wraps both for
  the All tab and refuses a cross-section batch with a `Warning` notification and no request
  (`refuseCrossSectionTransfer`); that is the closest precedent for a pre-flight refusal.
- **Package.** `@epam/ai-dial-react-file-manager` documents `onMoveToFiles` as "cut-paste or
  rename" and keeps its own clipboard (copy / cut / paste), so a handler can be reached without the
  destination panel. Whether a paste targets a folder other than the browsed one is not visible in
  the published types; the guard is written not to depend on the answer (see Open Questions).
- **Layering.** `chat-shared` is `type:shared` and cannot import `chat-hooks`; `chat-hooks` imports
  `@epam/ai-dial-chat-shared` through its root entry (`getParentFolderPath` in
  `dial-file-manager-copy-move.util.ts`). The root entry re-exports `src/file-manager/index.ts`,
  which exports `path.ts`. `destination-folders.ts` is not exported from the root.

## Goals / Non-Goals

**Goals:**

- A folder cannot arrive under a same-named parent through Copy to, Move to or cut-paste.
- The user is told before pressing the action wherever the panel is used, and told clearly if a
  handler is reached some other way.
- One definition of "same name" for create, rename, the panel and the guard.

**Non-Goals:**

- Server-side enforcement, retroactive cleanup of existing nesting, and nested names inside a copied
  tree.
- Changing Duplicate, rename, the publish/save folder panels, or conflict resolution.
- Any new translation key.

## Decisions

### D1. Two layers: a panel reason and a handler guard

The panel reason is the user-facing fix: it uses the mechanism the panel already has for "unusable
destination", so the user sees the reason on the row and on the disabled button instead of after a
failed attempt. The handler guard exists because the panel is not the only caller. It mirrors the
panel's rule on the final path, so the two cannot disagree except by a bug the tests catch.
Rejected: panel only (leaves cut-paste and direct callers), handler only (worse UX, offers a
destination it knows is invalid).

### D2. The shared predicate lives in `libs/chat-shared/src/file-manager/path.ts`

`isSameAsParentFolderName(name, parentName?)` is a one-line pure function. It goes next to
`getParentFolderPath` because that module is already exported from the `chat-shared` root, already
imported by `chat-hooks`, and has no dependency on the file-manager grid, so no entry point, peer or
`peerDependenciesMeta` entry changes. `destination-folders.ts` is the other candidate and is
rejected: it is not exported from the root, and adding an export there would put it in the
`./file-manager` closure or change the root's surface for no benefit. The private `isSameAsParentName`
in `file-name-validation.ts` is deleted and its three call sites switch to the import. A host copy
(`libs/publish-panel/src/utils/publish-folder-tree.ts` has its own `sameAsParent` handling) is not
touched: that lib is a separate surface with its own tests.

### D3. The panel compares the destination's own name, so the root needs no special case

`destination.path` is relative to the section root; `path.at(-1)` is `undefined` for the root, and
`isSameAsParentFolderName(name, undefined)` is `false`. No `rootLabel` is needed in the lib, which
keeps `FileManagerDestinationPanel` free of the display-label concern that the hook handles with
`getFolderNameBelowRoot`. The folder names to compare are derived once per request:
`request.items.filter(folder).map(name)` in a `useMemo`, next to the existing `movedFolderPaths`.
The new reason is checked last, after "moved into itself" and "source folder", which are the more
fundamental refusals.

### D4. The guard looks only at items whose parent changes

A folder gets a new parent in Copy to, Move to and paste. Duplicate (same parent) and rename (same
parent) keep the old parent, and have their own rules: rename goes through `onRenameValidate`, and
Duplicate's name is chosen by the kit. Applying the guard to them would also risk a regression:
`onRenameValidate` deliberately lets a folder that already shares its parent's name keep it, and a
no-op rename must not start failing. So the guard filters on `getParentFolderPath(source) !==
getParentFolderPath(destination)` (the same equality `prepareMoveRenameItems` uses to split rename
from move) and then compares the placed folder's final name with its destination parent's name.

Known residual edge, accepted: Duplicate of a folder `x` inside a folder called `x copy` produces
`x copy/x copy`. The kit names the copy; the rule is not applied there. If Product wants it, it is
a follow-up on the Duplicate naming, not on this guard.

### D5. Refuse the whole batch with an Error notification, no partial run

The panel already disables the destination for the whole batch, so a batch that reaches the guard is
one the panel would not have allowed. Running the compliant items would make the guard's behaviour
depend on how the caller grouped them and would leave the user with a half-applied operation and a
toast describing the rest. Refusing the batch is atomic, matches the panel, and the toast can name
the rule without a count. The variant is `Error`, not `Warning`: the cross-section refusal is
"unsupported yet", this one is "not allowed".

New enum member `FileManagerNotificationReason.TransferSameAsParentFolder` in
`libs/chat-hooks/src/files/dial-file-manager.types.ts`. The app adapter handles it with a `case` in
the `switch` of `buildFileManagerNotificationOptions` using
`ConversationPublishI18nKeys.SameAsParentFolderNameError`, because `MESSAGE_ONLY_NOTIFICATION_KEYS`
is typed to `DialFileManagerI18nKeys` and adding a duplicate `dialFileManager.*` key with the same
English string is what `all-ts.md` "Avoid duplicate translation values" forbids. The same reuse is
what `buildValidationErrorMessage` already does for `SameAsParent`.

### D6. The helper reads `destinationUrl`, and `getItemParentFolderName` gets a path-only sibling

`getItemParentFolderName(item: DialFile, rootLabel)` reads `item.path`. The transfer guard has a
`DialCopiedItem`, not a `DialFile`, so the path-reading body is extracted as
`getPathParentFolderName(path, rootLabel)` and `getItemParentFolderName` delegates to it; behaviour
and tests are unchanged. The guard then takes the folder's final name from the last non-empty
segment of `destinationUrl` and its parent from `getPathParentFolderName(destinationUrl, rootLabel)`.
Using the destination path rather than the source name means a "keep both" rename produced by the
conflict resolver is judged on the name that will actually be created.

### D7. The label is an optional field of `FileManagerDestinationPanelTexts`

`sameAsParentTooltip?: string` joins the other optional text fields (`createFolderSameAsParentNameError`
sits beside it), with an English default constant in the panel, so no host breaks and hosts that
have not been updated still show a usable reason. It is deliberately not added to the required
`FileManagerDestinationPanelLabels` next to `sourceFolderTooltip` / `movedIntoItselfTooltip`: those
are required fields the shell fills from separate `DialFileManagerShellLabels` members
(`moveSourceDisabledTooltip`, `movedIntoItselfTooltip`), and a new required one would be a breaking
change for every external host and need two more plumbing hops. `getDestinationPanelTexts` is the one
place `apps/chat` builds the texts, and both hosts call it.

### Authorization

None. No endpoint is added or changed; the refusal is client-side and the BFF's own checks are
untouched.

### Caching

None. The guard returns before `invalidateFolders` / `bumpRetry` run, so a refused batch invalidates
nothing.

### Observability

No metric or event is added; the Error notification is the only signal.

### Loading, RTL, accessibility

No server-loaded surface is added or changed, so no skeleton task. The text is direction-agnostic and
is drawn by the kit tooltip and notification, so there is no RTL task. The reason is announced
through the kit's existing `getDisabledReason` handling, which exposes it by tooltip,
`aria-describedby` and the main-view announcement; the new reason adds no new live region.

## Risks / Trade-offs

- **Rule not confirmed by Product.** The issue itself flags it. Mitigation: additive, client-only,
  trivially revertible; the follow-up PR states the open question.
- **Panel and guard drift.** Both call `isSameAsParentFolderName`; tests assert the two QA scenarios
  against both layers, so a change to one fails the other's suite.
- **Existing same-name nesting.** Not touched, by design. A user can still move such a folder
  elsewhere, and a folder inside it is judged against its own destination only.
- **Guard false positive on paths with unusual roots.** `getItemParentFolderName` already handles a
  missing `parentPath` and trailing slashes for the validators; the transfer helper reuses that code
  and its tests are extended with the virtual and API path forms.
- **Notification for a path that should be unreachable.** From the panel the guard never fires, so
  the message is rarely seen; it exists for paste and direct callers, where a silent no-op would be
  worse.

## Migration Plan

No data migration and no API change. Ship as a normal PR on `development` (branch
`fix/10053-file-manager-fix`, title ending `(Issue #10053)`). Rollback is a revert: the label is
optional, the enum member and helper are additive, and no stored state changes. Folders nested by a
copy or move before this lands remain as they are.

## Open Questions

- **Product:** is the restriction wanted for Copy/Move as well as for naming? If Product narrows it
  to naming only, drop this change and record the decision in issue #10053 (QA's second offered
  outcome).
- **Grid paste:** does a paste inside the file manager reach `onMoveToFiles` / `onCopyFiles` with a
  destination folder other than the browsed one, bypassing the panel? The published types do not
  say. The guard covers either answer; task 3.4 reproduces it in a handler-level test and records
  the finding in the PR rather than in the code.
- **Duplicate edge:** see D4; accepted as out of scope unless Product asks.
