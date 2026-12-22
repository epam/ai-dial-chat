## MODIFIED Requirements

### Requirement: apps/chat adapter for existing conversations

`apps/chat` SHALL keep only host-owned knowledge and SHALL delegate all draft logic to `useConversationComposerDraft`.

- **Store.** `useConversationDraftStore` (`apps/chat/src/hooks/conversation/useConversationDraftStore.ts`) returns a `useMemo`-cached `createWebStorageConversationDraftStore` with these options:
  - `getStorage: () => window.sessionStorage`;
  - `storageKey` set to `` `${StorageKey.ConversationDrafts}:v2:${user.sub}` ``, using the member `ConversationDrafts = 'conversationDrafts'` in `apps/chat/src/types/storage-key.ts`;
  - `normalizeId: toPanelConversationId` from `apps/chat/src/utils/conversation-id-match.ts`, so route, list and DIAL Core id forms of one conversation share one entry.
  It returns `undefined` while there is no signed-in user, or while the `conversation-drafts` UI feature is off (see "Drafts are gated by the conversation-drafts UI feature" below).
- **Legacy key.** Drafts written before the `v2` key were stored under `` `${StorageKey.ConversationDrafts}:${user.sub}` `` and keyed with `normalizeConversationId`, which left an encoded application segment (`My%20App`) encoded. When the store is built, `useConversationDraftStore` moves each of them into the `v2` store, unless the `v2` store already holds a draft for that id, and then removes the old key, so a second run moves nothing.
- **Composer.** `ConversationView` (`apps/chat/src/components/ConversationView/ConversationView.tsx`) wires the hook as follows:
  - The draft is keyed by `draftConversationId ?? conversation.id`. `ConversationPage` passes `draftConversationId` as the route id (or the project id it was given), which is encoded like a list id. The conversation body id is a fallback only: a scheduler writes it as plain text, and decoding it would alter a name that literally contains `%25` or `%2F`.
  - `restoreDraft` calls `seedSkillMentions(text, skills)` from the main `useSkillSelectorOverlay` instance when the draft has skills and `selectedDeployment.features?.skillsSupported === true`. Otherwise it calls `seedComposerSeed(text)`.
  - `isRestoreReady` is false only while the stored draft has skills, `selectedDeployment` is unresolved, and the deployments are still loading. A deployment that is still missing once they have loaded gets the text restored only.
  - `shouldSkipRestore` is true for the conversation open at mount when `inputContentRevision` is non-zero at mount, and for no other id afterwards. That includes the same id reopened in the same view.
  - Overlay content present at mount is passed to `handleExternalContent`, and an `inputContentRevision` change back to `0` is ignored.
  - `ConversationInput.onChange` calls the skill hook's `onDraftChange` and then `handleTextChange`.
  - `selectedSkills` changes call `handleSkillsChange`.
  - The overlay `inputContent` seed source calls `handleExternalContent`.
  - `handleSendWithAnchor` routes through `sendWithDraft`, with `resetSkillMentions()` running after it resolves.
- **Overlay hand-off.** `ConversationPage` (`apps/chat/src/pages/Conversation/Conversation.tsx`) treats overlay input content as one-shot. Once `ConversationView` has rendered with it, the page passes `inputContentRevision={0}`, so a later view remount (another conversation opened behind the page's loading skeleton) does not take the stale content for fresh content at mount. The page counts the view as rendered only once it is mounted, on the skeleton timing's `showContent`, so content set while a conversation loads reaches the view that mounts for it.
- **New Chat.** The New Chat composer (`apps/chat/src/components/NewConversationComposer/NewConversationComposer.tsx`) SHALL NOT use drafts.
- **Eviction.**
  - `deleteConversation` in `apps/chat/src/context/ConversationsContext.tsx` calls `store.remove(id)` after the API delete succeeds or reports the conversation not found.
  - `deleteAllConversations` calls `store.clear()` after it succeeds, keeping the drafts of the ids reported in `failed`.
  - `apps/chat/src/components/LogoutConfirmation/LogoutConfirmationModal.tsx` calls `store.clear()` before `logout()`.
  - The overlay `DELETE_CONVERSATION` path reaches the same `deleteConversation`.

#### Scenario: Draft survives "New Chat"

- **WHEN** the user types "compare these two plans" into existing conversation A and clicks "New Chat"
- **THEN** returning to A shows "compare these two plans" in the input

#### Scenario: Skill mentions are restored

- **WHEN** A's draft contains a `/summarize` mention, the deployment supports skills, and the user leaves and returns
- **THEN** the input shows the text with the `/summarize` mention active, and sending includes that skill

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
