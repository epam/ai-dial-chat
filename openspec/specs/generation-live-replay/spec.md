# generation-live-replay Specification

## Purpose

Backend-side buffering and multicast of an active generation's in-flight
assistant message, exposed through the `POST /api/v1/conversations/completions/attach`
SSE endpoint so a late-joining client (e.g. after a hard refresh mid-generation)
can snapshot the currently assembled message and then receive the remaining
live chunks and terminal event, without having watched the generation from its
start.

## Requirements

### Requirement: Backend retains in-flight assistant message content per active generation

`ConversationGenerationService`'s registry entry (`apps/chat-api/src/conversations/generation/conversation-generation.service.ts`) SHALL retain the current assembled assistant `ConversationMessageDto` for each active generation, updated every time `ConversationStreamingService.streamCompletion`'s relay loop (`ChatCompletionsAdapter.stream` or `ResponsesAdapter.stream`) applies a chunk via `applyChunkToMessage`. This retained content SHALL include merged `custom_content.stages`, matching exactly what the assembled message would contain if inspected at that instant.

#### Scenario: Assembled message reflects the latest chunk

- **WHEN** a chunk is applied to the in-flight assistant message during an active generation
- **THEN** the registry entry's retained assembled message reflects that chunk's content immediately, before the next chunk is processed

### Requirement: Late subscribers can attach to an active generation by conversation path

`POST /api/v1/conversations/completions/attach` SHALL accept `{ path }` for the caller's authenticated principal — resolved per `generation-principal-ownership`, so the endpoint is reachable under both `AuthSource.Cookie` and `AuthSource.Header` and SHALL NOT require a cookie session — and, when an active generation exists for that `ownerKey`+`path` (the same key `ConversationGenerationService.abort` uses), SHALL open an SSE stream that:

1. Emits one `{ type: "snapshot", message: <ConversationMessageDto>, generationId?: <uuid> }` event — `generationId` as "A registry-served attach tells the client the generation id" defines — carrying the registry entry's current assembled message, synchronously captured before any subsequent chunk can be missed.
2. Emits one `{ type: "chunk", chunk: <delta> }` event — whose `chunk` is the parsed delta in the same shape as a live `/completions` chunk — for every chunk produced by the generation after the snapshot was captured.
3. Emits exactly one terminal event — `{ type: "done" }`, `{ type: "error", message?: string, errorType?: string }`, or `{ type: "stopped" }` — matching the generation's actual outcome, including terminal persistence failure, then ends the response.

For a conversation that contains a `pending` background message, this requirement does not apply: the stream is served as `background-responses-generation` "Any instance recovers a pending background message on attach" defines — the snapshot is the stored pending message and the chunks are replayed from DIAL Core from the first event — on every instance, including one that holds a registry entry for the path. An attach for which this instance runs a non-background generation on that path SHALL be served from the registry as above, without reading the conversation.

The endpoint SHALL support more than one concurrent subscriber for the same active generation, each receiving its own snapshot-then-live-chunks sequence. For a header-authenticated principal, those subscribers may be separate clients presenting tokens for the same (`providerId`, `sub`), as `generation-principal-ownership` defines.

#### Scenario: Attach immediately after generation start

- **WHEN** a client attaches shortly after a generation registers, before any chunk has been applied
- **THEN** the snapshot event carries the empty placeholder message, followed by every chunk as it is produced

#### Scenario: Attach mid-generation

- **WHEN** a client attaches after several chunks have already been applied
- **THEN** the snapshot event carries the content assembled so far (including any merged stages), and only chunks produced after the attach are delivered as separate `chunk` events — the snapshot is not followed by a re-delivery of chunks it already contains

#### Scenario: Two concurrent subscribers on the same generation

- **WHEN** two clients of the same principal both attach to the same active generation
- **THEN** each receives its own snapshot (reflecting the state at its own attach time) and its own subsequent live chunk events, independently

#### Scenario: Generation finishes while a subscriber is attached

- **WHEN** the generation reaches `finalize()` while an attach subscriber is connected
- **THEN** the subscriber receives the matching terminal event (`done`, `error`, or `stopped`) before the SSE response ends

#### Scenario: A bearer-authenticated caller attaches to its own generation

- **WHEN** a caller authenticated as `AuthSource.Header`, with no session cookie, attaches to a generation its own principal started
- **THEN** the SSE stream opens with a snapshot followed by live chunks and one terminal event — never `401` for the absence of a cookie session

#### Scenario: Attach to a background generation is served from Core replay

- **WHEN** a client attaches to a conversation containing a `pending` background message, on the instance that started it
- **THEN** the snapshot is the stored pending message and the chunks are replayed from DIAL Core from the first event, not taken from the registry entry

### Requirement: No active generation for the path returns 404

