# publish-dependencies-api Specification

## Purpose

Tells a publisher which resources the item they are about to publish refers to that are not in the public bucket, so they can publish those too before the published copy reaches its audience. Read-only: nothing is created, changed or blocked by these endpoints.

## Requirements

### Requirement: A catalog entity's private dependencies are listed by a read endpoint

The backend SHALL expose `GET /api/v1/catalog/:entityType/:entityId/publish-dependencies` on a new `PublishDependenciesController` in `apps/chat-api/src/publish/publish-dependencies.controller.ts`, a sibling of `PublishController` on the same versioned `catalog` path (kept apart so existing controller specs and the file size are untouched, and because this route is advisory), taking the same path parameters as the publish-history route (`CatalogEntityParamsDto`: `entityType`, `entityId`) and following `apps/chat-api/AGENTS.md` (thin controller, `@ApiTags`/`@ApiOperation`/`@ApiResponse` for every status, validated DTOs).

The response SHALL be a `ResourceDependenciesResultDto` with a `dependencies` array of `ResourceDependencyDto` entries. A `ResourceDependencyDto` has:

- `id` — the dependency's DIAL Core resource url (for example `prompts/bucket-123/Support/Greeting`); a folder's url ends with `/`;
- `name` — the display name, percent-decoded, without a trailing `__version`;
- `version` — present only for a versioned dependency (application, toolset);
- `type` — one of `application`, `toolset`, `prompt`, `skill`, `file`;
- `location` — the percent-decoded folder path of the dependency inside its owner's bucket, empty at the bucket root.

`entityId` is the same resource path the publish, unpublish and publish-history routes take, sent in the same form.

Request (shape):
```
GET /api/v1/catalog/{entityType}/{entityId}/publish-dependencies
```

Response (200):
```json
{
  "dependencies": [
    {
      "id": "prompts/bucket-123/Support/Greeting",
      "name": "Greeting",
      "type": "prompt",
      "location": "Support"
    },
    {
      "id": "toolsets/bucket-123/Search__1.0.0",
      "name": "Search",
      "version": "1.0.0",
      "type": "toolset",
      "location": ""
    }
  ]
}
```

Response (200), nothing is private:
```json
{ "dependencies": [] }
```

Error responses: `400` when `entityType` or `entityId` fails validation (`IsPlainDialResourceId` rejects path traversal), `401` without a valid session. Every other failure is absorbed as described in "The read endpoints are best-effort".

Generated-client impact: `operationId: getCatalogPublishDependencies`, no request body, response `ResourceDependenciesResultDto`; frontend callers use the normal (non-`Raw`) generated method through `apps/chat/src/server-api/publish.api.ts` and `libs/chat-hooks/src/catalog/create-publish-api.ts`. Unchanged by this change.

Authorization: any authenticated session. Every upstream read, the DIAL Core dependency listing included, uses the caller's own bearer token, so the endpoint can only describe what the caller may already read.

Caching: none. The lookup runs once each time a Publish panel opens, and a cached result would hide a dependency the user published a moment ago.

Observability: no metric or analytics event. A failure is logged with `logger.warn` (message and reason only, no token, url or body).

Gating: not behind `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES`; it is available wherever Publish is.

#### Scenario: Private prompt referenced by an application is listed
- **GIVEN** DIAL Core's dependency listing for an application has an edge from the application to `prompts/bucket-123/Support/Greeting` with the pointer `/application_properties/skills/0/url`
- **WHEN** the owner requests its publish dependencies
- **THEN** the response contains that prompt with `type` `prompt`, `name` `Greeting` and `location` `Support`

#### Scenario: Public dependency is not listed
- **GIVEN** the application references `prompts/public/Org/Shared prompt`
- **WHEN** its publish dependencies are requested
- **THEN** that prompt is absent from the response

#### Scenario: Invalid entity path is rejected
- **WHEN** `entityId` contains a `..` segment
- **THEN** the request is rejected with 400 before any DIAL Core call

#### Scenario: Unauthenticated caller
- **WHEN** the request carries no valid session
- **THEN** the response is 401

### Requirement: A conversation's private dependencies are listed by a read endpoint

