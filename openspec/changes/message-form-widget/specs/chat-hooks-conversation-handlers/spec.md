## ADDED Requirements

### Requirement: Submit a structured message form

`useConversationHandlers` SHALL expose `submitForm(values, title)`. It SHALL append the user message and assistant placeholder and start one completion with the supplied values under `custom_content.form_value`. Active tool choices SHALL travel separately in `configuration_value`. During generation it SHALL ignore form submissions.

#### Scenario: Submit a titled form

- **WHEN** a user submits a form with a nonblank title
- **THEN** the trimmed title is the visible user text and the text sent to the completion endpoint

#### Scenario: Submit during generation

- **WHEN** generation is in progress and the callback is invoked
- **THEN** no message or second stream is created

#### Scenario: Submit without a title

- **WHEN** the user submits a form with a missing or blank title
- **THEN** both the visible user text and the completion text use the localized fallback supplied by the host

#### Scenario: Submit with active tools

- **WHEN** a form is submitted with an active tool
- **THEN** the new message carries the answer and tool configuration in separate fields
