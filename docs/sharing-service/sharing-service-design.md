# Sharing as a DIAL Application

**Status:** Proposal, now folded into [DIAL Core v2](../core-v2/core-v2-design.md) as phase 1 of its proposal B. Nothing in this document is implemented.
**Updated:** 2026-11-30
**Components:** a new DIAL application `dial-sharing` (NestJS, PostgreSQL); DIAL Core: `AccessService`, `ShareController`, `InvitationService`, `ResourceOperationService`, resource controllers; DIAL Chat: `apps/chat-api/src/share/` and the shared-with-me listings
**Scope:** Moving all sharing data and logic out of DIAL Core into a separate application, and the small Core change that keeps Core the place where access is enforced
**Related:** [Sharing as an access graph in DIAL Core](../sharing-graph/sharing-graph-design.md) (same model, inside Core), [Conversation index (variant A)](../conversation-storage/conversation-index-design.md), [Conversation service (variant B)](../conversation-storage/conversation-service-design.md)

[Diagram sources and regeneration](./sharing-service-diagrams/README.md) · [Русская версия](./sharing-service-design.ru.md)

> **In Core v2.** With the hook in place, `dial-sharing` is no longer an application next to Core. Core calls it on every access to a foreign resource, so it is a part of Core that runs in another process. Proposal B of [Core v2](../core-v2/core-v2-design.md) takes that as given: sharing becomes the access module of the workspace service, in phase 1. Proposal A keeps sharing inside Core, as the [sharing graph design](../sharing-graph/sharing-graph-design.md) describes.
>
> - **Still valid:** the data model, `access/check`, the lifecycle events, the flows and the modes.
> - **No longer applies:**
>   - the application framing: the application route, identity through `/v1/user/info`, forwarding the old routes as a temporary contract.
> - **Added in proposal B:** the gateway also gets pushed invalidations, so a revoke usually takes effect faster. The 15-second TTL stays the guaranteed bound.
>
> Core v2, section 4, describes proposal B.

## 1. Decision

Sharing becomes a separate DIAL application, `dial-sharing`, built and deployed the way DIAL Scheduler is:

- one Docker image that runs as `api`, `worker` or `migrations`;
- its own PostgreSQL;
- registered in Core as an application, so clients reach it through Core's application route.

The application owns everything about sharing: invitations, grants with provenance, the access graph with dependency edges, limits, "shared with me" and "shared by me" lists, and the audit trail. The data model is the one from the [sharing graph design](../sharing-graph/sharing-graph-design.md); only its home changes.

DIAL Core keeps one job, enforcing access on every request. That needs a thin Core change, about three weeks of Java:

- the "shared" step of `AccessService` asks `dial-sharing` instead of reading per-bucket documents;
- the old share routes are forwarded to the application;
- Core reports writes, moves and deletes of shareable resources.

Without that change sharing cannot fully leave Core (section 3).

## 2. Why a separate application

- **Ownership.** The team that builds sharing UX in Node.js and TypeScript owns sharing logic and data. The Core team reviews a narrow interface, not a rewrite of `ShareService`.
- **Release cadence.** Sharing features ship without a Core release once the hook is in place.
- **Database.** Core has no relational database. The application brings its own, as the scheduler does.
- **The model is kept.** Grants, dependency edges, migration modes and the security rules come from the sharing graph design.
- **Every client keeps working.** Core stays the enforcement point, so resource URLs, the resource API and the old share API do not change.

## 3. Why Core still needs a small change

Every read and write of a resource goes through `AccessService` inside Core: files, conversations, prompts, invoking an application, a toolset call, an attachment that a model request carries. If shares live only outside Core, Core can admit a recipient in only three ways:

| Option              | How it works                                                                                                             | Core change | Verdict       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----------- | ------------- |
| **Delegated check** | Core's shared step asks the application, with a short cache                                                              | Yes, small  | **Chosen**    |
| Projection          | The application drives Core's existing share API as the users: the owner creates an invitation, the recipient accepts it | None        | Fallback only |
| Gateway             | Recipients fetch shared content from the application, which reads it as the owner                                        | None        | Rejected      |

