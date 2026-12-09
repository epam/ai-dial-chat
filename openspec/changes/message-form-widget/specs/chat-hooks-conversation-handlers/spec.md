# Spec Delta

## Purpose

Pins the non-submit behavior of a message form button (`dial:widget: "buttons"` in a message `form_schema`): a button with `dial:widgetOptions.submit: false` populates the chat input instead of sending.

## ADDED Requirements

### Requirement: Non-submit form button populates the input instead of sending

A message form button whose `dial:widgetOptions.submit` is `false` SHALL NOT start a stream or send `form_value`; the hook SHALL call the injected `onPopulateInput` with the button's own `dial:widgetOptions.populateText` (falling back to the shared `description` when `populateText` is `null`), so the host seeds the chat input and the user sends manually. When no `onPopulateInput` is provided, the click SHALL be a no-op.

#### Scenario: Non-submit button populates the input instead of sending
- **WHEN** `handleFormButtonSelect(button, ...)` is called for a message form button whose `dial:widgetOptions.submit` is `false`
- **THEN** no stream is started and no `form_value` is sent; the hook calls the injected `onPopulateInput` with the button's own `dial:widgetOptions.populateText` (falling back to the shared `description` when `populateText` is `null`), so the host seeds the chat input and the user sends manually
- **WHEN** no `onPopulateInput` is provided
- **THEN** the click is a no-op: nothing is sent and the input is untouched
