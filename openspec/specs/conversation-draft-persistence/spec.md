# conversation-draft-persistence Specification

## Purpose

Per-conversation composer drafts: the reusable draft store contract, store factories and headless `useConversationComposerDraft` hook in `@epam/ai-dial-chat-hooks`, and the `apps/chat` adapter that saves, restores and evicts unsent text and skill mentions for existing conversations.

## Requirements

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

### Requirement: Store factories shipped by chat-hooks

`@epam/ai-dial-chat-hooks` SHALL export two store factories.

**`createWebStorageConversationDraftStore(options)`**, with these options:

| Option | Required | Meaning |
| --- | --- | --- |
| `getStorage: () => Storage \| undefined` | yes | Returns the `Storage` to use. |
| `storageKey: string` | yes | The single key the store writes under. Host-chosen, including any user scope. |
| `maxEntries?: number` | no | Defaults to `50`. |
| `normalizeId?: (id: string) => string` | no | Defaults to identity. |

The store SHALL behave as follows:

- **Format.** It persists one JSON blob `{ "version": 1, "drafts": { [normalizedId]: ConversationDraft } }` under `storageKey`.
- **Cap.** When a write would exceed `maxEntries`, it evicts the entry with the oldest `updatedAt`.
- **Malformed data.** A malformed or unknown-version blob is treated as empty.
- **Quota.** On `QuotaExceededError` it evicts the oldest half and retries once.
- **Removal.** Writing a draft whose `text` is empty or whitespace-only and whose `skills` is empty removes the entry.
- **`clear()`** removes `storageKey`.
- **Failures.** Every storage call is guarded, so an absent `Storage` or a throwing one behaves as an empty, write-ignoring store.

**`createMemoryConversationDraftStore(options?)`** SHALL provide the same semantics (`maxEntries`, `normalizeId`, empty-draft removal) over an in-memory map.

#### Scenario: Two route forms share one entry

- **WHEN** a store created with `normalizeId` writes a draft under `/conversations/abc` and reads `abc`
- **THEN** the draft is returned

#### Scenario: Entry cap evicts the oldest draft

- **WHEN** 50 drafts are stored and a 51st conversation's draft is written
- **THEN** the oldest-`updatedAt` draft is removed and the new draft is stored

#### Scenario: Throwing storage degrades silently

- **WHEN** `getStorage()` returns a `Storage` whose `getItem` or `setItem` throws, or it returns `undefined`
- **THEN** `read` returns `undefined`, `write`, `remove` and `clear` return normally, and nothing is thrown

### Requirement: Headless composer-draft hook

`@epam/ai-dial-chat-hooks` SHALL export `useConversationComposerDraft(params)` from `libs/chat-hooks/src/conversation/useConversationComposerDraft/useConversationComposerDraft.ts`.

Parameters:

| Parameter | Required | Meaning |
| --- | --- | --- |
| `store: ConversationDraftStore \| undefined` | yes | `undefined` makes every handler a no-op. |
| `conversationId: string` | yes | The conversation whose draft is managed. |
| `restoreDraft: (draft: ConversationDraft) => void` | yes | The host seeds its own composer and mention state. |
| `isRestoreReady?: boolean` | no | Defaults to `true`. The host defers the restore while it is `false`. |
| `shouldSkipRestore?: boolean` | no | Defaults to `false`. Set by the host when external content is pending. |
| `debounceMs?: number` | no | Defaults to `300`. |

It SHALL return stable (`useCallback`) handlers:

- `handleTextChange(text)`
- `handleSkillsChange(skills)`
- `handleExternalContent(text)`
- `sendWithDraft(text, send)`
- `clearDraft()`

The hook SHALL behave as follows:

- **Save.** `handleTextChange`, `handleSkillsChange` and `handleExternalContent` record the latest text and skills in refs, never in state, and schedule a debounced `store.write`. `handleExternalContent` replaces the draft with `{ text, skills: [] }`.
- **Flush.** A pending write is flushed synchronously on unmount, on a `conversationId` change (written under the previous id), and on `window` `pagehide`.
- **Restore.** The hook calls `restoreDraft` at most once per `conversationId`, and only once `isRestoreReady` is true. It skips the call when:
  - `shouldSkipRestore` is true;
  - no draft is stored;
  - the user already produced text for this id before the restore became ready.

  When the id changes and no draft is stored, it calls `restoreDraft({ text: '', skills: [], updatedAt: 0 })`, so a host whose view stays mounted can reset a stale seed.
- **Send.** `sendWithDraft`:
  1. cancels any pending write and empties the latest-text ref;
  2. awaits `send()`;
  3. on success, calls `store.remove(conversationId)`, unless the user edited the draft while `send` was in flight, in which case that newer draft is kept;
  4. on rejection, restores the ref to `text`, writes `text` back to the store (the cancelled write may have been its only copy) and rethrows, so the stored draft holds the message the composer puts back.

  Skill changes that arrive after a successful send while the text is empty SHALL NOT re-create the entry.
