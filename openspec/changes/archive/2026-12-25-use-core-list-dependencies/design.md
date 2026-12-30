# Design

## Context

See `proposal.md` for why. This section covers only the facts of DIAL Core's listing that the approach depends on. They come from Core `development` (`docs/dependency-list.md`, `server/.../service/dependency`) with epam/ai-dial-core#2538 merged.

**Request.** `POST /v1/ops/resource/list-dependencies` takes `{"resources": [{"url": ...}]}`, with 1 to 100 roots. A root is an Application, Model, Interceptor or ToolSet, never a folder.

**Answer.**
- The answer is `roots` (node ids), `nodes` (`id`, `type`, `url`, `name`, `origin`) and `edges` (`from`, `to`, `pointers`).
- There is one edge per ordered pair of nodes, and it carries every pointer that names the target. An application that names itself has a self-edge.
- A node `url` keeps the bucket in its encrypted form, the same form the chat uses in resource urls. It is `null` for an entity that only `aidial.config.json` defines.
- `origin` is `private` for any user bucket, `public` for the public bucket (org-unit folders included), `platform` for a blob of `platform/`, `file` for an entity of `aidial.config.json`. A short name in a reference resolves to the platform blob that holds it and is listed at that blob's url with origin `platform`.

**What Core reads in an Application.**
- `dependencies`, `interceptors`, `icon_url`, `catalog_schema_id`, `application_type_schema_id`.
- The values under `dial:resource` and `dial:file` in `application_properties` and `catalog_properties`. The two markers are synonyms: both feed `ALL_RESOURCES`, which is also what Core copies and relinks (`ApplicationSchemaService.getFiles`, `ApplicationService`).
- Skills, Prompts, Files and schemas are listed when they exist, and are never read further.

**Pointers.** A pointer goes into the normalized entity. Only the top-level spellings are normalized (`iconUrl` gives `/icon_url`). Property names under `application_properties` are kept as they are, so a pointer under `/application_properties/` addresses the stored value.

**Folders.**
- A folder named under a marker or in `dependencies` is a node: `type` is the folder's resource type, `url` ends with `/`, `name` is the last folder. In a user bucket that type can be file, prompt, skill, application or toolset (`USER_BUCKET_TYPES` of `UserAccessPolicy`), so a folder is not always a `file` node.
- This holds when the folder lies in `public/` or a user bucket. Core does not check that the folder exists or that the caller may read it.
- No node is made for a folder in `platform/` or in a review bucket, for the root folder of a bucket, for a folder in `icon_url`, for a folder of an unsupported type, or for a folder named in a body the caller may not read (a `platform/` or file-configuration entity, for a caller who is not an explicit admin).

**Access.**
- An administrator and any other caller name roots in their own bucket, a bucket shared with them, or `public/`. An administrator may also name roots in `platform/`.
- A resource the caller may not read is left out without trace: no node and no edge.
- A missing resource gives no node either.

**Statuses.**

| Status | When |
|---|---|
| `400` | A malformed request; more than `maxResources` (1000) resources reached; more than `maxReferences` (50000) references counted; an admin root outside the allowed buckets |
| `403` | A root the caller may not read, a `platform/` root of a non-admin, or a per-request key |
| `404` | A missing root |
| `413` | The body is too large |
| `500` | The walk failed |

**Incomplete answers.** Core never flags them: the answer has no flag, count or warning. When Core cannot use a schema, or the stored body of a dependency cannot be read as its type, the references behind it are not followed and the answer is still `200`. Core logs the reason. The stored body of a **root** that cannot be read as its type is different: the request fails with `500` (`DependencyWalker`, `examine`).

**Core version and SDK.** The endpoint is `x-preview`. No Core release contains it: `0.51.9`, the latest, has none of epam/ai-dial-core#2381 (the flat list), #2505 (the graph), #2532 or #2538. Development builds between #2505 and #2538 answer a graph without folder nodes and refuse an administrator's own-bucket root with `400`. `@epam/ai-dial-typescript-sdk` `0.3.10` types the graph answer as `components['schemas']['DependencyGraphResponse']` (not a named export; every field is optional, `url` is `string | null`), and the call is `listDependencies(init)` with the body in `init`. `0.3.9`, used today, types the flat answer.

**Chat side today.** One schema walk (`walk` in `apps/chat-api/src/publish/dependencies/schema-resource-collector.util.ts`) serves both `collectSchemaResources` and `replaceSchemaResources`. These callers use it:

