# Design

## Context

See `proposal.md` - Why. Current state, in the code of `apps/chat-api/src/publish`:

```
ApplicationPublishPreparationService.plan(scope, isStrict)
  isStrict = false  <- catalog publish (prepare)
  isStrict = true   <- org-unit copy
        |
        v
PublishDependenciesService.getDependencies / getDependenciesStrict
        |
        v
ApplicationDependencyResolver.resolve        GET the application, fetch its schema,
        |                                    walk dial:resource markers
        v
found -> hasFolderDependency(found)          used by org-unit copy only
      -> selectPublishableDependencies(found, bucket)
              keeps application / toolset / prompt / skill in the caller's bucket,
              drops every `file`
```

`stage` later rewrites the references in `application_properties` with `replaceSchemaResources`, which walks the same schema and matches by percent-decoded id. So the rewrite only reaches values under `application_properties`.

Facts about DIAL Core's answer that shape the design (read in Core `development`, `docs/dependency-list.md` and `server/.../service/dependency`):

- Roots must be Applications. A folder reference is classified `UNSUPPORTED` and leaves no node or edge. A reference Core cannot read or find leaves none either.
- A Core admin (`access.admin.rules`) may only name roots in `public/` and `platform/`; anything else is `400`.
- Edges carry `pointers` into the normalized entity (`/application_properties/...`, `/dependencies/0`, `/interceptors/0`, `/icon_url`, `/catalog_properties/...`, `/application_type_schema_id`).
- Node `url` keeps the bucket in the same encrypted form the chat already uses in resource URLs; `url` is `null` for entities defined only in `aidial.config.json`.
- The endpoint is `x-preview`; the answer changed shape on the same path.

## Goals / Non-Goals

**Goals:**
- The publish plan lists the same dependencies as before, taken from Core's evaluation of the schema, and avoids reading the application and the schema when it has nothing to publish with it.
- Any Core refusal or surprise leaves publishing exactly as it works today.

**Non-Goals:**
- Replacing the schema walk anywhere else (GET list, org-unit copy, share, conversations, unsaved form values).
- Detecting folders from the graph, or showing graph nodes (models, interceptors, schemas) anywhere.
- Raising the documented minimum Core version.

## Decisions

### 1. Scope is the non-strict publish plan only

`plan(scope)` without `isStrict` is the one call site where the graph is enough: it drops every `file`, never reads `hasFolderReference`, and needs only application, toolset, prompt and skill. The other candidates fail on a fact above:

| Site | Why the graph cannot serve it |
| --- | --- |
| `GET .../publish-dependencies` | The publish panel shows files and folders (`isFolder` in `mapResourceDependencyDto`); the graph has no folders and would add `dial:file` files that `publish-dependencies-api` says are never dependencies. |
| Org-unit copy (`plan(scope, true)`, `hasFolderInCopiedApplications`) | `folderReferenceNeedsRequest` in `org-unit-application-dependencies` needs to know about folders, in the application and in the dependencies it copies. |
| Share, unsaved form | Share lists folders to grant them; a form has no stored URL to name as a root. |
| Conversations | A conversation cannot be a root. |

Alternative: one resolver behind `DependencyResolver` for every flow. Rejected: it changes the GET list and the org-unit checks (a regression), and it makes a single failure mode (folders) leak into every flow.

### 2. Only edges that the rewrite can reach count

An edge is a first-level dependency when, from the root, it has at least one pointer starting with `/application_properties/`, and its node is an application, toolset, prompt or skill. The root itself (an application may name itself) is skipped, as is any node without a `url`.

Why: `replaceSchemaResources` rewrites only values under `application_properties`. Core also follows `dependencies`, `interceptors`, `icon_url` and `catalog_properties`. Taking those edges would copy a dependency to `.deps` while the application keeps pointing at the original, which is worse than today. The pointer filter keeps plan and rewrite consistent and reproduces today's reach. The icon is handled by the existing icon path, and a dependency named only in `dependencies` was never published by the chat.

