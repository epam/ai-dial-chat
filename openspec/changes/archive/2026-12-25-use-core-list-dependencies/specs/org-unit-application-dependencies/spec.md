# Spec Delta

## MODIFIED Requirements

### Requirement: A direct write of an application copies its first-level private dependencies and its icon

When `POST /api/v1/catalog/applications/:entityId/copy-to-org-unit` (see `org-units-api`) copies an application of the caller's own bucket into an org-unit folder, the backend SHALL also copy, in the same call, the application's first-level private dependencies and its icon, and SHALL write the application so that it refers to the copies.

The dependencies are the ones DIAL Core's dependency listing gives for the saved application (`publish-dependencies-api`, "An application's dependencies are read from DIAL Core's dependency listing"), limited as in `application-publish-dependencies`: only resources in the caller's own bucket, and no `file` dependency (Core copies and relinks the files and folders a schema marks, under either marker, when it copies the application). The references are rewritten at the listing's pointers, as `application-publish-dependencies` defines ("The published application refers to the published dependencies"); the application type schema is not fetched. A dependency's own references SHALL NOT be copied or rewritten. The same listing is read only to detect a folder, as "An application that is written together with a dependency that refers to a folder is written directly only by a DIAL admin" defines.

Each dependency SHALL be written to the same per-application namespace publishing uses (`{type}/public/{folderPath}/.{applicationResourceName}.deps/{sourceBucket}/{path}`), where `{folderPath}` is the destination folder and `{applicationResourceName}` is the last segment of the application's own target. A dependency whose target already exists SHALL be reused: not copied again and not overwritten, and the application SHALL still refer to it. The user's own application SHALL NOT be modified: its references are rewritten in a temporary copy in the user's bucket, which is copied into the unit and deleted before the call returns, on success and on failure.

The request and the success response (`{ id }`, the id of the application in the public bucket) SHALL NOT change shape. An application with neither private dependencies nor an own icon SHALL produce exactly the single copy it produced before this change. Other entity types SHALL be unaffected.

#### Scenario: Application with private skills is saved into a unit folder
- **GIVEN** DIAL Core's listing for an application has edges to two private skills of the owner, each with a pointer under `/application_properties/`
- **WHEN** the owner saves it into `Delivery/Teams`, a unit folder they may write to
- **THEN** both skills are copied under `.{application}.deps` in that folder, the application is copied with references to those copies, and the response is `200` with the application's id

#### Scenario: Dependency already copied is reused
- **GIVEN** one of the dependencies already exists at its target in the folder
- **WHEN** the application is saved into that folder again under a new version
- **THEN** that dependency is not copied again and the application refers to the existing one

#### Scenario: Dependency in another user's bucket is left alone
- **GIVEN** an application refers to a private prompt in the caller's bucket and to a private prompt in a colleague's bucket that the caller may read
- **WHEN** it is saved into a unit folder
- **THEN** only the caller's prompt is copied and rewritten; the reference to the colleague's prompt is unchanged

#### Scenario: Application without dependencies or icon
- **WHEN** an application with no private references and no own icon is saved into a unit folder
- **THEN** one copy is made, exactly as before this change

#### Scenario: Original is untouched
- **WHEN** the write succeeds or fails
- **THEN** the user's own application is byte-identical to what it was before, and no temporary copy remains

#### Scenario: Second level is not copied
- **GIVEN** a private application the saved application uses refers to a private skill itself
- **WHEN** the saved application is written into a unit folder
- **THEN** the dependency application is copied and its skill is not

#### Scenario: The listing fails
- **WHEN** DIAL Core's dependency listing for the application fails
- **THEN** the call answers `503` and nothing is written

#### Scenario: The application changed after the listing
- **GIVEN** the value at a listed pointer names another resource by the time the temporary copy is rewritten
- **WHEN** the application is saved into a unit folder
- **THEN** the call answers `503`, the temporary copy is deleted, and no dependency and no application is copied into the unit