| Caller | Today |
|---|---|
| `PublishDependenciesService.getDependencies` / `getDependenciesStrict` | `ApplicationDependencyResolver.resolve`: read the application, fetch the schema, walk `dial:resource` |
| `ApplicationPublishPreparationService.plan` | the above, plus `hasFolderDependency` |
| `ApplicationPublishPreparationService.hasFolderInCopiedApplications` | one strict resolve per dependency application to be copied |
| `ApplicationPublishPreparationService.stage` | fetch the schema, `replaceSchemaResources` |
| `ApplicationShareDependenciesReader.read` | read the application, `resolveFromValues` with `includeDialFile` |
| `PublishDependenciesService.getApplicationValueDependencies` | `resolveFromValues` on unsaved values |

## Goals / Non-Goals

**Goals:**
- One reading, Core's, for every saved application: one listing request per root.
- The publish path and the org-unit path never fetch an application type schema.

**Non-Goals:**
- Reading a graph deeper than the edges the chat already uses: the root's first level, and for the org-unit folder check one level below the dependency applications.
- Caching the listing. Every caller reads it once per user action, as today.

## Decisions

### D1. One definition of a first-level dependency

A node is a first-level dependency of the root when all of these hold:

- there is an edge `root -> node` with at least one pointer that starts with `/application_properties/`;
- the node is not the root;
- its `url` is not `null` and its `origin` is `private`;
- its `type` is `application`, `toolset`, `prompt`, `skill` or `file`.

The `origin` condition matters: `toResourceDependency` drops only the `public` bucket, so without it a short name resolved to `applications/platform/...` would become a "private" dependency, listed in the Publish panel and reported as `notOwned` by sharing. Today such a short name is dropped for having no bucket.

The node's url then goes through the existing `collectDependencies` (`publish-dependency.util.ts`), which already builds `{ id, name, version, type, location }` and removes duplicates.

Folders: a node whose url ends with `/` is a folder reference whatever its type. A folder of files is a `file` dependency whose id ends with `/`, as `hasFolderDependency` and the frontend mapper `mapResourceDependencyDto` expect today. A folder of any other type is kept aside: it is never listed, published or rewritten (today `selectPublishableDependencies` would add a prompt folder as an `ADD`, a latent bug the walk has as well), and it counts only for the org-unit folder check (D5).

Why `/application_properties/` only: it is the reach the chat has always had. Other fields are excluded for these reasons:

- `/icon_url`: the icon has its own path.
- `/dependencies/*`, `/interceptors/*`: never published or copied by the chat.
- `/catalog_properties/*`: Core copies catalog files itself.
- `/application_type_schema_id`, `/catalog_schema_id`: schemas, which are not dependencies.

An edge that also carries `/icon_url` still counts, through its other pointer. This is the case "the icon is also a schema file" that sharing handles today.

Alternative: every edge from the root. Rejected because it changes what is published and copied. Recorded as a follow-up.

### D2. A graph resolver replaces the application read and schema fetch

A new resolver in `apps/chat-api/src/publish/dependencies/` implements the existing `DependencyResolver` interface. It calls `DialClientService.client.listDependencies` with `getBearerAuthHeaders(accessToken)` and one root: the application url in the form the callers already have, encoded with `encodeDialResourcePath`.

It returns, per first-level dependency, the `ResourceDependencyDto` and the pointers of its edge under `/application_properties/` (D4 uses them). It also returns the graph, so the org-unit check (D5) can follow edges without a second request.

It throws a typed error carrying the reason for any of these. The error is not an `HttpException`, so the org-unit write maps it through `handleDialFetchError` to `503`, and the publish path catches it to answer its own `503`:
- a non-200 answer;
- a thrown transport error;
- a `200` body that is not a graph: `roots`, `nodes` or `edges` missing; a root id that is not a node; an edge end that is not a node.

An empty `edges` is a valid answer: the application has no dependencies. The resolver never returns `undefined` (`apps/chat-api/AGENTS.md` §4).

`PublishDependenciesService` gets this resolver for `CatalogEntityType.Application`. `getDependenciesStrict` keeps its throwing contract, and `getDependencies` keeps its best-effort one (warn, empty list). Both now sit on the graph.

The former `ApplicationDependencyResolver.resolve` (application read and schema fetch) is deleted. What remains of that class serves only unsaved values (D7). It no longer implements `DependencyResolver`, so it is renamed after that role and its JSDoc rewritten.

Wiring: `ShareModule` (`apps/chat-api/src/share/share.module.ts`) provides `ApplicationDependencyResolver` itself and does not import `PublishModule`, so the new resolver is provided in both modules. The share fixtures (`share-invitation.fixtures.ts`) mock it, and `ApplicationPublishPreparationService` drops its `ApplicationSchemasService` dependency.