Alternative: take every first-level edge and extend the rewrite to the other fields. Rejected: new behaviour, not part of #10253's goal, and it needs its own spec.

### 3. Mapping reuses the existing helpers

Each kept node's `url` goes through `collectDependencies` (`publish-dependency.util.ts`): it already yields `{ id, name, version, type, location }`, drops other kinds by URL prefix, drops the public bucket and de-duplicates. `selectPublishableDependencies` then keeps the caller's bucket and drops files, as today. Nothing new is invented for naming or versions.

### 4. Fallback is total, and logged

A new resolver beside `application-dependency.resolver.ts` calls Core and throws a typed error carrying the reason when it gets anything but a usable graph (the service rule "never return `null` from a service method" in `apps/chat-api/AGENTS.md` §4 applies, so there is no `undefined` result). A new best-effort method on `PublishDependenciesService`, next to `getDependencies`, catches every error of the graph path, logs the reason and calls `getDependencies` as before. "Unusable" is: HTTP `400`, `403`, `404`, `413`, `5xx`, a thrown transport error, or a `200` body missing any of `roots`, `nodes`, `edges` or holding a root index that is not in `nodes`. An empty `edges` for a valid graph is a real answer: the application has no dependencies.

The reason is logged through `Logger` without token, URL values or body: `debug` for the expected refusals (`400`, `403`, `404`), `warn` for a shape mismatch, `5xx` or a transport error. This doubles as the way to learn what Core answers an admin (task 3.2) without probing Core.

Alternative: fall back only on `404` and shape. Rejected: a Core admin gets `400` for their own bucket by design, and limits give `400` too.

### 5. Calling Core

Through the shared `DialClientService` and the typed SDK method `listDependencies` with the caller's bearer token (see `apps/chat-api/AGENTS.md`), one root per call, the application's URL in the form the plan already has (`applications/{bucket}/{path}`, encoded with `encodeDialResourcePath`). No new HTTP client, no `fetch`, no `process.env`.

### 6. SDK

`@epam/ai-dial-typescript-sdk` is the only dependency change. `0.3.9` (`latest`) types the answer as the flat `DependencyListResponse`; `0.4.0-dev.20` (tag `development`) types it as `DependencyGraphResponse`. The bump itself is a prerequisite task: see Open Questions.

## Risks / Trade-offs

- **[Core release not out]** #2505 is merged but not in tag `0.51.8` → the change is not merged until a Core build with it and an SDK decision exist; until then the fallback is the whole behaviour.
- **[Silent omission]** Core leaves out a reference the caller cannot read or that does not exist. Before, such a reference was listed and went into the publication request, and what followed was whatever Core answered for a source it could not read (not verified here). Now it is simply not listed, the other dependencies are published, and the reference in the published application stays as stored. → Covered by a scenario in the spec; the implementation checks the old outcome with a test before it is accepted (task 2.4).
- **[Preview endpoint]** `x-preview` and a changed answer on the same path → shape check in decision 4, plus the SDK type change fails the build if the shape moves again.
- **[Two sources of truth]** The schema walk stays for GET, org-unit, share and the fallback, so drift between the two is possible → the plan tests run the same fixtures through both paths and compare, so a difference fails a test.
- **[Admin callers]** A Core admin with an application in their own bucket gets `400` and so always takes the fallback. No loss, no gain for them.

## Migration Plan

No data or configuration migration. Roll out with the SDK bump and the new method together. Rollback: revert the commit; the plan returns to the schema walk. If the Core side misbehaves in production, the fallback can be forced by an environment toggle only if the team asks for one; none is added by default (no new env variable).

## Open Questions

- Which SDK version ships? Waiting for a release with the graph types, or accepting `0.4.0-dev.*` in `apps/chat-api/package.json`. This decides task 1.1 only.