`POST /api/v1/conversations/completions/attach` SHALL respond `404` when no active generation exists in the registry for the caller's `ownerKey`+`path`. That includes:

- a generation that existed but already finalized before the attach request arrived;
- an active generation for that path under a different principal;
- a non-background entry this instance retains for the path whose subscribers were already released while an operation it is waiting on is still pending. The finalization bound releases them while the terminal write is pending. The preparation deadline (`generation-registry`, "Generation preparation is bounded, and an abandoned preparation retains ownership until it settles") releases them while an abandoned preparation step is pending.

The exception is a conversation at that path that contains a background message with `status: "pending"`. There the endpoint SHALL behave as `background-responses-generation` "Any instance recovers a pending background message on attach" and "A start interrupted before responseId was saved is marked failed after 2 minutes" define. The background recovery SHALL read the conversation from the caller's own bucket, so another principal's conversation is never read.

For both retained cases, `ConversationGenerationController.attachToGeneration` (`apps/chat-api/src/conversations/conversation-generation.controller.ts`) SHALL keep routing the request to the registry without reading the conversation, as it does for any local non-background entry. It SHALL respond `404` before any SSE header is sent: it SHALL start no keepalive timer, add no emitter listener, and add no `dial_chat_sse_active{kind="generation_attach"}` contribution. Repeated attaches SHALL receive the same `404`.

The status code, the error message, the OpenAPI document and the generated client (`operationId` `attachToGeneration`) are unchanged. Every client of this endpoint treats `404` as "fall back to the `watch`-based terminal check", and so observes the eventual save through `POST /api/v1/conversations/watch`. If no save ever arrives, that check ends at its own bound. Not gated behind `ENABLED_FEATURES` / `ENABLED_FEATURES_ROLES`. No i18n, RTL or accessibility impact, and no new telemetry.

#### Scenario: Attach after the generation already finished

- **WHEN** the attach request arrives after the registry entry for that path has already been deleted (via `complete`/`error`) and the conversation contains no `pending` background message
- **THEN** the endpoint responds `404` and opens no SSE stream

#### Scenario: Attach for a path with no generation history

- **WHEN** the attach request targets a path for which no generation was ever registered for this principal
- **THEN** the endpoint responds `404`

#### Scenario: Attach to another principal's active generation

- **WHEN** the attach request targets a path on which a different principal has an active generation
- **THEN** the endpoint responds `404` and opens no SSE stream, disclosing nothing about that generation's existence

#### Scenario: Attach to a pending background message without a local entry

- **WHEN** the attach request arrives on an instance with no registry entry for the path and the caller's conversation contains a `pending` background message that has a `responseId`
- **THEN** the endpoint opens an SSE stream recovered through DIAL Core instead of responding `404`

#### Scenario: Attach to a retained entry after the finalization bound

- **GIVEN** this instance runs a non-background generation for the caller's principal and path whose finalization bound has elapsed while its terminal write is still pending
- **WHEN** the caller attaches to that path, once or several times
- **THEN** each request responds `404` with no SSE headers sent, the conversation is not read, no keepalive timer or emitter listener remains, the SSE-active gauge is unchanged, and a new completion for that path still receives `409`

#### Scenario: Attach to a retained entry after its preparation was abandoned

- **GIVEN** this instance retains a non-background entry for the caller's principal and path whose preparation was abandoned at `GENERATION_PREPARATION_TIMEOUT_MS` while a preparation step is still pending
- **WHEN** the caller attaches to that path, once or several times
- **THEN** each request responds `404` with no SSE headers sent, the conversation is not read, no keepalive timer or emitter listener remains, the SSE-active gauge is unchanged, and a new completion for that path still receives `409`

#### Scenario: Existing subscribers are unaffected by a refused late attach

- **GIVEN** a subscriber attached before the finalization bound or the preparation deadline elapsed
- **WHEN** that bound elapses and a later attach for the same path is refused with `404`
- **THEN** the earlier subscriber received exactly one terminal event, its keepalive was cleared and its response was released, independently of the refused request

### Requirement: Attach subscribers are cleaned up on client disconnect

`ConversationController.streamCompletion` deliberately never stops its backend-owned generation for a closed or slow client — it only stops writing to that response and then terminates it (see `backend-owned-generation-persistence`). The attach endpoint's *subscription* is client-owned instead, so it SHALL detect client disconnect (`res.on('close', ...)`) and remove its listener from the generation's emitter, so listener count reflects only currently-connected subscribers.

The attach endpoint SHALL also detach a subscriber whose response cannot keep up with generation output, without pausing or slowing the generation itself (the generation continues to run and to update the retained assembled message regardless of any attached subscriber's write speed). On each `chunk`/terminal write, the handler SHALL check `res.writableLength` (Node's count of bytes currently buffered for that response) after calling `res.write()`; if it exceeds `SSE_ATTACH_MAX_BUFFERED_BYTES` (1 MiB), the handler SHALL treat the subscriber as unable to keep up and run the same cleanup as a client disconnect (remove its `chunk`/`terminal` listeners, clear its keepalive timer, release its `dial_chat_sse_active{kind="generation_attach"}` contribution, and release its response) without emitting further chunks to it.

