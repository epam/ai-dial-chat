## MODIFIED Requirements

### Requirement: apps/chat adapter for existing conversations

`apps/chat` SHALL keep only host-owned knowledge and SHALL delegate all draft logic to `useConversationComposerDraft`.

- **Store.** `useConversationDraftStore` (`apps/chat/src/hooks/conversation/useConversationDraftStore.ts`) returns a `useMemo`-cached `createWebStorageConversationDraftStore` with these options:
  - `getStorage: () => window.sessionStorage`;
  - `storageKey` set to `` `${StorageKey.ConversationDrafts}:${user.sub}` ``, using the new member `ConversationDrafts = 'conversationDrafts'` in `apps/chat/src/types/storage-key.ts`;
  - `normalizeId: normalizeConversationId` from `apps/chat/src/constants/routes.ts`.
  It returns `undefined` while there is no signed-in user, or while the `conversation-drafts` UI feature is off (see "Drafts are gated by the conversation-drafts UI feature" below).
  It returns `undefined` while there is no signed-in user.
- **Composer.** `ConversationView` (`apps/chat/src/components/ConversationView/ConversationView.tsx`) wires the hook as follows:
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
  - `deleteConversations` (select-mode bulk delete) calls `store.remove(id)` for every id it was given that is not reported in `failed`, so the drafts of the conversations that failed to delete are kept.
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
- **THEN** the `conversationDrafts:<userSub>` key is removed

#### Scenario: New Chat screen is unaffected

- **WHEN** the user types on the New Chat screen, opens A, and clicks "New Chat" again
- **THEN** the New Chat input behaves as it does today, and no draft entry exists for it
