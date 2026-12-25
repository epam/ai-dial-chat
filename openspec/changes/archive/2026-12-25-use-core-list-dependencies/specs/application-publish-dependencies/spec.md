# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: A failure preparing the dependencies falls back to the unchanged publish`
- TO: `### Requirement: A failed dependency listing fails the publish; other preparation failures fall back`

## MODIFIED Requirements

### Requirement: Publishing an application publishes its first-level private dependencies in the same request

When an application is published through `POST /api/v1/catalog/applications/:entityId/publish` and its dependencies are not empty, the backend SHALL submit **one** DIAL Core publication request whose resources are the application and one `ADD` resource per dependency that needs publishing, so that Core approves or rejects them together. The dependencies are the ones DIAL Core's dependency listing gives for the application, as defined in `publish-dependencies-api` ("An application's dependencies are read from DIAL Core's dependency listing"). Only the direct references of the application are published; a dependency's own references SHALL NOT be published. Only dependencies in the caller's own bucket are published: a dependency in another user's bucket SHALL be left as it is, neither added to the request nor rewritten, as the files of a conversation in another user's bucket are.

The request, its path parameters, its body (`folderPath`, `version`, `rules`, `publishCredentials`), its success response and every existing error response SHALL NOT change shape; the one new answer is the `503` of "A failed dependency listing fails the publish; other preparation failures fall back". An application without private dependencies SHALL produce exactly the Core request it produced before this change. Other entity types (toolset, prompt, skill, project) and conversations SHALL be unaffected.

Dependencies SHALL be submitted with `publishCredentials` unset, whatever the request's `publishCredentials` says for the application. A dependency of type `file`, a folder of files included, SHALL get neither an `ADD` resource nor a rewritten reference: DIAL Core copies and relinks file references itself when it copies the application, under either schema marker. A folder of any other type (a url ending with `/`) is never a dependency to publish (see `publish-dependencies-api`).

#### Scenario: Application with private skills publishes them with it
- **GIVEN** DIAL Core's listing for an application has edges to two private skills of the owner, each with a pointer under `/application_properties/`
- **WHEN** the owner publishes it to `Organization/Agents`
- **THEN** one Core publication is created with three `ADD` resources: the application and the two skills

#### Scenario: A Core administrator publishes an application of their own bucket
- **GIVEN** the owner matches DIAL Core's `access.admin.rules` and their application refers to a private skill of their bucket
- **WHEN** they publish it
- **THEN** the publication request holds the application and the skill, as for any other owner

#### Scenario: Dependency in another user's bucket is left alone
- **GIVEN** an application refers to a private skill in the caller's bucket and to a private skill in a colleague's bucket that the caller may read
- **WHEN** the application is published
- **THEN** only the caller's skill is added and rewritten, and the reference to the colleague's skill is unchanged

#### Scenario: Application without dependencies is unchanged
- **GIVEN** an application with no private references
- **WHEN** it is published
- **THEN** the Core request is identical to the request sent before this change

#### Scenario: Second-level dependency is not published
- **GIVEN** a private application the published application uses references a private skill itself
- **WHEN** the published application is published
- **THEN** the request contains the dependency application and not its skill

#### Scenario: Publish credentials are not carried to dependencies
- **GIVEN** a private toolset dependency and `publishCredentials: true` in the request
- **WHEN** the application is published
- **THEN** the toolset resource carries no `publishCredentials` flag

#### Scenario: File reference is left to Core
- **GIVEN** the listing names a private file and a private folder under `/application_properties/`
- **WHEN** the application is published
- **THEN** no `ADD` resource is created for either and their references are not rewritten by the backend

#### Scenario: Another entity type is unchanged
- **WHEN** a prompt is published
- **THEN** the request contains only the prompt, exactly as before, and the dependency listing is not requested

### Requirement: The published application refers to the published dependencies

For every dependency that is published with the application or reused, the backend SHALL replace, in the copy of the application that Core publishes, the value at each pointer of the listing's edge to that dependency that starts with `/application_properties/` by that dependency's `targetUrl`, in the same percent-encoded form Core receives in the request. No other value SHALL change, and the application type schema SHALL NOT be fetched to do it.

Before a value is replaced it SHALL still be a string naming the dependency, compared after percent-decoding and after dropping a `?query`, a `#fragment` and a legacy `metadata/` prefix. A pointer that no longer resolves in the copy, or a value that names something else, SHALL be a failure while preparing the dependencies.

The author's own application SHALL NOT be modified at any point: its stored body SHALL be identical before and after the publish, whether the request succeeds, is rejected by an approver, or fails.

#### Scenario: References point to the published copies
- **GIVEN** the listing has an edge from the application to `skills/bucket-123/Docs%20helper` with the pointer `/application_properties/skills/1/url`, and a request that publishes that skill to `skills/public/Org/.Helper__1.0.0.deps/bucket-123/Docs%20helper`
- **WHEN** the request is approved
- **THEN** the published application holds the published skill's url at `skills[1].url` and a second user can use it without access to the author's bucket

#### Scenario: A dependency named in two places is replaced in both
- **GIVEN** the edge to a private toolset carries two pointers under `/application_properties/`
- **WHEN** the application is published
- **THEN** both values are replaced by the toolset's target

