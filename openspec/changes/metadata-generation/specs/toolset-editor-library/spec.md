# Spec Delta

## ADDED Requirements

### Requirement: Toolset editor accepts opt-in description generation and an avatar action

`ToolsetEditorProps` SHALL accept two optional props. `canGenerateDescription?: boolean` (default `false`) SHALL turn on `allowEmptyValue` for the editor's Description refinement, so that an empty Description shows the generate wording from `labels.refinement` and calls the host's existing `onRefineDescription` with the empty value; the host decides there whether to generate or refine. `avatarAction?: MetadataFormAvatarAction` SHALL be forwarded unchanged to the `MetadataForm` the editor renders. Without either prop the editor behaves exactly as before. The library SHALL contain no endpoint, model, i18n or feature-flag knowledge: the host owns the requests, the labels and the availability decision, and supplies `avatarAction` only while icon generation is available.

#### Scenario: Empty Description with generation on
- **WHEN** the host passes `canGenerateDescription` and `onRefineDescription` and the Description is empty
- **THEN** the Description action is enabled, reads the generate label, and activating it calls `onRefineDescription` with the empty value

#### Scenario: Avatar action forwarded
- **WHEN** the host passes `avatarAction`
- **THEN** the Avatar field of the editor's `MetadataForm` shows that action beside the avatar control

#### Scenario: Neither prop
- **WHEN** neither prop is passed
- **THEN** an empty Description keeps the disabled refine action and no avatar action renders