**Projection** keeps Core's per-bucket documents as a copy of the application's data. Problems:

- background work needs the users' offline credentials. Examples: sharing an attachment added later needs the recipient to accept again; revoking one recipient means `share/discard` as that recipient. The DIAL-native on-behalf-of path issues those credentials only with an administrator's consent and only for users who enabled offline access, and it refuses per-request keys (`ExternalServiceCredentialsController.getOboCredentials`).
- Core's double storage, its check cost and its lost update on the owner document all stay (sharing graph design, section 4.6).
- A client that calls Core's share API directly creates shares the application never sees.

**Gateway** breaks everything Core runs as the recipient: invoking a shared application or toolset, or attaching a shared file to a model request. Each of these is checked against the recipient's own identity, and running them as the owner would bill the owner and leak the owner's identity to the application.

## 4. Goals and non-goals

Goals:

- All sharing data and logic in `dial-sharing`; Core keeps only enforcement.
- Resource URLs, the resource API and the old share API keep working for every client.
- Chat moves to the new API and gets indexed lists with names and timestamps, recipient lists, per-user revoke and dependency information.
- Dependency propagation: recipients of a conversation can read its attachments, including attachments added later.
- Migration from Core's documents without downtime, with rollback until the final step.

Non-goals:

- Publications, public folders, admin and global-reader rules, per-request keys and org-unit roles stay in Core.
- Conversation storage. The variants are in their own designs; section 15 notes what this design gives them.
- New subject kinds such as roles or groups. The model allows them; this design does not deliver them.

## 5. Architecture

![Architecture](./sharing-service-diagrams/01-architecture.svg)

_Source: [`sharing-service-diagrams/01-architecture.mmd`](./sharing-service-diagrams/01-architecture.mmd)_

