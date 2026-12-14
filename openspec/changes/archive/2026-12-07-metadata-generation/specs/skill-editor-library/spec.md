# Spec Delta

## ADDED Requirements

### Requirement: Skill editor accepts opt-in description generation

`SkillEditorProps` SHALL accept an optional `onGenerateDescription` (`DescriptionGenerationCallback` from `@epam/ai-dial-chat-shared`). When set, an empty Description SHALL show the generate wording from the editor's refinement labels, and activating it SHALL call `onGenerateDescription` with `{ name, topics: [] }` read from the editor's current form, not `onRefineDescription`; the generate action SHALL be disabled while the Name is blank, and Refine on a filled Description SHALL stay enabled. The skill editor has no avatar and no tags, so it gains no avatar action. The generation shares the editor's one-request-at-a-time lock with refinement. Without the prop the editor behaves exactly as before. The library SHALL contain no endpoint, model, i18n or feature-flag knowledge, and the host SHALL pass the prop only while Description generation is available. The Instructions refinement is unchanged.

#### Scenario: Empty Description with generation on

- **WHEN** the host passes `onGenerateDescription` and the Description is empty
- **THEN** the Description action is enabled, reads the generate label, and activating it calls `onGenerateDescription` with the current Name and no tags

#### Scenario: Blank Name

- **WHEN** generation is on, the Description is empty and the Name is blank
- **THEN** the generate action is disabled

#### Scenario: Without the prop

- **WHEN** `onGenerateDescription` is not passed and the Description is empty
- **THEN** the refine action stays disabled as before