- **Memoisation.** The handlers' identities SHALL NOT change across renders unless `store` or `conversationId` changes, so hosts can pass them into memoised inputs without re-rendering message lists while a reply streams.

#### Scenario: Draft survives a remount within the debounce window

- **WHEN** the host calls `handleTextChange('compare these two plans')` and unmounts 100 ms later
- **THEN** the store holds that text for the conversation, and a remount for the same id calls `restoreDraft` with it

#### Scenario: Per-conversation isolation on id change

- **WHEN** the host types "draft A" under id A, rerenders with id B, types "draft B", and rerenders with id A
- **THEN** `restoreDraft` receives "draft A" for A, and the store holds "draft B" for B

#### Scenario: Deferred restore waits for readiness

- **WHEN** a stored draft exists and `isRestoreReady` is `false`, then becomes `true`
- **THEN** `restoreDraft` is called once, at the moment it becomes `true`

#### Scenario: Typing before readiness wins over a late restore

- **WHEN** `isRestoreReady` is `false`, the user calls `handleTextChange('new')`, and then readiness flips to `true`
- **THEN** `restoreDraft` is not called, and the stored draft becomes "new"

#### Scenario: External content wins

- **WHEN** `shouldSkipRestore` is `true` at mount and the host calls `handleExternalContent('from host')`
- **THEN** `restoreDraft` is not called, and the stored draft becomes "from host" with no skills

#### Scenario: Successful send clears, failed send keeps

- **WHEN** `sendWithDraft('hello', send)` resolves
- **THEN** the store holds no entry for the conversation
- **WHEN** `send` rejects instead
- **THEN** the rejection propagates, and the stored draft still holds "hello"

#### Scenario: Text typed during a send survives it

- **WHEN** `sendWithDraft('hello', send)` is in flight, the host calls `handleTextChange('next question')`, and `send` then resolves
- **THEN** the store holds "next question" for the conversation

#### Scenario: Emptied input removes the draft

- **WHEN** the host calls `handleTextChange('')` with no skills and the debounce elapses
- **THEN** the store holds no entry for the conversation

### Requirement: ConversationInput reports pasted-text expansion through onChange

`Input` in `libs/conversation-input/src/components/Input/Input.tsx` SHALL call `onChange` with the resulting textarea value when a pasted-text card is expanded into the textarea (`handleExpandPastedText`). This is the same contract the lib already follows for typing, transcript append and command-menu removal. The lib SHALL NOT gain storage, conversation-id, routing or user knowledge, and no public API changes.

#### Scenario: Expanding pasted text fires onChange

- **WHEN** the textarea holds "intro" and the user expands a pasted-text card containing "details"
- **THEN** `onChange` is called once with "intro\ndetails"

### Requirement: apps/chat adapter for existing conversations

`apps/chat` SHALL keep only host-owned knowledge and SHALL delegate all draft logic to `useConversationComposerDraft`.

- **Store.** `useConversationDraftStore` (`apps/chat/src/hooks/conversation/useConversationDraftStore.ts`) returns a `useMemo`-cached `createWebStorageConversationDraftStore` with these options:
  - `getStorage: () => window.sessionStorage`;
  - `storageKey` set to `` `${StorageKey.ConversationDrafts}:v2:${user.sub}` ``, using the member `ConversationDrafts = 'conversationDrafts'` in `apps/chat/src/types/storage-key.ts`;
  - `normalizeId: toPanelConversationId` from `apps/chat/src/utils/conversation-id-match.ts`, so route, list and DIAL Core id forms of one conversation share one entry.
  It returns `undefined` while there is no signed-in user, or while the `conversation-drafts` UI feature is off (see "Drafts are gated by the conversation-drafts UI feature" below).