| Component                 | Role                                                                                                                                                                                                                                           |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dial-sharing api`        | Stateless NestJS service. Public API for clients through Core's application route; internal API for Core (access check, lifecycle events, forwarded old share routes). Scales horizontally.                                                    |
| `dial-sharing worker`     | Same image. Runs jobs from a PostgreSQL queue (`pg-boss`, `SKIP LOCKED`): dependency extraction, repair, invitation expiry, backfill, reconcile, audit retention. Several replicas are safe, unlike the scheduler's single APScheduler worker. |
| `dial-sharing migrations` | One-shot schema migration job, as in the scheduler.                                                                                                                                                                                            |
| PostgreSQL                | Grants, invitations, limits, dependency edges, resource snapshots, lifecycle event inbox, audit, job queue.                                                                                                                                    |
| Core hook                 | Remote check provider with a cache, forwarding of the old share routes, lifecycle notifier, one-time export (section 9).                                                                                                                       |
| chat-api                  | A generated client for the public API, behind the existing share services (section 10).                                                                                                                                                        |

### 5.1 Identity and trust

- **Public API.** Core's application route forwards the caller's per-request key in `Api-Key`. As in DIAL Scheduler (`get_user_id` in `src/api/dependencies/auth.py`), the service resolves the caller with `GET /v1/user/info` (`userId`, `roles`, `userDisplayName`) and `GET /v1/bucket` (the encrypted bucket), and caches the result for the key's lifetime. Chat already calls the scheduler this way: `/v1/deployments/applications/{id}/route/...` in `scheduler-upstream.client.ts`.
- **Internal API.** Only Core calls it. It listens on a separate port that no ingress exposes, behind a network policy, and requires a service key. Core passes the identity it has already verified: encrypted bucket, roles and display name.
- **The service's own access to Core.** The worker reads conversation and application bodies to derive dependency edges, and reads resource metadata for lists. It uses a dedicated API key with the `global-reader` role (`access.globalReader` in Core settings), which reads every resource. That is a broad privilege: section 12 lists the alternative, where Core sends the extracted references in the event instead.
- **Buckets stay encrypted.** The service stores bucket names as they appear in URLs and compares them as opaque strings. It never needs Core's encryption key.

### 5.2 Org units and the public bucket

Org units and public folder rules stay in Core unchanged, and the service needs no knowledge of them. That works because sharing and the shared space never overlap:

- **Nothing in the public bucket can be shared.** `share/create` accepts only resources in the caller's bucket or under a URL shared with the caller with `SHARE` (spec requirement "Who may share"). `public` is nobody's bucket, so no grant can point into it. Unit roles do grant `SHARE` together with `WRITE`, but only so that moves work. `OrgUnitGrants` states it directly: "SHARE lets no one share shared-space resources". The service keeps that rule.
- **Inside a unit, roles are the only authority.**
  - A shared-space resource belongs to the nearest unit above it (`OrgUnitService.ownerOf`).
  - Its readers come from the unit's role assignments, which are claims predicates. They are checked last in the chain (`getUnitRoleAccess`).
  - Public folder rules decide only what lies under no unit.
  - Content reaches a unit by publication, with the unit's approvers, not by sharing.
- **Dependency edges stay inside the owner's bucket.**
  - A private conversation can attach a file from a unit folder, such as `files/public/Acme/Risk/report.pdf`.
  - Its recipients read that file only through the public rules or their own roles in that unit, exactly as today: Chat drops attachments outside the owner's bucket.
  - The service never creates an edge into `public`. An edge there would bypass the unit's roles and its publication approval.
- **Applications with public files.** Core refuses to share an application whose schema files are outside the sharer's bucket, public ones included (`addCustomApplicationRelatedFiles`). The service keeps that check.
- **Core does not ask the service about public resources.**
  - Unit roles are the last rule, so a unit resource the caller has no role for passes the shared step on its way there.
  - Without a filter, every read of unit content and every `permissions=true` listing of a public folder would call the service.
  - So the remote provider sends only resources in user and project buckets. For `public` and publication review buckets it answers "no shared permissions" without a call.
- **Moves across the boundary.** A unit editor may move a resource of their own into the unit's folder, because the unit role gives `WRITE` on the destination. Like any move to another bucket, that ends the source's shares and drops its edges. A move out of a unit into a private bucket starts with no grants. Moves inside the shared space are checked by `requireSameUnit` and do not concern the service, so the notifier skips events whose source and destination are both in `public`.
- **The subject is the initiator.** An application acting for B reads what is shared with B, because Core sends the initiator bucket, as the spec requires. Unit roles work the same way: an application reads through its user's roles.

**Sharing with an org unit later.** The model allows subjects other than buckets (section 4), but granting to "members of unit X" needs more from Core:

- Only Core evaluates role assignments against the caller's claims, so each check would have to carry the keys of the units where the caller holds a role.
- It needs decisions on whether child units are included (unit roles do not reach them) and which roles count.
- It needs a decision on how it relates to publishing into the unit, which has approval.

It is not in this design's scope (open question 10).

### 5.3 Publications

Publications stay in Core. They touch the service in four places:

- **Who may publish.** Core requires `READ` on every source, not ownership (spec requirement "Publication source and target access").
  - In `remote` mode that check goes through the service like any other read. So whoever can read a shared conversation can propose it for publication, together with its attachments once dependency edges make them readable.
  - That matches today: Chat already shares the attachments explicitly. The review by an admin or the unit's approvers is the gate.
  - Chat itself publishes only from the caller's own bucket (`conversation-publish.service.ts`).
- **A publication is a copy.** Approval copies the review copies to their public targets, and a copy never carries grants. The private source keeps its shares. The service needs no publication data and no events from review or public buckets.
- **Published attachments.**
  - Chat copies the own-bucket attachments into `files/public/<folder>/<conversation>/<source bucket>/…`.
  - When it reads the published conversation, it resolves the attachment URLs to that folder (`publish-target.util.ts`). The stored URLs still point into the author's bucket.
  - The service must not "help" here. An edge from a public conversation to a private file would hand the file to every reader of the public folder without review. Edges only ever start in the owner's bucket.
- **Review copies** live in review buckets (`<author bucket>publications/<id>/`) and are readable by the author, admins and unit approvers. Nothing there can be shared, so Core does not ask the service about them (section 5.2).

Publications do not move to the service. They are about the public bucket: folder rules, unit approvals and review buckets, which Core checks on every read. Moving them would need Core to delegate public access as well, a much larger hook than the shared step.

### 5.4 Conversation API

Core's conversation API does not change: `/v1/conversations/<bucket>/<path>`, metadata listings, move and copy stay as they are, and so do Chat's conversation endpoints. What changes is around them:

- **Reads and writes of a shared conversation** are checked through the service. B's `GET` needs `READ`; a `PUT` from a client that holds `WRITE` needs `WRITE`. Shares from Chat stay view-only.
- **Event volume.** chat-api writes a conversation several times per message: the pending placeholder, the final message, the title. Each write is an `UPDATED` event. Most conversations are shared with nobody, and for them the events cost almost nothing:
  - the service drops an event whose URL no grant covers, after one indexed prefix lookup on `share_grant` for the owner bucket: no job, no body read;
  - jobs are coalesced per URL (a `pg-boss` singleton key with a few seconds' delay), so one message turns into one extraction;
  - Core sends `UPDATED` only for types that have a dependency extractor, conversations and applications. It sends `MOVED` and `DELETED` for every shareable type, and nothing for copies.
- **Edges exist before the first read.**
  - Creating an invitation extracts the edges of each shared conversation and application at once, with one body read using the indexer key, and enqueues the items under a shared folder.
  - So a recipient who opens the share right after accepting can read the attachments.
  - Under a shared folder, attachments answer `403` until the folder's job finishes.
- **Renames are moves** because the title is in the path. The `MOVED` event rewrites the grants and the snapshot, so "shared with me" shows the new name.
- **Shared-with-me lists.** chat-api's conversation listing reads `GET /v1/shares?with=me&type=CONVERSATION` instead of `share/list` plus metadata per item. Name, owner, permissions, and shared and updated times come from snapshots that `UPDATED` and `MOVED` events keep current.
- **Project conversations** remain open question 8.

## 6. Data model

![Data model](./sharing-service-diagrams/03-data-model.svg)

_Source: [`sharing-service-diagrams/03-data-model.mmd`](./sharing-service-diagrams/03-data-model.mmd)_

The grant, dependency, invitation, acceptance and limit tables are the ones in section 6.3 of the sharing graph design, with the same indexes. That includes the prefix index for folder grants and moves. New tables:

- `resource_snapshot`: URL, type, owner bucket, display name, ETag, `updated_at`, `deleted_at`. Lists read names and timestamps from here instead of reading metadata for every item, as `share/list` does today.
- `lifecycle_event`: the inbox of Core events, keyed by `event_id`, so a redelivered event is processed once.
- `audit_event`: who created, accepted, revoked or discarded what, and when.
- The `pg-boss` schema for jobs.

Permission rules do not change: a grant on a folder covers everything under it; dependency edges give READ only, inside the owner's bucket, to depth 2; `SHARE` never comes through a dependency.

## 7. API

### 7.1 Public API

Clients reach it through Core: `/v1/deployments/applications/dial_sharing/route/v1/...`. It is described by OpenAPI, and chat-api uses a client generated from it.

| Method and path                                | Purpose                                                                    |
| ---------------------------------------------- | -------------------------------------------------------------------------- |
| `POST /v1/invitations`                         | Create an invitation: resources, permissions, optional TTL                 |
| `GET /v1/invitations/{id}`                     | Invitation details for the accept screen                                   |
| `POST /v1/invitations/{id}/accept`             | Accept; returns the shared resources (Core's accept returns an empty body) |
| `DELETE /v1/invitations/{id}`                  | Withdraw an invitation                                                     |
| `GET /v1/shares?with=me\|others&type=&cursor=` | Indexed lists with name, owner, permissions, shared and updated times      |
| `GET /v1/shares/recipients?url=`               | Recipients of an owned resource                                            |
| `POST /v1/shares/revoke`                       | Revoke for all recipients or for the listed ones                           |
| `POST /v1/shares/discard`                      | Remove resources shared with the caller                                    |
| `GET /v1/shares/dependencies?url=`             | What recipients of a resource can read through dependency edges            |

### 7.2 Internal API

| Method and path                        | Caller and purpose                                                                                                                                                        |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /internal/v1/access/check`       | Core's shared step. Batch: subject plus resource URLs, answer is URL → permissions                                                                                        |
| `POST /internal/v1/resources/events`   | Core's lifecycle notifier. Batch of `{eventId, kind, url, toUrl, etag, type}`, where `kind` is `UPDATED`, `MOVED` or `DELETED`                                            |
| `POST /internal/v1/legacy/{operation}` | Core forwarding the old routes: `share/create`, `list`, `revoke`, `discard`, `copy`, and invitation get, accept and delete. Responses keep Core's formats and error texts |

