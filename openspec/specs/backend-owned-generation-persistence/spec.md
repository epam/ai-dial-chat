# backend-owned-generation-persistence Specification

## Purpose

The backend owns conversation persistence across the generation lifecycle — saving the start, final, and partial (stop/error) states — so the frontend never races to save and chunks cannot land in the wrong conversation.
## Requirements

### Requirement: Backend persists the conversation across the generation lifecycle

`ConversationStreamingService.streamCompletion` (`apps/chat-api/src/conversations/streaming/conversation-streaming.service.ts`, invoked via the `ConversationService` facade) SHALL own conversation persistence for a completion. The frontend MUST NOT call `saveConversation` during streaming. The backend SHALL save at the start of generation (user message + empty assistant placeholder), on successful completion (full assembled assistant message), and on stop/error (the partial assistant message accumulated so far).

On the Chat Completions and stateless Responses paths, the **start-state** save is the conditional write that stores the generation's `foregroundGeneration` marker, as `foreground-generation-lock` defines. Any failure of it SHALL end the request before SSE headers are sent, with the status the exception filter maps it to: `409` for an active generation or persistent conflicts, the mapped storage status otherwise. The stream SHALL NOT open without that marker stored, because the terminal write applies only to the generation's own marker. Before this change a failed start-state save was logged and the stream opened anyway. That made the terminal write the only write, and it is what let a second writer's exchange be overwritten.

On the background path defined by `background-responses-generation`, the start-state save is the placeholder that carries the background association and gates the Core job:

- a storage failure SHALL NOT abort the request; the request SHALL instead continue on the stateless Responses path instead of creating a background job. There the conditional start-state write above applies, and it ends the request if it fails too;
- a version conflict SHALL end the request with `409` before any Core call.

On that path the final, stopped and failed states are taken from DIAL Core's retrieved response rather than from an assembled message, and are written as defined there.

The terminal save SHALL distinguish how the generation ended:

| Outcome | Persisted marker | Registry status |
|---|---|---|
| Upstream reached `[DONE]` | assembled message, no marker | `Done` |
| Upstream rejected the request | `streamErrorMessage` = DIAL Core text, or `''` when it gave none | `Error` |
| The user pressed Stop | `wasStoppedByUser: true`, **no** `streamErrorMessage` | `Stopped` |
| Aborted for any other reason (e.g. the relay itself threw before producing a result) | `streamErrorMessage: ''` | `Error` |
| The relay itself threw (e.g. undici `TypeError: terminated` while reading the upstream body, a socket reset, a programming error) | `streamErrorMessage: ''` | `Error` |

A Stop stored on the marker from another instance or by another writer (`foreground-generation-lock` "A Stop from any writer is stored on the marker") is a user stop and is persisted as one.

`streamErrorMessage` SHALL only ever carry text that DIAL Core itself supplied as a user-facing error: a rejected request's error body, or an in-band `{error}` chunk's `displayMessage`/`message`. A thrown JavaScript error's `message` is transport or runtime detail. It SHALL be logged server-side through the service `Logger` with the full error, and SHALL NOT be persisted to the user or relayed to them through the generation registry.

A user stop is deliberately not an error state: the frontend renders an empty stopped message with its "Stopped generating" label, which it can only do when no `streamErrorMessage` is present.

The downstream HTTP connection closing (browser tab closed, page navigated away, refresh) is explicitly **not** one of the outcomes in this table — see "A closed downstream response does not alter generation persistence or outcome" below.

The terminal save and registry release MUST still run exactly once per generation, whatever the reason the generator stops iterating. The consuming loop legitimately stops iterating only when the relay reaches a terminal outcome (`[DONE]`/error/stop) or on an unexpected exception; a closed downstream response is not, by itself, a reason to stop. For the exception case the generator SHALL guarantee the exactly-once terminal save/release through its own cleanup (e.g. a `finally` around its relay loop), since an abandoned consumer cannot itself invoke the generator's terminal logic.

#### Scenario: Start state saved before streaming

- **WHEN** a completion request is accepted
- **THEN** the backend stores the conversation with the new user message and an empty assistant placeholder carrying the generation's `foregroundGeneration` marker, with `If-Match`, before opening the upstream stream

#### Scenario: Final state saved on completion

- **WHEN** the upstream stream emits `[DONE]`
- **THEN** the backend writes the fully assembled assistant message onto the stored message carrying the generation's marker, removes the marker, and saves the conversation with `If-Match`

#### Scenario: Partial state saved on error

- **WHEN** the upstream stream fails before `[DONE]`
- **THEN** the backend saves the partial assistant message with `streamErrorMessage` set — carrying the DIAL Core error text when one is available, or an empty string when no upstream text exists (empty body, non-user abort, relay throw). The presence of the field (even `''`) is the terminal-error signal; the frontend localizes a generic fallback when the value is empty.

#### Scenario: A mid-stream transport abort persists no raw error text

- **WHEN** reading the upstream stream throws `TypeError('terminated')` after some content was already assembled
- **THEN** the backend saves the partial assistant message (assembled content preserved) with `streamErrorMessage: ''`, finalizes the generation as `Error` with an empty message, and logs the thrown error via `Logger.error`; the string `terminated` is not present in the saved conversation

#### Scenario: DIAL Core-supplied error text is still persisted

- **WHEN** DIAL Core rejects the request with an error body, or emits an in-band `{error:{message}}` chunk
- **THEN** the persisted `streamErrorMessage` is that DIAL Core text, unchanged by this requirement

