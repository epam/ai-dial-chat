# Spec Delta

## Purpose
Lets a user who may write into an org unit edit, in place, an application, toolset, prompt or skill already published there, behind its own feature flag, with DIAL Core as the authority on the right.

## ADDED Requirements

### Requirement: Feature flag
The system SHALL gate everything in this capability behind `features.orgUnitEditPublishedEnabled` (boolean, default `false`, client-visible, local-only), registered in `apps/chat-api/src/app-config/config-registry/config-registry.constants.ts` with its own environment variable, wired through `apps/chat-api/src/config/env/feature-flags.env.ts` and documented in `docs/managed-config-schema.md` and `apps/chat-api/README.md`. It SHALL have an effect only while `features.orgUnitsEnabled` is on and the org-unit rights status is `Ready`. This feature is not gated by `ENABLED_FEATURES_ROLES`.

#### Scenario: Flag off
- **WHEN** `features.orgUnitEditPublishedEnabled` is off
- **THEN** no published entity shows Edit and nothing else in the app differs from before this change

#### Scenario: Org units off
- **WHEN** the new flag is on and `features.orgUnitsEnabled` is off
- **THEN** no published entity shows Edit

### Requirement: Edit is offered by the owning unit's write right
For an application, toolset, prompt or skill stored in the public bucket inside an org unit, the Edit action SHALL be offered only when the flag conditions hold and the user holds `write` on the type's namespace (`applications`, `toolsets`, `prompts`, `skills`) in the nearest unit above the entity, decided by `canSaveDirectlyAt` and `hasAdminAccess` from `useOrgUnitsContext()` in `apps/chat/src/context/OrgUnitsContext.tsx`. A role in a unit above or below does not count. An entity in the public bucket outside every unit SHALL keep today's rule (no Edit), for a DIAL admin as well. Every entry to an editor, a direct link included, SHALL apply the same decision; without it the editor SHALL NOT offer Save for a public entity. The consumer SHALL call `ensureUnits()` and `refreshUnits()` when an editor opens. The host resolves the answer and passes it to the catalog as a value; the catalog libraries SHALL NOT read the flag, the units or any endpoint.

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
- **WHEN** any user opens an entity in `public/Shared` that lies under no unit
- **THEN** no Edit is shown

#### Scenario: Direct link with the flag off
- **WHEN** a user opens the editor URL of a public prompt while the flag is off
- **THEN** the editor offers no Save, as before this change

### Requirement: Saving opens the Save panel with a locked destination
Save of an edited unit entity SHALL open the Save panel (`StandaloneSaveToFolderPanel`, wired by `apps/chat/src/components/ResourceSavePanelContainer/ResourceSavePanelContainer.tsx`) in a locked in-place mode defined by the `resource-save-panel` delta of this change. Confirming SHALL run the adapter's `saveInPlace`: one write to the entity's own URL, keeping name, version and folder. It SHALL NOT create a publication request, SHALL NOT call `copy-to-org-unit`, and SHALL NOT require any right on `publications`. The panel states that the change applies at once to everyone who uses the entity (`orgUnitEdit.appliesAtOnce`). A skill's write carries the ETag read when the editor opened (`If-Match`) and a stale ETag shows the existing stale-edit message. For an application, toolset or prompt the write carries no ETag, so the last writer wins. A Core 403 or 409 SHALL show the existing error and keep the panel open with nothing stored.

#### Scenario: Overwrite with the same name, version and folder
- **WHEN** an editor changes the description of a published prompt, presses Save and confirms in the panel
- **THEN** the panel showed the entity's own folder locked and the version read-only, the stored prompt has the new description at the same URL, no request exists, and the notification reports the entity as edited

#### Scenario: Stale skill edit
- **WHEN** another user saved the same skill after the editor opened it
- **THEN** the save is refused with the stale-edit message and the stored skill is unchanged

#### Scenario: Last writer wins for other types
- **WHEN** two editors save the same prompt one after the other
- **THEN** the second save overwrites the first without a stale-edit message