## 8. Main flows

### 8.1 Access check

![Access check](./sharing-service-diagrams/02-access-check.svg)

_Source: [`sharing-service-diagrams/02-access-check.mmd`](./sharing-service-diagrams/02-access-check.mmd)_

- Own buckets, admins, global readers, per-request keys and public folder rules are decided before the shared step, as today. Org-unit roles come after it, so Core filters before the call: only resources in user and project buckets go to the service (section 5.2).
- Core batches the URLs of one request into one call. The service answers from indexed queries: grants on the URL and its ancestors, then dependency edges.
- Core caches answers per subject and URL: 15 seconds for a positive answer, 5 seconds for an empty one. A revoke therefore takes effect within the positive TTL. Push invalidation can come later (open question 4).
- A timeout (200 ms), an error or an open circuit breaker means no shared permissions: fail closed. Own resources are never affected.

### 8.2 Create and accept

![Create and accept](./sharing-service-diagrams/04-create-accept.svg)

_Source: [`sharing-service-diagrams/04-create-accept.mmd`](./sharing-service-diagrams/04-create-accept.mmd)_

- Create checks that every resource is in the caller's bucket or covered by the caller's `SHARE` grant. Limits and invitation TTL come from the service's role configuration, which replaces `roles.<role>.share.<TYPE>` in Core settings.
- Accept is one transaction: lock the invitation, check expiry, the recipient's own bucket and the limits, then insert the grants with provenance, the acceptance and the audit rows. The limit counter cannot lose updates the way Core's owner document can.
- After the accept, the recipient reads the owner's resources by their ordinary Core URLs.