#### Scenario: A Responses stream that ends without a terminal signal persists no internal text

- **WHEN** a Responses API stream ends with no recognized terminal event (no `response.completed`, `response.failed`, `response.incomplete`, or `error` event)
- **THEN** the persisted `streamErrorMessage` is `''`, not the adapter's internal "ended before completion" diagnostic, and that diagnostic is logged server-side instead

#### Scenario: A Responses terminal failure keeps its upstream message
- **WHEN** a Responses API stream ends with `response.failed`, `response.incomplete`, or an `error` event carrying a message
- **THEN** the persisted `streamErrorMessage` is that upstream message

#### Scenario: A user stop is not persisted as an error

- **WHEN** the generation is aborted and the registry already records it as stopped by the user
- **THEN** the partial message is saved with `wasStoppedByUser: true` and no `streamErrorMessage`, and the generation is finalized as `Stopped`

#### Scenario: A failed start-state save fails the request before streaming

- **WHEN** the start-state write rejects with a storage error
- **THEN** the request ends with the mapped status before SSE headers are sent, no upstream model request is made, and the registry entry is released

#### Scenario: A failed background placeholder save falls back to the stateless path

- **WHEN** a background-eligible request's placeholder save rejects with a storage error
- **THEN** the failure is logged as a warning, no background job is created, and the request continues on the stateless Responses path, whose conditional start-state write then decides whether it streams

### Requirement: A closed downstream response does not alter generation persistence or outcome

Closing, refreshing, or navigating away from the browser connection that opened `POST /api/v1/conversations/completions` SHALL have no effect on the generation's outcome or persistence. `ConversationController.streamCompletion` SHALL continue consuming `ConversationStreamingService.streamCompletion`'s async generator to its natural terminal outcome after the downstream HTTP response closes; it MUST NOT abort the generation's `AbortController` and MUST NOT stop iterating merely because the response closed. It SHALL stop writing to the closed response (and MUST NOT attempt any further `res.write`/`res.end` calls against it) but otherwise treats the generation exactly as if the original client were still connected.

The handler SHALL track the downstream response with an explicit lifecycle state, not a single boolean, and SHALL distinguish at least these states:

| State | Entered when | Cleanup obligation |
|---|---|---|
| `Streaming` | headers sent (or pending) and writes still go to the client | end the response normally when the generator finishes |
| `ClientClosed` | `res.on('close')` fired | none — Node has already destroyed the response; the handler MUST NOT call `res.write`, `res.end`, or `res.destroy` against it |
| `BackpressureDetached` | `res.writableLength` exceeded `SSE_COMPLETION_MAX_BUFFERED_BYTES` (1 MiB) after a write, or a write threw while the response was still open | the handler owns terminating it — see the release sequence below |
| `Completed` | the handler ended the response normally | none |

`ClientClosed` SHALL take precedence over `BackpressureDetached`: a disconnect observed at any point, including while a detached response is being released, is the authoritative fact. `BackpressureDetached` SHALL be entered only from `Streaming`.

The same "stop writing but keep generating" treatment SHALL apply when the response is not closed but cannot keep up with output: after each `res.write(chunk)`, the handler SHALL check `res.writableLength`; if it exceeds `SSE_COMPLETION_MAX_BUFFERED_BYTES`, the handler SHALL enter `BackpressureDetached` and stop writing SSE chunks to that response for the remainder of the generation, without pausing, slowing, or aborting the generation loop itself. The handler MUST continue iterating the generator with `continue` and MUST NOT `break` or `return` out of the consuming loop, because abandoning the generator triggers its own cleanup, which aborts the generation's `AbortController`.

A `BackpressureDetached` response SHALL NOT be left open after the handler completes. Once the generator has returned — and therefore after the terminal save and registry release have already run — the handler SHALL release the response in this order:

1. If the response is already terminal (`writableFinished` or `destroyed`), do nothing further.
2. Otherwise call `res.end()` gracefully. No additional SSE event SHALL be written first; the client is by definition not reading, and a further frame would only enlarge the queue.
3. Wait for `'finish'` or `'close'`, bounded by `SSE_RELEASE_TIMEOUT_MS`.
4. If neither fired within that bound, call `res.destroy()`.

`res.destroy()` SHALL be used only as this bounded fallback, never as the primary termination. The release SHALL leave the response in an observable terminal state: `writableEnded === true` in every case, and additionally `destroyed === true` when the timeout fallback was used. Releasing the response MUST NOT call into the persistence service, the generation registry, or the generation's `AbortController`.

When the upstream stream subsequently reaches a normal terminal event (`[DONE]`, a provider error, or an explicit Stop received before the disconnect), the backend persists the outcome per the existing outcome table in "Backend persists the conversation across the generation lifecycle" — a disconnect or a backpressure-driven detachment never substitutes a different, disconnect-specific outcome. Reopening the conversation (in the same or a different browser tab/session) after the generation finishes SHALL show the complete persisted response, not a truncated or error-marked one caused by the earlier disconnect or detachment.

This requirement applies only to `POST /api/v1/conversations/completions`. It does not apply to `POST /api/v1/client-channel/subscribe` (an ephemeral client subscription with no independent backend-owned lifecycle — see `client-channel-protocol`) or to `POST /api/v1/conversations/completions/attach` (an observer of an existing generation — see `generation-live-replay`), both of which correctly abort their own upstream work on disconnect because nothing else depends on that work continuing.

