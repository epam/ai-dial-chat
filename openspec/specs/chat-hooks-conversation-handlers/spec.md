# chat-hooks-conversation-handlers Specification

## Purpose

Reusable hook exported by `@epam/ai-dial-chat-hooks` composing send/regenerate/edit/delete/rate/starter conversation orchestration on top of `useAttachmentUpload` and `useConversationStream`, without importing app-owned context, routing, or a configured API client singleton.

## Requirements

### Requirement: Composed send/regenerate/edit/delete/rate/starter orchestration
`@epam/ai-dial-chat-hooks` SHALL export `useConversationHandlers`, built on
the library's own `useAttachmentUpload` and `useConversationStream`
contracts, exposing send, regenerate, delete/confirm, rate, starter
submission, and edit/cancel/resubmit handlers plus their associated
pending-UI state, without importing `DeploymentsContext`, `react-router`,
or a configured API client singleton.

#### Scenario: Send creates an optimistic message pair before streaming
- **WHEN** `handleSend(message, attachments)` is called
- **THEN** a user message and an empty assistant placeholder are appended
  to conversation state before `startStream` is invoked

#### Scenario: Regenerate truncates at the assistant message
- **WHEN** `handleRegenerateMessage(messageIndex)` is called on an
  assistant message while not streaming
- **THEN** conversation state is truncated to that index with the message
  cleared, and streaming restarts for it

#### Scenario: Delete removes a user+assistant pair
- **WHEN** `handleConfirmDelete` runs for a user message index followed by
  an assistant message
- **THEN** both messages are removed and the conversation is saved via the
  injected `conversationsApi`

#### Scenario: Deleting the last message deletes the conversation
- **WHEN** `handleConfirmDelete` empties the conversation to nothing or to
  a single status message
- **THEN** the conversation is deleted via the injected `conversationsApi`
  and `onConversationDeleted` is called

### Requirement: handleRegenerateMessage assigns the conversation ref synchronously
`handleRegenerateMessage` SHALL compute the truncated/cleared message list
and assign it to `state.conversationRef.current` synchronously, before
calling `setConversation` and `startStream` — not inside a `setConversation`
functional updater. `startStream` reads `state.conversationRef.current`
synchronously to seed its resume/buffer state; a functional updater's
assignment is deferred by React to the next render, so `startStream` would
otherwise observe the stale pre-regenerate message and briefly re-display
the old answer over the cleared placeholder until the stream completes.

#### Scenario: startStream observes the cleared message, not the stale one
- **WHEN** `handleRegenerateMessage(messageIndex)` is called
- **THEN** `state.conversationRef.current` already holds the truncated
  conversation with the cleared assistant message by the time `startStream`
  is invoked, synchronously within the same call

### Requirement: handleConfirmDelete reads the conversation ref, not a state updater
`handleConfirmDelete` SHALL compute the post-delete message list from
`state.conversationRef.current` (a synchronous snapshot read outside
`setConversation`) rather than inside a `setConversation` functional
update, so the delete side effects (`conversationsApi.deleteConversation`/
`saveConversation`, `onConversationDeleted`) run outside React's render
phase and are not subject to React re-invoking an impure state updater.
Callers MUST keep `state.conversationRef.current` synchronized with the
conversation identified by `conversationId` on every state change — the
hook has no way to detect a stale or mismatched ref, and a caller that
lets the two drift (e.g. updating `conversation` state on a route change
without also writing the ref) risks deleting/saving the wrong messages
under the current `conversationId`'s path.

#### Scenario: Confirm-delete is a no-op when the ref was never synced
- **WHEN** `handleConfirmDelete` runs while `state.conversationRef.current`
  is `null`
- **THEN** no API call is made and `onConversationDeleted` is not called

#### Scenario: Confirm-delete derives its result from the ref, not the conversation prop
- **WHEN** `state.conversationRef.current` holds different messages than
  the `conversation` value passed as a prop to `useConversationHandlers`
- **THEN** the deleted/saved message list reflects
  `state.conversationRef.current`'s messages, not the prop's

#### Scenario: Rate is optimistic with revert on failure
- **WHEN** `handleRateMessage(messageIndex, rating)` is called and the
  injected `rateApi.rateMessage` call rejects
- **THEN** the message's rating is reverted to its previous value and the
  handler returns `false`

#### Scenario: Starter submission with confirmation gate
- **WHEN** `handleButtonSelect(starter, ...)` is called for a starter whose
  `dial:widgetOptions.confirmationMessage` is set
- **THEN** the starter is held as `pendingStarterContext` instead of being
  submitted immediately, until `handleConfirmStarter` is called

#### Scenario: Non-submit button populates the input instead of sending
- **WHEN** `handleFormButtonSelect(button, ...)` is called for a message form
  button whose `dial:widgetOptions.submit` is `false`
- **THEN** no stream is started and no `form_value` is sent; the hook calls
  the injected `onPopulateInput` with the button's own
  `dial:widgetOptions.populateText` (falling back to the shared `description`
  when `populateText` is `null`), so the host seeds the chat input and the
  user sends manually
- **WHEN** no `onPopulateInput` is provided
- **THEN** the click is a no-op: nothing is sent and the input is untouched

