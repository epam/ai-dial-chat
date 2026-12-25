# Proposal

## Why

Issue #10253. The chat finds what a saved application refers to with its own walk of the application type schema (`apps/chat-api/src/publish/dependencies/schema-resource-collector.util.ts`). It does so in four places: the publish dependency list, publishing, the direct write into an org unit, and sharing. It also rewrites references with a second walk of the same schema. DIAL Core now answers that question itself. `POST /v1/ops/resource/list-dependencies` returns a graph (`roots`, `nodes`, `edges` with RFC 6901 pointers), built with the same markers Core uses when it copies an application. Since epam/ai-dial-core#2538 the graph also covers the two cases the chat needed: a Core administrator may name an application in their own bucket or in one shared with them, and a folder reference is a node of its own. The chat can therefore stop re-implementing Core's reading of schemas wherever a saved application is involved.

## What Changes

- **One reading for every saved application.** The first-level dependencies of a saved application come from DIAL Core's dependency listing, with the caller's own token and the application as the only root. A first-level dependency is a node that has an edge from the root with at least one pointer under `/application_properties/`, whose origin is `private` (a user bucket; the public bucket with its org-unit folders, `platform/` deployments and short names that resolve to them are never dependencies, as today), and whose type is application, toolset, prompt, skill or file. A node whose url ends with `/` is a folder: a folder of files is listed as a `file` dependency, a folder of another type is never listed or published, and any folder counts for the org-unit folder check. This reading serves:
  - `GET /api/v1/catalog/applications/:entityId/publish-dependencies` (the Publish panel list);
  - the publish plan of `POST /api/v1/catalog/applications/:entityId/publish`;
  - the plan and both folder-reference checks of `POST /api/v1/catalog/applications/:entityId/copy-to-org-unit`. The second-level check reads the dependency applications' edges from the same graph, so it needs no extra read;
  - the schema references of an application share, and of each dependency application that a conversation share reads one level further.
- **References are rewritten at the pointers Core gives.** The temporary copy that publishing and the org-unit write hand to Core gets the dependency's target written at each pointer of the edge. The chat no longer fetches the application type schema to publish or copy an application.
- **Files and folders are listed whatever the marker.** In Core `dial:file` and `dial:resource` are the same marker. Both feed the resources Core reads, copies and relinks (`ApplicationSchemaService.getFiles`). The Publish panel list, the org-unit folder check and sharing therefore see the same files and folders. A Quick App knowledge-base folder (`contexts[].url`, `dial:file`) now triggers the org-unit folder refusal before Core does, and the Publish panel lists those files too.
- **Visible in the UI.** Because the Publish panel now lists such a folder, the Catalog Publish panel of a Quick App with a knowledge-base folder offers a user who is not a DIAL admin no direct write into an org unit: it shows the existing note `catalog.publish.directUnavailableFolder` and files a publication request, which matches the `422` the backend now answers. No new UI or string.
- **A failed listing is an error where the list decides what is written.** Publishing an application answers `503` and creates no publication when Core cannot list its dependencies, including when Core cannot read the application's own stored body as an application. The endpoint's `503` description and `libs/chat-api-client/openapi.json` are updated. The org-unit write already fails the same way. The read-only list stays best-effort (empty list), and sharing stays best-effort (`isComplete: false`). Every other preparation failure of publishing keeps its current fallback.
- **What Core leaves out is no longer listed.** Core leaves out a resource the caller may not read or that does not exist. Such a resource no longer appears:
  - in the Publish panel;
  - in a share's `notShared`;
  - as a share's `shareDependencyNotFound` / `unavailable` when the dependency application was already gone at listing time.

  The check right before Core's share call stays for one deleted in between.
- **The schema walk stays for one caller only:** `POST /api/v1/catalog/application-values/publish-dependencies`, the Save panel's list for form values that are not saved yet, which have no url to name as a root. It now reads `dial:file` as well, so it lists the same kind of resources as the graph. Rewriting by schema (`replaceSchemaResources`) is removed.
- `@epam/ai-dial-typescript-sdk` moves from `0.3.9` to `0.3.10`, the first release that types the graph answer (`DependencyGraphResponse`).
- **BREAKING (deployment):** publishing an application and writing it into an org unit need DIAL Core with epam/ai-dial-core#2538. No DIAL Core release has the operation yet (the latest, `0.51.9`, has none of its PRs): on such a Core both answer `503` for every application of the caller's bucket, the Publish panel lists no application dependencies, and the share of an application with `application_properties` reports `isComplete: false`. A Core development build with the graph answer but without #2538 answers a Core administrator `400` (so `503` again) and gives no folder nodes, so the org-unit folder check finds nothing and Core refuses such a write midway. Conversations, the other entity types and their publish are unaffected.
- No change to request or response shapes, strings or libs; the generated client changes only in the `503` description of the publish operation.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `publish-dependencies-api`: an application's dependencies come from DIAL Core's dependency listing instead of the chat's schema walk. Files and folders are listed whatever the marker. The best-effort rule names the listing.
- `application-publish-dependencies`: the published dependencies come from the listing, references are rewritten at the listing's pointers, and a failed listing fails the publish with `503` instead of publishing without dependencies.
- `org-unit-application-dependencies`: the dependencies and both folder checks come from one listing. A folder under either marker counts, and a failed listing answers `503`.
- `share-dependencies`: an application's schema references come from the listing, and a failed listing makes the answer incomplete. The "publishing ignores `dial:file`" statement is removed, because Core copies files under both markers.
- `conversation-share`: the application-share requirement names the listing instead of the schema for references other than the `dial-prompt` skills and the icon.
- `catalog-publish-flow`: the list for unsaved form values also holds the files and folders the schema marks `dial:file`.
- `catalog-publish-api`: the publish endpoint adds a `503` for a failed listing; the "unreadable dependencies do not fail the publish" rule is limited to failures after the listing.
- `publish-service-decomposition`: the dependency stage of `publish` answers `503` for a failed listing instead of falling back, and `plan` loses its `isStrict` argument because it always reads strictly.