### Requirement: An application that refers to a folder is written directly only by a DIAL admin

When `POST /api/v1/catalog/applications/:entityId/copy-to-org-unit` (see `org-units-api`) is asked to copy an application that refers to a folder of files, the backend SHALL write it only for a caller who is a DIAL admin. For any other caller it SHALL answer `422` with the code `folderReferenceNeedsRequest` and a message saying the application refers to a folder and has to be published through a request, and SHALL NOT write or copy anything.

A folder reference is a node of DIAL Core's dependency listing (`publish-dependencies-api`) that has an edge from the application with a pointer under `/application_properties/`, whose url ends with `/` and whose origin is `private` (the caller's own bucket or another user's bucket), whatever its type (a folder of files, prompts, skills, applications or toolsets) and whichever schema marker names it (`dial:resource` or its synonym `dial:file`, such as a Quick App knowledge-base folder in `contexts`). DIAL Core lists such a folder whether or not it exists and whether or not the caller may read it. Folders in the public bucket are not covered by this check: DIAL Core still answers for them.

The caller is a DIAL admin when the org-units rights say so (`hasAdminAccess` of `org-units-api`), which is stricter than DIAL Core's own notion on a deployment without admin rules, so such a deployment sends a folder-reference application through the request. The check SHALL run before any copy, including the single copy of an application with no other dependency, and before the rights check of this capability. It SHALL be skipped, leaving DIAL Core as the authority, when the caller's rights cannot be read or org units are off for the deployment. Other entity types and applications without a folder reference SHALL be unaffected, and a DIAL admin SHALL get exactly what they got before this change.

#### Scenario: Regular user, folder reference
- **GIVEN** a user who is not a DIAL admin, with `write` on applications in the unit, and an application that refers to the folder `files/{bucket}/{name}__1.0.0/`
- **WHEN** they ask for the direct write into `Delivery/Teams`
- **THEN** the response is `422` with code `folderReferenceNeedsRequest` and nothing is copied

#### Scenario: Regular user, Quick App knowledge-base folder
- **GIVEN** a user who is not a DIAL admin and a Quick App whose `contexts` hold a folder of their files, marked `dial:file` by its schema
- **WHEN** they ask for the direct write
- **THEN** the response is `422` with code `folderReferenceNeedsRequest` and DIAL Core is not asked to copy anything

#### Scenario: DIAL admin, folder reference
- **GIVEN** a DIAL admin and the same application
- **WHEN** they ask for the direct write
- **THEN** the application is copied as before and the response is `200` with its id

#### Scenario: Regular user, no folder reference
- **GIVEN** a user who is not a DIAL admin and an application that refers only to private prompts and a plain file
- **WHEN** they ask for the direct write
- **THEN** the write proceeds as before

#### Scenario: Unit admin who is not a DIAL admin
- **GIVEN** a user with the `admin` role in the unit, who is not a DIAL admin, and an application that refers to a folder of their files
- **WHEN** they ask for the direct write into a folder of that unit
- **THEN** the response is `422` with code `folderReferenceNeedsRequest`

#### Scenario: Folder only, no other dependency
- **GIVEN** a user who is not a DIAL admin and an application whose only reference is a folder, with no private dependency and no icon
- **WHEN** they ask for the direct write
- **THEN** the response is `422` and DIAL Core is not asked to copy anything

#### Scenario: Other entity types
- **WHEN** a toolset, prompt or skill is copied into a unit folder
- **THEN** the folder-reference check does not apply

#### Scenario: Org units off
- **WHEN** `features.orgUnitsEnabled` is off
- **THEN** the endpoint answers `403` as before and the check is not reached

#### Scenario: Rights cannot be read
- **WHEN** the caller's org-unit rights cannot be read
- **THEN** the check is skipped and DIAL Core's own answers apply

### Requirement: An application that is written together with a dependency that refers to a folder is written directly only by a DIAL admin

