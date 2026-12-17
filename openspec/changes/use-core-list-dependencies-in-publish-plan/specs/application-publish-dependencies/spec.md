# Spec Delta

## ADDED Requirements

### Requirement: The dependencies to publish come from DIAL Core's dependency listing when Core can answer

When the backend prepares `POST /api/v1/catalog/applications/:entityId/publish`, it SHALL first ask DIAL Core, with the caller's own bearer token, for the dependency graph of the application (`POST /v1/ops/resource/list-dependencies`, one root). A resource is a dependency to consider when the graph has an edge from the application's node to it, at least one pointer of that edge is under `/application_properties/`, and its type is application, toolset, prompt or skill. The application itself, a node without a url, and every other type (model, interceptor, schema, file) SHALL NOT be considered. The considered dependencies then go through the same rules as before: only the application's direct references, only resources outside the public bucket and in the caller's own bucket, `file` never added, duplicates collapsed in first-seen order.

The result a publisher sees SHALL NOT change: for an application whose references are all under `application_properties` and all readable by the caller, the set of published dependencies, their targets, the rewritten references and the Core publication request SHALL be exactly what the schema-based reading of the application's `dial:resource` values produces.

The backend SHALL use the schema-based reading of the application (see `publish-dependencies-api`, "An application's dependencies are read from its own schema") instead whenever DIAL Core cannot give a usable graph: a `400`, `403`, `404`, `413`, `5xx` answer, a failed request, or a `200` body that is not a graph (`roots`, `nodes` or `edges` missing, or a root that is not a node). Such a fallback SHALL be logged with its reason and never with the token, a url or a body, and SHALL NOT change the response of the publish call.

This requirement applies to the publish of an application only. `GET /api/v1/catalog/:entityType/:entityId/publish-dependencies`, the direct write into an org unit and its folder-reference checks, sharing and conversations SHALL keep reading dependencies as they did.

Authorization: unchanged; the caller's token is the only credential. No new endpoint, DTO, cache, setting or feature flag.

#### Scenario: Core's graph lists a private skill under application properties
- **GIVEN** DIAL Core answers with a graph whose root has an edge to `skills/bucket-123/Docs helper`, with the pointer `/application_properties/skills/0/url`
- **WHEN** the owner publishes the application
- **THEN** the skill is published with it, exactly as when its schema marks that value as a DIAL resource

#### Scenario: A reference outside application properties is not published
- **GIVEN** the graph has an edge from the root to a private application only through the pointer `/dependencies/0`
- **WHEN** the owner publishes the application
- **THEN** that application is not added to the publication request and no reference is rewritten for it

#### Scenario: Models, interceptors, schemas and files in the graph are ignored
- **GIVEN** the graph also holds a model, an interceptor, an application type schema and a file reached from the root
- **WHEN** the owner publishes the application
- **THEN** none of them is added to the publication request

#### Scenario: Only first-level dependencies are published
- **GIVEN** the graph holds a private application reached from the root and a private skill reached only from that application
- **WHEN** the owner publishes the root application
- **THEN** the request contains the dependency application and not its skill

#### Scenario: A resource Core leaves out is not published
- **GIVEN** the application refers to a private skill that the caller cannot read, so the graph has no node for it
- **WHEN** the owner publishes the application
- **THEN** the skill is not added to the publication request, the other dependencies are, and the reference to the skill in the published application stays as stored

#### Scenario: Application without dependencies needs no schema
- **GIVEN** the graph has the root and no edge from it
- **WHEN** the owner publishes the application
- **THEN** the Core request is identical to the one sent without dependencies and the application's schema is not fetched

#### Scenario: Core refuses the caller
- **GIVEN** DIAL Core answers `400` because the caller is a DIAL Core administrator and the application is in their own bucket
- **WHEN** they publish the application
- **THEN** the dependencies are read from the application's schema and the publication request is the one the schema-based reading produces

#### Scenario: Core has no graph
- **GIVEN** DIAL Core answers `404` for the endpoint, or a `200` body without `edges`
- **WHEN** the owner publishes the application
- **THEN** the dependencies are read from the application's schema, a warning with the reason is logged, and the response of the publish call is the same as before

#### Scenario: Core fails
- **GIVEN** the request to DIAL Core fails or answers `500`
- **WHEN** the owner publishes the application
- **THEN** the publish call is served from the schema-based reading and does not fail because of the listing

#### Scenario: The publish panel list and the org-unit write are unchanged
- **WHEN** the publish dependencies of an application are requested through the catalog endpoint, or the application is written directly into an org unit
- **THEN** the dependencies, including files and folders, are read as they were before this change and DIAL Core's graph is not consulted
