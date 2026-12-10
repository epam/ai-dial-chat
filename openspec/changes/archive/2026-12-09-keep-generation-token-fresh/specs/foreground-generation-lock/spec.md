# Spec Delta

## ADDED Requirements

### Requirement: A credentials-rejected terminal write gets one retry with a fresher credential

When an attempt of the terminal write is rejected with `401`, the worker SHALL repeat that attempt once, in the same operation, if its credential source (`generation-credential-freshness`) yields a token that expires later than the rejected one. This includes a token from an opt-in in-stream renewal. No other status is retried this way, and the attempt bound of `CONDITIONAL_WRITE_ATTEMPTS` still applies.

#### Scenario: A refreshed token saves the answer on the second try

- **GIVEN** the terminal write is rejected with `401`, and a fresher token of the session is known
- **WHEN** the worker retries
- **THEN** the answer is stored with the fresher token, and the stream ends with `done`

#### Scenario: No fresher token means no retry

- **WHEN** the terminal write is rejected with `401` and no fresher token is known or can be renewed
- **THEN** no further attempt is made in that operation

### Requirement: A credentials-rejected terminal write is deferred until the session presents a fresh token

When a cookie principal's terminal write is still rejected with `401` after the retry, the instance SHALL keep one deferred write for that generation. It runs once, with the first token offered for that principal whose expiry is later than the rejected one, as the same conditional update. It is dropped when the marker's `expiresAt` passes, on process shutdown, or when the instance already holds 100 deferred writes.

#### Scenario: Reopening the conversation stores the answer

- **GIVEN** a generation's terminal write was rejected with `401` and its tab was closed
- **WHEN** the user reopens the conversation and the request is authenticated on the same instance before the marker expires
- **THEN** the deferred write stores the answer and removes the marker, and a new message can be sent

#### Scenario: A client recovery save that landed first wins

- **GIVEN** a client recovery save already settled the generation's marker
- **WHEN** the deferred write runs
- **THEN** it finds no marker of its generation, writes nothing, and records `terminal_deferred_skipped`

#### Scenario: An expired marker drops the deferred write

- **WHEN** no fresh token for the principal reaches the instance before the marker's `expiresAt`
- **THEN** the deferred write is dropped without a write, and `terminal_deferred_dropped` is recorded

#### Scenario: Header-token generations are not deferred

- **WHEN** a header-authenticated generation's terminal write is rejected with `401`
- **THEN** no deferred write is kept, and the stream reports `conversation_save_failed` with `status: 401`

### Requirement: A client recovery save can settle its generation's live marker

`PUT /api/v1/conversations` SHALL accept an optional body field `settlesGenerationId` (UUID v4). When the stored live marker carries that id, the body's copy of the marked message SHALL be stored with the body's server-owned fields, and the marker removed. The field SHALL be ignored when no live marker carries the id, or while this instance runs that generation and has not dispatched its terminal write.

#### Scenario: A recovery save stores the answer and releases the conversation

- **GIVEN** the terminal write of generation `g1` was rejected with `401`, and the stored placeholder still carries `g1`'s live marker
- **WHEN** the client saves the conversation with the received answer and `settlesGenerationId: g1`
- **THEN** the stored message carries the received answer without a marker, and a new completion for the conversation is admitted

#### Scenario: A running generation cannot be settled on its own instance

- **WHEN** a save with `settlesGenerationId: g1` reaches the instance where `g1` is still streaming
- **THEN** the field is ignored, the stored marker and its server-owned fields are kept, and the save otherwise proceeds as a normal client save

#### Scenario: A stale settlement does not change a finished answer

- **GIVEN** `g1`'s answer was already stored and its marker removed
- **WHEN** a save with `settlesGenerationId: g1` arrives
- **THEN** the stored answer wins as for any stale copy, and nothing else changes

#### Scenario: An invalid id is rejected

- **WHEN** `settlesGenerationId` is not a UUID v4
- **THEN** the request is rejected with `400` and nothing is written

Example request:

```http
PUT /api/v1/conversations?path=conversations%2Fbucket%2FChat%201
Content-Type: application/json
X-CSRF-Token: <token>

{
  "conversation": { "id": "…", "name": "Chat 1", "messages": [ … , { "role": "assistant", "content": "Final answer" } ] },
  "settlesGenerationId": "cfeaf733-4ecd-4898-ad3b-d6835c0b5fc8"
}
```

Responses are unchanged: `200` with the saved `ConversationResponseDto`, `400` for an invalid path, body or id, `401`, `404`, `502` and `503` as today. OpenAPI: `operationId` `saveConversation` is unchanged; `SaveConversationBodyDto` gains the optional `settlesGenerationId`; the frontend keeps calling the normal (non-`Raw`) generated `ConversationsApi.saveConversation`.

## MODIFIED Requirements

### Requirement: The terminal write applies only to the generation's own marker

A foreground generation's terminal write SHALL be a single operation through `ConversationPersistencePort.updateConversation`. Each attempt re-reads the latest stored version with the generation's current credential (`generation-credential-freshness`) and SHALL:

