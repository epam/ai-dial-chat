## MODIFIED Requirements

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
