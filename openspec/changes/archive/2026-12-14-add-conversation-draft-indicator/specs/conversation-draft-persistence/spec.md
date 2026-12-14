## MODIFIED Requirements

### Requirement: Reusable draft model and injected store contract in chat-hooks

`@epam/ai-dial-chat-hooks` SHALL export the following from `libs/chat-hooks/src/conversation/conversation-draft/`, re-exported through `libs/chat-hooks/src/entry-points/conversation.ts` and `libs/chat-hooks/src/index.ts`:

- `ConversationDraft`: `{ text: string; skills: RequestSkill[]; updatedAt: number }`. `RequestSkill` comes from `@epam/ai-dial-chat-shared`.
- `ConversationDraftStore`: `{ read(conversationId): ConversationDraft | undefined; write(conversationId, draft): void; remove(conversationId): void; clear(): void; listIds?(): readonly string[]; subscribe?(listener): () => void }`. The first four members are required. `listIds` and `subscribe` are optional and are specified in "Draft stores report which conversations hold a draft" below.

The contract's guarantees:

- **The interface is synchronous.** A host that needs async persistence can wrap it behind a sync cache.
- **No implementation may throw** to the caller.
- **The lib picks no storage.** The lib SHALL NOT choose a storage medium, a storage key, a user scope or an id-canonicalisation rule. Those arrive through factory options or a host-implemented store.
- **Observability is optional.** A host-implemented store MAY omit `listIds` and `subscribe`. Everything that needs them treats their absence as "no draft is known", never as an error.

Gating and cross-cutting concerns:

- **State owner.** The store instance is created and owned by the host. In `apps/chat` that is `useConversationDraftStore` in `apps/chat/src/hooks/conversation/useConversationDraftStore.ts`.
- **Feature gate:** none.
- **i18n:** no strings, so no keys.
- **RTL:** none, since this is behaviour only.
- **Accessibility:** none new.
- **Observability:** none.
- **New dependencies or peers:** none.

#### Scenario: Host supplies its own store

- **WHEN** a client host implements `ConversationDraftStore` over its own persistence and passes it to `useConversationComposerDraft`
- **THEN** drafts are read and written only through that store, and the lib touches no browser storage

#### Scenario: Host store without observability

- **WHEN** a client host's store implements only `read`, `write`, `remove` and `clear`
- **THEN** saving, restoring and clearing drafts work as before, and nothing that consumes `listIds` or `subscribe` throws

#### Scenario: Lib sources carry no host knowledge

- **WHEN** the sources under `libs/chat-hooks/src/conversation/conversation-draft/`, `libs/chat-hooks/src/conversation/useConversationComposerDraft/` and `libs/chat-hooks/src/conversation/useConversationDraftIds/` are inspected
- **THEN** they contain:
  - no `sessionStorage` or `localStorage` identifier;
  - no storage-key literal;
  - no import from `apps/*`, app contexts, routing, i18n, env or the generated API client;
  - no module-level state other than the notification registry, which is keyed by the `storageKey` the caller supplies.

## ADDED Requirements

### Requirement: Draft stores report which conversations hold a draft

Both store factories SHALL implement the optional members of `ConversationDraftStore`:

- **`listIds()`** returns the ids of the entries the store currently holds, in the form the store keys them (after `normalizeId`). A draft whose text is empty or whitespace-only and whose `skills` is empty is not an entry (see "Store factories shipped by chat-hooks").
- **`subscribe(listener)`** registers `listener` and returns a function that unregisters it. The listener is called with no arguments.

The members SHALL behave as follows:

- **Stable snapshot.** Consecutive calls to `listIds()` return the same array reference while the set of ids is unchanged. That includes a write that only changes the `text`, `skills` or `updatedAt` of an entry already present, and a rewrite of the same set by another store instance. The reference changes only when an id is added or removed.
- **When listeners are called.** A listener is called after any change to the set of ids: a write that adds an id, a `remove` or `clear` that removes one, a write of an empty draft that removes one, and an eviction that drops one (the `maxEntries` cap or the quota retry). It is NOT called for a write that leaves the set of ids unchanged, so typing in a conversation that already holds a draft causes no notification.
- **A notification is a hint, not the truth.** `listIds()` always reflects what the storage holds at the time it is called. A write that the storage rejected may still notify, and the following `listIds()` then returns the unchanged snapshot.
- **Shared across instances of one key.** For the web-storage store, listeners of every instance created over the same `storageKey` in the same document are notified by a change made through any of those instances. An instance over another `storageKey` is not notified. The registry entry for a key is removed when its last listener unsubscribes.
- **Memory store.** `createMemoryConversationDraftStore` notifies the listeners of its own instance only, since instances share no data.
- **Failures.** No listener error reaches the writer or stops other listeners from being called. An absent or throwing `Storage` makes `listIds()` return one empty array and makes no notification fire; `subscribe` still returns a working unsubscribe function.
- **Scope.** Changes made in another browser tab are out of scope: the `sessionStorage` that `apps/chat` uses is not shared between tabs.