#### Scenario: Browser tab closes before the upstream reaches a terminal event

- **GIVEN** a generation is actively streaming and has received at least one chunk
- **WHEN** the client's HTTP connection to `POST /conversations/completions` closes (tab closed, navigation to another page, refresh) before the upstream reaches `[DONE]`, an error, or an explicit Stop
- **THEN** the backend keeps consuming the upstream stream unaffected, and no `AbortController` tied to the generation is aborted because of the closed response

#### Scenario: No writes are attempted against a closed response

- **GIVEN** the downstream response has closed while the generation is still streaming
- **WHEN** further chunks are produced by the upstream relay
- **THEN** the backend does not call `res.write`, `res.end`, or `res.destroy` against the closed response for those chunks

#### Scenario: The complete response is persisted and visible after disconnect

- **GIVEN** the browser disconnected mid-stream as in the scenario above
- **WHEN** the upstream subsequently reaches `[DONE]`
- **THEN** the backend persists the full assembled assistant message (no `streamErrorMessage`, no `wasStoppedByUser`), releases the registry entry as `Done`, and reopening the conversation shows the complete response

#### Scenario: Navigating between conversations does not stop a completion

- **WHEN** a generation is active for conversation A and the user navigates to conversation B and back, or to an unrelated page in the SPA, before the generation finishes
- **THEN** the generation for conversation A continues unaffected and completes normally

#### Scenario: A slow browser connection is detached without pausing generation

- **GIVEN** a generation is actively streaming to a connected browser that reads slower than chunks are produced
- **WHEN** `res.writableLength` exceeds `SSE_COMPLETION_MAX_BUFFERED_BYTES` after a write
- **THEN** the backend enters `BackpressureDetached`, stops writing further chunks to that response, and keeps consuming the generator to its natural terminal outcome without aborting the generation

#### Scenario: The complete response is persisted after a backpressure-driven detachment

- **GIVEN** the response was detached for backpressure as in the scenario above
- **WHEN** the upstream subsequently reaches `[DONE]`
- **THEN** the backend persists the full assembled assistant message exactly as it would for a client disconnect, and reopening the conversation shows the complete response

#### Scenario: A backpressure-detached response reaches a terminal state

- **GIVEN** the response was detached for backpressure and the generator has since returned
- **WHEN** the handler's cleanup runs
- **THEN** the backend calls `res.end()` on that response and the response reaches `writableEnded === true` rather than being left open with buffered bytes

#### Scenario: A detached response that cannot flush is destroyed after the bounded wait

- **GIVEN** a backpressure-detached response whose peer has stopped reading entirely, so `'finish'` never fires after `res.end()`
- **WHEN** `SSE_RELEASE_TIMEOUT_MS` elapses
- **THEN** the backend calls `res.destroy()`, the response reports `destroyed === true`, and its buffered bytes are released

#### Scenario: A detached response that flushes in time is not destroyed

- **GIVEN** a backpressure-detached response whose peer resumes reading after `res.end()`
- **WHEN** `'finish'` fires before `SSE_RELEASE_TIMEOUT_MS` elapses
- **THEN** the backend does not call `res.destroy()`, and the client observes a clean end of the SSE stream

#### Scenario: A client that drains below the limit is never released early

- **GIVEN** a connected client whose buffered output rises but never exceeds `SSE_COMPLETION_MAX_BUFFERED_BYTES` after any write
- **WHEN** the generation produces any number of chunks before reaching its terminal outcome
- **THEN** the response is never detached, receives every chunk, and is ended once normally when the generator finishes

#### Scenario: Releasing a detached response does not disturb generation or persistence

- **GIVEN** a backpressure-detached response
- **WHEN** the handler releases it, including via the `res.destroy()` fallback
- **THEN** the generation's `AbortController` is not aborted, no additional or different conversation save is performed, and the registry entry's terminal status is the one the generator already recorded

### Requirement: Completion response terminations are counted by reason

The application SHALL expose a counter `dial.chat.completion.response.terminations` (Prometheus `dial_chat_completion_response_terminations_total`) recording how each downstream completion response ended, with a single bounded `reason` attribute taking only the fixed values `completed`, `client_closed`, `backpressure_ended`, and `backpressure_destroyed`. Exactly one point SHALL be recorded per completion response that reached the streaming phase.

The counter SHALL carry no user, conversation, deployment, session, or pod identifier, and the instrumentation SHALL NOT retain a reference to the `Response`, its socket, or any per-user key — the same constraint the runtime gauges in `apps/chat-api/src/telemetry/runtime-metrics.ts` already observe. For that reason no gauge of open completion responses and no aggregate of their buffered `writableLength` is exposed; `reason="backpressure_destroyed"` is the signal that graceful release did not complete within its bound.

Ordinary completion-response delivery SHALL still NOT contribute to `dial.chat.sse.active`, whose fixed `kind` values remain `client_channel`, `conversation_watch`, and `generation_attach`.

#### Scenario: A normally completed response is counted as completed

- **WHEN** a completion response is ended by the handler after the generator finishes
- **THEN** one point is recorded with `reason="completed"`

#### Scenario: A disconnected response is counted as client-closed

- **WHEN** the downstream response closed before the generator finished
- **THEN** one point is recorded with `reason="client_closed"` and no write, end, or destroy is attempted against it