- **Legacy key.** Drafts written before the `v2` key were stored under `` `${StorageKey.ConversationDrafts}:${user.sub}` `` and keyed with `normalizeConversationId`, which left an encoded application segment (`My%20App`) encoded. When the store is built, `useConversationDraftStore` moves each of them into the `v2` store, unless the `v2` store already holds a draft for that id, and then removes the old key, so a second run moves nothing.
- **Composer.** `ConversationView` (`apps/chat/src/components/ConversationView/ConversationView.tsx`) uses `useComposerDraftWiring` (`apps/chat/src/hooks/conversation/useComposerDraftWiring.ts`) to connect the composer to the draft hook.
  - The draft is keyed by `draftConversationId ?? conversation.id`. `ConversationPage` passes `draftConversationId` as the route id (or the project id it was given), which is encoded like a list id. The conversation body id is a fallback only: a scheduler writes it as plain text, and decoding it would alter a name that literally contains `%25` or `%2F`.
  - When the draft key changes, the composer SHALL clear the outgoing conversation's active mentions before restoring the incoming draft. The reset SHALL leave both stored drafts intact, including while restoration is deferred.
  - `restoreDraft` calls `seedSkillMentions(text, skills)` from the main `useSkillSelectorOverlay` instance when the draft has skills and `selectedDeployment.features?.skillsSupported === true`. Otherwise it synchronizes the skill hook's plain text through `onDraftChange(text)` and calls `seedComposerSeed(text)` with no active mentions.
  - `isRestoreReady` is false only while the stored draft has skills, `selectedDeployment` is unresolved, and the deployments are still loading. A deployment that is still missing once they have loaded gets the text restored only.
  - `shouldSkipRestore` is true for the conversation open at mount when `inputContentRevision` is non-zero at mount, and for no other id afterwards. That includes the same id reopened in the same view.
  - Overlay content present at mount is passed to `handleExternalContent`, and an `inputContentRevision` change back to `0` is ignored.
  - `ConversationInput.onChange` calls the skill hook's `onDraftChange` and then `handleTextChange`.
  - Selecting a skill from a menu SHALL record the resulting text and skill references together, even when insertion bypasses `ConversationInput.onChange`.
  - `selectedSkills` changes within the same conversation call `handleSkillsChange`. The reset on navigation is excluded.
  - The overlay `inputContent` seed source calls `handleExternalContent`.
  - `handleSendWithAnchor` routes through `sendWithDraft`, with `resetSkillMentions()` running after it resolves.
