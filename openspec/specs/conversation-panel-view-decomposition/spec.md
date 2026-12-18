# Spec: conversation-panel-view-decomposition

## Purpose

Which hook or component owns each flow of the conversation panel, the memo-boundary and `getActions`-stability constraints, and the rule that the view imports no server-api module.

## Requirements

### Requirement: Conversation panel concerns live in focused hooks and an overlay component

`ConversationPanelView` (`apps/chat/src/components/ConversationPanel/ConversationPanelView.tsx`) SHALL delegate its flows as follows:

| Module | Owns |
| --- | --- |
| `apps/chat/src/hooks/conversation-panel/useConversationTransfer.ts` | export and import: error classification, toasts, `useConversationExport`/`useConversationImport` with `conversationsApi` and `filesApi`, export-all, the import file picker, the queue titles, labels and items |
| `apps/chat/src/hooks/conversation-panel/useConversationEditDialogs.ts` | delete and rename confirm dialogs, their pending titles and confirm/close handlers, rename labels, AI title generation |
| `apps/chat/src/hooks/conversation-panel/useConversationSharingDialogs.ts` | unshare, revoke and unpublish confirm dialogs, the selected unpublish folder, share-popup and publish-panel state, recipient counts (`shareApi`), publish history, and their confirm/close handlers (`discardSharedCatalogItem`, `revokeSharedAccess`, `unpublishConversation`) |
| `apps/chat/src/hooks/conversation-panel/useConversationRowActions.tsx` | `getActions`, `handleActionMenuOpen`, `handleMoveConversation`, `rowActionsTriggerRef`, `panelActiveConversationIdRef` |
| `apps/chat/src/hooks/conversation-panel/useConversationBulkActions.tsx` | select mode: `isSelectionMode` and its handlers, the memoized `selectionActions` (Export, Delete), and the bulk delete confirm dialog with its confirm/close handlers, outcome notifications and navigation (see `conversation-bulk-actions`) |
| `apps/chat/src/components/ConversationPanel/ConversationPanelOverlays.tsx` | the overlays portalled to `document.body`: hidden import input, the `z-51` `TransferQueue` wrapper, the five dialogs plus the bulk delete dialog, `PinnedProjectActionOverlays`, the rename popup, the share popup, the lazy publish panel |

`ConversationPanelView.tsx` SHALL keep:

- the default `memo` export;
- feature flags and the conversations, deployments and pinned-projects wiring;
- active-conversation sync and list derivation;
- the `useMemo`-stable `labels` and `headerActions`, and `sidebarBlock`.

It SHALL import nothing from `apps/chat/src/server-api`.

A spec that names a `ConversationPanelView` member (for example `getActions`, `pendingRevokeId`, `pendingPublishConversation`, the revoke `ConfirmationPopup`, or the `z-51` queue wrapper) refers to that member in the module this table assigns it to.

The split SHALL NOT change:

- any prop, DOM node, portal target, i18n key, notification or navigation;
- feature-flag gating or the order of upstream requests.

It introduces no endpoint, cache, feature gate or telemetry. (The select-mode hook added later by `conversation-bulk-actions` adds props, i18n keys and notifications of its own. The no-change rule above covers the split only.)

#### Scenario: Existing panel specs pass unchanged

- **WHEN** the seven `ConversationPanelView.*.spec.tsx` files, which hold the cases of the former single `ConversationPanelView.spec.tsx`, and `ConversationPanelViewSidebar.spec.tsx` run against the split view
- **THEN** every case passes, with the same number of executed tests as the single file had when the view was split (135)

#### Scenario: The view no longer imports server-api

- **WHEN** `ConversationPanelView.tsx` is inspected
- **THEN** it has no import from `apps/chat/src/server-api`, and the server-api members it used are imported by the hooks in the table

### Requirement: The panel keeps its memo boundary and a stable row-action builder

`ConversationPanelView` SHALL remain `export default memo(ConversationPanelView)`, with `labels` and `headerActions` memoized in the view as before. `getActions` returned by `useConversationRowActions` SHALL keep its identity when only the active conversation changes, because it reads the active id through `panelActiveConversationIdRef`, as it did before the split.

#### Scenario: Navigation does not re-create the row-action builder

- **WHEN** the active conversation changes and nothing else does
- **THEN** the `getActions` passed to `ConversationListSection` is the same function as on the previous render, as the existing case "keeps the conversations array and getActions when switching between ordinary conversations" in `ConversationPanelView.row-actions.spec.tsx` asserts

### Requirement: Conversation panel view specs are organized per concern

The view's cases SHALL live in per-concern spec files in `apps/chat/src/components/ConversationPanel/tests/`, one file per flow group:

| File | Describe blocks it holds |
| --- | --- |
| `ConversationPanelView.list.spec.tsx` | memo boundary, mark conversation viewed on open, unread dot for regular chats, one row per scheduled task, UI feature gates, visible-ID priority |
| `ConversationPanelView.row-actions.spec.tsx` | navigation keeps panel inputs, share, publish |
| `ConversationPanelView.edit-dialogs.spec.tsx` | single-conversation delete navigation, rename |
| `ConversationPanelView.header-menu.spec.tsx` | delete-all header action, import header action |
| `ConversationPanelView.transfer.spec.tsx` | export/import notification mapping, export, separate import/export transfer queues |
| `ConversationPanelView.sharing.spec.tsx` | unshare (Remove from My List), revoke access |
| `ConversationPanelView.unpublish.spec.tsx` | unpublish, unpublish confirmation |

Each file SHALL wrap its blocks in `describe('ConversationPanelView', …)` and run the same per-test setup as the others. Full test names therefore match those of the former single `ConversationPanelView.spec.tsx`.

The `vi.mock` factories and hoisted mock state SHALL live in `conversation-panel-view-mocks.tsx`. The label constants, mock spies, context values, default props, query helpers and the per-test setup SHALL live in `conversation-panel-view-fixtures.tsx`. Each spec file keeps its own `vi.mock` calls, which delegate to those factories.

Splitting SHALL NOT drop, rename or weaken a case. The seven files together execute 135 tests, the same number the former single file executed.

#### Scenario: Case count and names survive the split

- **WHEN** the seven `ConversationPanelView.*.spec.tsx` files run with the JSON reporter
- **THEN** they execute 135 tests, all passing, and the sorted list of full test names equals the one recorded from the former single file

#### Scenario: A concern is found by file name

- **WHEN** a developer changes the revoke-access flow in `useConversationSharingDialogs`
- **THEN** the view-level revoke cases are in `ConversationPanelView.sharing.spec.tsx`, and no spec file in the folder exceeds about 700 lines
