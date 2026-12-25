# Tasks

Slicing strategy: vertical, one caller at a time, each slice working end to end against a mocked DIAL Core answer before the next caller moves:

1. the SDK;
2. the graph reading behind the read-only list;
3. publishing (strict reading, pointer rewrite);
4. the org-unit write (folder checks from the same graph);
5. sharing;
6. the unsaved-values walk;
7. integration checks.

The schema walk is removed in the slice that drops its last saved-application caller.

Follow `apps/chat-api/AGENTS.md`: §4 services, §6 errors, §10 logging, §11 testing, §12 verification. No endpoint or DTO change; the only OpenAPI change is the `503` description of the publish operation (task 3.1). Verify each slice through the `lean-verification` skill (`npm exec nx test chat-api`, `npm exec nx lint chat-api`, `npm exec nx build chat-api` when wiring changes). No task touches `libs/*`.

## 1. SDK with the graph types

- [x] 1.1 Set `@epam/ai-dial-typescript-sdk` to `0.3.10` in `apps/chat-api/package.json` and refresh `package-lock.json`. Verify:
  - the `listDependencies(init)` response in the installed SDK typings is `components['schemas']['DependencyGraphResponse']` (not a named export; fields optional);
  - `npm exec nx build chat-api` and `npm exec nx test chat-api` are green.
- [x] 1.2 If the bump changes the types of an SDK call the chat already makes, fix only those call sites. Verify with `npm exec nx lint chat-api` and the same build.

## 2. Graph reading behind the read-only list

- [x] 2.1 Add the graph types and pure helpers next to `apps/chat-api/src/publish/dependencies/publish-dependency.util.ts` (design D1):
  - validate the graph: `roots`, `nodes`, `edges` present; every root and edge end is a node;
  - select first-level dependencies (an edge from the root, a pointer under `/application_properties/`, not the root, a url, origin `private`, type application/toolset/prompt/skill/file) with their pointers;
  - keep folder nodes (url ending with `/`) of a type other than `file` aside: never listed or published, returned only for the folder check;
  - map node urls through the existing `collectDependencies`.

  Verify with specs in `apps/chat-api/src/publish/tests/dependencies/`. Cover a pointer under `/application_properties/`, only `/dependencies/0`, a mixed edge, an edge with `/icon_url` and a property pointer, model/interceptor/schema nodes, a second-level node, a self-edge, a `null` url, a public node, a `platform` node reached by a short name, a `file` node, a folder of files, a folder of prompts, an empty `edges`, and each malformed body.
- [x] 2.2 Add the graph resolver in `apps/chat-api/src/publish/dependencies/` implementing `DependencyResolver` (`dependency-resolver.ts`). It calls `DialClientService.client.listDependencies` with `getBearerAuthHeaders(accessToken)` and one root encoded with `encodeDialResourcePath`. It returns the dependencies, their pointers and the graph, and throws a typed error (not an `HttpException`) with a reason for a non-200 answer, a transport error and a body that is not a graph (design D2). Verify with a resolver spec covering `200`, `400`, `403`, `404`, `413`, `500`, a thrown request and each malformed body. Also verify that no application read and no schema fetch is made.
- [x] 2.3 Register the resolver for `CatalogEntityType.Application` in `apps/chat-api/src/publish/dependencies/publish-dependencies.service.ts`, keeping `getDependencies` best-effort (warn with reason, empty list) and `getDependenciesStrict` throwing. Provide it in `apps/chat-api/src/publish/publish.module.ts` and `apps/chat-api/src/share/share.module.ts`. Verify:
  - `npm exec nx build chat-api` and a module-compile test (`Test.createTestingModule` for both modules), since a missing provider fails only at boot;
  - `publish-dependencies.service.spec.ts` and `apps/chat-api/src/publish/tests/publish-dependencies.controller.spec.ts` cover a listed folder and a `dial:file` file, an unreadable reference left out, and a listing failure answering `200 { dependencies: [] }`;
  - no log line holds the token, a node url or a body.
