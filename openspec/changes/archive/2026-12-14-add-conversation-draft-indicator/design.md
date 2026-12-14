## Context

See `proposal.md` for the motivation and the decisions already settled (`sessionStorage` stays, main sidebar list only). Requirements are in the two delta specs; this document records how they are met and why.

What exists today, and what constrains the approach:

- **The store is synchronous and silent.** `ConversationDraftStore` has `read`, `write`, `remove`, `clear` and nothing that lists or notifies (`libs/chat-hooks/src/conversation/conversation-draft/conversation-draft.ts`). `createWebStorageConversationDraftStore` re-reads the single JSON blob on every call and keeps no state of its own.
- **Every caller builds its own store.** `useConversationDraftStore` returns a `useMemo`-cached store per component, and four places call it: `ConversationsContext`, `useComposerDraftWiring`, `useLogout` and, with this change, `ConversationPanelView`. The composer writes through one instance and the sidebar would read through another, so a notifier held inside one instance never reaches the other.
- **The sidebar's row identity is load-bearing.** `useConversationPanelItems` caches mapped rows per DTO, `ConversationRow` is `memo`, and `conversation-history-panel` requires that navigating between chats re-renders only the two rows that change active state. The display step that hides the unread dot on the open chat already copies a single row to honour this (`ConversationPanelView.tsx`, `displayedConversations`).
- **Two id forms.** The composer saves under `conversation.id` normalised by `normalizeConversationId` (route prefix stripped). Panel rows use `toPanelConversationId`, which also percent-decodes. The two agree for ordinary ids and can differ for encoded ones.
- **Existing specs render the store hook bare.** `useConversationDraftStore.spec.ts` and `ConversationView.draft.spec.tsx` mock `UserContext` and `useUiFeature` and mount the real hook with `renderHook`; there is no provider to hang a shared instance on.

## Goals / Non-Goals

**Goals:**

- The marker follows the real draft set without a reload, and a keystroke in a conversation that already has a draft costs nothing in the sidebar.
- No existing caller, signature, storage key or stored blob changes.
- `libs/conversation-panel` learns one boolean and one string; `libs/chat-hooks` learns no storage medium.
- A second host (the client application) can adopt the marker with the two new helpers and its own row component.

**Non-Goals:**

- A global "drafts" context or provider.
- A separately persisted "has draft" index. The blob is the single source of truth.
- Any change to the composer's save, flush or restore timing.
- Cross-tab notification. The contract leaves room for it (Decision 2) but ships none.

## Decisions

### 1. Observability is two optional members on the existing store contract

`listIds?(): readonly string[]` and `subscribe?(listener): () => void` join `ConversationDraftStore`; both factories implement them.

- **Optional, not required.** A host-written store keeps compiling and working; the hook treats a missing member as "no drafts known".
- **Over a second `ObservableConversationDraftStore` interface:** the hook would still need a runtime guard, and hosts would hold two types for one object.
- **Over a required member:** breaks every host store written against the shipped contract for a purely additive feature.
- **Over deriving the set in the app** by `read`-ing every conversation id: the sidebar would parse the blob once per row and still would not know when to re-read.

### 2. Notification goes through a registry keyed by `storageKey`, not through the instance

A module-level `Map<storageKey, Set<listener>>` in `conversation-draft-store.ts`. An instance's `subscribe` adds to its key's set; any instance's mutation notifies that key's set; a set is deleted when empty. This is the one piece of module state the spec allows, because it mirrors the storage itself: the storage key is already the identity of the shared data, and the registry only says "this key changed".

Alternatives:

| Option | Verdict |
| --- | --- |
| **Registry keyed by `storageKey`** (chosen) | Instances need no coordination, every caller and spec keeps working, and a `storage`-event listener for a future `localStorage` store would simply call the same emit. |
| One shared instance through a new context provider | Explicit identity, no module state. Rejected: it rewrites how four callers get the store, forces a provider into every spec that mounts them, `AppRoot` and `docs/architecture.md`, and `useConversationDraftStore` would have to throw outside it (the existing specs render it bare). |
| Notify only within an instance | The composer's instance and the sidebar's never meet. Broken by construction. |
| Re-read on navigation | Races the composer's post-render flush. Rejected in `proposal.md`. |

The registry notifies after the store attempts the write, using the key sets before and after (`write`, `remove`, `clear` already load the blob, so no extra read). A notification is a hint: if the storage rejected the write, listeners read the unchanged snapshot and nothing re-renders.

### 3. `listIds()` is a cached snapshot, compared by content

