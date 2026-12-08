# Spec Delta

## Purpose
Lets a user who may write into an org unit edit, in place, an application, toolset, prompt or skill already published there, behind its own feature flag, with DIAL Core as the authority on the right.

## ADDED Requirements

### Requirement: Feature flag
The system SHALL gate everything in this capability behind `features.orgUnitEditPublishedEnabled` (boolean, default `false`, client-visible, local-only), registered in `apps/chat-api/src/app-config/config-registry/config-registry.constants.ts` and documented in `docs/managed-config-schema.md`. It SHALL have an effect only while `features.orgUnitsEnabled` is on and the org-unit rights status is `Ready`. This feature is not gated by `ENABLED_FEATURES_ROLES`.

#### Scenario: Flag off
- **WHEN** `features.orgUnitEditPublishedEnabled` is off
- **THEN** no published entity shows Edit and nothing else in the app differs from before this change

#### Scenario: Org units off
- **WHEN** the new flag is on and `features.orgUnitsEnabled` is off
- **THEN** no published entity shows Edit

### Requirement: Edit is offered by the owning unit's write right
For an application, toolset, prompt or skill stored in the public bucket inside an org unit, the Edit action SHALL be offered only when the user holds `write` on the type's namespace (`applications`, `toolsets`, `prompts`, `skills`) in the nearest unit above the entity, or is a DIAL admin, read from `useOrgUnitsContext()` in `apps/chat/src/context/OrgUnitsContext.tsx`. A role in a unit above or below does not count. An entity in the public bucket outside every unit SHALL keep today's rule (no Edit). The host resolves the answer and passes it to the catalog as a value; the catalog libraries SHALL NOT read the flag, the units or any endpoint.

#### Scenario: Editor sees Edit
- **WHEN** the user holds `editor` in unit `Delivery` and opens a prompt published at `Delivery/Teams`
- **THEN** the details panel shows Edit

#### Scenario: Viewer sees no Edit
- **WHEN** the user holds only `viewer` in `Delivery`
- **THEN** the same prompt shows no Edit

#### Scenario: Role in another unit
- **WHEN** the user holds `editor` only in unit `Sales`
- **THEN** a prompt published in `Delivery` shows no Edit

#### Scenario: Public folder outside units
- **WHEN** a non-admin opens an entity in `public/Shared` that lies under no unit
- **THEN** no Edit is shown

### Requirement: Saving opens the Save panel with a locked destination
Save of an edited unit entity SHALL open the Save panel (`StandaloneSaveToFolderPanel`, wired by `apps/chat/src/components/ResourceSavePanelContainer/ResourceSavePanelContainer.tsx`) in a locked mode: the destination is the entity's own folder, shown with its unit and not changeable, the Version field is read-only, and there is no Personal tab. Confirming SHALL run the adapter's `saveInPlace`: one write to the entity's own URL carrying the ETag read when the editor opened (`If-Match`), keeping name, version and folder. It SHALL NOT create a publication request, SHALL NOT call `copy-to-org-unit`, and SHALL NOT require any right on `publications`. The panel states that the change applies at once to everyone who uses the entity (`orgUnitEdit.appliesAtOnce`). A stale ETag SHALL show the existing stale-edit message; a Core 403 or 409 SHALL show the existing error and keep the panel open with nothing stored.

#### Scenario: Overwrite with the same name, version and folder
- **WHEN** an editor changes the description of a published prompt, presses Save and confirms in the panel
- **THEN** the panel showed the entity's own folder locked and the version read-only, the stored prompt has the new description at the same URL, no request exists, and the notification reports the entity as edited

#### Scenario: Destination cannot be changed
- **WHEN** the panel is open for a unit entity
- **THEN** no other folder, no Personal tab and no new-version choice is offered

#### Scenario: Stale edit
- **WHEN** another user saved the same entity after the editor opened it
- **THEN** the save is refused with the stale-edit message and the stored entity is unchanged

#### Scenario: Right lost meanwhile
- **WHEN** Core answers 403 on the save
- **THEN** the panel stays open with Core's reason and nothing is stored

### Requirement: Save panel pre-check ignores the entity's own path
In the locked mode the "already exists" pre-check (`resourceSavePanel.targetTaken`, `resourceSavePanel.targetTakenVersion`) SHALL NOT disable Save, because the destination equals the path of the entity being edited. This is decided by comparing the destination with the entity's own path, never by the feature flag. In every other mode, destination and version the check behaves as in `resource-save-panel`.

#### Scenario: Own path
- **WHEN** the panel opens locked on the entity's own folder with the name and version unchanged
- **THEN** Save is enabled

#### Scenario: Another entity at the target
- **WHEN** a regular direct-write destination holds a different entity with the typed name and version
- **THEN** Save is disabled with `resourceSavePanel.targetTaken`

### Requirement: Core's limits for non-admin writers are shown
While editing a unit entity as a non-admin the editor SHALL show these limits before Save, because DIAL Core applies them silently:
- an application's `forward_auth_token`, `interceptors`, `app_identity`, `allow_user_external_services` and `analytics_secured` keep their stored values, and are shown read-only with the notice `orgUnitEdit.platformFieldsKept`;
- when an application declares `resource_dependencies` and the edit changes more than unbound fields, the admin approval of those dependencies is dropped; the editor SHALL confirm first with `orgUnitEdit.confirmDropApproval`;
- deploying, undeploying and reading logs of a code application stay admin-only, so those actions are not offered;
- an application icon needs `write` on `files` in the same unit; without it the icon control is disabled with `orgUnitEdit.iconNeedsFilesWrite`.

#### Scenario: Approval dropped
- **WHEN** a non-admin edits the instructions of an application that declares `resource_dependencies`
- **THEN** the editor asks for confirmation naming the dependencies before saving

#### Scenario: Platform fields
- **WHEN** a non-admin opens a published application
- **THEN** the five platform fields are read-only with the notice

#### Scenario: Code app
- **WHEN** a non-admin edits a published code application
- **THEN** no deploy, undeploy or logs action is offered

### Requirement: New private dependencies are not copied (known limitation)
An in-place save SHALL NOT copy, rewrite or check the private dependencies of an application, and SHALL NOT block on them. A reference to a resource of the editor's own bucket added during the edit stays as written and is unreachable for other members of the unit. The limitation is documented in the PR description and in `docs/architecture.md`; copying such dependencies is a follow-up.

#### Scenario: Reference to a private toolset
- **WHEN** an editor points a published application at a toolset in their own bucket and saves
- **THEN** the save succeeds as for any other field, and nothing is copied into the unit

### Requirement: Accessibility, RTL and strings
The notices and confirmation SHALL be announced through the kit `LiveRegion` mounted before its text, be keyboard-reachable and not rely on colour alone (WCAG 2.1 AAA target). Layout uses logical Tailwind classes; no direction-specific icon is added, so no mirroring is needed. Every string is an `en.json` key in the `orgUnitEdit.*` family: `appliesAtOnce`, `platformFieldsKept`, `confirmDropApproval`, `iconNeedsFilesWrite`; library components receive them through `*Labels` props filled with `t()` in `apps/chat`.

#### Scenario: Notice is announced
- **WHEN** the editor of a published application opens
- **THEN** the platform-fields notice is exposed to assistive technology
