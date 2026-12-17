## MODIFIED Requirements

### Requirement: Conversations context exposes duplicate
`ConversationsContext` SHALL expose `duplicateConversation(id: string): Promise<string>` that performs an optimistic update, calls the server-api, and returns the new conversation ID.

The optimistic lifecycle is:
1. Before the API call, a placeholder `ConversationListItemDto` is prepended to the list. The placeholder carries a client-generated UUID as its `id`, the source conversation's `title` (or `''` when the source is not in the list; the source is looked up with `conversationIdsMatch`, so route and list id forms of one conversation match), `updatedAt: Date.now()`, and `sharedWithMe: false`, `publishedWithMe: false`, `isPinned: false`, `isReadonly: false`, `isScheduledTask: false`.
2. The source id is passed through `toConversationRequestId` (strip the `conversations/` prefix, then decode each segment exactly once) before calling the server-api. Once the API call resolves, the placeholder's `id` is replaced in-place with the returned `newPath`.
3. `silentRefreshConversations` is fired in the background to reconcile with the server without showing a loading state.
4. On API failure, the placeholder is removed and the error is re-thrown.

#### Scenario: Optimistic item appears immediately
- **WHEN** `duplicateConversation(id)` is called
- **THEN** a new entry with the source conversation's title appears at the top of the list before the API call resolves

#### Scenario: Placeholder replaced with real id on success
- **WHEN** the API call resolves with `newPath`
- **THEN** the placeholder entry's id is updated to `newPath` and the returned string is `newPath`

#### Scenario: Error propagation removes placeholder
- **WHEN** the backend returns an error
- **THEN** the placeholder is removed from the list and the error is re-thrown so callers can handle it