The backend SHALL expose `GET /api/v1/conversations/publish-dependencies?path=` on a new `ConversationPublishDependenciesController` in `apps/chat-api/src/conversations/conversation-publish-dependencies.controller.ts`, a sibling of `ConversationPublishController` on the same versioned `conversations` path, validated with the existing `ConversationPathDto` (so a project-conversation locator is rejected), and returning the same `ResourceDependenciesResultDto`. It reads the conversation from the caller's own bucket.

Generated-client impact: `operationId: getConversationPublishDependencies`, query DTO `ConversationPathDto`, response `ResourceDependenciesResultDto`, normal generated method through `apps/chat/src/server-api/conversation-publish.api.ts`. Error responses, authorization, caching, observability and gating are the same as for the catalog endpoint.

Request:
```
GET /api/v1/conversations/publish-dependencies?path=gpt-4o__Planning__0b9c
```

#### Scenario: Private application model is listed
- **GIVEN** the conversation's model is `applications/bucket-123/Research agent__2.0.0`
- **WHEN** its publish dependencies are requested
- **THEN** the response contains that application with `type` `application`, `version` `2.0.0`

#### Scenario: Project conversation locator is rejected
- **WHEN** `path` is a project-conversation locator
- **THEN** the response is 400

### Requirement: A dependency is a direct reference to a resource outside the public bucket

The set returned for an item SHALL contain only its **direct** references. A listed dependency's own references SHALL NOT be listed. A reference is a dependency when it is a DIAL Core resource url of type application, toolset, prompt, skill or file whose bucket segment is not `public`; a folder is a `file` dependency whose url ends with `/`. A reference to a deployment of the configuration is not a dependency: a built-in model, a bare deployment id or a `platform/` url is reachable without being published. Duplicates SHALL collapse by `id` and keep first-seen order.

The set SHALL exclude resources that publishing the item carries along by other means:

- the application's uploaded icon, which chat-api adds to the publication request;
- a file in the conversation author's own bucket, which chat-api publishes with the conversation.

A file or folder an application names in its properties SHALL be listed whichever schema marker names it (`dial:resource` or its synonym `dial:file`), because DIAL Core reads, copies and relinks both alike. Listing a file does not add it to a publication (see `application-publish-dependencies`).

#### Scenario: Only direct references are returned
- **GIVEN** an application references a private toolset that itself references a private prompt
- **WHEN** the application's publish dependencies are requested
- **THEN** the response contains the toolset and not the prompt

#### Scenario: Knowledge-base files and folders are listed
- **GIVEN** a Quick App whose `contexts` hold a file `files/bucket-123/docs/a.pdf` and a folder `files/bucket-123/docs/`, both marked `dial:file` by its schema
- **WHEN** its publish dependencies are requested
- **THEN** both are listed with `type` `file`, the folder with an `id` ending with `/`

#### Scenario: Files that publish with the item are not dependencies
- **GIVEN** an application has an uploaded icon in its bucket, which DIAL Core also lists with the pointer `/icon_url`
- **WHEN** its publish dependencies are requested
- **THEN** the icon is not listed

#### Scenario: Built-in model reference is ignored
- **GIVEN** an application's orchestrator `deployment_id` is the bare model id `gpt-4o`
- **WHEN** its publish dependencies are requested
- **THEN** it is not listed

#### Scenario: Duplicate reference is listed once
- **GIVEN** the same private skill is referenced twice
- **WHEN** the dependencies are requested
- **THEN** it appears once, at its first position

### Requirement: A conversation's dependencies are read from its stored body

The resolver SHALL collect, from the conversation in the caller's bucket: the conversation's `model.id`, its `assistantModelId` and each `selectedAddons` id when they are application or toolset resource urls (both model ids are read because an assistant is the model while `assistantModelId` is the model it runs on); each `custom_content.skills[].url` of a message; and each attachment `url` / `reference_url` that is a `files/` resource, after dropping a `#fragment` and an optional legacy `metadata/` prefix, whose bucket is neither the author's own nor `public`. References found only in `playback` or `replay` stacks, inline `data` attachments and external urls SHALL NOT be collected.

