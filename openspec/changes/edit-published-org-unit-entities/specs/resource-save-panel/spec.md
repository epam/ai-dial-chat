# Spec Delta

## ADDED Requirements

### Requirement: A locked in-place mode for an entity already published into an org unit
When the host opens the Save panel for an entity that lies in the public bucket inside an org unit the user may write to (see `org-unit-published-entity-editing`), the panel SHALL run in a locked in-place mode, set by a prop from `apps/chat/src/components/ResourceSavePanelContainer/ResourceSavePanelContainer.tsx`. In this mode: the destination is the entity's own folder, shown with its unit and not changeable; there is no Personal tab and no other folder is offered; the Version field is read-only and "Save as new version" is not offered; the Dependencies section, the icon notice and the folder-reference note render nothing; the save never switches to the publish rows or to a publication request, whatever the user's rights and whatever `folderReferenceNeedsRequest` would say in another mode; and the confirm button runs only the adapter's `saveInPlace`. The mode SHALL skip the "already exists" pre-check (`resourceSavePanel.targetTaken`, `resourceSavePanel.targetTakenVersion`) because the destination equals the entity's own path; the skip is decided by comparing the destination with the entity's own path and never by a feature flag. Every other mode, destination and version keeps the existing requirements of this capability, including the pre-check.

#### Scenario: Locked panel
- **WHEN** an editor saves a published prompt
- **THEN** the panel shows the entity's own folder locked, the version read-only, no Personal tab and no Dependencies section

#### Scenario: Own path does not block Save
- **WHEN** the panel opens locked on the entity's own folder with the name and version unchanged
- **THEN** Save is enabled and no `resourceSavePanel.targetTaken` reason is shown

#### Scenario: Never a publication request
- **WHEN** a user who is not a DIAL admin saves a published application that refers to a folder of files in the locked mode
- **THEN** no publication request is created and no folder-reference note is shown

#### Scenario: Other destinations keep the pre-check
- **WHEN** a regular direct-write destination holds a different entity with the typed name and version
- **THEN** Save is disabled with `resourceSavePanel.targetTaken`