Releasing the response SHALL follow the same bounded sequence the completion path uses: a graceful `res.end()` first, then `res.destroy()` only if `'finish'`/`'close'` has not fired within `SSE_RELEASE_TIMEOUT_MS`. `res.end()` alone marks the response ended but does not reclaim bytes already queued for a peer that has stopped reading, which is why the bounded fallback is required rather than optional. Because `cleanup()` is invoked from synchronous emitter callbacks, it SHALL start the release without awaiting it, and SHALL remain idempotent: a second `cleanup()` — from a subsequent disconnect, terminal event, or shutdown — MUST NOT re-end, re-destroy, or double-release the subscription.

#### Scenario: Client disconnects mid-attach

- **WHEN** an attached client's connection closes before the generation reaches a terminal state
- **THEN** the backend removes that subscriber's listener and performs no further writes to its (closed) response, and the generation itself continues unaffected

#### Scenario: A slow attach subscriber is detached without affecting the generation

- **GIVEN** an attach subscriber whose response cannot drain as fast as chunks are produced
- **WHEN** that subscriber's buffered output (`res.writableLength`) exceeds `SSE_ATTACH_MAX_BUFFERED_BYTES` after a write
- **THEN** the backend detaches that subscriber (removes its listeners, clears its keepalive timer, ends its response) while the generation and any other concurrently attached subscriber continue receiving chunks and the eventual terminal event unaffected

#### Scenario: A detached attach subscriber that cannot flush is destroyed after the bounded wait

- **GIVEN** a detached attach subscriber whose peer has stopped reading, so `'finish'` never fires after `res.end()`
- **WHEN** `SSE_RELEASE_TIMEOUT_MS` elapses
- **THEN** the backend destroys that subscriber's response, releasing its buffered bytes, while the generation and every other subscriber continue unaffected

#### Scenario: A well-behaved attach subscriber is never detached for backpressure

- **GIVEN** an attach subscriber whose response reads chunks promptly (buffered output stays under `SSE_ATTACH_MAX_BUFFERED_BYTES`)
- **WHEN** the generation produces any number of chunks before reaching a terminal state
- **THEN** the subscriber receives every chunk and the terminal event, and is never detached for backpressure

#### Scenario: Repeated cleanup for one subscriber is idempotent

- **GIVEN** a subscriber whose cleanup has already run (for backpressure, disconnect, or the terminal event)
- **WHEN** cleanup is invoked again for that same subscriber
- **THEN** its response is not ended or destroyed a second time and its `dial_chat_sse_active{kind="generation_attach"}` contribution is released exactly once

### Requirement: Attached clients retain output when terminal persistence fails

When a terminal save rejects, the generation registry SHALL send attached subscribers an `error` terminal event with `errorType: 'conversation_save_failed'` and safe fallback text, including when the model was stopped by the user. The event SHALL also carry the fields the completion stream's envelope carries for the same rejection (`backend-owned-generation-persistence` "Exactly one terminal write operation, and cancellation never adds or replaces one"):

- `status`, the numeric HTTP status of the rejected write, when it raised one;
- `streamErrorMessage` or `wasStoppedByUser`, the terminal markers of an answer that did not complete.

For example: `{"type": "error", "errorType": "conversation_save_failed", "message": "…", "status": 401, "wasStoppedByUser": true}`. The event never carries the storage response body or credentials.

The attached client SHALL retain its assembled snapshot and subsequent deltas, and settle its streaming controls without replacing the answer with a stored placeholder. When the event carries `status: 401`, it makes the one client recovery save (`chat-hooks-conversation-stream` "A credentials-rejected terminal save gets one client recovery save"). Otherwise it shows its host-provided persistence warning. The existing lease checks and finalization timeout remain applicable.

#### Scenario: Storage fails after an attached client sees progress

- **WHEN** an attached client receives an assistant snapshot and further stage/text deltas and the terminal save rejects with a status other than `401`
- **THEN** it receives a persistence-error terminal event and keeps the assembled answer with the warning

#### Scenario: A credentials-rejected save reaches an attached client with its status

- **WHEN** the terminal save of an attached generation is rejected with `401`
- **THEN** the attached client receives `error` with `errorType: 'conversation_save_failed'` and `status: 401`, keeps the assembled answer, and makes one recovery save

#### Scenario: Legacy backend reports done but storage still has a placeholder

- **WHEN** an attach stream ends and the terminal reload returns an unresolved placeholder after the client received generated content
- **THEN** the client preserves the generated content and shows a persistence warning