- [x] 2.4 Update `docs/architecture.md` "Publish dependencies": the **Applications** bullet now names the listing, and the **Best-effort** bullet the new failure rules (design D3). Verify with `npm run validate:docs`.

## 3. Publishing

- [ ] 3.1 Make `ApplicationPublishPreparationService.plan` (`apps/chat-api/src/publish/application-publish-preparation.service.ts`) read strictly for publishing as well. Keep, per planned dependency, the pointers of its edge. Make `PublishService.publish` answer `503` (`ServiceUnavailableException`) with no copy and no publication when the listing fails, while every other preparation failure keeps its fallback (design D3). Verify:
  - `application-publish-preparation.service.spec.ts` and `publish.service.dependencies.spec.ts` cover listing `500`, `404`, `400` (limits) and a non-graph body, each answering `503` with no `createPublication` and no copy;
  - Core `500` for the application's own unreadable body answers `503`;
  - target lookup `503` and a copy refusal still fall back;
  - another user's application makes no listing request;
  - the `503` `@ApiResponse` of `publish` in `apps/chat-api/src/publish/publish.controller.ts` names the failed listing; `npm run openapi` and `npm run openapi:check` pass and `libs/chat-api-client/openapi.json` is updated.
- [ ] 3.2 Add a JSON Pointer setter (RFC 6901 unescaping) in the publish dependencies utilities. Make `stage` write each dependency's target at its pointers in the copy's `application_properties`, after checking that the value still names the dependency (percent-decoded, `?query`/`#fragment`/`metadata/` dropped); a mismatch throws a preparation failure (design D4). Remove the schema fetch from `stage` and the `ApplicationSchemasService` dependency of `ApplicationPublishPreparationService`. Verify:
  - specs for the setter (`~0`, `~1`, array index, missing path);
  - `stage` cases: two pointers to one dependency, a fragment value, a mismatched value (copy deleted, publish falls back), an unrelated equal string untouched;
  - `ApplicationSchemasService.getApplicationSchema` is never called on publish;
  - the contract spec `apps/chat-api/src/publish/tests/dependencies/core-publication-contract.spec.ts` stays green.
