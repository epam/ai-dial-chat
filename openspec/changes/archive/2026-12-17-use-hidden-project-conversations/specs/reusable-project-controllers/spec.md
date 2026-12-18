## MODIFIED Requirements

### Requirement: Conversation data source contract and factories

The library SHALL export the `ConversationDataSource` and `ConversationListSync` contracts that a conversation page reads and writes through, `NO_CONVERSATION_LIST_SYNC` and a factory for the project source; the regular source's wiring stays with the host. The contracts SHALL keep their present members; `notFoundMessageKey` SHALL be a plain string that the host resolves. The project source SHALL read, save, delete, stream and attach through the supplied project requests under the supplied stream base path and CSRF accessors; normalise a stream path to a project conversation id by prefixing `projects/` only when it is missing; open read-only exactly when the caller cannot edit; offer no Duplicate; exit to the supplied project route; mark an open chat viewed through the supplied writer, and drop a mark still waiting when a generation starts; report no sidebar list side effects; and, because Core resource subscriptions inside a project are unavailable, emit a synthetic update event every five seconds on its watch stream until aborted and re-read the conversation up to five times, two seconds apart, to pick up the title its first reply produces. Route builders, the CSRF accessors, the stream base path, the viewed-mark writer and the not-found key SHALL be supplied by the host (`apps/chat/src/hooks/projects/project-conversation-data-source.ts`).

#### Scenario: Normalised ids

- **WHEN** the project source saves with the path `a1b2c3/q4/.conversations/x` and with `projects/a1b2c3/q4/.conversations/x`
- **THEN** both save the conversation `projects/a1b2c3/q4/.conversations/x`

#### Scenario: Read-only follows ownership

- **WHEN** the project source is created for a project the caller cannot edit
- **THEN** every conversation opens read-only, and a project the caller can edit opens editable

#### Scenario: Watch stream polls until aborted

- **WHEN** the watch stream is read and the poll interval elapses
- **THEN** one update frame is emitted per interval, and the stream closes when its signal aborts

#### Scenario: Title re-read stops on change

- **WHEN** the conversation's name differs from the previous name on the second re-read
- **THEN** the title callback receives the new name and no further re-read happens; a cleanup call cancels pending re-reads

#### Scenario: Viewed marks

- **WHEN** a generation starts for a chat whose viewed mark is still queued
- **THEN** the queued mark is dropped; and opening a chat enqueues one mark and ignores its failure

## ADDED Requirements

### Requirement: Configured project requests accept hidden-folder conversation IDs

Project request adapters SHALL resolve a conversation id only when its terminal folder segment is `.conversations`, preserving all preceding project-path segments. Hosts SHALL continue supplying the configured generated client, route callbacks and stream configuration; this change SHALL NOT transfer host-owned integration into a library. The former project `conversations/` locator SHALL NOT be accepted as an alias.

#### Scenario: Hidden-folder identifier is split into request parameters

- **WHEN** a configured project adapter receives `projects/a1b2c3/q4/.conversations/x`
- **THEN** it uses project id `projects/a1b2c3/q4` and conversation name `x` with the existing generated project operation

#### Scenario: Former identifier is not a project-chat alias

- **WHEN** the adapter receives `projects/a1b2c3/q4/conversations/x`
- **THEN** it rejects that identifier without translating it to a hidden-folder chat
