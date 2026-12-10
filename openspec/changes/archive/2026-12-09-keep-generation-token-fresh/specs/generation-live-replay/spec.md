# Spec Delta

## MODIFIED Requirements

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
