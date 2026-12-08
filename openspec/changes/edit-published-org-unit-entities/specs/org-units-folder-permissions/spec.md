# Spec Delta

## MODIFIED Requirements

### Requirement: A unit writer saves directly into a unit folder

This requirement does not apply while the Save panel runs in the locked in-place mode of the requirement "A locked in-place mode for an entity already published into an org unit"; in every other mode it holds as written.

When a save panel's committed destination is a folder inside an org unit whose owner grants `write` on the resource type's namespace, and the rights are `Ready`, Save SHALL write the resource into that folder directly and SHALL NOT create a publication request, except for an application that refers to a folder of files saved by a user who is not a DIAL admin, which takes the publication request (see `resource-save-panel`). This holds for a user who is not an admin; an admin on a folder inside a unit takes the same direct path, while for a DIAL admin plain `public/` outside units is unchanged. The panel SHALL NOT show the admin-approval banner for such a destination. Success is reported through the existing operation notifications as a save into the folder, not as "publish requested". A destination outside every unit keeps the current sequence (save in place, then a publication request). The owning unit's `read` right alone never selects the direct path.

For an application the direct path also copies its first-level private dependencies (`org-unit-application-dependencies`), which needs `write` in the same unit on the namespace of each of them. When the panel knows the dependencies (a schema-form application, from the list the panel loads), a unit folder where the user lacks `write` on the namespace of any of them SHALL be disabled with a reason that names the missing types, through the same disabled-row channel as the application's own namespace. When the panel cannot know them (an application with an embedded editor), the check runs on the server after the save, and a refusal is reported as a failure of the write into the folder with the server's reason, except the folder-reference refusal (`folderReferenceNeedsRequest`), after which the save continues with the publication request. The application's icon needs `write` on `files` but never disables a folder (see `org-unit-application-dependencies`).

A publish panel writes directly only where `A publish panel writes directly when the user may approve publications` says; otherwise it creates a request that someone with `read` and `write` on `publications` in the unit approves, for a unit as for plain `public/`.

**Known risk (Core rules the chat neither prevents nor handles).** A copy by a non-admin into a unit makes Core reset `forward_auth_token` on the copy, keep interceptors but not add new ones, and drop the admin consent of declared `resource_dependencies`; files an application's schemas point to are duplicated and need `read` on each (a folder is never copied for a non-admin, so such an application takes the publication request instead). The same rules apply to the copies of an application's dependencies. Users meet these rules with a direct write, from the Save panel and, where the user may approve publications, from the Publish panel.

The direct path honours Core's per-type limits:
- **Skills and projects.** A name equal to a unit's folder name is refused by Core with 409; the chat shows Core's refusal on the name field and has no client-side rule of its own.
- **Any type.** Moving a resource between two units, or into or out of the plain part of `public/`, is refused by Core; the panel offers a copy from the user's own bucket only. A resource shared with the user (not in the user's own bucket) cannot be the source, as in the Save panel today.
- A Core 403 or 409 on the write keeps the panel open with the existing assertive error, and nothing else is changed.

#### Scenario: Editor saves a Quick App into a unit
- **WHEN** a user with `write` on `applications` in unit `Delivery` keeps the version and saves a Quick App to `Delivery/Teams`
- **THEN** the application is written into `Delivery/Teams` and no publication request is created

#### Scenario: Reader cannot take the direct path
- **WHEN** the user holds only `read` on `applications` in `Sales`
- **THEN** `Sales` is disabled in the save panel and no write is sent

#### Scenario: Missing namespace of a known dependency
- **GIVEN** a schema-form application whose form values refer to a private toolset, and a user with `write` on `applications` but not on `toolsets` in unit `Delivery`
- **WHEN** the user opens the Save panel and browses to `Delivery/Teams`
- **THEN** the folder is disabled with a reason naming toolsets and Save is not offered for it

#### Scenario: Missing namespace found after the save
- **GIVEN** a Quick App whose saved state now refers to a private prompt, and a user without `write` on `prompts` in the unit
- **WHEN** the user saves it into the unit folder
- **THEN** the application is saved in the user's own bucket, nothing is written into the unit, and the notification names the failure with the server's reason

#### Scenario: Outside units the flow is unchanged
- **WHEN** a non-admin saves to the folder `Shared/Reports` under no unit
- **THEN** the resource is saved in place and a publication request is created, as before this change

#### Scenario: No admin-approval banner for a unit destination
- **WHEN** the committed destination is a folder inside a unit the user may write to
- **THEN** the admin-approval banner is not shown

#### Scenario: Skill named like a unit folder
- **WHEN** the user saves a skill whose name equals a unit folder name and Core answers 409
- **THEN** the panel stays open and shows the failure on the name field

#### Scenario: Publish is still a request
- **WHEN** the same user, holding `write` on `applications` but not `read` and `write` on `publications` in unit `Delivery`, opens the publish panel of that Quick App and chooses `Delivery/Teams`
- **THEN** a publication request is created, not a direct write

#### Scenario: Folder reference by a user who is not a DIAL admin
- **GIVEN** an application that refers to a folder of files and a user with `write` on `applications` in the unit who is not a DIAL admin
- **WHEN** the user saves it into a folder of the unit
- **THEN** the application is saved, a publication request is created for that folder, and no direct write is made

#### Scenario: Core refuses the write
- **WHEN** Core answers 403 to the direct write
- **THEN** the panel stays open with its controls enabled and the failure announced assertively