#### Scenario: A gracefully released detached response is distinguishable from a destroyed one

- **WHEN** a backpressure-detached response is released
- **THEN** one point is recorded with `reason="backpressure_ended"` if `'finish'`/`'close'` fired within `SSE_RELEASE_TIMEOUT_MS`, or `reason="backpressure_destroyed"` if the timeout fallback destroyed it

#### Scenario: Termination metrics carry no unbounded identifiers

- **WHEN** completion response termination points are collected
- **THEN** their attributes contain only the four fixed `reason` values and no user, conversation, deployment, or pod identifier

### Requirement: Generation finalizes on `[DONE]`, not on socket close

The streaming read loop SHALL treat the `[DONE]` SSE payload as the completion signal: it MUST save the final conversation, mark the generation complete in the registry, and close the response. It MUST NOT wait for the upstream socket to close, because providers may keep the connection open after `[DONE]`, which would otherwise leave the generation registered as active and reject the next request with HTTP 409. Stopping at `[DONE]` SHALL cancel the upstream reader rather than merely releasing its lock, so the connection is actually closed instead of left dangling.

An upstream socket that closes **without** ever sending `[DONE]` SHALL be treated as the end of the stream too, and logged as such, so a truncated response still finalizes rather than hanging.

#### Scenario: Provider keeps the connection open after `[DONE]`

- **WHEN** the upstream emits `[DONE]` but does not close the connection
- **THEN** the backend still finalizes the generation, releases the registry entry, and closes its response

### Requirement: A pre-stream failure releases the registry entry

If any step between registering the generation and opening the upstream stream **rejects**, the backend SHALL release the registry entry before rethrowing, so a transient failure does not lock the conversation. The steps are:

- resolving the deployment's generation capability;
- fetching the conversation;
- building its history;
- writing the start state.

**No conversation write on this path,** with one exception. Nothing has been assembled, and a preflight failure must not invent a terminal save. The exception is the release write that `foreground-generation-lock` "A generation that stored its marker always releases it" requires after a start-state write whose outcome is unknown. That write applies only when the generation's own marker was in fact stored, so it never changes a conversation the failed request did not write.

**Settlement.** Release SHALL be the entry's single settlement, so its max-duration timer, its attach listeners, its registry key, its preparation timer and its runtime generation tracking are all released exactly once.

Because `generation-registry` no longer removes or replaces an owned entry on `register`, this release is the only thing that frees the key after a preflight failure. A retry therefore succeeds immediately rather than waiting for any sweep.

**Pending steps.** A step that is still **pending** when `GENERATION_PREPARATION_TIMEOUT_MS` elapses is not a rejection, and SHALL NOT take this path.

- An abandoned preparation releases its subscribers but retains the key until the abandoned step settles, as `generation-registry` "Generation preparation is bounded, and an abandoned preparation retains ownership until it settles" defines. The pending step may still be the start-state write, and once it settles the marker it may have stored is released as `foreground-generation-lock` defines.
- The existing `generation.capability_resolution{outcome="failed"}` count SHALL still be recorded when the abandoned step is capability resolution.

A start-state write that *rejects* before the deadline takes this path like any other step: the request fails before SSE headers and the entry is released.

#### Scenario: Conversation fetch fails after registration

- **WHEN** registration succeeds but the subsequent `getConversation` throws
- **THEN** the backend releases the entry — clearing its timer, listeners, registry key, and runtime tracking — and rethrows, performing no conversation write, so a retry is not rejected with 409

#### Scenario: A generation-capability resolution failure releases the entry without writing

- **WHEN** registration succeeds but resolving the deployment's generation API throws
- **THEN** the backend releases the entry and rethrows with no `saveConversation` call made, and the failure reaches the exception filter before any SSE response is opened

#### Scenario: A rejected start-state write releases the entry

- **WHEN** the start-state write ends in `409` because another generation's marker is live
- **THEN** the backend releases the entry and rethrows, no further write is made, and the response is `409` before SSE headers

#### Scenario: A pending step at the deadline does not release the key

- **GIVEN** a preparation step is still pending when `GENERATION_PREPARATION_TIMEOUT_MS` elapses
- **WHEN** the preparation is abandoned
- **THEN** no conversation write is made by the abandonment, the entry keeps its registry key until that step settles, and a retry before then is rejected with `409`

### Requirement: A failure before the stream opens is reported with its own status code

`ConversationStreamingService.streamCompletion` is an async generator, so `ConversationController.streamCompletion` SHALL distinguish a rejection that arrives before SSE headers were sent from one that arrives after. Everything the generator does before calling `onReadyToStream` runs on the consuming loop's first `next()` rather than at the call site: registering the generation, resolving the deployment, fetching the conversation, writing the start state. The controller handles the two cases this way:

- while `res.headersSent` is false, it MUST NOT end the response, so the rejection propagates to the exception filter, which owns the status code and body;
- once the stream is open, the status is already committed, so a later failure ends the response as before and only the SSE transport reports it.

Ending the response on the pre-stream path would flush an empty `200` and leave the exception filter nothing to write. That is how a second browser tab submitting into a conversation that is already generating rendered an empty assistant answer instead of the documented `409`.

**Abandoned preparation.** An abandoned preparation (`generation-registry`) SHALL be reported on this path as `503 Service Unavailable`, raised as `ServiceUnavailableException`, before any SSE header is sent. Because preparation always ends before `onReadyToStream`, an abandoned preparation SHALL NOT be reported as a post-header SSE termination. A preparation stopped by process shutdown SHALL also fail on this path, and so SHALL a start-state write that failed. Example response:

```http
POST /api/v1/conversations/completions
{ "path": "gpt-4o__Chat__0b1f…", "generationId": "4b2c…", "message": "Hello", "model": "gpt-4o", "custom_content": {} }

HTTP/1.1 503 Service Unavailable
Content-Type: application/json

{ "statusCode": 503, "message": "Generation preparation timed out", "error": "Service Unavailable" }
```

**Generated-client impact: none.**

- The handler keeps its name and operation.
- The existing `@ApiResponse({ status: 503, description: 'DIAL Core unreachable' })` already documents this status, and every preparation step is a DIAL Core request or app-config evaluation.
- The frontend calls this streaming endpoint through `libs/chat-hooks/src/conversation/create-chat-stream-api.ts` rather than a generated method, and that file already reports any non-`409` pre-stream status as a failed send.

The OpenAPI document is not regenerated for this requirement. No new user-visible string, i18n key, RTL or accessibility impact. Not gated behind `ENABLED_FEATURES` / `ENABLED_FEATURES_ROLES`.

**The duplicate-generation condition has two sources, and both end in the same `409` (`ConflictException(GENERATION_ACTIVE_MESSAGE)`):**

- The registry's condition is scoped to the caller's **principal** and conversation path, as `generation-principal-ownership` defines — not to a cookie session. For a header-authenticated caller, all clients presenting tokens for the same (`providerId`, `sub`) are one principal, so a second such client submitting into the same conversation hits it. It needs no DIAL Core call.
- The stored marker's condition applies to every caller, whatever its principal, session or instance: a conversation whose stored version has an active generation (`foreground-generation-lock` `findActiveGeneration`) is rejected after the conversation read, or by the conditional start-state write.

#### Scenario: A duplicate active generation is reported as 409

- **GIVEN** a generation is already active for this principal and conversation path
- **WHEN** a second request to `POST /conversations/completions` reaches `register` for the same principal and path
- **THEN** the response is `409` with the conflict message, not a `200` with an empty body

#### Scenario: Another principal's active generation is reported as 409

- **GIVEN** a generation of another principal holds a live marker on the conversation, on this or another instance
- **WHEN** a request to `POST /conversations/completions` reads that conversation
- **THEN** the response is `409` with the conflict message before SSE headers, and no upstream model request is made

#### Scenario: A mid-stream failure still ends the open SSE response

- **GIVEN** SSE headers have been sent and at least one chunk written
- **WHEN** the generator subsequently rejects
- **THEN** the controller ends the response, leaving the already-committed `200` status and the chunks written so far intact

#### Scenario: An abandoned preparation is reported as 503 before headers

- **GIVEN** a preparation step never settles
- **WHEN** `GENERATION_PREPARATION_TIMEOUT_MS` elapses
- **THEN** the response is `503` with the timeout message, `res.headersSent` was false when the filter wrote it, no keepalive was started, and no completion-response termination is counted as `completed`

#### Scenario: A second bearer client of the same principal is reported as 409

- **GIVEN** a generation is already active on a conversation path for header principal (`providerId` P, `sub` S)
- **WHEN** a different client presenting a valid token for the same (P, S) posts to `POST /conversations/completions` for that path
- **THEN** the response is `409` with the conflict message

### Requirement: No upstream request is dispatched once a generation is cancelled or released during preparation

When preparation (as `generation-registry` defines it) completes in time but the generation's lease was aborted during it — by a user Stop, the max-duration timer or stale expiry — `ConversationStreamingService.streamCompletion` (`apps/chat-api/src/conversations/streaming/conversation-streaming.service.ts`) SHALL NOT invoke the Chat Completions relay or `ResponsesAdapter.stream`, and no DIAL Core model request SHALL be dispatched. Everything else SHALL be unchanged:

- the start-state save, `onReadyToStream` and the SSE response proceed as before;
- the generation is classified through the existing `aborted` outcome (`wasStoppedByUser: true` for a user Stop, `streamErrorMessage: ''` for any other reason);
- its single terminal write operation is made;
- the stream ends.

The observable Stop contract is preserved: `POST /api/v1/conversations/completions/stop` responds `204`, and the originating completion request opens its stream, persists the stopped partial, and closes.

**Shutdown during preparation.** When process shutdown cancels the generation during preparation (reason shutdown, `generation-registry` "Process shutdown has its own contract and waits for foreground terminal writes within a bound"), the worker SHALL stop at its next preparation boundary. It SHALL make no further preparation call, no start-state save and no upstream request, and SHALL fail the request before SSE headers are sent. When its start-state write had already stored the marker, it SHALL make the single release write `foreground-generation-lock` requires, within the shutdown flush bound. It makes no persistence claim about any other write already in flight.

#### Scenario: A user Stop during preparation persists a stopped answer without calling the model

- **GIVEN** a generation is preparing and the principal stops it
- **WHEN** preparation then completes before the deadline
- **THEN** Stop responded `204`, the completion stream opens and closes, the persisted assistant message carries `wasStoppedByUser: true` and no `streamErrorMessage`, and no DIAL Core completion or Responses request was made

#### Scenario: A max-duration cancellation during preparation is a non-user abort without a model call