### 8.3 Lifecycle events

![Lifecycle events](./sharing-service-diagrams/05-lifecycle.svg)

_Source: [`sharing-service-diagrams/05-lifecycle.mmd`](./sharing-service-diagrams/05-lifecycle.mmd)_

- **Updated conversation or application.** If a grant covers the source (section 5.4), the worker reads the body and replaces the source's dependency edges. For a conversation those are the `files/` URLs of message attachments, stage attachments and citation sources in the owner's bucket, the same set Chat collects today (`collectConversationResourceUrls`). For an application they are the files its type schema points to, plus its `dial-prompt` skills and icon.
- **Move.** Chat renames a conversation by moving it, because the title is part of the path, so moves are frequent. Within one bucket, grants, edges, invitation resources and snapshots under the old URL or prefix are rewritten in one transaction. A move to another bucket, a unit folder included, removes them instead, as Core does today.
- **Copy.** Core sends no event: a copy never carries grants and belongs to whoever made it. Core's `share/copy` route, which does copy recipients, is forwarded separately.
- **Delete.** Grants, edges and pending invitation resources of the URL or prefix are removed.
- **Delivery.** Core delivers events at least once and the inbox drops duplicates. A lost event is repaired by the reconcile job, which checks the URLs that grants point to. A missing edge denies access, so lag fails closed.