- [ ] 3.3 Delete `replaceSchemaResources` from `apps/chat-api/src/publish/dependencies/schema-resource-collector.util.ts` and its cases in `schema-resource-collector.util.spec.ts`. Verify with `npm exec nx lint chat-api` (no unused export) and the chat-api tests green.
- [ ] 3.4 Update `docs/architecture.md` "Publishing an application with its dependencies":
  - the rewrite is at the listing's pointers, with no schema;
  - a failed listing answers `503`;
  - the DIAL Core requirement (epam/ai-dial-core#2538, release to be filled in by 7.1).

  Verify with `npm run validate:docs`.

## 4. Direct write into an org unit

- [ ] 4.1 Feed `hasFolderReference` of the plan from the graph dependencies, and rewrite `hasFolderInCopiedApplications` to read the folder edges of the dependency application nodes from the plan's graph, with no further request (design D5). Verify:
  - `application-publish-preparation.service.spec.ts` covers a folder under `dial:file`, a folder of prompts (counts, not copied), a dependency application with a folder edge, a reused dependency not checked, and a dependency node with no edges;
  - `org-unit-copy.service.spec.ts` asserts one listing request per write.
- [ ] 4.2 Check `apps/chat-api/src/publish/org-unit-copy.service.ts` against `org-unit-application-dependencies`: a listing failure answers `503` before any copy, a pointer mismatch at `stage` answers `503` with no dependency or application copied, the Quick App knowledge-base folder answers `422` `folderReferenceNeedsRequest` for a non-admin, and a DIAL admin gets `200`. Verify with `org-unit-copy.service.spec.ts`, `org-unit-copy.controller.spec.ts` and `apps/chat-api/src/publish/tests/dependencies/org-unit-copy-contract.spec.ts`.
- [ ] 4.3 Update `docs/architecture.md` "Saving an application with its dependencies into an org unit": one listing, folder checks from it, no schema. Verify with `npm run validate:docs`.

## 5. Sharing

- [ ] 5.1 Make `ApplicationShareDependenciesReader.read` (`apps/chat-api/src/share/dependencies/application-share-dependencies.reader.ts`) take its listed references from the graph resolver, and keep:
  - the application read (status, `dial-prompt` prompts, icon);
  - the `hasDotPathSegment` filter.

  The listing is requested only when the application has `application_properties`. A listing failure gives `isComplete: false` with the prompts and the icon (design D6). Verify with `apps/chat-api/src/share/tests/dependencies/application-share-dependencies.reader.spec.ts`: knowledge-base file and folder listed, listing failure, no listing (and `isComplete: true`) for an application without properties, platform short-name node absent, dot-segment node url dropped, unreadable foreign file absent, icon that is also a listed file.
- [ ] 5.2 Check the conversation path end to end: one listing per dependency application, one failing listing keeps the other agents, a sub-agent missing at listing time is in neither list, one deleted after the listing is `unavailable`. Also check that an application share whose dependency application vanished after the listing still answers `422` `shareDependencyNotFound`. Verify with `share-dependency-collector.service.spec.ts`, `conversation-share-dependencies.reader.spec.ts` and `apps/chat-api/src/share/tests/share-dependency-refusal.spec.ts`.
- [ ] 5.3 Delete the former application reading of `ApplicationDependencyResolver.resolve` (`apps/chat-api/src/publish/dependencies/application-dependency.resolver.ts`), now without callers, and its cases in `application-dependency.resolver.spec.ts`; keep `resolveFromValues`. Rename the class after its only role (unsaved values), rewrite its JSDoc, drop `implements DependencyResolver`, and update `share-invitation.fixtures.ts` and every module that provided it. Verify with `npm exec nx lint chat-api`, the module-compile test of 2.3 and chat-api tests green.
- [ ] 5.4 Update `docs/sharing.md`:
  - files named by an application now come from Core's listing;
  - what Core leaves out is no longer reported;
  - replace the closing note on a Core-backed resolver with how it works now.

  Verify with `npm run validate:docs`.

## 6. Unsaved form values

- [ ] 6.1 Make `PublishDependenciesService.getApplicationValueDependencies` pass `includeDialFile: true` to `resolveFromValues` (design D7). Verify with `publish-dependencies.service.spec.ts` and `publish-dependencies.controller.spec.ts`: a `dial:file` folder in the values is listed as a `file` ending with `/`.
- [ ] 6.2 Update the **Unsaved schema-app values** bullet of `docs/architecture.md` "Publish dependencies" (the only schema reading left). Verify with `npm run validate:docs`.

## 7. Integration checks

- [ ] 7.1 When DIAL Core publishes a release with epam/ai-dial-core#2538, write its version into the requirement text of `docs/architecture.md` (tasks 3.4, 2.4) in the "needs DIAL Core X or later" form. Verify that the release notes or tag of `epam/ai-dial-core` contain the PR, and that `npm run validate:docs` passes.
- [ ] 7.2 `npm run validate:specs`, `openspec validate use-core-list-dependencies --strict` and `node scripts/spec-impact.mjs` list no spec that this change breaks without a delta. Verify the commands exit 0.
- [ ] 7.3 Run the `code-review-and-quality` review over the diff, including the Existing-spec conformance gate for the seven modified capabilities. Verify the report has no blocking finding.
- [ ] 7.4 Manual check with the user on an environment whose DIAL Core contains epam/ai-dial-core#2538, against the acceptance criteria of `proposal.md`:
  - admin and regular publish with a private skill;
  - Quick App folder org-unit refusal for a non-admin and success for a DIAL admin;
  - Publish panel listing the knowledge-base files, and for a non-admin the Catalog Publish panel showing `catalog.publish.directUnavailableFolder` for an org-unit destination;
  - a Quick App whose `tool_sets` name a platform deployment by short name lists no dependency for it.

  Before it, restart the local servers on current code. Verify with the user's confirmation of each criterion.
