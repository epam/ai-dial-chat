# org-unit-published-entity-editing Specification

## Purpose
Lets a user who may write into an org unit edit, in place, an application, toolset, prompt or skill already published there, behind its own feature flag, with DIAL Core as the authority on the right.

## Requirements

### Requirement: Feature flag
The system SHALL gate everything in this capability behind `features.orgUnitEditPublishedEnabled` (boolean, default `false`, client-visible, local-only), registered in `apps/chat-api/src/app-config/config-registry/config-registry.constants.ts` with its own environment variable, wired through `apps/chat-api/src/config/env/feature-flags.env.ts` and documented in `docs/managed-config-schema.md` and `apps/chat-api/README.md`. It SHALL have an effect only while `features.orgUnitsEnabled` is on and the org-unit rights status is `Ready`. This feature is not gated by `ENABLED_FEATURES_ROLES`.

#### Scenario: Flag off
- **WHEN** `features.orgUnitEditPublishedEnabled` is off
- **THEN** no published entity shows Edit and nothing else in the app differs from before this change

#### Scenario: Org units off
- **WHEN** the new flag is on and `features.orgUnitsEnabled` is off
- **THEN** no published entity shows Edit

### Requirement: Edit is offered by the owning unit's write right
For an application, toolset, prompt or skill stored in the public bucket inside an org unit, the Edit action SHALL be offered only when the flag conditions hold and the user holds `write` on the type's namespace (`applications`, `toolsets`, `prompts`, `skills`) in the nearest unit above the entity, decided by `canSaveDirectlyAt` from `useOrgUnitsContext()` in `apps/chat/src/context/OrgUnitsContext.tsx`, which is true for a DIAL admin only inside a unit. A role in a unit above or below does not count. An entity in the public bucket outside every unit SHALL keep today's rule (no Edit), for a DIAL admin as well. Every entry to an editor, a direct link included, SHALL apply the same decision: while the flag conditions hold, an editor without it SHALL NOT offer Save for a public entity, and no other write path of the editor (a preview that saves first, a Log In that persists the form) SHALL write it either. The consumer SHALL call `ensureUnits()` and `refreshUnits()` when an editor opens. The host resolves the answer and passes it to the catalog as a value; the catalog libraries SHALL NOT read the flag, the units or any endpoint.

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
- **THEN** the editor behaves as before this change: Save is offered and DIAL Core decides, and the skill editor still refuses a public skill link

### Requirement: The rights decision is a library function
The decision whether an entity published into an org unit may be edited SHALL be a pure function exported by `libs/chat-hooks`, taking the entity URL, the catalog entity type, the units status and the `canSaveDirectlyAt` check, and applying the rules of "Edit is offered by the owning unit's write right"; a DIAL admin needs no argument of its own, because `canSaveDirectlyAt` already holds every right for an admin inside a unit and nowhere else. A second pure function, `resolveUnitEditGate`, turns the feature switch, the entity URL and that answer into the editor-side gate (`isPublic`, `isUnitEdit`, `isSaveBlocked`) the editors share. Neither function SHALL read a flag, context or endpoint; each host resolves the flag and the rights and passes them in.

#### Scenario: Another host reuses the decision
- **WHEN** a host built on these libraries calls the function with a prompt URL inside a unit where the user holds `write` on prompts
- **THEN** it returns `true`, and it returns `false` for the same URL when the units are not ready

### Requirement: Saving writes the entity in place
Save in the editor of an edited unit entity SHALL write the entity at its own URL, keeping its name and folder, with no Save panel, as a resource shared with the user is saved today. It SHALL NOT create a publication request, SHALL NOT call `copy-to-org-unit`, and SHALL NOT require any right on `publications`. A skill's write carries the ETag read when the editor opened (`If-Match`) and a stale ETag shows the existing stale-edit message. For an application, toolset or prompt the write carries no ETag, so the last writer wins. On success the list is refreshed and the notification reports an edit (`EntityOperation.Edited`). A Core 403 or 409 SHALL show the editor's existing save error and change nothing; because the name is read-only, a name-conflict (409) cannot arise from an unchanged name and SHALL NOT be shown on the read-only name field.

#### Scenario: Overwrite with the same name, version and folder
- **WHEN** an editor changes the description of a published prompt and presses Save
- **THEN** no panel opens, the stored prompt has the new description at the same URL, no request exists, and the notification reports the entity as edited (`EntityOperation.Edited`)

#### Scenario: Stale skill edit
- **WHEN** another user saved the same skill after the editor opened it
- **THEN** the save is refused with the stale-edit message and the stored skill is unchanged

#### Scenario: Last writer wins for other types
- **WHEN** two editors save the same prompt one after the other
- **THEN** the second save overwrites the first without a stale-edit message

#### Scenario: Right lost meanwhile
- **WHEN** Core answers 403 on the save
- **THEN** the editor shows the existing save error and nothing is stored