## 9. Core changes

| Change                | Content                                                                                                                                                                                                                                                                                    | Rough size |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| Share access provider | A `ShareAccessProvider` interface for the shared step. `legacy` is today's code. `remote` is a Vert.x HTTP client with batching, a Caffeine cache, a timeout, a circuit breaker and metrics; it sends only resources in user and project buckets. `shadow` runs both and logs differences. | 1 week     |
| Route forwarding      | In `remote` mode, `ShareController` and the invitation routes forward to the internal API with the verified caller. In `mirror` mode they also send each completed operation to the service.                                                                                               | 3–4 days   |
| Lifecycle notifier    | After a successful write of a conversation or application, and after a move or delete of any shareable resource, put an event in a durable Redis stream and deliver it with retries. Built as a generic feed with per-subscriber type filters (section 15).                                | 1 week     |
| Export                | A one-time, admin-only export of all `shared_by_me`, `shared_with_me` and invitation documents in the service's format, for the backfill.                                                                                                                                                  | 2–3 days   |

Settings:

```json
"sharing": {
  "provider": "legacy",
  "remote": {
    "endpoint": "http://dial-sharing-api.dial-sharing:5001",
    "key": "<secret>",
    "timeoutMs": 200,
    "cacheTtlMs": 15000,
    "negativeCacheTtlMs": 5000
  },
  "events": { "enabled": false }
}
```

Together that is about three weeks of Core work plus review, against two to three months for the graph inside Core. These are judgements from the size of the code involved, not measurements.

## 10. Chat changes

- **Nothing is required for the move itself.** Until the cutover chat-api keeps calling Core's share API, and in `remote` mode Core forwards those calls.
- **The new API.** A generated client sits behind `ShareInvitationService` and `ShareManagementService`. The BFF endpoints (`POST /api/v1/share`, `GET` and `DELETE /api/v1/share/invitations/:invitationId`, `POST /api/v1/share/discard`, `GET /api/v1/share/recipients`, `POST /api/v1/share/revoke`) keep their contracts. New settings: `SHARING_APP_ID` for the route, and a switch between the old and the new API.
- **Lists.** The shared-with-me parts of the conversation, prompt, project and catalog listings read `GET /v1/shares?with=me` with names and timestamps, instead of `share/list` plus metadata per item.
- **After `remote-only`:**
  - delete the attachment collection in `share-resource.util.ts`;
  - allow folder shares;
  - add per-user revoke to the UI;
  - show what a share includes through dependency edges.

## 11. Stack, repository and deployment

- **Stack:** NestJS 11 and TypeScript, the same as chat-api; PostgreSQL 15 or later; Drizzle ORM with SQL migrations kept in the repository; `pg-boss` for jobs; OpenTelemetry; Testcontainers for database tests.
- **Repository:** its own repository, `ai-dial-sharing`, as the scheduler has. Core depends on its internal API, so its releases must not follow Chat's. Open question 5 covers starting it in this monorepo instead.
- **Deployment:** the same shape as the scheduler:
  - `SERVICE=api|worker|migrations`;
  - health and readiness probes;
  - the scheduler's database authentication modes (`password`, `connection-string`, `gcp_iam`, `azure_entra`);
  - an application definition `dial_sharing` with one route, `app_identity`, and `forward_auth_token: false`;
  - the indexer API key with the `global-reader` role.
- **Configuration:** `DIAL_URL`, `DIAL_API_KEY` (indexer), `INTERNAL_API_KEY`, `PORT`, `INTERNAL_PORT`, the `DB_*` variables, `SHARING_LIMITS` (per role and resource type: maximum accepted users and invitation TTL), `DEPENDENCIES_ENABLED`, `DEPENDENCY_MAX_DEPTH`.

## 12. Consistency, failures and security