#### Scenario: Rejection leaves the original intact
- **WHEN** an approver rejects the request
- **THEN** the original application is byte-identical to what it was before publishing and still refers to its private dependencies

#### Scenario: Unrelated values are not touched
- **GIVEN** a string property that holds a dependency's url but is at no pointer of the listing
- **THEN** it is unchanged in the published copy

#### Scenario: Reference carrying a fragment still matches
- **GIVEN** the value `prompts/bucket-123/Greeting#v2` at a pointer of the edge to `prompts/bucket-123/Greeting`
- **THEN** the value is replaced

#### Scenario: The application changed after the listing
- **GIVEN** the value at a listed pointer names another resource by the time the copy is made
- **WHEN** the application is published
- **THEN** the temporary copy is deleted and the publish falls back as for any failure while preparing the dependencies

### Requirement: A failed dependency listing fails the publish; other preparation failures fall back

When DIAL Core's dependency listing fails for the application, as `publish-dependencies-api` defines a failure, the backend SHALL answer `503`, SHALL NOT create a temporary copy or a publication, and SHALL log a warning naming the application and the reason, without tokens, urls or bodies. Without the list it cannot tell which private resources the published application needs. This covers a non-`200` answer of any status, a failed request and a body that is not a graph. A DIAL Core release without the operation answers this way for every application. A stored body of the application that DIAL Core cannot read as an application fails the listing too (`500`). An application that is not in the caller's own bucket SHALL take the unchanged path without the listing and without a warning.

Any other failure while the backend prepares an application's dependencies for publishing SHALL NOT fail the publish. That covers finding out whether a dependency target exists (a DIAL Core answer other than found or not found), creating or writing the temporary copy, and a value at a listed pointer that no longer names the dependency, including a refusal from DIAL Core (for example for an application with interceptors written by a non-administrator). The backend SHALL log a warning naming the application and the reason, without tokens or bodies, delete any temporary copy it made, and publish the application without its dependencies.

The one exception is "the same application is already being published", which stays a `409` and is reported only when the temporary copy is confirmed to exist (its metadata is readable). A `409` from DIAL Core while no copy exists, such as its refusal to copy a running application, is an ordinary preparation failure and falls back. A conflict while saving the copy is an ordinary preparation failure and falls back. A failure of DIAL Core's own `createPublication` is reported as before. The read-only `GET /api/v1/catalog/:entityType/:entityId/publish-dependencies` endpoint keeps its best-effort behaviour.

#### Scenario: Core cannot list the dependencies
- **GIVEN** DIAL Core answers the dependency listing with `500`
- **WHEN** the application is published
- **THEN** the response is `503`, no temporary copy and no publication exist, and a warning without the token is logged

#### Scenario: Core is too old for the listing
- **GIVEN** DIAL Core has no such operation and answers it with an error, or a development build answers the former flat list, a body without `edges`
- **WHEN** the application is published
- **THEN** the response is `503` and no publication exists

#### Scenario: Core cannot read the application's own stored body
- **GIVEN** the application's stored body holds a field its type does not have, so DIAL Core answers the listing with `500`
- **WHEN** the application is published
- **THEN** the response is `503` and no publication exists

#### Scenario: The listing exceeds Core's limits
- **GIVEN** DIAL Core answers the listing with `400` because the application's tree reaches more resources than it allows
- **WHEN** the application is published
- **THEN** the response is `503` and no publication exists

#### Scenario: Schema fetch fails
- **GIVEN** DIAL Core cannot load the application's type schema, so its listing answers `200` with no edge under `/application_properties/`
- **WHEN** the application is published
- **THEN** the application is published without dependencies, as one that has none, no copy is created, and the backend fetches no schema itself

#### Scenario: Core answers 409 and no copy exists
- **GIVEN** DIAL Core answers `409` to the copy of the application and the temporary copy does not exist
- **WHEN** the application is published
- **THEN** the application is published without dependencies and a warning is logged; "already being published" is not reported

#### Scenario: Application with interceptors written by a non-administrator
- **GIVEN** an application with interceptors and a caller who is not an administrator
- **WHEN** the copy is written and Core answers 403
- **THEN** the temporary copy is deleted and the application is published without dependencies

#### Scenario: Core cannot tell whether a dependency target exists
- **GIVEN** DIAL Core answers 503 when the dependency target is looked up
- **WHEN** the application is published
- **THEN** the application is published without dependencies and no copy is created

#### Scenario: Dependency was deleted
- **GIVEN** a dependency the listing named no longer exists when the request is created
- **WHEN** DIAL Core refuses the request
- **THEN** the response carries Core's error, the temporary copy is deleted and no publication exists

#### Scenario: Another user's application
- **GIVEN** the application is in another bucket
- **WHEN** it is published
- **THEN** it is published as before, with no listing, no copy and no warning

#### Scenario: Rejected request, then the same version again
- **GIVEN** an application was published with dependencies and an approver rejected the request
- **WHEN** the same version is published again to the same folder
- **THEN** the new request carries the application and its dependencies again and no temporary copy remains

#### Scenario: Preview endpoint stays best-effort
- **GIVEN** the same listing failure
- **WHEN** `GET .../publish-dependencies` is requested
- **THEN** it answers `200` with an empty list
