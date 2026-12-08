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
- **THEN** the panel showed the entity's own folder locked and the version read-only, the stored prompt has the new description at the same URL, no request exists, and the notification reports the entity as edited (`EntityOperation.Edited`)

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
An application whose application-type schema (`applicationTypeSchemaId` of the deployment) has an `editorUrl` renders an embedded editor, as `isSetupEmbedded` in `apps/chat/src/pages/ApplicationEditor/definitions/quickAppDefinition.tsx` decides, and SHALL NOT be editable in this slice, because the embedded editor performs the write and Chat controls neither its ETag nor its fields. A Quick App whose schema has no `editorUrl` is not embedded. `CatalogView` computes this from the deployments and schemas it holds and passes the resolved value to the catalog mapper; `ApplicationFormEditor` refuses Save for such an application opened by a direct link through the editor definition's `isSetupEmbedded`.

#### Scenario: Quick App
- **WHEN** an editor of the unit opens a published Quick App
- **THEN** no Edit is shown

#### Scenario: Quick App by direct link
- **WHEN** an editor opens the editor URL of a published Quick App
- **THEN** the editor offers no Save

### Requirement: Fields owned by Core are not touched by Chat
Chat SHALL NOT show or change an application's `interceptors`, `forward_auth_token`, `app_identity`, `allow_user_external_services` and `analytics_secured`, nor a toolset's `forward_auth_token` and `analytics_secured`; its editors have no such fields. An application update writes the stored values back unchanged (the BFF merges the update into the stored body). A toolset update builds its body from the editor's fields only (`toDialToolsetBody` in `apps/chat-api/src/toolsets/utils/toolset-mapper.util.ts`) and carries no `forward_auth_token`; for a non-admin writer DIAL Core inherits the stored value and `analytics_secured`, but for a DIAL admin writing to the public bucket it would reset `forward_auth_token`. So a DIAL admin SHALL NOT be offered Edit on a published toolset in this slice (the admin panel remains their tool); a non-admin editor is. DIAL Core answers 403 to a changed application `interceptors` list, which Chat never sends. Chat offers no deploy, undeploy or redeploy action.

#### Scenario: Values survive an edit
- **WHEN** a non-admin edits the description of a published application that has `interceptors` and `app_identity`
- **THEN** the stored application keeps both values unchanged

#### Scenario: Toolset edit by a non-admin
- **WHEN** a non-admin editor of the unit edits the description of a published toolset that has `forward_auth_token`
- **THEN** the stored toolset keeps `forward_auth_token`

#### Scenario: Toolset and a DIAL admin
- **WHEN** a DIAL admin opens a published toolset in the catalog
- **THEN** no Edit is shown

### Requirement: New private dependencies and a new icon are not copied (known limitation)
An in-place save SHALL NOT copy, rewrite, check or block the private dependencies or a newly uploaded icon of an application (the icon picker uploads to the user's own bucket), and SHALL NOT warn that an edit may drop the approval of declared `resource_dependencies`, which DIAL Core drops when more than display fields change. A reference to a resource of the editor's own bucket added during the edit stays as written and is unreachable for other members of the unit. The limitation is documented in the PR description and in `docs/architecture.md`; copying them is a follow-up.

#### Scenario: Reference to a private toolset
- **WHEN** an editor points a published application at a toolset in their own bucket and saves
- **THEN** the save succeeds as for any other field, and nothing is copied into the unit

### Requirement: Accessibility, RTL and strings
The `appliesAtOnce` text lives in the Save panel, comes to the lib as a `*Labels` prop, is plain text visible from the moment the panel opens and is referenced from the panel's confirm button by `aria-describedby` inside the lib; it is not a live region. The outcome of a save (error, 403, 409, stale skill edit) SHALL be announced through the kit `LiveRegion` mounted before its text. Layout uses logical Tailwind classes; no direction-specific icon is added, so no mirroring is needed. The one string is the `en.json` key `orgUnitEdit.appliesAtOnce`, declared in a new module under `apps/chat/src/constants/i18n-keys/`.

#### Scenario: Notice is reachable
- **WHEN** keyboard focus reaches the panel's confirm button
- **THEN** the applies-at-once text is read as its description