Cross-cutting concerns: no feature gate of its own, no i18n, no RTL or accessibility impact, no observability, no new dependencies or peers. The snapshot is the only cached value; it is replaced on any change to the set of ids, and no TTL applies.

#### Scenario: Adding the first draft notifies

- **WHEN** a subscribed listener exists and `write('a', { text: 'hello', skills: [], updatedAt: 1 })` is called on an empty store
- **THEN** the listener is called once and `listIds()` returns `['a']`

#### Scenario: Typing in a conversation that already has a draft is silent

- **WHEN** the store holds an entry for `a` and `write('a', ...)` is called again with different text
- **THEN** no listener is called, and `listIds()` returns the same array reference as before the write

#### Scenario: Emptying or removing a draft notifies

- **WHEN** the store holds an entry for `a` and `write('a', { text: '  ', skills: [], updatedAt: 2 })` is called
- **THEN** a listener is called and `listIds()` no longer contains `a`
- **WHEN** the store holds an entry for `b` and `remove('b')` or `clear()` is called
- **THEN** a listener is called and `listIds()` no longer contains `b`

#### Scenario: Eviction notifies

- **WHEN** 50 entries are stored, a 51st conversation's draft is written, and a listener is subscribed
- **THEN** the listener is called, and `listIds()` no longer contains the oldest-`updatedAt` id

#### Scenario: Two instances over one key see each other

- **WHEN** two web-storage stores are created with the same `storageKey`, a listener subscribes through the first, and the second writes a draft for a new conversation
- **THEN** the listener is called and the first store's `listIds()` contains the new id

#### Scenario: Another key is not notified

- **WHEN** two web-storage stores are created with different `storageKey` values, a listener subscribes through the first, and the second writes a draft
- **THEN** the listener is not called

#### Scenario: Unsubscribing stops notifications

- **WHEN** a listener calls the function `subscribe` returned and a draft is then written
- **THEN** the listener is not called

#### Scenario: A throwing listener does not break the writer

- **WHEN** one subscribed listener throws and another is subscribed to the same key
- **THEN** `write` returns normally and the second listener is still called

#### Scenario: Absent storage degrades silently

- **WHEN** `getStorage()` returns `undefined`
- **THEN** `listIds()` returns an empty array, repeated calls return the same reference, and no listener is ever called

### Requirement: Headless hook and pure function turn draft ids into row marks

`@epam/ai-dial-chat-hooks` SHALL export two helpers, re-exported through `libs/chat-hooks/src/entry-points/conversation.ts` and `libs/chat-hooks/src/index.ts`.

**`useConversationDraftIds(store)`** from `libs/chat-hooks/src/conversation/useConversationDraftIds/useConversationDraftIds.ts`:

- It returns the ids of `store.listIds()` and re-renders its host only when that set changes, subscribing through `store.subscribe`.
- It returns one constant empty array when `store` is `undefined` or lacks `listIds` or `subscribe`.
- It resubscribes when `store` changes and unsubscribes on unmount.
- It stays correct under concurrent rendering: it reads the store only through `useSyncExternalStore`.

**`applyConversationDraftMarks(items, draftIds, options)`** from `libs/chat-hooks/src/conversation/conversation-draft/conversation-draft-marks.ts`:

- `items` is any list of objects with an `id: string` and an optional `hasDraft?: boolean`. The function is generic over the item type and imports no feature lib.
- `options.toPanelConversationId` canonicalises each id in `draftIds` into the form the items use. The host passes the same function it uses to build the item ids, so route, API and percent-encoded id forms meet. The item ids themselves are compared as given.
- `options.activeConversationId` is in the same canonical form. The item with that id is never marked, and its `hasDraft` is cleared if it was set.
- An item whose id matches a draft id gets `hasDraft: true`. An item that matches none and carries `hasDraft: true` loses it.
- The function does not mutate its input. It returns the original array reference when no item changed, and every unchanged item keeps its object identity, so memoised rows do not re-render.

Cross-cutting concerns: no feature gate (the host passes `undefined` as the store when the feature is off), no i18n, no RTL or accessibility impact, no observability, no new dependencies or peers.

#### Scenario: A draft id marks the matching item

- **WHEN** `applyConversationDraftMarks` receives items `a`, `b` and `c`, the draft ids `['b']` and no active id
- **THEN** only the item for `b` has `hasDraft: true`, and the items for `a` and `c` are the same objects as before

#### Scenario: Differently shaped ids meet

- **WHEN** a draft id is `conversations/bucket/a%20b` and `toPanelConversationId` maps it to `bucket/a b`, the item id
- **THEN** the item with id `bucket/a b` is marked

#### Scenario: The active item is exempt

