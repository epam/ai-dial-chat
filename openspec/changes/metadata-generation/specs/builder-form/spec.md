# Spec Delta

## ADDED Requirements

### Requirement: MetadataForm exposes a host-supplied avatar action

`MetadataFormProps` SHALL accept an optional `avatarAction` (type `MetadataFormAvatarAction`, exported from the package) describing one extra action beside the Avatar control: `{ label: string; onClick: () => void; isPending?: boolean; pendingLabel?: string; isDisabled?: boolean; errorMessage?: string; statusAnnouncement?: string }`. When set, the Avatar field SHALL render, beside the existing "Add avatar" control and without changing its behavior, a kit button with `label` and a sparkle icon (a spinner and `pendingLabel` while `isPending`), disabled while `isDisabled` or `isPending`. `errorMessage` SHALL render beside the field as kit error text associated with the control, and `statusAnnouncement` SHALL be announced through a kit live region that is mounted before its text. When the prop is omitted nothing changes. The library SHALL call `onClick` only; the host owns the request, the resulting icon value (applied through `onChange`), every label and the availability decision, and the library SHALL contain no endpoint, model, storage, i18n or feature-flag knowledge. The action SHALL use logical (RTL-safe) spacing and the kit `stroke` constant on its icon.

The prop is passed down from `MetadataForm` through `DeploymentCreationForm` to the avatar control, and it renders only when the Avatar field itself renders (that is, when `avatarPicker` is set and `fields` includes `Avatar`). While `isPending` the avatar preview carries `aria-busy`.

#### Scenario: Action renders beside the avatar
- **WHEN** the host passes `avatarAction` with `label` "Generate icon"
- **THEN** the Avatar field shows the "Add avatar" control and a "Generate icon" button, and activating it calls `onClick` once

#### Scenario: Pending
- **WHEN** `isPending` is true with `pendingLabel` "Generating icon"
- **THEN** the button shows a spinner and the pending label and cannot be activated, while the avatar picker stays usable

#### Scenario: Error is associated with the control
- **WHEN** `errorMessage` is set
- **THEN** the message renders as error text and is referenced by the action's `aria-describedby`

#### Scenario: No Avatar field
- **WHEN** `avatarAction` is passed but `avatarPicker` is not set, or `fields` excludes `Avatar`
- **THEN** no action renders

#### Scenario: Omitted
- **WHEN** `avatarAction` is not passed
- **THEN** the Avatar field renders exactly as before