## Impact

- **Code (`apps/chat-api`):**
  - `src/publish/dependencies/`: a graph resolver next to the former reading in `application-dependency.resolver.ts`; `publish-dependencies.service.ts`; `publish-dependency.util.ts` (`hasFolderDependency` is fed from the graph); `schema-resource-collector.util.ts` keeps only the collecting walk.
  - `src/publish/application-publish-preparation.service.ts`: `plan`, `hasFolderInCopiedApplications`, and `stage` (pointer rewrite, no schema fetch).
  - `src/publish/org-unit-copy.service.ts`.
  - `src/share/dependencies/application-share-dependencies.reader.ts`.
  - `src/publish/publish.controller.ts` (`503` description), `src/publish/publish.module.ts` and `src/share/share.module.ts` (resolver wiring).
  - The model for calling Core is the shared `DialClientService` (`src/dial/dial-client.service.ts`), as in `application-dependency.resolver.ts`.
- **Dependency:** `@epam/ai-dial-typescript-sdk` `0.3.10` in `apps/chat-api/package.json`.
- **Runtime:** a DIAL Core release with epam/ai-dial-core#2538. The latest release at the time of writing, `0.51.9`, predates it.
- **Docs:** `docs/architecture.md` "Publish dependencies" and the two sections below it; `docs/sharing.md` (dependency reading, the closing note on a Core-backed resolver). The Core version requirement is stated there.
- **OpenAPI:** the `503` description of the publish operation; `npm run openapi` regenerates `libs/chat-api-client/openapi.json`.
- **No impact on:** `libs/*` code, i18n, RTL, accessibility, loading skeletons (the only visible change reuses an existing note).

## Non-goals

- Conversations: a conversation cannot be a root of the listing, so its own reading stays.
- References outside `application_properties` (`dependencies`, `interceptors`, `catalog_properties`). The chat has never published or copied them, and they stay out (follow-up below).
- The `dial-prompt` skill prompts and the icon of a shared application. They are read from the application body, not from the schema, and stay as they are.
- A runtime check of the Core version, or a switch back to the schema walk.

## Acceptance criteria

All of the following hold on a deployment with a DIAL Core release that contains epam/ai-dial-core#2538:

- A DIAL Core administrator (`access.admin.rules`) and a regular user publish an application of their own bucket that refers to a private skill. In both cases the publication request holds the application and the skill, and the published application refers to the published skill.
- A Quick App whose knowledge base holds a folder of the user's files is written into an org-unit folder by a user who is not a DIAL admin. The answer is `422` `folderReferenceNeedsRequest` and nothing is copied. A DIAL admin gets `200`.
- The Publish panel for such a Quick App lists its knowledge-base files and folder as files, and for a user who is not a DIAL admin an org-unit destination shows the folder note and sends a publication request instead of a direct write.
- A Quick App whose `tool_sets` name a platform deployment by short name lists no dependency for it.
- Sharing that Quick App lists the same files and folder in "Included in the link", as it does today.
- With DIAL Core answering the listing with an error, publishing the application answers `503` and creates no publication or temporary copy. The Publish panel shows no dependency list. The share link is created with `isComplete: false`.
- `apps/chat-api` no longer imports the schema walk outside the unsaved-values path, and publishing an application makes no request for its application type schema.

## Alternatives considered

| Option | Verdict |
| --- | --- |
| Keep the chat's schema walk everywhere (baseline) | Rejected. Two readings of the same schema drift apart, and the chat's walk differs from Core's on `dial:file`, which is why a Quick App folder slipped past the org-unit check. |
| Graph first, schema walk as fallback when Core cannot answer | Rejected. Both readings stay alive with parity tests, and the result depends on the Core version: folders and `dial:file` files appear or vanish with it. |
| Graph everywhere a saved application is read, schema walk only for unsaved values, no fallback (this change) | Picked. One reading for saved applications, Core's. The cost is a minimum Core release, accepted. |
| Batch every application of a conversation share into one listing request | Rejected. One root that is deleted or unreadable fails the whole request (`403`/`404`), which would turn one broken agent into a broken share. One request per application keeps today's isolation. |

## Rollback and compatibility

Breaking for deployments on a DIAL Core without epam/ai-dial-core#2538 (see What Changes). No data, API or configuration change. Rollback is a revert of the change, which brings back the schema walk.

## Follow-ups (not in this change)

- References a saved application holds outside `application_properties`, which the pointer rewrite could now reach.
- The Save panel of an application with an embedded editor (Quick App). Today it shows a neutral sentence because the form state lives in the editor. For a stored application it could list the stored dependencies from the graph.