1. Locate the assistant message whose `foregroundGeneration.generationId` equals the generation's id.
2. Replace that message's server-owned fields with the assembled result, removing every server-owned field the result does not carry. The server-owned fields are `content`, `custom_content`, `responseId`, `streamErrorMessage` and `wasStoppedByUser`.
3. Keep that message's client-owned fields, for example `rating`, as stored.
4. Remove its `foregroundGeneration`.
5. Merge the message's `html_tag` annotations into the stored version's `customViewState`, as `conversation-custom-view-state` defines.
6. Write with `If-Match`.

Every other message and every conversation-level field SHALL be written as stored, so a rename, a rating or a settings change made during the generation survives.

When the message is missing, its marker carries another `generationId`, the marker is gone, or the conversation is gone, the attempt SHALL write nothing (`Skipped`). The operation is bounded to `CONDITIONAL_WRITE_ATTEMPTS` (3); a project write repeats internally on changes to other project files, as `ProjectConversationStore.saveConversationIfMatch` does. An attempt rejected with `401` is repeated once with a fresher credential when one is available ("A credentials-rejected terminal write gets one retry with a fresher credential").

The outcomes SHALL be reported as follows:

| Outcome | Completion stream / attach subscribers | Registry |
| --- | --- | --- |
| Saved, including after a credential retry | Unchanged from `backend-owned-generation-persistence` (`done`, `stopped`, or `error`) | Settles |
| Skipped (the marker is no longer this generation's) | `conversation_save_failed` without `status` and with the terminal markers of an answer that did not complete | Settles |
| Every attempt conflicted | `conversation_save_failed` without `status`, as above | Settles |
| Rejected with `401` after the credential retry | `conversation_save_failed` with `status: 401` and the terminal markers; a cookie principal also gets a deferred write | Settles |
| Other storage error | `conversation_save_failed` with the mapped `status`, as today | Settles |

A skipped or conflicted write SHALL NOT be retried by the backend, and SHALL NOT write the conversation unconditionally.

#### Scenario: A rename during the generation survives

- **GIVEN** a foreground generation is streaming and a client renames the conversation
- **WHEN** the generation's terminal write runs
- **THEN** the stored conversation has the new name and the final answer, and the answer message has no `foregroundGeneration`

#### Scenario: A rating on an earlier message survives

- **WHEN** a client rates an earlier assistant message while the generation streams, and the generation then completes
- **THEN** the stored earlier message keeps its rating and the final answer is stored

#### Scenario: A deleted conversation is not re-created

- **WHEN** the conversation is deleted while its generation streams, and the terminal write then runs
- **THEN** no write is made, the conversation stays deleted, and the stream reports `conversation_save_failed` without `status`

#### Scenario: A taken-over marker is not overwritten

- **GIVEN** a generation's marker expired and a new generation took the conversation over
- **WHEN** the old generation's terminal write runs
- **THEN** no write is made and the new generation's exchange is unchanged

#### Scenario: An outlived start token does not lose the answer

- **GIVEN** a generation outlived the access token it started with, and the session's tab refreshed the session on the same instance
- **WHEN** the terminal write runs
- **THEN** the answer is stored, and the stream ends with `done`

### Requirement: The worker re-reads its conversation and honours a stored Stop

While a foreground generation streams, from the moment its stream opens until its terminal write is dispatched, the worker SHALL re-read its stored conversation every `FOREGROUND_REREAD_INTERVAL_MS` (10 s). It reads with the generation's current credential (`generation-credential-freshness`), through `ConversationPersistencePort.readConversationWithEtag`, and makes no write.

- When its own marker carries `stopRequestedAt`, the worker SHALL cancel its lease with reason user-stop. The generation then ends exactly as a Stop on its own instance does: the partial answer is stored with `wasStoppedByUser: true` by its terminal write.
- When its own marker is absent — the conversation was deleted, the message removed, or the marker neutralized — the worker SHALL cancel its lease with reason lock-lost (`generation-registry`). The upstream request is aborted, so no tokens are spent on an answer that cannot be stored, and its terminal write is then skipped.
- A failed re-read SHALL be ignored until the next interval. The next re-read SHALL use whatever credential is then current, so a re-read rejected with `401` recovers once a fresher token is known.

No re-read runs on the background path or after the terminal write is dispatched, and the interval timer is cleared at settlement.

#### Scenario: A Stop written from another instance stops the generation

- **GIVEN** a foreground generation streams on instance A
- **WHEN** instance B stores `stopRequestedAt` on its marker
- **THEN** within `FOREGROUND_REREAD_INTERVAL_MS` instance A aborts the upstream request, and the stored answer carries `wasStoppedByUser: true` and the partial content

#### Scenario: A deleted conversation stops the generation

- **WHEN** the conversation is deleted while its generation streams
- **THEN** at the next re-read the upstream request is aborted, the cancellation reason is lock-lost, and no conversation write is made

#### Scenario: Re-reads recover after the start token expired

- **GIVEN** re-reads were rejected with `401` because the start token expired
- **WHEN** a request of the same session refreshes the session on the generation's instance
- **THEN** the next re-read succeeds with the refreshed token

### Requirement: Client saves, copies and publish never carry or drop a live marker

Client saves are governed by `background-responses-generation` "Client conversation saves cannot change a pending background message", which SHALL treat a stored live `foregroundGeneration` exactly as a stored `pending` background message:

- the stored marked message's server-owned fields and its marker win over the body's copy, except for a save that settles that marker ("A client recovery save can settle its generation's live marker");
- a body without a copy gets the stored messages back up to and including the marked one;
- a body message carrying a foreground marker that storage no longer holds, at a position where storage has a finished assistant answer without a marker, takes that stored answer's server-owned fields while the body still lines up with storage (the same number of messages and the same preceding message). A stale tab therefore never turns a finished foreground answer into an interrupted one;
- every other foreground marker in the body that storage does not hold as live is neutralized;
- persistent conflicts or a missing `ETag` while it is live end in `503`.

The body's copy is the message carrying the same `foregroundGeneration.generationId` or, because a client never receives the marker during its own live stream, the unmarked assistant message at the stored position.

**Copies.** When the backend creates a conversation from another one's content (`apps/chat-api/src/conversations/lifecycle/conversation-lifecycle.service.ts`, duplicate), every `foregroundGeneration` SHALL be removed in the copy. A message that carries neither `streamErrorMessage` nor `wasStoppedByUser` SHALL get `streamErrorMessage: ''`. Import reaches the backend as a client save and is covered above.

**Publish.** `POST /api/v1/conversations/publish` SHALL reject a conversation with a live marker with `409` and `PUBLISH_WHILE_GENERATING_MESSAGE`, as for a pending background message, before creating any publication. An expired marker does not block publishing.

#### Scenario: A stale tab saves during another participant's generation

- **GIVEN** storage holds `[q1, a1, q2, a2(foregroundGeneration live)]` and another tab still holds `[q1, a1]`
- **WHEN** that tab saves a rating on `a1`
- **THEN** storage holds `[q1, a1(rated), q2, a2(foregroundGeneration live)]` and the later terminal write of `a2` succeeds

#### Scenario: A client body cannot create a marker

- **WHEN** a client body carries a `foregroundGeneration` that storage does not hold as live
- **THEN** the saved message has no `foregroundGeneration`, and has `streamErrorMessage: ''` when it had no terminal markers

#### Scenario: A stale tab's copy of a finished answer keeps the answer

- **GIVEN** storage holds `[q1, a1("final answer")]` and a tab still holds `[q1, a1(foregroundGeneration)]` from while the answer was generating
- **WHEN** that tab saves the conversation
- **THEN** the saved `a1` is `"final answer"` without a marker and without `streamErrorMessage`

#### Scenario: A plain save during a live generation keeps the placeholder

- **GIVEN** storage holds `[q1, a1(foregroundGeneration live, content "")]`
- **WHEN** a client saves `[q1, a1("text")]` without `settlesGenerationId`
- **THEN** the stored `a1` keeps content `""` and its live marker

#### Scenario: Duplicate while an answer is generating

- **WHEN** a conversation with a live marker is duplicated
- **THEN** the copy's message has no marker and has `streamErrorMessage: ''`, and the original generation's terminal write still lands in the original

#### Scenario: Publish while an answer is generating

- **WHEN** a conversation with a live marker is published
- **THEN** the response is `409` with `PUBLISH_WHILE_GENERATING_MESSAGE` and no publication is created

### Requirement: Lock outcomes are observable without content

The backend SHALL count foreground lock outcomes on a counter `generation.foreground.outcomes`, defined next to `generation.background.outcomes` in `apps/chat-api/src/conversations/generation/generation-metrics.ts`. Its attribute `outcome` is drawn from a named string enum `ForegroundGenerationOutcome` with exactly these values:

- `start_conflict`;
- `expired_takeover`;
- `start_failed`;
- `terminal_skipped`;
- `terminal_conflict`;
- `stop_stored`;
- `lock_lost`;
- `released_before_stream`;
- `release_failed`;
- `terminal_credentials_retried` — a terminal attempt rejected with `401` was repeated with a fresher credential;
- `terminal_deferred` — a deferred terminal write was kept;
- `terminal_deferred_applied` — a deferred terminal write stored the answer;
- `terminal_deferred_skipped` — a deferred terminal write found no marker of its generation;
- `terminal_deferred_dropped` — a deferred terminal write expired, was dropped at shutdown or capacity, or was rejected again;
- `client_settled` — a client save settled a live marker.

Log lines MAY carry `generationId` and the conversation path. They SHALL NOT carry prompt or answer text, tokens, or principal identity.

#### Scenario: A conflict at start is counted

- **WHEN** a start-state write ends in `409` because another generation's marker is live
- **THEN** one `start_conflict` outcome is recorded and no message text appears in logs

#### Scenario: A skipped terminal write is counted

- **WHEN** a terminal write is skipped because the marker is no longer the generation's
- **THEN** one `terminal_skipped` outcome is recorded

#### Scenario: A deferred write is counted from keeping to applying

- **WHEN** a terminal write is deferred and later stores the answer
- **THEN** one `terminal_deferred` and one `terminal_deferred_applied` outcome are recorded
