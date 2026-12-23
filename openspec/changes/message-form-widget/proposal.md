## Why

Assistant messages may include structured questions in `custom_content.form_schema`. Chat already shows suggestions from these messages. Users also need a way to fill in fields and see their answers in conversation history.

## What Changes

- Render supported root properties through the UI kit in the existing message body slot.
- Send the form independently of suggestions. Preserve suggestion routing, confirmations, error actions and read-only behavior. In a message with both a form and suggestions, sending either structured answer locks both controls. Standalone suggestions keep their existing behavior.
- Restore submitted answers from the immediately following user turn.

## Capabilities

### New Capabilities

- `message-form-widget` covers form rendering, validation and history.

### Modified Capabilities

- `chat-hooks-conversation-handlers` gains a submit callback.

## Impact

The change adds `libs/schema-form`, wires it into `apps/chat` and extends `libs/chat-hooks`. The existing message bubble API, backend, generated client and tool configuration contract remain unchanged.