- **WHEN** the draft ids contain the active conversation's id
- **THEN** that item is not marked, and an item for it that carried `hasDraft: true` has the flag cleared

#### Scenario: Nothing changed keeps the array

- **WHEN** the draft ids match no item and no item carries `hasDraft`
- **THEN** the same array reference is returned

#### Scenario: A removed draft clears its mark

- **WHEN** an item carries `hasDraft: true` and its id is no longer among the draft ids
- **THEN** the returned item no longer has `hasDraft: true`, and every other item keeps its identity

#### Scenario: Hook follows the store

- **WHEN** `useConversationDraftIds(store)` renders over a store holding no drafts and the store then gains a draft for `a`
- **THEN** the hook re-renders once and returns `['a']`

#### Scenario: Hook ignores typing in an existing draft

- **WHEN** the store already holds a draft for `a` and the text of that draft changes
- **THEN** the host of `useConversationDraftIds` does not re-render

#### Scenario: Hook with no usable store

- **WHEN** the store is `undefined`, or implements neither `listIds` nor `subscribe`
- **THEN** the hook returns an empty array and never throws

### Requirement: apps/chat marks sidebar conversations that hold a draft

`ConversationPanelView` (`apps/chat/src/components/ConversationPanel/ConversationPanelView.tsx`) SHALL mark each conversation row that holds a stored draft, so the sidebar shows which chats have unsent text. All draft logic stays in `@epam/ai-dial-chat-hooks`; the app supplies host-owned facts only.

- **Source.** The view calls `useConversationDraftStore()` and passes the store to `useConversationDraftIds`. It does not create a second kind of store and it adds no storage key, context or provider.
- **Marking.** The view applies `applyConversationDraftMarks` to the mapped panel items, with `toPanelConversationId` from `apps/chat/src/utils/conversation-id-match.ts` and the panel's active conversation id, in the same display step that already hides the unread dot of the open chat, and before it. The result feeds `ConversationListSection` as `conversations`.
- **Label.** `sectionLabels` carries `draftLabel`, filled with `t(ConversationPanelI18nKeys.DraftLabel)`. The key is `conversationPanel.draftLabel` and its English value is `"(draft)"`, parentheses included, so a translation controls them. The `sectionLabels` object stays referentially stable.
- **Open chat.** The row of the open conversation is never marked. The marker appears on a row when the user leaves it, and disappears when the user opens it.
- **Gate.** While the `conversation-drafts` UI feature is off, or while no user is signed in, `useConversationDraftStore` returns `undefined` and no row is marked. No new feature key is introduced.
- **Which rows.** Only the rows of the main conversation list are marked. The pinned-project trees and the project page conversation lists are not.
- **Scheduled tasks.** A collapsed scheduled-task row is marked for the conversation id it currently represents. A draft in an older run hidden behind a collapsed row is not shown until that run is the one the row represents.
- **Search.** The marker is not part of the title: a search query is matched and highlighted against titles only.
- **Re-renders.** Navigating between conversations changes the items of at most the two rows that gain or lose the active state, and a draft appearing or disappearing changes the item of that row only. Every other item keeps its identity.
- **Observability and cache:** none. No loading skeleton: the data is local, not server-loaded.

#### Scenario: Leaving a conversation with unsent text marks its row

- **WHEN** the user types "compare these two plans" into conversation A, then opens conversation B
- **THEN** A's sidebar row shows "(draft)" after its title, and B's row does not

#### Scenario: The open conversation shows no marker

- **WHEN** the user returns to A, whose draft is restored in the input
- **THEN** A's row shows no "(draft)" marker

#### Scenario: Sending or clearing removes the marker

- **WHEN** the user sends A's message successfully, or empties A's input, and then opens B
- **THEN** A's row shows no marker

#### Scenario: Eviction removes the marker

- **WHEN** A holds a draft and the user deletes A, or deletes all conversations, or logs out
- **THEN** no marker remains for the removed drafts

#### Scenario: Feature off means no marker

- **WHEN** an overlay host's `enabledFeatures` omits `'conversation-drafts'` and the user types into A and opens B
- **THEN** no row shows "(draft)" and no `conversationDrafts:<userSub>` key is written

#### Scenario: Drafts are per user

- **WHEN** user `alice` leaves a draft in A and user `bob` signs in on the same tab
- **THEN** bob's sidebar shows no marker on A

#### Scenario: A pinned-project chat row is not marked

- **WHEN** a chat under a pinned project holds a draft
- **THEN** its row in the pinned-project tree shows no "(draft)" marker

#### Scenario: Search does not match the marker

- **WHEN** A holds a draft and the user searches for "draft"
- **THEN** only conversations whose title contains "draft" are listed, and the marker text is not highlighted

#### Scenario: Navigation re-renders only the affected rows

- **WHEN** the user opens B from A, where A holds a draft and rows C and D hold none
- **THEN** only the rows for A and B re-render
