# Spec Delta

## MODIFIED Requirements

### Requirement: Exactly one terminal write operation, and cancellation never adds or replaces one

This requirement SHALL apply to the Chat Completions and stateless Responses paths. On the background path, terminal writes follow `background-responses-generation` "Every background write applies only to the same pending generation": more than one writer is allowed there, and exactly one terminal state is guaranteed by that storage-side precondition.

**One operation, bounded attempts.** A generation SHALL dispatch at most one terminal write operation.

- The operation is the conditional update `foreground-generation-lock` "The terminal write applies only to the generation's own marker" defines.
- It MAY make up to `CONDITIONAL_WRITE_ATTEMPTS` (3) attempts, each re-reading the stored version, and a project write repeats internally on changes to other project files.
- Each attempt applies only while the generation's own marker is stored, so at most one terminal state is ever stored and no other generation's exchange is overwritten.
- An attempt rejected with `401` MAY be repeated once with a fresher credential (`foreground-generation-lock` "A credentials-rejected terminal write gets one retry with a fresher credential"). That repeat is part of the same operation.

**Dispatch.** The worker SHALL record that the terminal write has been dispatched before awaiting it. From that point:

- A cancellation request of any reason SHALL be recorded for logging and telemetry only. It SHALL NOT change the persisted outcome, SHALL NOT trigger a second operation, and SHALL NOT cancel the dispatched one.
- A cancellation that arrives while the generation is still running SHALL set its reason before the worker's single classification read, so the worker's outcome reflects it.
- When a cancellation and a normal completion race, whichever reaches settlement first determines the outcome and the other is a no-op.

**Pre-stream failures stay write-free.** A failure resolving the deployment's generation capability, fetching the conversation, or building its history SHALL release the registry entry and rethrow **without** performing any conversation write. A preflight failure SHALL NOT invent a terminal save. A start-state write that failed is covered by "A pre-stream failure releases the registry entry".

**A rejected terminal write** SHALL be logged and reported as a persistence error on the open completion stream and to generation-attach subscribers, and the entry SHALL settle and release its key. The completion stream SHALL use its existing error envelope with type `conversation_save_failed` and safe fallback text.

- When the rejected write raised an HTTP error, the envelope SHALL also carry that error's status as a numeric `status` field, for example `{"error": {"type": "conversation_save_failed", "message": "…", "status": 401}}`: `401` when DIAL Core rejected the credentials, and the status of the mapped error otherwise (a storage `5xx` surfaces as `502`).
- A write skipped because the marker is no longer the generation's, or one whose every attempt met a version conflict, raised no HTTP error, so its envelope SHALL omit `status`.
- When the rejected write belonged to an answer that did not complete (stopped, aborted, or failed), the envelope SHALL also carry the terminal markers that write held, so a client recovery save stores the same outcome: `wasStoppedByUser: true` for a user stop, or `streamErrorMessage` with the text the write stored (`''` when it had no displayable upstream text). A completed answer's envelope carries no markers.
- The envelope carries only the status code and those markers, never the storage response body, credentials or other storage detail. `streamErrorMessage` is the same upstream model text the failed write would have shown the user.

Generation-attach `error` events for a rejected terminal write SHALL carry the same `status` and terminal markers as the completion stream envelope (`generation-live-replay` "Attached clients retain output when terminal persistence fails"). This applies to successful, stopped, and failed model outcomes; a storage failure SHALL NOT be reported as a successful save.

**No second operation, one deferred attempt.** The backend SHALL start no second terminal write operation, and SHALL NOT fall back to an unconditional write. The one exception is the deferred write of a cookie principal's credentials-rejected terminal write (`foreground-generation-lock` "A credentials-rejected terminal write is deferred until the session presents a fresh token"). It runs at most once, as the same conditional update, so at most one terminal state is still stored.

The single recovery save that a client may send after this error is reported with `status: 401` (`chat-hooks-conversation-stream` "A credentials-rejected terminal save gets one client recovery save") is a separate client conversation save:

- it is authorized by that request's own session, and SHALL NOT be treated as a second terminal write of this generation;
- it carries `settlesGenerationId`, so it stores the received answer over the live marker and removes it (`foreground-generation-lock` "A client recovery save can settle its generation's live marker");
- a `401` rejection means the write was refused before anything was stored, so that save cannot duplicate a committed terminal write. Whichever of that save and the deferred write lands first removes the marker, and the other one then writes no answer over it.

A delivered terminal event, a released registry entry and a recorded `dial.chat.completion.response.terminations` point SHALL NOT be treated as evidence that the conversation was durably persisted.

#### Scenario: Cancellation arriving after the terminal write was dispatched does not add a second write

- **GIVEN** a worker has dispatched its terminal write and is awaiting it
- **WHEN** a user Stop, a stale cancellation, or a max-duration timeout occurs
- **THEN** exactly one terminal write operation was issued for that generation, the persisted outcome is the one the dispatched operation carries, and the cancellation is recorded without changing it

#### Scenario: A pre-stream failure releases the entry without writing

- **WHEN** registration succeeds and the subsequent generation-capability resolution or `getConversation` throws
- **THEN** the backend releases the registry entry and rethrows, no `saveConversation` call is made on that path, and a retry is not rejected with 409

#### Scenario: A dispatched terminal write is fenced by its storage precondition

- **GIVEN** a worker dispatched its terminal write
- **WHEN** another generation took the conversation over after this generation's marker expired
- **THEN** the write's re-read finds no marker of this generation and nothing is written, so the other generation's exchange is kept

#### Scenario: Terminal writes retry on a version conflict

- **GIVEN** a foreground generation's terminal write receives a version conflict caused by an unrelated writer
- **WHEN** the re-read shows the message still carrying the generation's marker
- **THEN** the backend writes again on the new version, bounded to 3 attempts in one operation

#### Scenario: A rejected terminal write is not retried by the backend

- **WHEN** the terminal write is rejected with a status other than `401` and `conversation_save_failed` is reported on the open completion stream
- **THEN** the backend issues no further write for that generation, and any later save of that answer arrives as a separate client conversation save

#### Scenario: A credentials-rejected terminal write gets one retry and one deferred attempt

- **WHEN** the terminal write of a cookie session's generation is rejected with `401`, no fresher credential is available, and the session later presents a fresh token to the same instance
- **THEN** the backend issues exactly one deferred conditional update for that generation, and no other write

#### Scenario: An answer that did not complete is reported with its status and terminal markers

- **WHEN** the terminal write of a failed answer is rejected with `401`
- **THEN** the open completion stream receives `conversation_save_failed` with `status: 401` and the `streamErrorMessage` that write carried, so a client recovery save stores the answer as failed
- **AND WHEN** the rejected write belonged to an answer the user stopped
- **THEN** the envelope carries `wasStoppedByUser: true` instead

#### Scenario: A credentials-rejected terminal write reports its status

- **WHEN** the terminal write of a completed answer is rejected with `401`
- **THEN** the open completion stream receives `conversation_save_failed` with `status: 401` and the unchanged safe fallback text, and an attach subscriber's `error` event carries `status: 401`

#### Scenario: A skipped terminal write reports no status

- **WHEN** the terminal write is skipped because the conversation was deleted during the generation
- **THEN** the open completion stream receives `conversation_save_failed` without `status`, and no client recovery save is triggered
