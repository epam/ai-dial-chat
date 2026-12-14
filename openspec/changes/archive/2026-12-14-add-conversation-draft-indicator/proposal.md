## Why

A user who works across several chats cannot tell which of them holds half-written text. The composer already keeps a draft per existing conversation and restores it on return (`preserve-conversation-drafts`, #9450), but nothing in the sidebar shows that a draft exists, so the only way to find it is to open each chat in turn. The upstream request asks for exactly this: a "(draft)" marker next to the conversation name when an unsent message is stored. Saving and restoring are already done; the marker is the missing half.

The request also says "local storage". That was settled with the requester before this change: drafts **stay in `sessionStorage`** (tab-scoped, per user), which already serves "switching between conversations in the UI" and keeps unsent prompt text off disk after the tab closes. Moving to `localStorage` is a separate decision (see Non-goals).

## What Changes

**`libs/chat-hooks` (additive public API)**

- `ConversationDraftStore` gains two **optional** members: `listIds()` returns the ids that currently hold a draft, and `subscribe(listener)` reports when that set changes. Both factories (`createWebStorageConversationDraftStore`, `createMemoryConversationDraftStore`) implement them. A host's own store without them still works; it simply shows no markers.
- The web-storage store notifies through a small registry keyed by its `storageKey`, so two store instances built over the same key see each other's writes. This matters because every caller of `useConversationDraftStore` builds its own instance (`ConversationsContext`, `useComposerDraftWiring`, `useLogout`).
- New `useConversationDraftIds(store)` (a `useSyncExternalStore` wrapper) and new pure `applyConversationDraftMarks(items, draftIds, options)`, which sets `hasDraft` on matching items and keeps every untouched item's identity.

**`libs/conversation-panel` (additive public API)**

- `ConversationItem` gains `hasDraft?: boolean`, following `isUnread`.
- `ConversationRow` renders a visible `draftLabel` (English default `"(draft)"`) right after the title, in its own non-shrinking slot so a long title still ellipsizes first. It is part of the row link's accessible name. The label, a typography class (`draftLabelClassName`) and a color (`colors.draftLabel`) travel through the same layers as `unreadIndicatorLabel`.

**`apps/chat`**

- `ConversationPanelView` reads the draft ids through the existing `useConversationDraftStore()` plus `useConversationDraftIds`, and marks rows in its display step next to the unread rule. The open conversation is never marked. The `conversation-drafts` UI feature already turns the store off, so it turns the marker off too.
- One new i18n key, `conversationPanel.draftLabel` = `"(draft)"`.

**Docs and specs**: lib READMEs, `docs/reusable-chat-workflows.md`, `docs/chat-overlay-migration-guide.md`, and the two delta specs below.

No change to the stored blob format (`version: 1`), the storage key, the composer wiring, the backend or the OpenAPI client.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `conversation-draft-persistence`: the store contract gains optional `listIds`/`subscribe` (MODIFIED); new requirements for observable stores, for the headless hook and pure function that turn draft ids into row marks, and for the `apps/chat` adapter that marks sidebar rows (ADDED).
- `conversation-history-panel`: a new requirement for the row's draft marker (`hasDraft`, `draftLabel`, typography, color, layout, accessibility, RTL).

## Non-goals

- **`localStorage`, cross-tab sharing or persistence beyond the tab.** Decided: stays `sessionStorage`. The `storage` event, last-writer-wins across tabs and drafts left on disk after a logout-less exit all belong to a separate proposal. The new subscription is built so that one can add a `storage` listener later without changing the contract.
- **The marker in pinned-project trees and project page lists** (`libs/projects`, `usePinnedProjectsPanel`). They use different row code. Decided: main sidebar list only.
- **A draft for the New Chat composer.** There is no row to mark, and the shipped spec excludes it.
- **A marker on the open conversation.** The user is looking at its input.
- **Making "(draft)" searchable or highlighted.** Search matches titles only.
- **Marking drafts of older scheduled-task runs** hidden behind the collapsed task row (documented limitation, see design).
- **Unrelated drift.** The shipped spec says `LogoutConfirmationModal` clears drafts; the code does it in `useLogout`. Recorded as a follow-up, not fixed here.

## Alternatives considered

Signal source, the one decision with real consequences:

| Option | Verdict |
| --- | --- |
| **A. Observable store with a registry keyed by `storageKey`** (chosen) | The store already owns the truth and the eviction rules. Instances need no coordination, so `useConversationDraftStore` keeps its signature and none of its callers or specs change. Cost: a small module-level registry in `chat-hooks`, keyed like the storage it mirrors. |
| B. One shared store instance behind a new React context provider | Explicit instance identity and no module state. Rejected: the existing specs mock `UserContext` and `useUiFeature` and render the hook bare (`apps/chat/src/hooks/conversation/tests/useConversationDraftStore.spec.ts`), so a provider would touch every one of them, `AppRoot`, and `docs/architecture.md`, to avoid a registry of a few lines. |
| C. Re-read the ids when the active conversation changes | No contract change. Rejected: the previous chat's draft is flushed by an effect that runs after render, and effect order between the composer and the sidebar is unspecified, so the marker would sometimes lag by one navigation. |
| D. An app context that mirrors "has draft" through a callback from the composer | Rejected: a second copy of the truth that drifts on delete, delete-all, logout, quota eviction and the flag turning off. |

Where the flag lives: a `hasDraft` field on `ConversationItem` (chosen, mirrors `isUnread`) over handing the list a `Set` of ids (the lib would match ids itself and every row would depend on the set) or a free-form `badge` node (the host would own the accessibility and i18n of a status the lib can name).

Where marks are computed: in a display step after the items are mapped (chosen, mirrors `applyActiveScheduledTaskRun`) rather than inside `useConversationPanelItems`, whose per-DTO cache would rebuild every row whenever a draft appears.

## Impact

**Code**

- `libs/chat-hooks/src/conversation/conversation-draft/` (contract, store factories, new `conversation-draft-marks.ts`), new `useConversationDraftIds/`, exports in `src/entry-points/conversation.ts` and `src/index.ts`, `libs/chat-hooks/README.md`.
- `libs/conversation-panel/src/models/` (`panel-props.ts`, `conversation-list.ts`, `virtual-row.ts`), `ConversationRow`, `RowRenderer`, `ConversationList`, `ConversationPanel`, `ConversationPanel.module.scss`, `libs/conversation-panel/README.md`.
- `apps/chat/src/components/ConversationPanel/ConversationPanelView.tsx`, `apps/chat/src/constants/i18n-keys/conversation-panel.ts`, `apps/chat/src/i18n/locales/en.json`.

**Closest existing models** (the investigation behind the choices above):

- Row flag and its plumbing: `isUnread` at `libs/conversation-panel/src/models/panel-props.ts:69`, rendered at `libs/conversation-panel/src/components/ConversationRow/ConversationRow.tsx:180` and `:258`.
- Display-step rule that exempts the open row: `displayedConversations` at `apps/chat/src/components/ConversationPanel/ConversationPanelView.tsx:258`.
- Pure host-agnostic list function in `chat-hooks`: `applyActiveScheduledTaskRun` at `libs/chat-hooks/src/conversation/scheduled-task-grouping.ts:108`.
- The store and its feature gate: `apps/chat/src/hooks/conversation/useConversationDraftStore.ts:33`.

**Library isolation.** `libs/conversation-panel` receives only a boolean and a label string, so it learns nothing about storage, ids or drafts. `libs/chat-hooks` stays free of `sessionStorage`, key literals and routing: the registry is keyed by the `storageKey` the host passes, and id canonicalisation arrives as a `toPanelConversationId` parameter, as in `useConversationPanelItems`. The storage medium, the key, the user scope and the translated label stay in `apps/chat`.

**Scope flags.** Two shared libs get additive public API; no global provider or context is added, and no existing export changes meaning.

**i18n**: one new user-visible string, `conversationPanel.draftLabel`. **RTL**: no directional icon; logical spacing only; the parentheses live inside the translated string. **Accessibility**: the marker is visible text inside the row link, so it is part of the accessible name. **Feature gating**: reuses `conversation-drafts` (default on). **Loading skeleton**: none; the data is local, not server-loaded. **Backend / OpenAPI / telemetry**: none.

**Rollback**: not breaking. Every addition is optional or new, and the stored blob keeps `version: 1`, so there is nothing to migrate. Reverting removes the optional members, one hook, one function and one optional field; a host that never passes `hasDraft` renders rows exactly as today. Turning `conversation-drafts` off removes the marker at once.

## Acceptance criteria

1. Type in conversation A, open conversation B: A's sidebar row shows "(draft)" after its title; B's row does not.
2. Return to A: the draft is restored as today and A's row shows no marker while it is open. Navigate away again and the marker is back.
3. Clear A's input, or send successfully, then leave: no marker.
4. Delete A, delete all, or log out: no marker remains for the removed drafts.
5. A long title still ends in an ellipsis and keeps "(draft)" visible; a screen reader reads the row as "Title (draft)".
6. Searching for "draft" matches only titles; the marker is never highlighted.
7. With `conversation-drafts` off, no marker renders and nothing is written.
8. The marker uses an RTL-safe layout and the `--cp-draft-label` color token with a contrast of at least 4.5:1 on default, hover and active rows.
9. Navigating between conversations re-renders only the two affected rows, as `conversation-history-panel` already requires.
10. A host whose store has no `listIds`/`subscribe` keeps working with no markers.
11. `useConversationDraftIds` and `applyConversationDraftMarks` are importable from `@epam/ai-dial-chat-hooks/conversation` and the package root, documented with compiling examples; `npm run validate:docs` and `npm run validate:specs` pass.