`useSyncExternalStore` calls `getSnapshot` on every render and needs the same reference until something changes, so:

- The store keeps `lastRaw` (the string `getItem` returned) and `lastIds`. If the raw string is unchanged it returns `lastIds` without parsing.
- If the raw string changed it parses with the existing `load()`, builds the key list and compares it with `lastIds` as a set. Equal sets return `lastIds`, which is what makes a text-only rewrite (a keystroke's debounced write) invisible to subscribers even when another instance wrote it.
- An absent or throwing `Storage` returns one frozen module-level empty array.

The cost per render of a subscriber is one `getItem` and one string comparison. The parse runs only when the blob actually changed, at most once per debounced write while the user types, and only if something is subscribed and asks.

### 4. Marks are applied in a display step, by a pure function in `chat-hooks`

`applyConversationDraftMarks` sits next to `applyActiveScheduledTaskRun` as the precedent: generic over `{ id, hasDraft? }`, no import of a feature lib (`AGENTS.md` does not list `conversation-panel` among the feature libs `chat-hooks` may import), id canonicalisation injected as `toPanelConversationId`.

In `ConversationPanelView` the order is: `useConversationPanelItems` output, then `applyConversationDraftMarks`, then the existing unread rule, then `ConversationListSection`. Each step returns its input array when it changes nothing, so:

- typing in the open chat: the draft set gains an id, the active id is exempt, the step returns the same array, no row re-renders;
- navigating A to B with a draft in A: A loses the exemption and gains the flag, B gains the exemption, and the two rows are the only new objects;
- a draft being saved or removed elsewhere: one row changes.

Not inside `useConversationPanelItems`: its cache is keyed by DTO and by the mapper's identity, so adding the draft set to the mapper would rebuild every row whenever any draft appeared.

**Implementation clarification (approved during apply).** A changed item rebuilds the virtual-row array, which currently reaches every `ConversationRow` through its `rows` prop, and recreates the drag-start callback because it depends on the visible conversation list. `RowRenderer` will pass the array only while `draggingId` is non-null: idle rows do not use it. The drag-start callback will read the latest rows and visible conversations from the list's refs instead of depending on their identities. During a drag every row still receives current drop-position data. The render-count regression must exercise the real memoised rows, not a mock that ignores `rows`.

`ConversationPanelView` will also keep a per-instance `WeakMap` from each original mapped item to its changed draft-marked variant, encapsulated by the app-private `createConversationDisplayItemCache` utility in `apps/chat/src/utils/conversation-draft-marks.ts`. After the pure helper runs, the display step reuses a cached variant when its `hasDraft` value agrees. The original item is retained for an unchanged flag. This avoids recreating already-marked, unrelated rows on navigation or when another draft appears. The cache contains only deterministic immutable display values, releases removed items naturally, and adds no store, provider, public helper or host knowledge to either lib. The utility has its own regression tests; the view derives display values without mutating a React-owned hook argument.

Pinned-project children remain unmarked and must not re-render merely because a main-list draft changes. Their nested position formerly arrived as the whole rebuilt virtual row. `RowRenderer` will memoise the four `NestedRowPosition` primitives for both nested conversations and See all, so an unchanged position retains its identity while real membership changes still update the ARIA position and guide line. The app's render-count regression includes a pinned tree and See all.

The same display-item cache also retains the active row's `isUnread: false` variant, comparing both display flags. Otherwise any new marked array would recreate that cleared-unread row even when another conversation alone gained a draft. This does not change the unread rule or its ordering; it preserves the identity of its unchanged result. A regression covers an active unread B while A gains a draft.

### 5. The row marker is a sibling of the title, not part of it

Without a draft the row renders exactly the `Highlight` it renders today. With a draft, `ConversationRow` wraps the title and the label in a `flex min-w-0 items-baseline gap-1` span: the title is `min-w-0 flex-initial` and shrinks without growing, the label is `shrink-0`. The `flex-initial` override is needed because the kit gives `Highlight` a default `flex-1`: a browser check showed that it otherwise pushes the marker to the far edge after a short title. The override puts "(draft)" next to the name and lets a long title ellipsize first. Keeping the label outside `Highlight` is what keeps search, the title tooltip and the highlight mark away from it.

Plumbing follows `unreadIndicatorLabel` and `unreadItemTitleClassName` layer by layer (`ConversationListLabels`, `ConversationListTypography`, `ConversationListColors`, the virtual-row props, `RowRenderer`, `ConversationList`, `ConversationPanel`); every layer must forward the new field or the child falls back to its English default (`.claude/rules/libs.md`, "Every declared prop must be read"). The color is `--cp-draft-label`, read in `ConversationPanel.module.scss` beside `.unreadDot` and set by `buildCssVars` where `--cp-unread-dot` is set. The typography default `dial-small-text` is confirmed against the kit scale.

### 6. Reuse the existing flag, keep ids in the host's hands

No new UI feature: `useConversationDraftStore` already returns `undefined` when `conversation-drafts` is off or nobody is signed in, and an `undefined` store yields no ids and so no marks. The draft ids are canonicalised through `toPanelConversationId` before matching, and the new app spec writes drafts under both the prefixed and the percent-encoded forms to prove the two id forms meet.

### 7. i18n carries the parentheses

`conversationPanel.draftLabel` is `"(draft)"`, with the parentheses, as one string. A translator then owns the punctuation and its bidi behaviour; the lib adds no glyph of its own. The enum member goes in `apps/chat/src/constants/i18n-keys/conversation-panel.ts` and the value in `en.json` (there is no other locale file).

## Risks / Trade-offs

- **[Module-level registry is hidden shared state]** → It is an empty container allocated at import and changed only by `subscribe`, so it is not an import-time effect and the `chat-hooks` guard (`libs/chat-hooks/src/tests/no-import-time-effects.spec.ts`) still holds. It is keyed by the caller's `storageKey`, deleted when empty, and covered by tests that subscribe and unsubscribe in `afterEach`. If a host bundles two copies of `chat-hooks`, each has its own registry and cross-instance notification silently degrades to "marker appears on the next render"; hosts already must dedupe the package (it is a peer).
- **[`Highlight` may not shrink inside a flex row]** → The wrapper gives the title `min-w-0`; the implementer checks truncation in a browser at narrow and mobile widths. If it does not shrink, wrap it in a `min-w-0` block rather than changing the kit. jsdom cannot test layout, so the unit tests assert structure, text and accessible names only.
- **[Contrast]** → The default resolves to the secondary text token. `.claude/rules/a11y.md` allows it for genuinely secondary text but measures it at about 6.2:1 on light surfaces, below the AAA 7:1 target. The spec commits to 4.5:1 and the state is also carried by text, not color alone. A host can set `colors.draftLabel`; a reviewer who wants AAA here switches the default to the primary token, a one-line change.
- **[Id forms disagree for an unusual id]** → The marker would not appear for that row, with no error. Mitigated by canonicalising through the same function that builds row ids and by the two-form spec; the failure mode is a missing marker, never a wrong one.
- **[The marker appears one commit after the row stops being active]** → The composer flushes the outgoing draft in an effect after render, so row A first renders unmarked and gains the marker on the notification. The title's slot is already laid out, so the shift is one label, not a reflow of the list.
- **[A draft for a conversation no longer listed]** → Stale ids match no row and are harmless; the 50-entry cap bounds them.
- **[Scheduled-task runs]** → A collapsed task row represents one run; a draft in an older hidden run shows nothing until that run is the row. Accepted and written into the spec rather than widening the grouping logic.
- **[Spec drift found, not fixed]** → The shipped spec and docs name `LogoutConfirmationModal` as the place logout clears drafts; the code does it in `apps/chat/src/hooks/logout/useLogout.ts`. Left for a follow-up (`tasks.md`).

## Migration Plan

### Approved verification companion

The feature itself adds no backend behavior or endpoint. The full check found
a pre-existing SDK upload-body cast in
`apps/chat-api/src/metadata-generation/icon/write-icon.ts`; the user approved
the isolated repair. Reuse the existing `toUploadBody` bridge from
`apps/chat-api/src/dial/upload-body.ts`, preserving the exact `FormData`,
credentials, signal and response handling. Verify the existing icon-upload
spec, backend typecheck/lint, then resume the full lint/format and test stages
that the initial full command did not complete. No SDK, API contract, OpenAPI
artifact or dependency changes are needed.

Additive only. No data migration: the blob keeps `version: 1`, the key keeps its name, and a store without the new members behaves as before. Ship behind nothing new; `conversation-drafts` off removes the marker. Rollback is a revert of the commit: the optional members, one hook, one function and one optional row field disappear, and nothing stored needs cleanup.

## Open Questions

- Should the pinned-project tree and the project page lists show the marker later? The helpers apply unchanged (`usePinnedProjectsPanel` would call `applyConversationDraftMarks` on its own rows); it needs only a product decision and the matching row work in `libs/projects`.
- Is the AA default colour acceptable, or should it be primary-token AAA? Decide at review; either value satisfies every scenario, since both clear the 4.5:1 floor.
