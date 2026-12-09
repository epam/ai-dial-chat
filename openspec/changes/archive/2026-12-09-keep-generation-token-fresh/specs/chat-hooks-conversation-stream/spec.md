# Spec Delta

## MODIFIED Requirements

### Requirement: A credentials-rejected terminal save gets one client recovery save

`useConversationStream` SHALL own this behavior; no new context is introduced. It applies when either of these holds:

- a generation started by `startStream` in the mounted hook reports, on its completion stream, a `GenerationPersistenceError` whose `status` is `401`;
- a generation the mounted hook joined through attach, whose attach `snapshot` carried its `generationId` (`generation-live-replay` "A registry-served attach tells the client the generation id"), ends with an attach `error` event whose `errorType` is `conversation_save_failed` and whose `status` is `401`.

It SHALL NOT apply to:

- a persistence error with any other `status` or with no `status`;
- a generation joined through the watch fallback or replay, or through an attach whose snapshot carried no `generationId`;
- the reload heuristic that keeps the warning when the stored copy still shows the unsaved placeholder.

`ConversationStreamTransport` SHALL have an optional `saveConversation(path, conversation, options?)` method:

- `path` is the same bucket-stripped conversation path that `streamCompletion` receives.
- `options.settlesGenerationId` is the id of the generation whose rejected terminal save this call recovers. The host sends it with the save so the backend stores the answer over that generation's live marker (`foreground-generation-lock` "A client recovery save can settle its generation's live marker").
- It resolves with the saved conversation and rejects on any failure.
- The host implements it against its own client save. The library SHALL NOT construct an endpoint path, read credentials, or import a generated client for it.
- In this repository the app adapter in `apps/chat/src/utils/conversation-stream-transport.ts` implements it with `saveConversation` from `apps/chat/src/server-api/conversations.api.ts`, which passes `settlesGenerationId` in the generated client's `SaveConversationBodyDto`.

When the conditions above hold and the transport implements `saveConversation`, the hook SHALL:

1. Settle the generation as it does today: streaming and stop controls are released, and the received answer stays buffered and displayed. It SHALL NOT write the persistence warning yet.
2. Make exactly one recovery attempt for that generation:
   1. read the stored conversation through `transport.getConversation`;
   2. restore the received answer at its recorded index, applying the error's `terminalMarker` (`streamErrorMessage` or `wasStoppedByUser`) when it carries one, so a stopped or failed answer is not stored as a placeholder that reads as a running generation after a reload; when the stored conversation does not end at that index in this turn's unsaved placeholder (the same check the terminal reload uses), do not save: when it ends at that index in an assistant message with the received answer's content (the backend's deferred terminal write stored it first), treat the attempt as a success with the stored conversation as the saved one; otherwise treat it as failed;
   3. save the result once through `transport.saveConversation`, with `settlesGenerationId` set to that generation's id: the id `startStream` sent, or the one the attach `snapshot` carried.
3. Then, depending on the result:
   - **On success**, release that generation's buffer and never show the persistence warning for it. While the conversation is still displayed and the generation was not superseded, it SHALL show the saved conversation.
   - **On failure** (the read or the save rejects), write the persistence warning exactly as the immediate path does today: into the buffered message, and into the displayed message while the conversation is displayed and the generation was not superseded. It SHALL NOT try again.

When the transport does not implement `saveConversation`, or the conditions above do not hold, the warning SHALL be written immediately, as today.

The recovery SHALL NOT change displayed state for a superseded generation, for a buffer that a newer generation replaced, or for a conversation that is no longer displayed. It SHALL still save the received answer when the conversation is no longer displayed.

For a generation started by `startStream`, `onStreamError` SHALL still receive the original `GenerationPersistenceError` once, when the stream reports it. The recovery outcome is not reported through it. For a joined generation, the hook reports what it reports today.

No new user-visible strings (no i18n keys), no UI, no RTL impact, no feature flag, no metric or analytics event, no cache, and no new memoized callback are introduced.

#### Scenario: A 401 terminal save failure is recovered without any warning

- **GIVEN** a stream started in this tab has received an answer, and the transport implements `saveConversation`
- **WHEN** the stream reports `conversation_save_failed` with `status: 401`, and the recovery read and save resolve
- **THEN** the hook makes one read and one `saveConversation` call with the received answer at its index and `settlesGenerationId` set to the generation's id, and the persistence warning is never shown for that message

#### Scenario: An answer the backend stored first is shown without a save or warning

- **GIVEN** the backend's deferred terminal write stored the answer before the recovery read
- **WHEN** the recovery read returns a conversation that ends at the answer's index in an assistant message with the received answer's content
- **THEN** the hook makes no `saveConversation` call, shows the stored conversation, releases the generation's buffer, and never shows the persistence warning for that message

#### Scenario: No warning is shown while the recovery is in flight

- **WHEN** the stream reports `conversation_save_failed` with `status: 401` and the recovery save has not resolved yet
- **THEN** the received answer is displayed without the persistence warning, and streaming and stop controls are already released

#### Scenario: A failed recovery shows today's warning

- **WHEN** the recovery read or save rejects
- **THEN** the displayed message shows the persistence warning, the received answer stays buffered, and no further save is attempted for that generation

#### Scenario: Any other persistence failure keeps today's behavior

- **WHEN** the stream reports `conversation_save_failed` with a `status` other than `401`, or with no `status`
- **THEN** the hook shows the persistence warning immediately and makes no recovery read or save

#### Scenario: A host without saveConversation keeps today's behavior

- **WHEN** the transport does not implement `saveConversation` and the stream reports `conversation_save_failed` with `status: 401`
- **THEN** the hook shows the persistence warning immediately and makes no recovery read or save

#### Scenario: A superseded generation never touches displayed state

- **GIVEN** a recovery is in flight
- **WHEN** the user starts a new generation on the same conversation, or navigates to another conversation, before it settles
- **THEN** the recovery result, success or failure, does not change the displayed conversation or the newer generation's buffer

#### Scenario: An attached generation rejected with 401 gets the recovery save

- **GIVEN** the hook joined a generation through attach, and the snapshot carried `generationId: g1`
- **WHEN** the attach stream ends with `error`, `errorType: 'conversation_save_failed'` and `status: 401`
- **THEN** the hook makes one read and one `saveConversation` call with the replayed answer and `settlesGenerationId: g1`, and shows no persistence warning when the save resolves

#### Scenario: Attach subscribers do not save

- **WHEN** a generation joined through attach or resume ends with `errorType: 'conversation_save_failed'` and a `status` other than `401`, no `status`, or after a snapshot without `generationId`
- **THEN** the hook keeps the replayed answer with the persistence warning and makes no recovery save