- **Overlay hand-off.** `ConversationPage` (`apps/chat/src/pages/Conversation/Conversation.tsx`) treats overlay input content as one-shot. Once `ConversationView` has rendered with it, the page passes `inputContentRevision={0}`, so a later view remount (another conversation opened behind the page's loading skeleton) does not take the stale content for fresh content at mount. The page counts the view as rendered only once it is mounted, on the skeleton timing's `showContent`, so content set while a conversation loads reaches the view that mounts for it.
- **New Chat.** The New Chat composer (`apps/chat/src/components/NewConversationComposer/NewConversationComposer.tsx`) SHALL NOT use drafts.
- **Eviction.**
  - `deleteConversation` in `apps/chat/src/context/ConversationsContext.tsx` calls `store.remove(id)` after the API delete succeeds or reports the conversation not found.
  - `deleteAllConversations` calls `store.clear()` after it succeeds, keeping the drafts of the ids reported in `failed`.
  - `deleteConversations` (select-mode bulk delete) calls `store.remove(id)` for every id it was given that is not reported in `failed`, so the drafts of the conversations that failed to delete are kept.
  - `apps/chat/src/components/LogoutConfirmation/LogoutConfirmationModal.tsx` calls `store.clear()` before `logout()`.
  - The overlay `DELETE_CONVERSATION` path reaches the same `deleteConversation`.

#### Scenario: Draft survives "New Chat"

- **WHEN** the user types "compare these two plans" into existing conversation A and clicks "New Chat"
- **THEN** returning to A shows "compare these two plans" in the input

#### Scenario: Skill mentions are restored

- **WHEN** A's draft contains a `/summarize` mention, the deployment supports skills, and the user leaves and returns
- **THEN** the input shows the text with the `/summarize` mention active, and sending includes that skill

#### Scenario: Switching to an empty conversation clears the skill chip

- **WHEN** conversation A has an active `/summarize` mention and the user opens conversation B with no draft
- **THEN** B's input is empty, the placeholder is visible, and no skill chip is visible or focusable
- **AND** sending plain text in B includes no skills from A

#### Scenario: A skill selection survives immediate navigation

- **WHEN** the user selects `/summarize` from the slash menu in A, switches to B without typing another character and returns to A
- **THEN** A's input contains the inserted text with a single active `/summarize` chip on a deployment that supports skills

#### Scenario: Skill mentions degrade to text when skills are unsupported

- **WHEN** a stored draft has skill mentions but A's deployment does not support skills
- **THEN** the text is restored and no mention chips are active

#### Scenario: Overlay content wins over a stored draft

- **WHEN** A has the stored draft "old" and the overlay sets input content "new" as A opens
- **THEN** the input shows "new", and A's stored draft becomes "new"

#### Scenario: Spent overlay content does not overwrite another conversation's draft

- **WHEN** the overlay set input content while A was open, and the user then opens B, which has the stored draft "mine" and is not cached
- **THEN** B's input shows "mine", and B's stored draft is unchanged

#### Scenario: Skill draft of a conversation whose model is gone

- **WHEN** A's stored draft has skill mentions and A's deployment is missing once the deployments have loaded
- **THEN** the text is restored and no mention chips are active

#### Scenario: Drafts are scoped per user

- **WHEN** user `alice` leaves a draft in A and user `bob` signs in on the same tab and opens A
- **THEN** bob's input is empty

#### Scenario: Delete and logout evict drafts

- **WHEN** A has a draft and the user deletes A
- **THEN** no entry for A remains
- **WHEN** the user deletes all conversations and B fails to delete
- **THEN** only B's draft remains
- **WHEN** the user confirms logout
- **THEN** the `conversationDrafts:v2:<userSub>` key is removed

#### Scenario: New Chat screen is unaffected

- **WHEN** the user types on the New Chat screen, opens A, and clicks "New Chat" again
- **THEN** the New Chat input behaves as it does today, and no draft entry exists for it

#### Scenario: Legacy drafts are moved to the v2 key

- **WHEN** `conversationDrafts:alice` holds a draft for `bucket/applications/app/My%20App__1.0.0__Hi__r1` and alice opens the app
- **THEN** `conversationDrafts:v2:alice` holds that draft under `bucket/applications/app/My App__1.0.0__Hi__r1`, and `conversationDrafts:alice` is removed

#### Scenario: A scheduled conversation with a literal percent escape keeps one draft

- **WHEN** a scheduled conversation's body id is `bucket/.scheduler/s1/gpt-4o__50%25 done%2FQ1__r1` and its route id is `bucket/.scheduler/s1/gpt-4o__50%2525%20done%252FQ1__r1`, and the user types into it
- **THEN** the draft is stored under `bucket/.scheduler/s1/gpt-4o__50%25 done%2FQ1__r1`, the same key the sidebar reads for that row

### Requirement: Drafts are gated by the conversation-drafts UI feature

Per-conversation drafts SHALL be controlled by the `conversation-drafts` UI feature (`OverlayFeature.ConversationDrafts` in `libs/chat-overlay/src/protocol/overlay-protocol.ts`). It is in `DEFAULT_ENABLED_UI_FEATURES` (`apps/chat/src/constants/ui-features.ts`), so drafts are on unless an operator's `ENABLED_UI_FEATURES` or an overlay host's `enabledFeatures` leaves the key out. Both of those replace the default set rather than adding to it, so a host that passes its own list SHALL name `conversation-drafts` to keep drafts.

- `useConversationDraftStore` resolves the flag through `useUiFeature` and SHALL return `undefined` while it is off. `useConversationComposerDraft` then makes every handler a no-op, so one switch stops saving, restoring and eviction in `ConversationView`, `ConversationsContext` and `LogoutConfirmationModal`.
- While the flag is off, `useConversationDraftStore` SHALL clear the signed-in user's stored drafts, so turning the flag back on in the same tab never restores stale text.
- The flag SHALL stay in `apps/chat`. `libs/chat-hooks` SHALL NOT read UI features, consistent with the library isolation rule.
- `apps/chat-api`'s `KNOWN_UI_FEATURES` SHALL list `conversation-drafts`, so the operator env var accepts the key.

**Feature flag:** `conversation-drafts`, default on. This repo has no `ENABLED_FEATURES`/`ENABLED_FEATURES_ROLES` gating for it.

**RTL impact:** None. No UI is added.

**Accessibility / i18n impact:** None. The flag only changes whether the input starts with restored text.

#### Scenario: Drafts work with the default feature set

- **WHEN** neither `ENABLED_UI_FEATURES` nor an overlay `enabledFeatures` is set, and the user leaves a draft in A and returns
- **THEN** A's input shows the draft

#### Scenario: A host that leaves the key out gets no drafts

- **WHEN** an overlay host passes `enabledFeatures` without `'conversation-drafts'`, and the user types into A, switches away and returns
- **THEN** A's input is empty, and no `conversationDrafts:v2:<userSub>` key is written

#### Scenario: Turning the flag off discards stored drafts

- **WHEN** `conversationDrafts:v2:<userSub>` holds drafts and the effective UI-feature set no longer includes `conversation-drafts`
- **THEN** the key is removed from `sessionStorage`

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
- **Marking.** The view applies `applyConversationDraftMarks` to the mapped panel items, with `draftKeyToPanelConversationId` from `apps/chat/src/hooks/conversation/useConversationDraftStore.ts` as its `toPanelConversationId` option and the panel's active conversation id, in the same display step that already hides the unread dot of the open chat, and before it. The result feeds `ConversationListSection` as `conversations`. Stored keys are panel ids already, so `draftKeyToPanelConversationId` is the identity: passing them through `toPanelConversationId` again would decode a literal `%25` or `%2F` a second time.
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
- **THEN** no row shows "(draft)" and no `conversationDrafts:v2:<userSub>` key is written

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
