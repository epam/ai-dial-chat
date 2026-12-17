# Tasks

Slicing strategy: risk-first. The two facts the design leans on (Core's answer for an admin, the SDK types) are settled before the plan is wired, and the plan is wired last, so the fallback exists before the first user-visible call. Follow `apps/chat-api/AGENTS.md` §4 (services), §10 (logging), §11 (testing), §12 (verification). No endpoint, DTO or OpenAPI change, so `npm run openapi` is not needed.

## 1. SDK with the graph types

- [ ] 1.1 Resolve the open question in `design.md` with the user (wait for an SDK release, or accept `0.4.0-dev.*`), then set `@epam/ai-dial-typescript-sdk` in `apps/chat-api/package.json` accordingly and refresh `package-lock.json`. Verify with `npm exec nx build chat-api` and `npm exec nx test chat-api` green, and `listDependencies` in `node_modules/@epam/ai-dial-typescript-sdk/dist/index.d.ts` answering `DependencyGraphResponse`.
- [ ] 1.2 If the bump changes the types of an SDK call the chat already makes, fix those call sites only. Verify with `npm exec nx lint chat-api` and the same build.

## 2. Graph resolver and fallback (no behaviour change yet)

- [ ] 2.1 Add the graph resolver in `apps/chat-api/src/publish/dependencies/` (beside `application-dependency.resolver.ts`), calling `DialClientService.client.listDependencies` with `getBearerAuthHeaders(accessToken)` for one root, and throwing a typed error with a reason on a non-200 answer or a body that is not a graph (design decisions 4 and 5). Verify with a spec in `apps/chat-api/src/publish/tests/dependencies/` that covers `400`, `403`, `404`, `413`, `500`, a transport error, a body without `roots`, `nodes` or `edges`, and a root index missing from `nodes`.
- [ ] 2.2 Map a valid graph to `ResourceDependencyDto[]` per design decisions 2 and 3: edges from the root with at least one pointer under `/application_properties/`, node types application, toolset, prompt, skill, root and url-less nodes skipped, then `collectDependencies`. Verify with spec cases for each scenario of the delta spec: a pointer under `/application_properties/`, only `/dependencies/0`, a mixed edge, model, interceptor, schema and file nodes, a second-level node, a self-edge, a public-bucket node, an empty `edges`.
- [ ] 2.3 Add the best-effort method to `apps/chat-api/src/publish/dependencies/publish-dependencies.service.ts` next to `getDependencies`: try the graph resolver, on any error log the reason (`debug` for `400`, `403`, `404`, `warn` for the rest; never the token, a url or a body) and return `getDependencies(...)`. Verify with `publish-dependencies.service.spec.ts` cases: graph used, each failure falls back, the fallback result is returned unchanged, no log line contains the token or a url.
- [ ] 2.4 Parity test: run the same application fixtures through the graph mapping and the schema-based resolver and assert the same `ResourceDependencyDto[]` after `selectPublishableDependencies`; add one case for a reference Core leaves out (not readable) and record the old outcome in the test name. Verify the spec is green and names the difference where there is one.

## 3. Wire the publish plan

- [ ] 3.1 In `apps/chat-api/src/publish/application-publish-preparation.service.ts`, make the non-strict branch of `plan` call the new method and leave the strict branch (`getDependenciesStrict`, org-unit copy) and `hasFolderInCopiedApplications` as they are. Verify with `application-publish-preparation.service.spec.ts`: non-strict uses the graph first, strict never calls Core's list, an application with no dependency makes no application read and no schema fetch, and the plan for a graph with a private skill equals the plan from the schema path.
- [ ] 3.2 Add a publish-level case in `apps/chat-api/src/publish/tests/publish.service.dependencies.spec.ts`: Core graph present, Core `404`, Core `400`; the Core publication request is the same in each. Verify the spec is green.
- [ ] 3.3 Admin check with the user, without probing Core: with the debug line from 2.3 enabled on the user's environment, the user publishes an application from a Core administrator account and from a normal account, and sends the log lines. Verify that the administrator case logs the `400` reason and the normal case logs no fallback. Record the result in `design.md` "Risks" and drop the item from "Prerequisites" in `proposal.md`.

## 4. Spec and docs

- [ ] 4.1 `npm run validate:specs` and `openspec validate use-core-list-dependencies-in-publish-plan --strict` pass; `npm run spec:impact` lists no spec this change breaks. Verify the commands exit 0.
- [ ] 4.2 Run the Existing-spec conformance review of the `code-review-and-quality` skill over the diff, since it touches `application-publish-dependencies`, `publish-dependencies-api` and `org-unit-application-dependencies`. Verify the report has no blocking finding.
- [ ] 4.3 `npm run validate:docs`; update `apps/chat-api/README.md` only if it describes where the publish dependencies come from. Verify the command exits 0.

## Follow-ups (not tasks of this change)

The GET list, the org-unit copy and share go back on the table when DIAL Core lists folders or says what kind of reference an edge is. This is recorded in `design.md` "Decisions" 1 and is not tracked as a checkbox here.
