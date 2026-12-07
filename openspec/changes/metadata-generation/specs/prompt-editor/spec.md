# Spec Delta

## ADDED Requirements

### Requirement: Prompt editor accepts opt-in description generation

`PromptEditorProps` SHALL accept an optional `canGenerateDescription?: boolean` (default `false`) that turns on `allowEmptyValue` for the Description refinement, so an empty Description shows the generate wording from the editor's refinement labels and calls the host's existing `onRefineDescription` with the empty value; the host decides there whether to generate or refine. The prompt editor has no avatar and no tags, so it gains no avatar action. Without the prop the editor behaves exactly as before. The library SHALL contain no endpoint, model, i18n or feature-flag knowledge, and the host SHALL pass the prop only while Description generation is available. The Instructions refinement is unchanged.

#### Scenario: Empty Description with generation on
- **WHEN** the host passes `canGenerateDescription` and `onRefineDescription` and the Description is empty
- **THEN** the Description action is enabled, reads the generate label, and activating it calls `onRefineDescription` with the empty value

#### Scenario: Without the prop
- **WHEN** `canGenerateDescription` is not passed and the Description is empty
- **THEN** the refine action stays disabled as before