- **GIVEN** `MAX_GENERATION_DURATION_MS` elapses while the generation is preparing
- **WHEN** preparation then completes before its own deadline
- **THEN** the persisted assistant message carries `streamErrorMessage: ''` and no `wasStoppedByUser`, and no upstream model request was made

#### Scenario: Shutdown during preparation makes no further write or request

- **GIVEN** the module is destroyed while a generation's stored-conversation read is pending
- **WHEN** that read then resolves
- **THEN** no start-state save, upstream model request or terminal save is made, and the request fails without SSE headers

#### Scenario: Shutdown after the start state was stored releases the marker

- **GIVEN** a generation stored its start state with the marker and has not opened its stream
- **WHEN** the module is destroyed
- **THEN** no upstream model request is made, the request fails without SSE headers, and one release write removes the marker

### Requirement: Backend-owned persistence is independent of the authentication mode

Every persistence guarantee in this capability — saving the start state before opening the upstream stream, assembling the assistant message chunk by chunk, and saving the final or partial state on completion, stop, or error regardless of whether the originating HTTP request is still connected — SHALL hold identically for a header-authenticated caller and a cookie-authenticated caller.

#### Scenario: A bearer caller's generation persists after the client disconnects

- **GIVEN** a header-authenticated caller started a generation and its HTTP connection then closed
- **WHEN** the upstream stream subsequently reaches `[DONE]`
- **THEN** the backend persists the complete assistant message, and reopening the conversation shows the full response — the same outcome the cookie-authenticated path produces

#### Scenario: A bearer caller's stopped generation persists the partial answer

- **GIVEN** a header-authenticated caller's generation has produced some tokens
- **WHEN** that principal stops it via `POST .../completions/stop`
- **THEN** the saved conversation contains the partial assistant message flagged `wasStoppedByUser: true`

### Requirement: Terminal classification and partial-message reads belong to the finalizing generation

`ConversationStreamingService.streamCompletion` SHALL classify its own terminal outcome and read its own partial assistant message through the lease `register` returned to it, never by re-reading the registry by `ownerKey + path`. Specifically, the abort-outcome branch and the abandoned-generator cleanup branch SHALL obtain the cancellation state and the assembled message through lease-scoped accessors that resolve only an entry carrying that lease's internal operation identity.

A worker whose entry is no longer the one occupying its registry key SHALL read no cancellation state and no assembled message from the registry, and SHALL fall back to the assembled message it holds locally. It SHALL NOT read, mutate, remove, notify subscribers of, or release runtime tracking for whatever entry currently occupies that key.

The start-state write, the assembled-message updates, and the single terminal write SHALL all belong to the generation that holds the lease. Because `generation-registry` admits no replacement while an entry is owned, no replacement can exist for the key while any of those writes is outstanding.

#### Scenario: An old worker classifying a stop never reads a replacement's state

- **GIVEN** a generation is stopped and its worker is unwinding, and the registry key has since been released and re-registered by a new generation
- **WHEN** the old worker classifies its outcome and reads its partial message
- **THEN** it reads no state from the new entry, uses its own locally-held assembled message, persists its own partial answer, and neither delivers a terminal event to the new generation's subscribers nor removes the new generation's entry

#### Scenario: A replacement reusing the same client generation id is not mistaken for the old generation

- **GIVEN** an old worker is finalizing and a new generation for the same principal and path was registered with the same client-supplied `generationId`
- **WHEN** the old worker performs its terminal transition
- **THEN** the transition is a no-op against the new entry, and the new generation's status, assembled message, subscribers, and runtime tracking are unaffected

#### Scenario: A stale-cancelled generation persists a non-user abort, not a user stop

- **GIVEN** a generation was cancelled by stale expiry rather than by the Stop endpoint
- **WHEN** its worker finalizes
- **THEN** the persisted partial assistant message carries `streamErrorMessage: ''` and no `wasStoppedByUser`, matching the existing "aborted for any other reason" outcome row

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

### Requirement: Conversation writes are fenced in storage on every generation path

This capability SHALL distinguish which guarantees are process-local from which rely on a DIAL Core contract.

**Process-local guarantees:**

- admission of at most one owner per `ownerKey + path`;
- internal operation identity;
- cancellation propagation through the entry's `AbortController`;
- single idempotent settlement;
- as a consequence, no second worker holds a key while an older write is outstanding.

**Not guaranteed by anything:** that a write already handed to the persistence adapter has not committed and will not commit. A lease or generation-id check placed before awaiting the write does not fence a write that has already been issued. Racing the write against a timeout does not cancel it. Aborting the underlying HTTP request would not prove the storage server has neither committed nor will commit it.

**Storage-side admission.** The generation registry is process-local and is not a cross-pod coordination mechanism. Admission across principals, sessions and instances SHALL rest on the stored marker of `foreground-generation-lock` and the stored background marker of `background-responses-generation` instead.

**Every generation write SHALL be conditional.** Each SHALL send `If-Match` with the `ETag` of the conversation version it read, and SHALL apply its change only while that version still satisfies the write's precondition:

- On the background path — placeholder, `responseId`, final, stopped, failed, expired, interrupted — the precondition is `pending` with the same `generationId`, or for the placeholder the conversation version the request started from.
- On the Chat Completions and stateless Responses paths:
  - start state: no active generation in the version;
  - terminal and release writes: the generation's own marker;
  - a stored Stop: a live marker with the Stop's `generationId`.

