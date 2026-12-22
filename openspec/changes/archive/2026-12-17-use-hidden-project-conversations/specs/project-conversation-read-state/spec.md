## MODIFIED Requirements

### Requirement: Project read state is stored per user, keyed by project id, as the version last viewed

`ConversationReadStateService` (`apps/chat-api/src/scheduled-task-unread/conversation-read-state.service.ts`) SHALL persist project chat read state in the caller's own `.client_data/.viewed-conversations.json`, in its existing field next to `conversationIds`:

```ts
interface ViewedConversations {
  version: 1;
  conversationIds: string[];
  /** projectId → (conversation id → content version last viewed). */
  projectConversationIds: Record<string, Record<string, string>>;
}
```

```json
{
  "version": 1,
  "conversationIds": ["conversations/a1b2c3/gpt-4o__Hello__1a2b"],
  "projectConversationIds": {
    "projects/a1b2c3/q4-launch": {
      "projects/a1b2c3/q4-launch/.conversations/gpt-4o__Summary__7c1d": "sha256:9f2c41…"
    }
  }
}
```

- Keys are the project id (`projects/{bucket}/{path}`) and the full conversation locator (`projects/{bucket}/{path}/.conversations/{name}`), compared URI-decoded, as `conversationIds` are.
- Values are the conversation's content version: the `"sha256:{hex}"` `contentHash` that `ProjectConversationStore.readConversationWithEtag` (`apps/chat-api/src/conversations/persistence/project-conversation.store.ts`) returns as `etag`.
- `parseViewedConversations` (`apps/chat-api/src/scheduled-task-unread/dto/viewed-conversations.dto.ts`) SHALL read a missing field, a non-object value, a non-object project entry, or a non-string version as absent. The affected part becomes `{}` and the rest is kept, so existing files stay valid. `DEFAULT_VIEWED_CONVERSATIONS` retains `projectConversationIds: {}`.
- Every write of the file, for regular chats included, SHALL carry the parsed `projectConversationIds` through unchanged. A regular `addViewed` / `removeViewed` never drops project state, and a project write never drops `conversationIds`.
- Writing an unchanged value, or removing an absent entry, issues no upload.
- A project key whose map becomes empty is removed.
- A non-`404` read failure surfaces as a failed read and is never written back as empty, as for `conversationIds`.

The read-before baseline (`.client_data/.conversations-read-baseline.json`) is shared with regular chats: the first read of project read state that finds no baseline creates it, as `getReadState` does.

**Owner of the state:** the BFF, per user (the session bucket). No frontend cache. Concurrency is last-writer-wins, as for regular chats.

#### Scenario: Existing file without the field

- **GIVEN** the file is `{ "version": 1, "conversationIds": ["conversations/x"] }`
- **WHEN** project read state is read
- **THEN** it is `{}`, and a later project write keeps `conversationIds: ["conversations/x"]`

#### Scenario: Malformed project entry

- **GIVEN** `projectConversationIds` is `{ "projects/a/p": ["not-a-map"], "projects/a/q": { "projects/a/q/.conversations/c": "sha256:1" } }`
- **WHEN** it is parsed
- **THEN** `projects/a/p` is dropped, and `projects/a/q` is kept

#### Scenario: A regular write keeps project state

- **WHEN** a regular chat is marked viewed
- **THEN** the uploaded file still holds the previous `projectConversationIds`

#### Scenario: Hidden-folder viewed mark has its own key

- **GIVEN** the stored map contains a former `projects/a1b2c3/q4/conversations/x` key
- **WHEN** `projects/a1b2c3/q4/.conversations/x` is marked viewed
- **THEN** the new version is stored under the hidden-folder key, no former key is used as an alias, and unrelated existing state is preserved