#### Scenario: A resumed generation is superseded

- **WHEN** a local generation replaces the buffer owned by an earlier resume while the earlier terminal reload is pending
- **THEN** that resume callback does not overwrite the new generation or clear its streaming state

### Requirement: The background path does not retain assembled content in the registry

For a generation on the background path, the registry entry SHALL NOT retain the assembled assistant message or its text; the "Backend retains in-flight assistant message content per active generation" requirement applies only to the Chat Completions and stateless Responses paths. An attach to a background generation — on the originating instance or any other — SHALL be served from DIAL Core replay, with the snapshot taken from the stored conversation.

#### Scenario: Attach on the originating instance

- **WHEN** a client attaches to a running background generation on the instance that started it
- **THEN** the snapshot is the stored placeholder and the chunks are replayed from DIAL Core from the beginning, not taken from local memory

### Requirement: Attached terminal read failures allow read-only recovery

The attach/watch terminal reconciliation SHALL distinguish a rejected conversation read from an explicit `conversation_save_failed` terminal event. A failed read SHALL retain the assembled snapshot and deltas, including stages-only responses, settle streaming controls, and notify the owning `useConversationStream` of a retryable read failure without writing a persistence warning onto the message. Retry SHALL repeat the terminal read with the same buffer-ownership guards. Successful reads SHALL retain existing authoritative-server, placeholder-protection, and background-status semantics. An explicit persistence-error event SHALL continue to retain output with its host-translated warning without a terminal reload. No wire contract, feature gate, telemetry, or generated-client change is introduced.

#### Scenario: Attach reports done but the terminal GET is blocked

- **WHEN** an attached client receives snapshot and deltas, then a done event, but its terminal GET rejects
- **THEN** it retains the assembled answer and exposes a reload notification without a generation or persistence error

#### Scenario: Attached read retry succeeds

- **WHEN** the user retries the terminal read and receives the saved enriched answer
- **THEN** the hook applies the server result and clears the reload notification without another completion or save

#### Scenario: An attached retry loses ownership

- **WHEN** a newer generation replaces the resumed buffer while its retry is pending
- **THEN** the late result or failure cannot overwrite the newer answer or attach a stale notification

### Requirement: A registry-served attach tells the client the generation id

When `POST /api/v1/conversations/completions/attach` is served from the in-memory registry (this instance runs a non-background generation for the caller's principal and path), the `snapshot` event SHALL carry an additional optional `generationId` field: the generation id the registry holds for that generation, which is the client-supplied id of the request that started it. This is the id `POST /api/v1/conversations/completions/stop` accepts for the same principal and path, so a client that attaches after a refresh can stop the generation it joined. The field SHALL be present on every registry-served `snapshot` and SHALL NOT change the `message` it carries, the `chunk` events, or the terminal events.

Attach for a conversation with a pending background message is unchanged: its `snapshot` is the stored pending message, whose `backgroundGeneration.generationId` already identifies the generation, and it need not carry the top-level field.

The field is additive and optional on the wire. A client that does not know it ignores it; a client that receives a `snapshot` without it SHALL behave as before (no id is known). No new route is introduced and the endpoint's status codes are unchanged. The attach operation description in the OpenAPI document SHALL mention the field; the SSE stream is not a typed generated model, so no generated-client signature changes (`operationId` stays `attachToGeneration`). The id is disclosed only to the principal that could already stop the generation — attach is principal-scoped — so no new exposure is created. Not gated behind `ENABLED_FEATURES` / `ENABLED_FEATURES_ROLES`; no i18n, RTL or accessibility impact; no new telemetry.

Example `snapshot` event for a registry-served attach:

```json
{
  "type": "snapshot",
  "message": { "role": "assistant", "content": "The Crusades, a series of" },
  "generationId": "2d0b6c8e-5f7a-4c1b-9e3d-1a2b3c4d5e6f"
}
```

#### Scenario: Snapshot carries the generation id

- **WHEN** a client attaches to an active non-background generation served from the registry
- **THEN** the first event is a `snapshot` whose `generationId` equals the id the generation was registered with

#### Scenario: The announced id is accepted by Stop

- **WHEN** the client posts that `generationId` with the same `path` to `POST /api/v1/conversations/completions/stop` while the generation is active
- **THEN** the endpoint stops the generation and returns 204, and the attached subscriber receives the terminal `stopped` event

#### Scenario: A background attach is unchanged

- **WHEN** attach is served for a conversation with a pending background message
- **THEN** the `snapshot` is the stored pending message as `background-responses-generation` defines, and the registry-served `generationId` rule does not apply

#### Scenario: Older clients ignore the field

- **WHEN** a client that does not read `generationId` consumes the `snapshot`
- **THEN** it renders the message and subsequent events exactly as before