A `412` SHALL cause a re-read and a re-check, bounded to 3 attempts. The conditional write is DIAL Core's: it returns an `ETag` on read and honors `If-Match` with `412`. For a project conversation, `ProjectConversationStore.saveConversationIfMatch` narrows the project's aggregate `ETag` to the one file, as `project-conversations-api` defines.

**Unrelated writers** to the same conversation path SHALL be named explicitly rather than assumed absent.

- `ConversationPersistenceService.saveConversation` performs an awaited display-name-preservation read before its write. It then fire-and-forget schedules `ConversationNamingService.maybeRenameAfterFirstReply`, an independent asynchronous writer that can write after a generation has released ownership.
- That naming writer re-reads the conversation and writes the **whole** conversation with the new display name and naming-done marker. It SHALL therefore write conditionally (`If-Match` with the `ETag` of its re-read, bounded re-read and retry on `412`), so it can never write back a stale copy of a message — in particular a message holding a pending background marker or a live foreground marker when it read.
- A naming write that interleaves with a generation write causes that write's `412`, which the bounded re-read handles.

Client full-body saves through `PUT /api/v1/conversations` (rating, message delete, settings, system prompt, status messages, overlay bridge) are the other writers to the same path. They are governed by `background-responses-generation` "Client conversation saves cannot change a pending background message", which protects a live foreground marker the same way.

#### Scenario: The asynchronous naming writer can write after ownership is released

- **GIVEN** a generation settled and released its registry key, and a naming write it scheduled is still in flight
- **WHEN** that naming write completes
- **THEN** it updates the conversation's display name and naming-done marker on the version it re-read, and a `412` makes it re-read instead of overwriting a newer write

#### Scenario: Foreground writes are conditional

- **WHEN** a terminal write is performed for a Chat Completions or stateless Responses generation
- **THEN** it carries `If-Match` with the `ETag` of the version it read, and is skipped if that version no longer carries the generation's own marker

#### Scenario: Background writes are conditional

- **WHEN** a background-path write is performed
- **THEN** it carries `If-Match` with the `ETag` of the version it read, and is skipped if the re-read shows the message is no longer `pending` with the same `generationId`

#### Scenario: A naming write between read and write is retried

- **GIVEN** a generation's terminal write read the conversation, then the naming writer updated the display name
- **WHEN** the terminal write's conditional attempt receives `412`
- **THEN** it re-reads, finds the message still carrying the generation's marker, and writes again with the new `ETag`

### Requirement: Terminal reloads cannot erase received assistant payload

A client SHALL retain its accumulated assistant payload on an explicit persistence error or when a terminal reload returns the unresolved empty placeholder at that generation's assistant index. It SHALL show an app-localized warning that server persistence is unconfirmed and a page reload can lose the local answer. It SHALL preserve text and custom content together and SHALL NOT attempt a client-side save. Successful reloads SHALL still replace local state with server-persisted data. A reload that returns a conversation containing a background message with `status: "pending"` is neither a persistence error nor an unresolved placeholder for this requirement: the client SHALL resume through attach as `chat-hooks-conversation-stream` "A stream that ends on a pending background message resumes" defines, and the answer is restored by Core replay rather than by the retained local payload. A superseded generation or another displayed conversation SHALL NOT receive stale restoration.

`useConversationStream` SHALL own the retained message in its existing per-conversation buffer, including buffers assembled by `createResumeIfAwaitingGeneration`. The buffer lasts only within the mounted hook and is replaced by a new generation; it introduces no durable cache or cache TTL. Apps SHALL supply translated warning text through the optional `generationPersistenceErrorMessage` parameter using `chat.generationPersistenceError`; independently embedded hosts can use the safe default. The warning SHALL use the existing message `role="alert"` surface alongside the answer on mobile and desktop. It introduces no new controls or directional layout; existing RTL rendering and keyboard behavior remain applicable. This behavior is not feature-gated and requires no new memoisation, metrics, REST endpoint, OpenAPI schema, or generated-client method. The existing terminal-save logger SHALL retain the original failure server-side while the client receives safe text.

#### Scenario: Empty terminal read after visible text and stages

- **WHEN** a client receives text and stages and its completion reload returns the unresolved assistant placeholder
- **THEN** the text and stages remain visible with a persistence warning and streaming controls settle

#### Scenario: Server enrichment survives a successful save

- **WHEN** the terminal reload contains the saved answer with server-enriched attachment data
- **THEN** the client uses the server answer without adding a persistence warning

#### Scenario: A newer generation supersedes a pending reload

- **WHEN** another generation starts before the prior generation's terminal reload returns
- **THEN** the old callback cannot restore its content over the new generation

#### Scenario: Reload shows a pending background message

- **WHEN** a client's completion stream ends cleanly and the reload returns the conversation with its background message still `pending`
- **THEN** the client shows no persistence warning and resumes through attach, which replays the answer

### Requirement: The completion response sends a periodic SSE keepalive while streaming

`ConversationController.streamCompletion` (`POST /api/v1/conversations/completions`) SHALL write the existing `SSE_KEEPALIVE_PAYLOAD` (`: keepalive\n\n`) every `SSE_KEEPALIVE_INTERVAL_MS` (15 s), the same interval `completions/attach` and `watch` already use. The timer SHALL start only after the completion's `SseSink` `start()` has sent the headers. That happens in the `onReadyToStream` callback, so a request that fails before the stream opens, for example `409`, writes no keepalive and keeps its documented status code.

A keepalive tick SHALL write only when both of these hold:

- the response is in `SseResponseState.Streaming`;
- the last write to the response ended at a line boundary, meaning its final byte was `\n`.

The line-boundary rule matters because the relay yields raw upstream byte slices that can end mid-line, and a comment written there would corrupt the SSE frame. A tick that finds the stream mid-line SHALL be skipped. Bytes are flowing in that case, so no liveness signal is lost. A keepalive write SHALL go through the same `bufferedBytes` (the response's `writableLength`) `> SSE_COMPLETION_MAX_BUFFERED_BYTES` check as a chunk write, and a thrown write SHALL enter `BackpressureDetached` exactly as a chunk write does.

The timer SHALL be cleared in the handler's `finally` block, before the response is released. It SHALL never outlive the handler, and SHALL never write to a `ClientClosed`, `BackpressureDetached`, or `Completed` response. A keepalive SHALL NOT affect the generation, its persistence, its outcome, or `dial.chat.completion.response.terminations`.

This requirement changes no API contract. An SSE comment is not part of the OpenAPI schema, and every SSE reader in the repo already ignores comment lines, so no generated-client or `npm run openapi` change results. The endpoint's authorization is unchanged.

#### Scenario: A silent generation phase still produces bytes
- **GIVEN** a generation whose upstream produces no chunk for 40 s, for example a long "Thinking" stage
- **WHEN** the completion response is `Streaming`
- **THEN** the client receives `: keepalive\n\n` at least twice during that window

#### Scenario: No keepalive before the stream opens
- **WHEN** the generation is rejected with `409` before `onReadyToStream`
- **THEN** no keepalive is written and the response carries the `409` status and body

#### Scenario: No keepalive after the client closes
- **WHEN** the downstream response has entered `ClientClosed` or `BackpressureDetached`
- **THEN** no further keepalive is written to it

#### Scenario: A keepalive never splits an SSE line
- **WHEN** a keepalive tick fires while the last written upstream slice ended without a trailing `\n`
- **THEN** that tick writes nothing

#### Scenario: The timer is released with the handler
- **WHEN** the generator returns for any outcome (completed, error, stopped, or failed before streaming)
- **THEN** the keepalive interval is cleared, and no timer referencing the response or its sink remains

### Requirement: Terminal read failures are distinct from persistence failures

`useConversationStream` SHALL own transient, per-conversation reload-error state separately from message `streamErrorMessage`. When the terminal conversation read rejects, it SHALL retain all received assistant payload, settle streaming controls, and expose a reload notification and retry through its result. A read rejection alone SHALL NOT create `GenerationPersistenceError`, add an unsaved-answer warning, or claim that persistence succeeded. The library SHALL use the injected `ConversationStreamTransport.getConversation`; endpoint paths, translated UI, and client configuration SHALL remain app-owned.

Retry SHALL only repeat the read and existing reconciliation. It SHALL NOT start a completion or save a conversation, and concurrent retries for the same failure SHALL be deduplicated. A successful read SHALL clear the reload notification and apply server enrichment, preserve the existing empty-placeholder protection, or resume a pending background generation as appropriate. Explicit `conversation_save_failed` events SHALL retain their existing warning behavior, except that a `401` failure on a stream this tab started defers the warning to its single recovery save, as `chat-hooks-conversation-stream` "A credentials-rejected terminal save gets one client recovery save" defines. A failure is local to the mounted hook, keyed by conversation path and buffer ownership, and invalidated by successful reconciliation or a newer generation; no durable cache or TTL is introduced. Stable callbacks SHALL use `useCallback`.

No endpoint, generated-client, authorization, feature-flag, metric, or analytics contract changes. Read failures SHALL NOT be reported as synthetic persistence failures to `onStreamError`.

#### Scenario: Reading fails after a completed reply

- **WHEN** a terminal GET rejects after text or custom content was received
- **THEN** the reply remains visible, streaming controls settle, and only the separate reload notification appears

#### Scenario: Retry applies saved server data

- **WHEN** the user retries a failed terminal read and the GET returns the completed answer
- **THEN** server-enriched data replaces the buffered answer and the reload notification disappears without a completion or save request

#### Scenario: Navigation restores a stale conversation snapshot

- **WHEN** a terminal read fails for an initiating or attached stream and the host later loads a stale user-only snapshot of that conversation
- **THEN** the hook restores the complete buffered assistant message and retains the reload notification without restarting generation
- **AND** the hook discards the buffer and clears the notification only when the loaded conversation reaches the buffered message index, has an assistant message at that index, and is not awaiting generation resume

#### Scenario: Retry fails again or is clicked twice

- **WHEN** a retry is pending or rejects again
- **THEN** the payload and notification remain, at most one retry is in flight for that failure, and the control becomes available again after rejection

#### Scenario: Retry returns an unresolved placeholder

- **WHEN** retry succeeds but returns the unresolved non-background empty assistant placeholder after output was received
- **THEN** the reload notification clears, the received payload remains, and the existing persistence warning is shown

#### Scenario: Retry returns a pending background generation

- **WHEN** retry of the initiating stream's terminal read returns a pending background message
- **THEN** the reload notification clears and existing attach recovery resumes with the buffered answer as seed

#### Scenario: Navigation or a new generation supersedes retry

- **WHEN** a retry completes after navigation, unmount, or replacement of its generation
- **THEN** it cannot overwrite another displayed conversation or a newer generation, and an old failure cannot label the newer answer