#### Scenario: File from another user's bucket is listed
- **GIVEN** a message attachment points at `files/other-bucket/docs/report.pdf` and the author's bucket is `bucket-123`
- **WHEN** the conversation's publish dependencies are requested
- **THEN** the response lists `report.pdf` with `type` `file` and `location` `docs`

#### Scenario: File in the author's own bucket is not listed
- **GIVEN** an attachment points at `files/bucket-123/docs/report.pdf`
- **WHEN** the dependencies are requested
- **THEN** it is not listed

#### Scenario: Private skill used by a message is listed
- **GIVEN** a message's `custom_content.skills` holds `skills/bucket-123/Docs helper`
- **WHEN** the dependencies are requested
- **THEN** the skill is listed with `type` `skill`

#### Scenario: Stack-only reference is ignored
- **GIVEN** a file is referenced only from the conversation's `replay` stack
- **WHEN** the dependencies are requested
- **THEN** it is not listed

### Requirement: Entity kinds without references resolve to an empty list

For `toolset`, `prompt`, `skill`, `project` and `model` the endpoint SHALL return `{ "dependencies": [] }` without any DIAL Core call, because their DIAL Core model carries no reference to another resource (a toolset's icon and catalog files are copied by Core on publish).

#### Scenario: Prompt has none
- **WHEN** the dependencies of a prompt are requested
- **THEN** the response is 200 with an empty list and no upstream request is made

### Requirement: The dependencies reach hosts through a lib-level client contract

`libs/chat-hooks` SHALL expose `getCatalogPublishDependencies` on `createPublishApiClient` for catalog entities, returning the generated DTO, and a mapper that turns a `ResourceDependencyDto` into the publish-panel library's `PublishDependency`. The client instance is supplied by the caller; the lib never builds one. Hosts own the request wrappers (`apps/chat/src/server-api/publish.api.ts`, `apps/chat/src/server-api/conversation-publish.api.ts`); the conversation request has no lib wrapper, as for the conversation publish history, so the app wrapper calls the generated conversations API and maps the result with the same mapper.

#### Scenario: Mapper preserves display fields
- **WHEN** a DTO `{ id, name, version, type: 'toolset', location }` is mapped
- **THEN** the result carries the same `id`, `name`, `version` and `location` with the library's toolset type

### Requirement: An application's dependencies are read from DIAL Core's dependency listing

For an application, the backend SHALL ask DIAL Core for its dependency graph with the caller's own bearer token: `POST /v1/ops/resource/list-dependencies` with the application as the only root, through the shared DIAL Core client of `apps/chat-api/src/dial/dial-client.service.ts`. A resource SHALL be a dependency of the application when:

- the graph has an edge from the application's node to the resource's node;
- at least one pointer of that edge starts with `/application_properties/`;
- the node is not the application itself;
- the node has a url and the origin `private` (a user bucket, the caller's own or another user's);
- the node's type is application, toolset, prompt, skill or file.

The url then follows the rules of "A dependency is a direct reference to a resource outside the public bucket".

A node whose url ends with `/` is a folder reference, whatever its type: DIAL Core lists a folder of files, prompts, skills, applications or toolsets in a user bucket as a node of that type. Only a folder of files SHALL be listed as a dependency (`type` `file`). A folder of any other type SHALL NOT be listed, published, copied or rewritten; it still counts as a folder reference where `org-unit-application-dependencies` checks for one.

The following SHALL NOT make a dependency:
- an edge whose pointers are all outside `/application_properties/` (`/dependencies/…`, `/interceptors/…`, `/icon_url`, `/catalog_properties/…`, `/application_type_schema_id`, `/catalog_schema_id`);
- a model, interceptor or schema node;
- a node of origin `public` (the public bucket, org-unit folders included), `platform` (a deployment the configuration holds, which DIAL Core also gives for a short name such as `summarizer`) or `file`;
- a node reached only through another node.

An answer that is not `200`, a failed request, or a `200` body that is not a graph (`roots`, `nodes` or `edges` missing, or a root or an edge end that is not a node) SHALL count as a failure of the listing. A graph without an edge from the root SHALL mean that the application has no dependencies.

A resource DIAL Core leaves out of the graph SHALL NOT be listed. This covers a resource the caller may not read, one that does not exist, and the references behind a schema Core cannot use.

The application's type schema SHALL NOT be fetched, and the application SHALL NOT be read, to list its dependencies.

Known gap: a quick app system prompt of `type: 'dial'` keeps its prompt in a `path` property that its schema does not mark; DIAL Core does not follow it, so it is not listed. Marking is owned by the schema.

This requires DIAL Core with epam/ai-dial-core#2538 (applications in the caller's own or shared buckets for a Core administrator, and folder references as nodes). A DIAL Core release without the operation answers it with an error, so the listing fails; a development build with the graph answer but without #2538 answers without folder nodes.

#### Scenario: A schema-marked deployment reference is listed
- **GIVEN** the graph has an edge from the application to `applications/bucket-123/Calculator__1.0.0` with the pointer `/application_properties/tool_sets/0/deployment_id`
- **WHEN** the application's publish dependencies are requested
- **THEN** the response lists `Calculator` with `type` `application` and `version` `1.0.0`

#### Scenario: A platform deployment named by a short name is not listed
- **GIVEN** a Quick App whose `tool_sets[0].deployment_id` is the short name `summarizer`, which DIAL Core lists as `applications/platform/summarizer` with origin `platform`
- **WHEN** its publish dependencies are requested
- **THEN** it is not listed

#### Scenario: A folder of prompts is not listed
- **GIVEN** the graph has an edge from the application to `prompts/bucket-123/Support/` (type `prompt`) with a pointer under `/application_properties/`
- **WHEN** its publish dependencies are requested
- **THEN** it is not listed

#### Scenario: A reference outside the application properties is not listed
- **GIVEN** the graph's only edge from the application to a private application carries the pointer `/dependencies/0`
- **WHEN** the dependencies are requested
- **THEN** that application is not listed

#### Scenario: Models, interceptors and schemas are not listed
- **GIVEN** the graph holds a model, an interceptor and the application type schema, each with an edge from the application
- **WHEN** the dependencies are requested
- **THEN** none of them is listed

#### Scenario: A second-level resource is not listed
- **GIVEN** the graph holds a private skill reached only from a dependency application
- **WHEN** the root application's dependencies are requested
- **THEN** the skill is not listed

#### Scenario: A resource the caller cannot read is not listed
- **GIVEN** the application refers to a skill in another user's bucket that the caller may not read, so the graph has no node for it
- **WHEN** the dependencies are requested
- **THEN** the skill is not listed and the other dependencies are

#### Scenario: A Core administrator lists an application of their own bucket
- **GIVEN** the caller matches DIAL Core's `access.admin.rules` and the application is in their own bucket
- **WHEN** its dependencies are requested
- **THEN** they are listed as for any other caller

#### Scenario: An application without references
- **GIVEN** the graph holds only the application, with no edge from it
- **WHEN** its dependencies are requested
- **THEN** the response is `{ "dependencies": [] }` and no schema is fetched

### Requirement: The read endpoints are best-effort

If the dependency listing fails, or reading a conversation or any other upstream data fails or times out, both read endpoints SHALL log a warning with `Logger` and respond 200 with an empty list. They SHALL NOT throw 502 or 503 for such a failure, because the list is advisory. Publishing and the direct write into an org unit read the dependencies on their own terms (see `application-publish-dependencies` and `org-unit-application-dependencies`).

#### Scenario: The listing fails
- **GIVEN** DIAL Core answers the dependency listing with `500`, or with `404` because it does not know the operation
- **WHEN** an application's publish dependencies are requested
- **THEN** the response is 200 `{ "dependencies": [] }` and a warning is logged without the bearer token

#### Scenario: The listing is not a graph
- **GIVEN** DIAL Core answers `200` with a body that has no `edges`
- **WHEN** the dependencies are requested
- **THEN** the response is 200 with an empty list and a warning is logged

#### Scenario: Conversation read fails
- **GIVEN** DIAL Core fails the conversation read
- **WHEN** its publish dependencies are requested
- **THEN** the response is 200 with an empty list
