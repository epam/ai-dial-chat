# Spec Delta

## ADDED Requirements

### Requirement: Temporary conversations are never named by the LLM

The backend SHALL NOT schedule or run LLM naming for a conversation whose path relative to its bucket starts with the `.temporary` segment, on any save path (`scheduleNaming` in `apps/chat-api/src/conversations/persistence/conversation-persistence.service.ts`), regardless of `features.llmConversationNaming`. The conversation keeps the message-derived name it was created with, and no request is sent to the naming model for it.

#### Scenario: Save of a temporary chat
- **WHEN** a temporary conversation is saved after its first reply with LLM naming enabled
- **THEN** no naming request is made and the stored name is unchanged

#### Scenario: Regular chat unchanged
- **WHEN** a regular conversation is saved after its first reply with LLM naming enabled
- **THEN** naming runs as before