### Requirement: Starter text comes from the clicked button, not the group
`getStarterSubmitText` and `getStarterDisplayText` SHALL resolve a starter's
own `dial:widgetOptions.populateText` in preference to the `description`
passed alongside it. `description` is the schema property's shared
intro/question text and is constant for every button in a group, so it SHALL
be used only as a fallback for a starter that carries no text of its own.
`getStarterSubmitText` SHALL keep returning `''` for a submit button whose
`populateText` is explicitly `null`; `getStarterDisplayText` SHALL fall back
to `starter.title` in that case. `submitStarter` SHALL derive the optimistic
user message's content from `getStarterDisplayText`.

#### Scenario: Each button of a described group submits its own text
- **WHEN** `handleButtonSelect(starter, 'button', 'Follow-Up Questions')` is
  called for two starters with different `populateText` values
- **THEN** each call streams that starter's own `populateText`, and neither
  streams `'Follow-Up Questions'`

#### Scenario: Description still fills in for a starter with no text
- **WHEN** a non-submit starter has `populateText: null` and a `description`
  is supplied
- **THEN** `getStarterSubmitText` returns the `description`

### Requirement: Injected model resolution and navigation outcome
The hook SHALL accept a `resolveModelId` function in place of reading
`DeploymentsContext`/a fixed-model override directly, and an
`onConversationDeleted` callback in place of calling `react-router`'s
`navigate` directly.

#### Scenario: Model id is resolved per call, not cached
- **WHEN** `resolveModelId`'s return value changes between two calls to
  `handleSend`
- **THEN** each call to `startStream` uses the model id `resolveModelId`
  returned for that specific call

#### Scenario: Conversation deletion never imports routing
- **WHEN** `handleConfirmDelete` empties the conversation
- **THEN** the hook calls `onConversationDeleted()` and performs no
  `react-router` navigation itself

### Requirement: Tool configuration and network-error batching preserved
The hook SHALL preserve folding an active `toolConfigurationValue` into
every outgoing completion's `custom_content.configuration_value`, and
SHALL preserve `useAttachmentUpload`'s debounced network-error batching
for `handleUploadAttachment`.

#### Scenario: Active tool configuration is forwarded on send
- **WHEN** `toolConfigurationValue` has at least one active entry and
  `handleSend` is called
- **THEN** the outgoing `custom_content.configuration_value` includes
  `toolConfigurationValue`

#### Scenario: Regenerate uses the current tool toggles, not the stored ones
- **WHEN** a tool toggle (e.g. Deep Research) is switched on or off after the
  original send and `handleRegenerateMessage` is called
- **THEN** the outgoing `custom_content.configuration_value` is the current
  `toolConfigurationValue`, the user message's other `custom_content` is kept,
  and the regenerated user message carries the new configuration

#### Scenario: Edit-resubmit uses the current tool toggles, not the stored ones
- **WHEN** `toolConfigurationValue` has at least one active entry and
  `handleEditMessage` re-runs the generation
- **THEN** the outgoing `custom_content.configuration_value` is the current
  `toolConfigurationValue` (replacing any value stored on the edited message),
  the resolved attachments, skills and other `custom_content` are kept, and the
  edited user message carries the same `custom_content`

#### Scenario: Edit-resubmit without an active tool configuration
- **WHEN** `toolConfigurationValue` is absent or empty and `handleEditMessage`
  re-runs the generation
- **THEN** no `configuration_value` is added, and any `configuration_value`
  already stored on the edited message is sent unchanged (as for regenerate)

#### Scenario: Concurrent offline upload failures are batched
- **WHEN** multiple attachments fail to upload while offline within the
  debounce window
- **THEN** `showNetworkError` (forwarded from `useAttachmentUpload`) is
  called once with all failed filenames

### Requirement: Handler callbacks keep their identity across conversation updates

`useConversationHandlers` SHALL read the current conversation from `state.conversationRef.current` inside `handleRegenerateMessage`, `handleRateMessage`, `handleButtonSelect`, `handleEditMessage` and the internal `submitStarter` (which `handleButtonSelect` and `handleConfirmStarter` call), instead of closing over the `conversation` parameter. `conversation` SHALL NOT appear in those callbacks' `useCallback` dependencies. Each callback's identity therefore changes only when one of its other inputs changes: `conversationId`, `isStreaming`, the injected APIs, `resolveModelId`, `startStream`, `toolConfigurationValue`, or (for `handleButtonSelect`) `submitStarter`, which is itself stable across conversation updates. A new `conversation` object, such as one per stream chunk, does not change it.

Behavior is unchanged:

- each callback operates on the latest conversation (the ref is assigned on every `setConversation` path the hooks own);
- the guards (`isStreaming`, missing conversation, role checks) apply to the latest conversation;
- `handleRegenerateMessage` still assigns `state.conversationRef.current` synchronously before `setConversation` and `startStream`.

This follows the existing "handleConfirmDelete reads the conversation ref" requirement. There is no host-facing API change.

#### Scenario: Callbacks are stable across a conversation update

- **GIVEN** the hook rendered with conversation `c1`
- **WHEN** it re-renders with a new conversation object `c2` (same id), with `isStreaming` and all injected dependencies unchanged
- **THEN** `handleRegenerateMessage`, `handleRateMessage`, `handleButtonSelect` and `handleEditMessage` are the same function references as before

#### Scenario: A stable callback acts on the latest conversation

- **GIVEN** the hook rendered with `c1`, then `state.conversationRef.current` set to `c2` whose message 1 has rating `Like`
- **WHEN** `handleRateMessage(1, null)` is called through the reference obtained while `c1` was current
- **THEN** the rating is cleared on `c2`'s message 1, and the persisted conversation is derived from `c2`
