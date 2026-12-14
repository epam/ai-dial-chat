# Spec Delta

## ADDED Requirements

### Requirement: MetadataForm generates an icon through a host callback

`MetadataFormProps` SHALL accept an optional `avatarGeneration` (type `MetadataFormAvatarGeneration`, exported from the package): `{ onGenerate: IconGenerationCallback; isDisabled?: boolean; labels?: MetadataFormAvatarGenerationLabels }`, where `IconGenerationCallback` is `(values: DeploymentCreationFormValues, signal: AbortSignal) => Promise<string>` and resolves with the icon reference to store. When set, the Avatar field SHALL render, beside the existing "Add avatar" control and without changing its behavior, a kit button with a sparkle icon. Activating it SHALL call `onGenerate` with the form's current values and apply the resolved reference through the form's own `onChange({ iconUrl })`, exactly as a picked file is applied, so nothing is saved until the author saves. The form SHALL own the request state: a spinner, the pending label and `aria-busy` on the avatar preview while pending; after a failure an error text referenced by the button's `aria-describedby` and an unchanged icon; after a success an announcement through a kit live region that is mounted before its text. A new request SHALL supersede a running one, and unmounting the form, removing `avatarGeneration` or setting `isDisabled` (for example when the editor starts saving) SHALL cancel it and drop its result, so a late icon never changes a form that is being saved. The button SHALL be disabled while the Name is blank, while `isDisabled` is set, and while a request runs. Labels default to 'Generate icon', 'Generating icon', 'Could not generate the icon. Please try again.' and 'Icon generated'. When the prop is omitted nothing changes. The library SHALL contain no endpoint, model, storage, i18n or feature-flag knowledge, and the action SHALL use logical (RTL-safe) spacing and the kit `stroke` constant on its icon.

`AddAvatar` (`action`) and `DeploymentCreationForm` (`avatarAction`) stay presentational and take the resulting `AddAvatarAction` (`label`, `onClick`, `isPending`, `pendingLabel`, `isDisabled`, `errorMessage`, `statusAnnouncement`). The action renders only when the Avatar field itself renders (that is, when `avatarPicker` is set and `fields` includes `Avatar`).

#### Scenario: Generated icon is applied

- **WHEN** the host passes `avatarGeneration` and the author activates "Generate icon"
- **THEN** `onGenerate` receives the current values, and the resolved reference is applied through `onChange({ iconUrl })` with the success announced

#### Scenario: Pending

- **WHEN** a request is running
- **THEN** the button shows a spinner and "Generating icon" and cannot be activated, while the avatar picker stays usable

#### Scenario: Failure keeps the icon

- **WHEN** `onGenerate` rejects
- **THEN** the icon is unchanged and the error text renders, referenced by the button's `aria-describedby`

#### Scenario: Blank Name

- **WHEN** the Name is blank
- **THEN** the button is disabled

#### Scenario: Cancelled on unmount

- **WHEN** the form unmounts, the host removes `avatarGeneration`, or the host sets `isDisabled` because Save started, while a request runs
- **THEN** the request's signal is aborted and its result is not applied

#### Scenario: No Avatar field

- **WHEN** `avatarGeneration` is passed but `avatarPicker` is not set, or `fields` excludes `Avatar`
- **THEN** no action renders

#### Scenario: Omitted

- **WHEN** `avatarGeneration` is not passed
- **THEN** the Avatar field renders exactly as before