### D3. Failures follow the caller's stake in the list

| Caller | On a listing failure |
|---|---|
| `GET .../publish-dependencies` | `200` with an empty list, `logger.warn` with the reason (unchanged contract) |
| Publish plan (`ApplicationPublishPreparationService.plan`, called from `prepare`) | Reads strictly. `PublishService.publish` answers `503` (`ServiceUnavailableException`) and creates no copy and no publication. This includes an application whose own stored body Core cannot read (`500`), which today publishes without dependencies. The `503` is described in `publish.controller.ts` and regenerated into `openapi.json` |
| Org-unit plan and folder checks | Reads strictly, `503` (unchanged mapping of a failed Core read) |
| Application share, and each dependency application of a conversation share | `isComplete: false`, no schema references; the `dial-prompt` prompts and the icon from the application body stay |

Why publishing changes: without the list, the old fallback publishes an application that refers to private resources its audience cannot read. When Core worked and the list was a best-effort extra, that was an acceptable last resort. Now a failed listing means a Core that cannot serve the publish correctly, so the publish should say so.

Every other preparation failure keeps its fallback:
- target existence unknown;
- copy refused;
- write conflict;
- pointer mismatch (D4).

Only the `409` "already being published" rule stays special, as today.

Logging: `warn` with the reason and the application id, never the token, a node url or a body (`describeErrorForLog`).

### D4. References are rewritten at the listed pointers

The plan keeps, for each dependency to publish or reuse, the pointers of its edge under `/application_properties/`. `stage` writes the dependency's target url, in the percent-encoded form Core receives, at each of those pointers in the copy's `application_properties`. It does this with a small JSON Pointer setter (RFC 6901 unescaping of `~1`/`~0`) in the publish dependencies utilities.

Before writing, it checks that the value at the pointer is still a string that names the dependency, after the normalization `replaceSchemaResources` uses today: percent-decoding, dropping a `?query`, a `#fragment` and the legacy `metadata/` prefix. A pointer that no longer resolves, or a value that changed, is a preparation failure: the copy is deleted and the publish falls back as for any other staging failure. The org-unit write answers `503` (the error is not an `HttpException`, so `handleDialFetchError` maps it). `stage` runs before any dependency copy, so nothing but a possible icon copy has been written.

`stage` no longer fetches the schema, and `replaceSchemaResources` is deleted. The stored body's `application_properties` is what Core read through those pointers, so the write lands on the same values Core named.

Alternative: keep `replaceSchemaResources`. Rejected because it keeps a schema fetch on every publish, and a second reading that could disagree with the one that chose the dependencies.

### D5. Folder checks read the same graph

`hasFolderReference` of the plan: a first-level folder node (D1, url ending with `/`, origin `private`) of any type, whatever marker named it.

`hasFolderInCopiedApplications` is fed from the plan's graph: for each application dependency that will be copied, it looks for an edge from that node to a folder node (any type, origin `private`) with a pointer under `/application_properties/`. Edges from a dependency exist only when Core read it. For a dependency in the caller's own bucket, the only kind that is copied, that is the case unless its body cannot be read as its type.

The rules of `org-unit-application-dependencies` on which folders count stay as they are: own or another user's bucket, not `public`.

Alternative: a second listing with the dependency applications as roots. Rejected because the first answer already holds those edges.

Follow-up: the user-visible texts of the refusal still say "a folder of files": the `422` message and the OpenAPI descriptions of `copy-to-org-unit` (`OrgUnitCopyErrorDto`, `PublishController`), the Save panel copy in `apps/chat/src/i18n/locales/en.json` and `libs/chat-hooks`, `docs/architecture.md`, and the wording of `org-unit-application-dependencies`. That holds for the real case (a Quick App knowledge base), so this change keeps them. Generalise them, with the UI copy agreed first, if folders of prompts, skills, applications or toolsets start to appear in application properties.

### D6. Sharing keeps its application read and takes the references from the graph

`ApplicationShareDependenciesReader.read` keeps its `getCustomApplication` read. It supplies:
- the read status (`Read`, `NotFound`, `Failed`);
- the `dial-prompt` prompts (`collectApplicationPromptResourceUrls`);
- the icon (`collectApplicationIconResourceUrl`).

The schema references come from the graph resolver instead of `resolveFromValues`, and only when the application has `application_properties`, as today's `schemaId && properties` guard. Only pointers under `/application_properties/` count, so a listing for an application without them could name nothing, and calling it would turn a failed listing into `isComplete: false` for a plain custom application. The dot-segment filter (`hasDotPathSegment`) still applies to every url, because this reader stays the entry point for untrusted urls.