- **Revoke latency** is bounded by the positive cache TTL in Core (15 seconds by default).
- **Service down:** shared resources return `403` (fail closed); share operations return `503`; own resources work as usual. That makes `dial-sharing` part of the read path for shared content, so it needs an availability target close to Core's.
- **Events** are idempotent by `event_id` and ordered per URL by Core's event sequence. A move arriving before an older update of the same URL is resolved by ETag.
- **Indexer privilege.** A key that reads every resource is the main new risk. Mitigations: the key lives only in the worker, it is rotated, every read is audited, and network access is limited. Alternative: Core extracts the references and sends them in the event. That needs no global reader, but puts the extraction rules back into Java.
- **Dependency rules** come from the sharing graph design: READ only, same bucket only, depth 2, and a missing edge denies.
- **Audit:** every grant change records actor, action, resource, subject and time.

## 13. Migration

![Migration](./sharing-service-diagrams/06-migration.svg)

_Source: [`sharing-service-diagrams/06-migration.mmd`](./sharing-service-diagrams/06-migration.mmd)_

- `mirror`:
  - Core still decides and writes its documents;
  - every completed share operation and every lifecycle event also goes to the service;
  - the export fills the service with existing shares;
  - a reconcile report compares the two.
- `shadow`: Core runs both checks and logs differences; the documents decide.
- `remote`:
  - the service decides and serves the share routes;
  - Core still writes documents for operations that arrive through the old routes;
  - features the documents cannot hold stay off: dependency propagation, per-user revoke, folder shares from Chat;
  - rollback to `shadow` is a setting change, because the documents are still complete.
- `remote-only`: document writes stop, the documents are deleted after a retention period, and the new features are switched on. From here, rollback means restoring the service database, not going back to documents.

## 14. Plan

![Plan](./sharing-service-diagrams/07-plan.svg)

_Source: [`sharing-service-diagrams/07-plan.mmd`](./sharing-service-diagrams/07-plan.mmd)_

| Phase | Content                                                                                                                              | Rough effort |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| 0     | Core OpenSpec change for the hook agreed; service skeleton (three services, probes, database authentication); application definition | 2 weeks      |
| 1     | Data model, public API, internal check and events API, tests                                                                         | 3 weeks      |
| 1c    | Core: check provider, route forwarding, lifecycle notifier, export (Core team, in parallel with phase 1)                             | 3 weeks      |
| 2     | `mirror` intake, backfill from the export, reconcile report                                                                          | 2 weeks      |
| 3     | `shadow` in staging, then production; fix mismatches                                                                                 | 2 weeks      |
| 4     | Cutover to `remote`; chat-api on the new API and lists from the service                                                              | 2 weeks      |
| 5     | `remote-only`: dependency propagation, per-user revoke, folder shares; Chat drops client-side attachment sharing; document cleanup   | 3 weeks      |

That is about 14 weeks of calendar time for one Node.js engineer full time and one Core engineer for about three weeks. These are rough judgements, not measurements.

## 15. Relation to other designs

- **Sharing graph in Core.** The same model and rules. This design changes where they live and replaces two to three months of Core work with a thin hook. If the Core team prefers to own sharing, the graph design still applies as written.
- **Conversation storage.** The lifecycle notifier should be a generic resource event feed with several subscribers and a type filter per subscriber, not a channel only for sharing.
  - **Variant A** (conversation index) is then a second subscriber that needs `UPDATED` for every conversation, while `dial-sharing` keeps its filter. PostgreSQL next to Core is already there.
  - **Variant B** (conversation service) takes conversations out of Core, so Core no longer checks them, and the conversation service becomes a second enforcement point:
    - it calls the same `POST /internal/v1/access/check` with the initiator bucket and sends its own lifecycle events;
    - attachments stay in Core's files, and Core's check of `files/A/…` still finds `READ` through edges from `conversations/A/…`, because the graph is keyed by URL, not by where the bytes live;
    - the internal API then needs one key per caller: Core and the conversation service.
  - Either way, sharing is not rebuilt next to the conversation store.

