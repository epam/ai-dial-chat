## MODIFIED Requirements

### Requirement: RenameConversationPopup component tests live in `libs/conversation-panel`

Component-level unit tests SHALL be written under `libs/conversation-panel`'s test conventions using Vitest and @testing-library/react, covering the scenarios defined in `conversation-panel-rename-popup-ui`. The component tests live in `libs/conversation-panel/src/components/RenameConversationPopup/tests/RenameConversationPopup.spec.tsx`. The app keeps no separate popup spec. Its thin wiring tests live in `apps/chat/src/components/ConversationPanel/tests/ConversationPanelView.edit-dialogs.spec.tsx`, which renders the real component through `ConversationPanelView` connected to the app's save/AI-generation operations and a real i18next-backed labels object.

#### Scenario: App wiring test covers connection to real operations

- **WHEN** the app-level wiring test runs
- **THEN** it verifies the component is rendered with the app's real `onSave`/`onCancel`/`onGenerateWithAi` callbacks and a translated `labels` object, asserting at least one translated string renders
