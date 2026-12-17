## MODIFIED Requirements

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

#### Scenario: Edit or regenerate without an active tool configuration
- **WHEN** `toolConfigurationValue` is absent or empty and an edit or
  regenerate handler re-runs the generation
- **THEN** any non-`orchestrator_model` values already stored in
  `configuration_value` are preserved; a stored `orchestrator_model` is
  omitted unless the current deployment supplies its own pick, and no
  `configuration_value` is added when nothing remains

#### Scenario: Concurrent offline upload failures are batched
- **WHEN** multiple attachments fail to upload while offline within the
  debounce window
- **THEN** `showNetworkError` (forwarded from `useAttachmentUpload`) is
  called once with all failed filenames