#### Scenario: Right lost meanwhile
- **WHEN** Core answers 403 on the save
- **THEN** the panel stays open with Core's reason and nothing is stored

### Requirement: Name and version are read-only
In every editor form of a unit entity the name, and the version where the form has one, SHALL be read-only, so a save can neither rename nor re-version the published entity (a rename writes a new resource and deletes the old one).

#### Scenario: Name is fixed
- **WHEN** an editor opens a published prompt
- **THEN** the name field is read-only and a save keeps the stored name

### Requirement: Applications with an embedded editor are not editable
An application edited through an embedded editor (Quick App, DIAL Loop) SHALL NOT show Edit in this slice, because the embedded editor performs the write and Chat controls neither its ETag, nor its platform fields, nor its interceptors.

#### Scenario: Quick App
- **WHEN** an editor of the unit opens a published Quick App
- **THEN** no Edit is shown

### Requirement: Core's limits for non-admin writers are shown
While editing a unit entity as a non-admin the editor SHALL show these limits as persistent text associated with Save through `aria-describedby`, because DIAL Core applies them:
- an application's `interceptors` are read-only, since a change is answered 403;
- an application's `forward_auth_token`, `app_identity`, `allow_user_external_services` and `analytics_secured`, and a toolset's `forward_auth_token` and `analytics_secured`, keep their stored values and are shown read-only with `orgUnitEdit.platformFieldsKept`;
- when an application declares `resource_dependencies` and the edit changes more than unbound fields, the admin approval of those dependencies is dropped; the editor SHALL confirm first with `orgUnitEdit.confirmDropApproval`, moving focus into the confirmation and returning it to Save on close;
- deploying, undeploying and reading logs of a code application stay admin-only, so those actions are not offered;
- an application icon control is disabled without `write` on `files` in the same unit, with `orgUnitEdit.iconNeedsFilesWrite`.

An edit of one unbound field of an application that declares `resource_dependencies` SHALL NOT drop the approval merely because the BFF writes the whole body.

#### Scenario: Approval dropped
- **WHEN** a non-admin edits the instructions of an application that declares `resource_dependencies`
- **THEN** the editor asks for confirmation naming the dependencies before saving

#### Scenario: Platform fields and interceptors
- **WHEN** a non-admin opens a published application
- **THEN** the five platform fields are read-only with the notice

#### Scenario: Code app
- **WHEN** a non-admin edits a published code application
- **THEN** no deploy, undeploy or logs action is offered

### Requirement: New private dependencies and a new icon are not copied (known limitation)
An in-place save SHALL NOT copy, rewrite, check or block the private dependencies or a newly uploaded icon of an application. A reference to a resource of the editor's own bucket added during the edit stays as written and is unreachable for other members of the unit. The limitation is documented in the PR description and in `docs/architecture.md`; copying them is a follow-up.

#### Scenario: Reference to a private toolset
- **WHEN** an editor points a published application at a toolset in their own bucket and saves
- **THEN** the save succeeds as for any other field, and nothing is copied into the unit

### Requirement: Accessibility, RTL and strings
Notices visible from the moment the editor opens (`orgUnitEdit.platformFieldsKept`, `orgUnitEdit.appliesAtOnce`) SHALL be plain text referenced from Save by `aria-describedby`, not a live region. The outcome of a save (error, 403, 409, stale edit) SHALL be announced through the kit `LiveRegion` mounted before its text. The confirmation is keyboard-reachable, traps and restores focus, and does not rely on colour alone (WCAG 2.1 AAA target). Layout uses logical Tailwind classes; no direction-specific icon is added, so no mirroring is needed. Every string is an `en.json` key in the `orgUnitEdit.*` family declared in a new module under `apps/chat/src/constants/i18n-keys/`: `appliesAtOnce`, `platformFieldsKept`, `confirmDropApproval`, `iconNeedsFilesWrite`; library components receive them through `*Labels` props filled with `t()` in `apps/chat`.

#### Scenario: Notice is reachable
- **WHEN** the editor of a published application opens and focus reaches Save
- **THEN** the platform-fields and applies-at-once texts are read as its description