### Requirement: The name is read-only
In every editor form of a unit entity the name SHALL be read-only, so a save cannot rename the published entity (a rename writes a new resource and deletes the old one). The version is read-only in the chat's own forms that have one, but the chat does not guarantee it for an embedded editor, which may offer its own version field.

#### Scenario: Name is fixed
- **WHEN** an editor opens a published prompt
- **THEN** the name field is read-only and a save keeps the stored name

### Requirement: Applications with an embedded editor are edited by the same rights
An application whose application-type schema (`applicationTypeSchemaId` of the deployment) has an `editorUrl` renders an embedded editor, as `isSetupEmbedded` in `apps/chat/src/pages/ApplicationEditor/definitions/quickAppDefinition.tsx` decides, and SHALL be editable by exactly the rights of any other published application: Edit is offered, and Save is available by a direct link, only when the flag conditions hold and the user holds `write` on `applications` in the owning unit. The write is made by the embedded editor through the same BFF update operation (`ApplicationsWriteService.updateApplication`) that form applications use, so the application is overwritten at its own public id with no Save panel. The name comes from the host form in the save request the host sends to the embedded editor (`toTriggerSaveGeneral`), so it stays read-only as for every unit entity. Chat adds no knowledge of any particular embedded editor: the rights function, the mapper predicate and the editor gate treat such an application like any other. If an embedded editor cannot save a public id, the user sees that editor's own error and nothing is stored.

#### Scenario: Quick App
- **WHEN** an editor of the unit opens a published Quick App
- **THEN** Edit is shown, and Save in the editor overwrites the application at its own URL through the embedded editor

#### Scenario: Application with another embedded editor
- **WHEN** an editor of the unit opens a published application whose schema has an `editorUrl`
- **THEN** it is edited like a form application: same Edit, same read-only name, same in-place write

#### Scenario: Embedded application without the right
- **WHEN** a user with only `read` in the unit, or with the flag off, opens the editor URL of a published embedded-editor application
- **THEN** with the flag on the editor offers no Save, and with the flag off nothing differs from today

#### Scenario: The embedded editor cannot save a public id
- **WHEN** the embedded editor's own write fails for a public application
- **THEN** the user sees the embedded editor's error and the stored application is unchanged

### Requirement: Fields owned by Core are not touched by Chat
Chat SHALL NOT show or change an application's `interceptors`, `forward_auth_token`, `app_identity`, `allow_user_external_services` and `analytics_secured`, nor a toolset's `forward_auth_token` and `analytics_secured`; its editors have no such fields. An application update writes the stored values back unchanged (the BFF merges the update into the stored body). A toolset update builds its body from the editor's fields and SHALL carry the stored `forward_auth_token` of the toolset back unchanged (read from DIAL Core before the write, and refused with a typed error, without sending the write, when that read fails for a toolset in the public bucket), because for a DIAL admin's write to the public bucket DIAL Core takes the value from the body and would otherwise reset it, while for a non-admin it inherits the stored value; the stored `analytics_secured` is likewise kept. DIAL Core answers 403 to a changed application `interceptors` list, which Chat never sends. Chat offers no deploy, undeploy or redeploy action.

#### Scenario: Values survive an edit
- **WHEN** a non-admin edits the description of a published application that has `interceptors` and `app_identity`
- **THEN** the stored application keeps both values unchanged

#### Scenario: The stored toolset cannot be read
- **WHEN** a user saves a published toolset and the read of the stored toolset fails
- **THEN** the save is refused with an error and nothing is written, so DIAL Core never stores the toolset without its `forward_auth_token`; for a toolset outside the public bucket a failed read only logs a warning and the save goes on without the field

#### Scenario: Toolset edit by a non-admin
- **WHEN** a non-admin editor of the unit edits the description of a published toolset that has `forward_auth_token`
- **THEN** the stored toolset keeps `forward_auth_token`

#### Scenario: Toolset edit by a DIAL admin
- **WHEN** a DIAL admin edits the description of a published toolset that has `forward_auth_token`
- **THEN** the stored toolset keeps `forward_auth_token` and `analytics_secured`

### Requirement: New private dependencies and a new icon are not copied (known limitation)
An in-place save SHALL NOT copy, rewrite, check or block the private dependencies or a newly uploaded icon of an application (the icon picker uploads to the user's own bucket), and SHALL NOT warn that an edit may drop the approval of declared `resource_dependencies`, which DIAL Core drops when more than display fields change. A reference to a resource of the editor's own bucket added during the edit stays as written and is unreachable for other members of the unit. The limitation is documented in the PR description and in `docs/architecture.md`; copying them is a follow-up.

#### Scenario: Reference to a private toolset
- **WHEN** an editor points a published application at a toolset in their own bucket and saves
- **THEN** the save succeeds as for any other field, and nothing is copied into the unit

### Requirement: No new strings or layout
This capability SHALL add no user-visible string, no component and no layout: the edit notification and error handling already exist, so no i18n key, RTL or accessibility change is needed beyond what the reused editors already provide.

#### Scenario: Existing editors only
- **WHEN** an editor of a published unit entity saves
- **THEN** only existing notifications and editor controls are involved