The graph has every first-level file and folder, so `includeDialFile` has nothing left to select there. The icon-is-a-schema-file rule keeps comparing urls, as today.

A conversation share calls the reader once per dependency application, as today. One listing request per application keeps a broken agent from failing the other agents (proposal, Alternatives).

What changes for the sharer, because Core leaves a resource the caller may not read, or one that does not exist, out of the graph:

- **Unreadable file in another user's bucket.** It is no longer a node, so it no longer appears in `notShared`. A folder there still does, because Core lists folders without a read check.
- **Dependency application deleted before the listing.** It is no longer found. An application share gets no `shareDependencyNotFound` for it and is created without it. A conversation share does not report a sub-agent like that as `unavailable`.
- **Deleted between the listing and the share.** The existence check before `shareResource` stays, so such an application keeps the old answers (`422` for an application share, `unavailable` for a conversation share).

### D7. The schema walk keeps only the unsaved-values path

`PublishDependenciesService.getApplicationValueDependencies` keeps `resolveFromValues` (schema fetch, collecting walk). It now passes `includeDialFile: true`, so the Save panel lists and judges the same files and folders as the graph for a stored application.

`schema-resource-collector.util.ts` keeps `collectSchemaResources` and loses `replaceSchemaResources`.

### D8. SDK and Core version

- `@epam/ai-dial-typescript-sdk` is pinned to `0.3.10`.
- No runtime version check. Core does not report its version to the chat in a form the other features use, and the fallback was rejected.
- The requirement is stated in `docs/architecture.md`, in the form `apps/chat-api/README.md` uses for other Core-gated features ("Requires DIAL Core 0.48.0 or later" for `RESPONSES_BACKGROUND_ENABLED`), with the Core PR number until the release number is known. It names epam/ai-dial-core#2538 specifically: a build with the endpoint but without that PR gives no folder nodes.

## Risks / Trade-offs

- **[Core release not out]** epam/ai-dial-core#2538 is merged in Core `development` and is in no release yet. → The change is implemented now and merged when a Core release contains it. Task 7.1 records the version.
- **[Core without the operation breaks application publish]** Every Core release so far: every application publish and org-unit write answers `503`. → Called out as BREAKING in the proposal and the docs. The `warn` log names the listing status, so an operator sees the cause.
- **[Development build between #2505 and #2538]** A regular user gets a graph without folder nodes, so the org-unit folder check passes, and Core refuses the write after dependencies were copied (they stay, as for any failed write; a retry reuses them). An administrator gets `400`, so `503`. → Only development environments run such builds; the docs name #2538 as the requirement.
- **[Legacy application body]** An application whose stored body holds a field its type does not have makes Core answer `500`, so its publish answers `503` where it used to publish without dependencies. → Accepted: Core cannot read the application either way; the `warn` log names the status.
- **[Silent incompleteness]** A schema Core cannot load, a **dependency** body Core cannot bind, or a reference to something the caller cannot read gives a `200` graph without those edges. The chat cannot tell. → Accepted as Core's contract. The same reading is what Core uses when it copies the application, so the chat publishes what Core would carry. The schema case was a failure before (preview empty, publish fallback); now it is a shorter list.
- **[Whole-graph cost]** Core walks the full transitive closure to answer, and the chat uses one level. A large tree can hit `maxResources` / `maxReferences` (`400`), which the publish answers with `503`. → Same limits Core applies to itself. Recorded here. No mitigation in the chat.
- **[Publish panel lists more files]** The `dial:file` files and folders of an application now appear as `file` rows. → Agreed product decision: they are what Core carries with the application.
- **[Pointer drift]** The body changes between the listing and the copy. → D4 checks the value at each pointer and treats a mismatch as a preparation failure.
- **[Preview endpoint]** The answer shape changed on the same path once before. → The typed SDK makes a shape change a build error, and D2 validates the body at runtime.

## Migration Plan

1. Bump the SDK (task group 1).
2. Ship the resolver and the readers (task groups 2 to 6), behind no flag.
3. Merge only once a DIAL Core release with epam/ai-dial-core#2538 exists, and deployments upgrade Core first.
4. Follow-up after that release: take its version from the GitHub Releases of `epam/ai-dial-core` (the first release whose notes or tag comparison contain #2538) and replace "not in a release yet" in `docs/architecture.md` ("Publish dependencies" and "Publishing an application with its dependencies") with "needs DIAL Core X or later".

Rollback is a revert. No data, configuration or API migration.
