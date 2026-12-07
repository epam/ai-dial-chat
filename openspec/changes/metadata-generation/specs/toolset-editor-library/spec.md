# Spec Delta

## ADDED Requirements

### Requirement: Toolset editor accepts opt-in description and icon generation

`ToolsetEditorProps` SHALL accept two optional props. `onGenerateDescription` (`DescriptionGenerationCallback` from `@epam/ai-dial-chat-shared`): when set, an empty Description SHALL show the generate wording from `labels.refinement`, and activating it SHALL call `onGenerateDescription` with `{ name, topics }` read from the editor's current Metadata, not `onRefineDescription`. `avatarGeneration` (`MetadataFormAvatarGeneration` from `@epam/ai-dial-builder-form`) SHALL be forwarded unchanged to the `MetadataForm` the editor renders, which runs the request and applies the icon the way a file picked in the avatar picker is applied, so the form becomes changed and nothing is saved until the author saves. While the Description is in generate mode and the Name is blank the editor SHALL disable the generate action only; Refine and Restore original stay enabled. The host SHALL NOT need to read or change the editor's form state for either action. Without these props the editor behaves exactly as before. The library SHALL contain no endpoint, model, i18n or feature-flag knowledge: the host owns the requests, the labels and the availability decision, and supplies each prop only while its generation is available.

#### Scenario: Empty Description with generation on

- **WHEN** the host passes `onGenerateDescription` and the Description is empty
- **THEN** the Description action is enabled, reads the generate label, and activating it calls `onGenerateDescription` with the current Name and tags

#### Scenario: Icon generation forwarded

- **WHEN** the host passes `avatarGeneration` and the author activates "Generate icon"
- **THEN** `onGenerate` receives the current Metadata values, the icon changes, the form is marked changed, and no save request is made

#### Scenario: Blank Name in generate mode

- **WHEN** generation is on, the Description is empty and the Name is blank
- **THEN** the generate action is disabled, and with a filled Description and a blank Name Refine stays enabled

#### Scenario: No new props

- **WHEN** neither prop is passed
- **THEN** an empty Description keeps the disabled refine action and no icon action renders