When the direct write of an application would copy a dependency of type application, and that dependency refers to a folder of files, the backend SHALL write it only for a caller who is a DIAL admin, as for a folder referenced by the application itself ("An application that refers to a folder is written directly only by a DIAL admin", a requirement of `route-folder-reference-apps-to-request`, which defines who a DIAL admin is). For any other caller it SHALL answer `422` with the same code `folderReferenceNeedsRequest` and the same message as the own-folder refusal, and SHALL NOT write or copy anything, including the icon and the temporary copy.

The dependency refers to a folder when the application's dependency listing has an edge from the dependency's node to a folder node (a node whose url ends with `/` and whose origin is `private`, whatever its type), with a pointer that starts with `/application_properties/`. The backend SHALL read this from the listing it already has for the saved application, without another request to DIAL Core.

Only a dependency that would be copied is checked: a dependency whose target already exists in the unit, a dependency in another user's bucket and a dependency of any other type are not. Only dependencies one level below the saved application are checked, and a folder they refer to is detected, never copied. A failure of the listing SHALL fail the call, answered like any other failed read of DIAL Core (`503`), never be treated as free of folders. A dependency whose references DIAL Core does not follow (for example a stored body Core cannot read as an application) has no edge to a folder and so is not refused by this check; DIAL Core still answers for it.

The refusal takes precedence over the taken-target `409` and the missing-namespace `403` for such a caller, as the own-reference refusal does. The check SHALL be skipped for a DIAL admin and, leaving DIAL Core as the authority, when the caller's rights cannot be read or org units are off for the deployment. It SHALL run before the rights check of this capability. Folders in the public bucket are not covered: DIAL Core still answers for them.

#### Scenario: Dependency refers to a folder, regular user
- **GIVEN** a user who is not a DIAL admin and a Quick App that uses a private application that refers to the folder `files/{bucket}/{name}__1.0.0/`
- **WHEN** they ask for the direct write into `Delivery/Teams`
- **THEN** the response is `422` with code `folderReferenceNeedsRequest` and nothing is written

#### Scenario: Dependency refers to a folder, DIAL admin
- **GIVEN** a DIAL admin and the same Quick App
- **WHEN** they ask for the direct write
- **THEN** the application and its dependency are copied as before

#### Scenario: No extra request
- **WHEN** a regular user writes an application with an application dependency to be copied
- **THEN** the backend makes one dependency listing request for the saved application and none for the dependency

#### Scenario: Dependency already in the unit
- **GIVEN** the target of that dependency already exists in the unit
- **WHEN** a regular user asks for the direct write
- **THEN** the dependency is not checked for folders and the write proceeds

#### Scenario: Dependency without a folder
- **WHEN** a regular user writes an application whose application dependency refers only to plain files
- **THEN** the write proceeds as before

#### Scenario: Reused dependency and a dependency with a folder
- **GIVEN** a regular user and an application with two application dependencies, one already in the unit and one that refers to a folder
- **WHEN** they ask for the direct write
- **THEN** only the second is checked and the response is `422` with code `folderReferenceNeedsRequest`

#### Scenario: Dependency of another type
- **WHEN** the application's dependencies are toolsets, prompts or skills
- **THEN** no dependency is checked for folders

#### Scenario: Dependency cannot be read
- **GIVEN** DIAL Core cannot read a dependency application's stored body as an application, so the listing has a node for it and no edge from it
- **WHEN** a regular user asks for the direct write
- **THEN** that dependency is not refused by this check, the write goes on, and DIAL Core's own answers apply

#### Scenario: The listing fails
- **WHEN** DIAL Core's dependency listing for the saved application fails
- **THEN** the call answers `503` and nothing is written

#### Scenario: Rights cannot be read
- **WHEN** the caller's org-unit rights cannot be read
- **THEN** the check is skipped and DIAL Core's own answers apply
