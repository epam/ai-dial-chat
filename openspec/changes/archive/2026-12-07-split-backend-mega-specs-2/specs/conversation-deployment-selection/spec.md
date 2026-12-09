## MODIFIED Requirements

### Requirement: Backend and frontend tests for deploymentId

`apps/chat-api/src/conversations/tests/conversation.controller.integration.spec.ts` SHALL cover:

1. 201 with a valid `deploymentId` — returned conversation has `model.id === deploymentId`.
2. 400 when `deploymentId` is missing.
3. 400 when `deploymentId` is an empty string.
4. 400 when `deploymentId` exceeds 256 characters.
5. 400 when `deploymentId` contains disallowed characters (e.g. `"bad id!"`, malformed percent encoding).

`apps/chat-api/src/conversations/lifecycle/tests/conversation-lifecycle.create.spec.ts` SHALL cover:

1. `createConversation` returns a `ConversationResponseDto` with `model.id` equal to the passed `deploymentId`.
2. `assistantModelId` equals `deploymentId`.

A unit test in `apps/chat/src/server-api/` SHALL verify that `createConversation(firstMessage, deploymentId, attachments, configValue, formValue)` passes `deploymentId` as a field of the generated-client request body `createConversationDto`.

#### Scenario: Integration test — 201 with deploymentId

- **WHEN** `POST /api/v1/conversations` receives `{ firstMessage: 'Hi', deploymentId: 'applications/catalog/MyApp__1.0.0' }`
- **THEN** the response status is 201 and `body.model.id === 'applications/catalog/MyApp__1.0.0'`

#### Scenario: Integration test — 400 without deploymentId

- **WHEN** `POST /api/v1/conversations` receives `{ firstMessage: 'Hi' }` with no `deploymentId`
- **THEN** the response status is 400

#### Scenario: Integration test — 400 with invalid deploymentId characters

- **WHEN** `POST /api/v1/conversations` receives `{ firstMessage: 'Hi', deploymentId: 'bad id!' }`
- **THEN** the response status is 400

#### Scenario: Wrapper passes deploymentId to the generated client

- **WHEN** `createConversation('Hello', 'dep-1', attachments, configValue, formValue)` is called
- **THEN** the generated `conversationsApi.createConversation` is invoked with `{ createConversationDto: { firstMessage: 'Hello', deploymentId: 'dep-1', custom_content: { attachments, configuration_value: configValue, form_value: formValue } } }`
