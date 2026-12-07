# Spec Delta

## ADDED Requirements

### Requirement: Toolset editor accepts opt-in description generation and an avatar action

`ToolsetEditorProps` SHALL accept four optional props. `canGenerateDescription?: boolean` (default `false`) SHALL turn on `allowEmptyValue` for the editor's Description refinement, so that an empty Description shows the generate wording from `labels.refinement` and calls the host's existing `onRefineDescription` with the empty value; the host decides there whether to generate or refine. `avatarAction?: MetadataFormAvatarAction` SHALL be forwarded unchanged to the `MetadataForm` the editor renders. Because the editor owns its metadata form state, two further generic props let a host read and change it: `onMetadataChange?: (values: DeploymentCreationFormValues) => void` SHALL be called with the current Metadata values on mount and after every change, so the host can read what the author has typed, saved or not; and `metadataApiRef?: Ref<ToolsetEditorMetadataApi>` SHALL receive a handle whose `setIconUrl(iconUrl)` replaces the icon the way a file picked in the avatar picker does, so the form becomes changed and nothing is saved until the author saves. While the Description is in generate mode and the Name is blank the editor SHALL disable the generate action only; Refine and Restore original stay enabled. Without any of these props the editor behaves exactly as before. The library SHALL contain no endpoint, model, i18n or feature-flag knowledge: the host owns the requests, the labels and the availability decision, and supplies `avatarAction` only while icon generation is available.

#### Scenario: Empty Description with generation on
- **WHEN** the host passes `canGenerateDescription` and `onRefineDescription` and the Description is empty
- **THEN** the Description action is enabled, reads the generate label, and activating it calls `onRefineDescription` with the empty value

#### Scenario: Avatar action forwarded
- **WHEN** the host passes `avatarAction`
- **THEN** the Avatar field of the editor's `MetadataForm` shows that action beside the avatar control

#### Scenario: Host reads the form and sets the icon
- **WHEN** the host passes `onMetadataChange` and `metadataApiRef`, the author types a name and tags, and the host calls `setIconUrl`
- **THEN** `onMetadataChange` reports the typed values, the icon changes, the form is marked changed, and no save request is made

#### Scenario: Blank Name in generate mode
- **WHEN** `canGenerateDescription` is on, the Description is empty and the Name is blank
- **THEN** the generate action is disabled, and with a filled Description and a blank Name Refine stays enabled

#### Scenario: No new props
- **WHEN** none of the new props is passed
- **THEN** an empty Description keeps the disabled refine action, no avatar action renders, and nothing is reported