## 16. Open questions

1. Will the Core team accept the hook: check provider, route forwarding, lifecycle events and export? Who owns it there?
2. Indexer privilege: a `global-reader` key, or references extracted by Core and sent in events?
3. Does `GET /v1/bucket` with the per-request key of an application route return the caller's own bucket in every deployment? The code builds it from the caller (`BucketBuilder.buildUserBucket`); this needs confirming in phase 0.
4. Is a 15-second revoke delay acceptable, or does Core need push invalidation from the service?
5. Own repository, or a new app in this monorepo first? The monorepo gives chat-api's NestJS setup and OpenAPI client generation for free, but ties releases to Chat.
6. Who manages the sharing limits once they move out of Core settings: DIAL Admin, or the service's configuration?
7. How long do the forwarded old share routes stay? Only Chat and `ai-dial-typescript-sdk` reference them among the local DIAL repositories, but customers may have their own clients.
8. Project sharing (`PROJECT`) and project-key subjects (`Keys/<project>/`): confirm their semantics before the backfill.
9. Fail closed when the service is down is the safe default. Does any deployment need fail open for a short outage instead?
10. Sharing with an org unit or a role as the subject: Core would send the caller's unit memberships with each check. Should child units count, and does it compete with publishing into the unit, which has approval?
11. Should the lifecycle notifier be a generic Core resource event feed for several subscribers (sharing, a conversation index, others), and who owns its contract?

## 17. Evidence

Read for this design, at Core `cb6a3e3a7`, DIAL Scheduler `974c48adf` and Chat `6be807153`:

- **Scheduler:**
  - application definition `documentation/deployment/scheduler_app/scheduler-app-definition.json`: one route `/.*`, `app_identity`, a `DIAL_NATIVE` external service, `forward_auth_token: false`;
  - caller identity in `src/api/dependencies/auth.py`;
  - on-behalf-of calls in `src/lib/clients/dial_client.py`;
  - the three-service image and the single-worker constraint in `documentation/deployment/deployment.md`.
- **Core:**
  - `ExternalServiceCredentialsController.getOboCredentials`: no per-request keys, `app_identity` check, administrator consent and the owner's offline credentials for `DIAL_NATIVE`;
  - `UserInfoController` (`roles`, `userId`, `userDisplayName`, `project`);
  - `BucketController`;
  - `AccessService` and its `globalReader` rules;
  - `ShareController.revokeSharedResources` and `InvitationService.acceptInvitation`;
  - org units: `OrgUnitGrants` (roles decide inside a unit, `SHARE` comes with `WRITE` only for moves), `OrgUnitService.ownerOf` and `CONTENT_TYPES`, `OrgUnitSubjects`, `AccessService.getUnitRoleAccess` and `getPublicAccess`;
  - moves across the boundary: `ResourceOperationController` (`requireSameUnit`, `checkSharedCopy`);
  - spec `openspec/specs/resource-access-control/spec.md`: "Who may share", "Public bucket readable under folder rules", "Move permissions and surviving access", "Publication source and target access", "Review bucket access", "Approving a publication".
- **Chat:**
  - `apps/chat-api/src/scheduled-tasks/scheduler-upstream.client.ts` (route URL);
  - `apps/chat-api/src/share/share.controller.ts`;
  - `apps/chat-api/src/share/utils/share-resource.util.ts`;
  - publishing: `apps/chat-api/src/conversations/conversation-publish.service.ts`, `conversation-publish-attachments.service.ts` (`collectOwnedAttachmentRefs`), `apps/chat-api/src/publish/publish-target.util.ts`;
  - writes per message: `apps/chat-api/src/conversations/generation/background-message.ts` and `foreground-message.ts`.
- **Other repositories:** a search of the local DIAL repositories for Core share paths found only Chat and `ai-dial-typescript-sdk` (`src/api-paths.ts`, `src/schema.ts`).
