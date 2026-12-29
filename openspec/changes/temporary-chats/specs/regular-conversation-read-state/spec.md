# Spec Delta

## ADDED Requirements

### Requirement: Temporary conversations stay out of the read-state files

The backend SHALL NOT read or write `.client_data/.viewed-conversations.json` for a conversation whose path relative to its bucket starts with the `.temporary` segment: the completion path's unviewed update (`markUnviewed` in `apps/chat-api/src/scheduled-task-unread/conversation-read-state.service.ts`) SHALL return early for it, as it does for scheduler paths, and the mark-viewed endpoint SHALL answer 204 without writing. The temporary conversation data source on the client SHALL use `NO_CONVERSATION_LIST_SYNC`, so the page never asks to mark it viewed.

#### Scenario: Completion in a temporary chat
- **WHEN** a completion finishes in a temporary chat
- **THEN** `.client_data/.viewed-conversations.json` is neither read nor written

#### Scenario: Mark viewed on a temporary path
- **WHEN** `PATCH /api/v1/conversations/viewed` targets a `.temporary/` path
- **THEN** the response is 204 and the viewed file is not written
