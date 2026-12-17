# Proposal

## Why

Issue #10253. DIAL Core now answers `POST /v1/ops/resource/list-dependencies` with a graph (`roots`, `nodes`, `edges` with JSON pointers; epam/ai-dial-core#2505). The first-level dependencies of an Application are the nodes that have an edge from the root. Core evaluates the application type schema itself, with the same markers it uses when it copies the application, so the publish plan can stop re-implementing that walk. The chat's own schema walk (`schema-resource-collector.util.ts`) can drift from Core's.

Exploring the issue against Core `development` and the chat code showed that the endpoint fits **one** call site only (see Alternatives). This proposal records that narrow scope so the rest is not attempted again.

## What Changes

- The catalog publish plan (`ApplicationPublishPreparationService.plan` without `isStrict`) reads the application's first-level dependencies from the Core graph first. It keeps the edges that have at least one pointer under `/application_properties/` and whose node is an application, toolset, prompt or skill. Everything after the list (own-bucket filter, `.deps` targets, target-exists check, rewrite of references) is unchanged.
- The existing schema-based resolution stays as the fallback. It runs whenever Core cannot answer: any `400`, `403`, `404`, `5xx` or transport error, or a body without `roots`, `nodes` and `edges`.
- `@epam/ai-dial-typescript-sdk` in `apps/chat-api/package.json` moves to a version whose `listDependencies` types describe the graph answer (`0.3.9` has the older shape).
- No endpoint, DTO, OpenAPI operation, UI string or lib changes. The result a user sees when publishing is the same set of dependencies.
- **Not changed, on purpose:** `GET /api/v1/catalog/:entityType/:entityId/publish-dependencies`, the org-unit copy plan and its folder-reference checks, share, conversations, and the unsaved-form lookup. Reasons are in `design.md` "Decisions".

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `application-publish-dependencies`: adds a requirement that the dependencies to publish come from DIAL Core's dependency listing when Core can answer, with the schema-based result as the fallback, so the observable set of published dependencies does not change.

## Impact

- Code: `apps/chat-api/src/publish/dependencies/publish-dependencies.service.ts` (new best-effort method next to `getDependencies`, line 41), one call in `apps/chat-api/src/publish/application-publish-preparation.service.ts` (line 204, non-strict branch), a new resolver beside `application-dependency.resolver.ts` (the closest model), tests next to them.
- Dependency: `@epam/ai-dial-typescript-sdk` `0.3.9` to a version with the graph types. Today only `0.4.0-dev.20` (dist-tag `development`) has them.
- Runtime: needs a DIAL Core build that includes #2505. The latest tag at the time of writing, `0.51.8`, does not. An older Core answers with another shape or `404` and the fallback keeps publishing working, so no minimum Core version is raised.
- Docs: `apps/chat-api/README.md` only if it names the dependency source; `npm run validate:specs` and `npm run validate:docs` pass.
- i18n: none. RTL, accessibility, loading skeleton: not applicable (no UI).

## Alternatives considered

| Option | Verdict |
| --- | --- |
| Do nothing, wait for Core to return folders and the level of each reference | Conservative baseline. Costs nothing, gives nothing. Still the right call if the prerequisites below slip. |
| Replace every schema-based read with the graph (GET list, org-unit copy, share, conversations) | Rejected. The graph has no folders (Core drops a folder reference as unsupported), the publish-panel list shows files and folders, the org-unit folder refusal needs folders, a conversation cannot be a root, and an unsaved form has no stored URL. |
| Graph for the publish plan only, schema walk as fallback (this change) | Picked. It is the only call site where the graph carries everything needed. |

## Rollback and compatibility

Not breaking. Reverting is a code revert; the fallback path is today's behaviour. No data, API or configuration changes.

## Prerequisites and open points

- A DIAL Core release containing #2505 and an SDK release (or an accepted prerelease) with the graph types. The change cannot be merged before both are decided.
- A Core admin (`access.admin.rules`) gets `400` for an application in their own bucket, by Core's design. The fallback covers it; whether such callers publish through the chat is checked with a temporary log during implementation, see `tasks.md`.
