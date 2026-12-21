# DIAL Core v2: PostgreSQL for User Resources

**Status:** Sketch for discussion. Nothing in this document is implemented or agreed with the Core team.
**Updated:** 2026-12-17
**Short version:** [core-v2-design.md](./core-v2-design.md)
**Components:** DIAL Core (Java, Vert.x), PostgreSQL (new), in proposal B a new workspace service (TypeScript on Bun), DIAL Chat (`apps/chat-api`, unchanged at cutover)
**Scope:** Why DIAL Core needs a database for users' resources, two ways to get there, and how Vert.x and Bun compare for the part that moves
**Related:** [Sharing graph in Core](../sharing-graph/sharing-graph-design.md) (phase 1 of proposal A), [Sharing as a DIAL application](../sharing-service/sharing-service-design.md) (phase 1 of proposal B), [Conversation service, variant B](../conversation-storage/conversation-service-design.md) (the conversation data model in both), [Conversation index, variant A](../conversation-storage/conversation-index-design.md)

[Diagram sources and regeneration](./core-v2-diagrams/README.md)

## 1. Summary

DIAL Core keeps every user resource as a blob with a Redis write-behind cache and lists it by prefix scan. Conversation lists, search, sharing and publications all need queries, indexes and transactions, which that store cannot give (section 2). Both proposals put users' resources and the collaboration data into PostgreSQL, keep the v1 API unchanged for every client, and move one resource type at a time behind a setting that can roll back.

If slow conversation lists are the only urgent problem, a conversation index in chat-api is far cheaper than either proposal (section 2.1).

|                   | Proposal A: PostgreSQL inside Core                                                                                             | Proposal B: workspace service on Bun next to Core                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Shape             | Core stays one Java service. A store seam under `ResourceService` and the collaboration services moves each type to PostgreSQL | Core becomes a Java gateway. A new TypeScript service on Bun owns resources, access, sharing, publications, org units and notifications |
| Who builds it     | Core team, Java                                                                                                                | Chat team, TypeScript, with a Core engineer at half time                                                                                |
| Business logic    | Stays; only the storage of each moved type changes                                                                             | About 20,600 lines of Java rewritten in TypeScript                                                                                      |
| First value       | About 5 months for the sharing graph, about 6 for conversation lists and search in Chat                                        | About 6.5 months for sharing, about 14 for conversation lists and search in Chat                                                        |
| Duration and team | About 11 months, two Core engineers, plus one month of Chat work                                                               | About 21 months, three TypeScript engineers and half a Core engineer, plus one month of Chat work                                       |
| Work              | About 23 person-months                                                                                                         | About 75 person-months                                                                                                                  |
| Ends with         | Core with a database, still one large service                                                                                  | Two deployables with four permanent contracts between them                                                                              |

**Recommendation:** proposal A, if the Core team can staff it. It takes about a third of the work, it carries no new runtime or contract, and its migration order can follow product value. Proposal B is the choice when the Core team cannot, and the Chat team takes ownership of users' data. Proposal A does not close that door: once the data is in PostgreSQL behind store interfaces, a later split is a move of code, not of data (section 8).

Runtime performance does not decide between them (section 6). The data plane stays on Vert.x in both. For the part that moves, public benchmarks do not show which proposal would be faster: proposal A uses JDBC on Vert.x, which none of them measures.

"Core v2" names the product generation, not the API version. The API stays `/v1`, plus the `/v2/skills` and `/v2/projects` routes Core already has.

## 2. Why a database

What the code shows, at Core `development` `0dafd23a3` (16 December 2026) and Chat `9db7584ae`:

- **Listing is expensive and slow.**
  - Core's metadata listing returns what is in the blob key and its metadata: the last path segment as `name`, `updatedAt` and `author`. The title, model and last activity of a conversation are only in its body.
  - A page holds at most 1000 items in key order, not activity order, so there is no "most recent first" pagination, and Chat requests the whole list.
  - To show the sidebar, chat-api walks every page of the user's bucket and the public bucket, requests the shared-with-me list, reads three `.client_data/` files, merges and sorts in memory.
  - An unknown title costs a full body read: gzip JSON of up to 64 MiB for one `name` field, 25 per call. The title cache lives in each pod's memory for 5 minutes.
  - Sorting is wrong in places: `updatedAt` changes on any write, including an LLM rename; a published copy carries the copy time.
  - Core has no search. Chat filters titles in the browser, which works only because it loads the complete list. Message text cannot be searched without reading bodies.
- **The title lives in the path.** New conversations are stored as `{deployment}__{title}`, truncated to the file-name limit. A rename changes only the body, so the path cannot be trusted, which is why bodies are read. A display name independent of the path has nowhere to live.
- **Sharing is documents without transactions** ([sharing graph design](../sharing-graph/sharing-graph-design.md), section 4.6).
  - Each grant is stored twice, in the recipient's `shared_with_me` and the owner's `shared_by_me`. They are written in separate steps under different Redis bucket locks, so a failure between steps leaves them inconsistent, and concurrent revoke, discard and create can lose updates.
  - A check on a foreign resource parses the caller's whole `shared_with_me` document. Every accept and revoke rewrites whole documents, so the cost grows with the number of shares.
  - Provenance is not recorded: a reshare looks like a direct recipient, and a grant cannot be revoked from one user.
  - Core does not follow conversation attachments. Chat collects them at share time, so attachments added later return `403` to recipients.
  - A move rewrites the owner's document, every recipient's document and the invitations in separate steps. A share can only target a bucket, never a role, group or org unit.
- **An index outside Core has to reconcile.** Core has no change feed: `POST /v1/ops/resource/subscribe` works only with the caller's token and only for named resources, so an outside index cannot listen. The scheduler, Core's publication copy and older clients write without going through chat-api.
- **Writes reach blob storage late.** `ResourceService` keeps resources up to 1 MiB in Redis and writes them to blob storage after `resources.syncDelay` (120 s), checked every `syncPeriod` (60 s). Reading blob storage directly can return a stale version, so any copy of the data has to go through Core.
- **One store serves everything.** `ResourceService` serves 42 resource types (`ResourceTypes.java`): user content, sharing documents, org units, limit counters, per-request keys, config entities and more.

The first three need indexes, queries and transactions; the last three make a copy of the data outside Core hard to keep correct. Each earlier design (the conversation index, the sharing graph, the sharing service) built a database next to Core and a bridge back into it. The common fix is a database under the resources themselves.

### 2.1 The cheaper alternative: an index for conversation lists

The [conversation index](../conversation-storage/conversation-index-design.md) (variant A) keeps Core as it is and adds an optional PostgreSQL index to chat-api.

|                                    | Conversation index                                                     | Proposals A and B                    |
| ---------------------------------- | ---------------------------------------------------------------------- | ------------------------------------ |
| Effort                             | Four to six weeks for one engineer, phases 0–3, including the frontend | 23 or 75 person-months               |
| Core changes                       | None                                                                   | Large                                |
| Ordering, pagination, title search | Own conversations only; public and shared stay separate lists          | All conversations                    |
| Message search                     | No                                                                     | Title and the first part of the text |
| Sharing, publications              | Unchanged                                                              | Transactions and queries             |
| Writes outside chat-api            | Visible after a reconcile, about 10 minutes by default                 | Visible at once                      |
| PostgreSQL                         | Optional                                                               | Mandatory                            |

It is the right choice if slow lists are the only urgent problem. It is thrown away if A or B follows.

## 3. What both proposals share

### 3.1 Where data lives after the migration

| Data                                                                                  | Today                                                                | After the migration                                                  |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Conversations, prompts, applications and toolsets in user buckets, skills, projects   | Blob documents, those up to 1 MiB cached in Redis with write-behind  | PostgreSQL rows: the stored body plus columns for listing and search |
| File metadata                                                                         | Blob object metadata                                                 | PostgreSQL rows pointing at the existing objects                     |
| File bytes, complex-resource files                                                    | Blob storage                                                         | Blob storage, unchanged                                              |
| Shares, invitations, dependency edges                                                 | Per-bucket documents (`shared_with_me`, `shared_by_me`, invitations) | PostgreSQL tables of the sharing graph                               |
| Org units, public folder rules, publications, review, notifications                   | Documents in `ResourceService`                                       | PostgreSQL tables                                                    |
| API key data, per-request keys, limits, counters, token stats, client channel, caches | Redis, some in blob storage                                          | Unchanged                                                            |
| Config store                                                                          | Blob storage and files                                               | Unchanged (open question 7)                                          |

### 3.2 Data model

- **Resources.** One table keyed by type, encrypted bucket and path, with ETag, metadata, timestamps and author.
  - The body is kept as the bytes Core stores today, compressed. For conversations and prompts these are the bytes the client sent; for applications and toolsets, the form Core writes after its own checks. The fields that listings and search need are extracted into columns.
  - Bodies up to a threshold are stored in the row. The starting point is 1 MiB, Core's `maxSizeToCache`. Larger bodies go to blob storage and the row points at them. `resources.maxSize` (64 MiB) stays the limit.
- **Conversations** take the columns of the variant B design (title, model, activity, flags, and the `search` text column) behind v1 semantics: the path is still the name, and a rename is still a move. Stable identifiers can come later as a new API (open question 10).
- **Message search** covers the title and a capped amount of text per conversation, as in variant B. Text beyond the cap is not found. The cap and the text-search language are open (open question 16).
- **ETags and conditional writes** keep v1 headers and status codes. The backfill keeps Core's ETag values, so a client holding an ETag from before the cutover can still write.
- **Listings** keep the v1 metadata format with `nextToken`, served by keyset pagination.
- **Sharing:** the tables of the [sharing graph design](../sharing-graph/sharing-graph-design.md), section 6.3, which the sharing service design reuses.
- **Org units, rules, publications, notifications:** today's documents translated into tables.
- **Outbox:** each committed change writes an outbox row in the same transaction. A poller delivers it to resource subscriptions and to internal jobs such as dependency extraction. It is not a public change feed; neither proposal adds one.

### 3.3 Migration modes

Each resource type and collaboration module goes through the same modes. Only the place of the switch differs: a Core setting per type in proposal A, the gateway's route switch in proposal B.

| Mode                             | Who decides              | What is written                                                                                                                                         | Rollback                   |
| -------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `legacy`                         | Today's code             | Old store                                                                                                                                               | none needed                |
| `dual` (A) / `mirror` (B)        | Today's code             | Old store, then the new one: a second write in A, Core's event feed in B. A backfill copies the existing data and a reconcile report counts differences | setting                    |
| `shadow`                         | Today's code             | As above. Reads also go to the new store; the results are compared and differences logged                                                               | setting                    |
| `freeze` (B only)                | Today's code, reads only | Nothing: writes to the module get `503` with `Retry-After`                                                                                              | setting                    |
| `postgres` (A) / `workspace` (B) | The new store            | New store, then the old one                                                                                                                             | setting, without data loss |
| `-only`                          | The new store            | New store only; the old data is deleted after retention                                                                                                 | restore the database       |

**Modes change by a rolling restart,** so for a few minutes pods run two neighbouring modes. Rules that keep the data correct in that time:

- **One step at a time.** Only neighbouring modes may run together. The backfill starts after every pod runs `dual` or `mirror`.
- **A, locks:** both stores stay behind the same Redis lock, `LockService`, until the old store is removed. A pod in `shadow` and a pod in `postgres` therefore never write the same resource at once, and an `If-Match` check in one is valid for the other.
- **A, half-finished writes:** in `dual`, a failed second write is logged and left to the reconcile job. From `shadow` on, a write first records a marker that names the store it writes first, and removes it after the second write. Whoever finds a marker takes the lock and copies the resource from the named store. The client gets an error if the second write fails, and may retry.
- **B, locks:** Core and the workspace share no lock, so two gateway pods in `shadow` and `workspace` could both accept a write. `freeze` sits between them in both directions. Copies between the two are asynchronous, so the next mode starts only after every pod runs `freeze` and the event feed, or the write-back on a rollback, has been fully applied. The pause lasts for two rolling restarts and that wait, normally a few minutes.
- **Listings:** today's `nextToken` is the blob provider's own marker, which the new store cannot read. From `dual` on, a token names the store that issued it, and that store answers the next page. Both stores stay readable until `-only`.

**Soak.** A type stays in `postgres` or `workspace` for at least one minor Core release, about a month at today's pace, before it moves to `-only`. The soak runs in parallel with the next phase. Only the last one adds time to the plan.

**Self-hosted installations** do not follow every release, so the old store cannot simply disappear:

- One **bridge release** can read both stores and contains the backfill for every type. It stays supported for as long as upgrades from older versions are.
- The release that removes the old store checks at startup that every type was migrated, and refuses to start otherwise. Upgrading from an older version goes through the bridge release.
- A small installation can skip the modes: stop Core, run the backfill job, start with every type in `postgres`.

### 3.4 Files

Files are the bulk of the data, so they move last and their bytes are not copied. They follow the modes above, with the old blob layout kept until the old store is gone:

1. **`dual` / `mirror`:** every new upload also gets a metadata row.
2. **Backfill:** wait for `syncDelay` plus `syncPeriod` and flush, so that no earlier file write is still only in Redis. Then index the existing objects: one row per object, pointing at the existing key.
3. **`shadow`:** compare metadata and listings. Switch only when the reconcile report is clean.
4. **`postgres` / `workspace`:** rows decide. New bytes still go to the old keys with the old blob metadata, through Core's existing file code, which also keeps its Redis cache correct. After a rollback the old code therefore finds every file, including those uploaded since the switch.
5. **`-only`:** a new key layout becomes possible, but is not needed (open question 11).

### 3.5 Compatibility

- **Kept:**
  - URLs and encrypted buckets;
  - the metadata listing format and `nextToken`;
  - ETag headers and conditional writes;
  - error codes and texts (Core's `docs/error_codes.md`);
  - the resource subscription event format;
  - size limits.
- **The suite.** Core's `*ApiTest` classes are the compatibility contract. About 39 of the 127 cover the resource side: resources, files, sharing, invitations, publications, folder rules, eleven org-unit classes, notifications, skills, projects, custom applications and their resource dependencies, toolsets and application deployment. They start Core inside the test process and some set its clock and id generator, so proposal B has to extract them before they can test another service.
- **Existing clients keep working unchanged:** Chat, `ai-dial-typescript-sdk`, DIAL Admin, applications and customer integrations.
- **Faster lists need new routes,** and Chat has to adopt them: chat-api calls the new listing and search, and the sidebar loads pages and searches on the server instead of filtering the complete list. That is about a month for one Chat engineer, after the routes exist. Both plans include it.
- **Where parity is hard:**
  - **Listing order and `nextToken` values.** PostgreSQL must sort paths by bytes (`COLLATE "C"`) to match blob order. Clients must treat the token as opaque; tests check content, not token text.
  - **Write durability.** Core acknowledges a write before blob storage has it; PostgreSQL commits first. That is stricter, and slower per write.
  - **Org-unit and publication edge cases.** `shadow` mode exists for them.

### 3.6 Common costs

- **PostgreSQL becomes mandatory** for every DIAL installation, including self-hosted ones, once the first type leaves `legacy`. This is the largest change for operators (open question 2). Support the database authentication modes DIAL Scheduler already has: `password`, `connection-string`, `gcp_iam`, `azure_entra`.
- **PostgreSQL joins the path of model calls.** Attachments, custom applications and toolsets are looked up in it, so when it is down those calls fail. It needs the availability of Core itself. Calls without any of these keep working.
- **Conversation writes cost more.** Redis write-behind merges several saves of one conversation into one blob write. PostgreSQL writes the whole body on each save. Phase 0 measures the save rate and body sizes.
- **Admin export and import** (`/v1/admin/system-export`, `system-import`) copy the `public` and `platform` buckets as blobs. They need a PostgreSQL part before a type in `public` leaves the old store.
- **Parsing large bodies.** Core parses a conversation on the Vert.x event loop when it is saved: `ResourceController.putResource` calls `validateRequestBody` before it submits the write to `AsyncTaskExecutor`. A body of up to 64 MiB blocks other requests on that loop. Phase 0 of A moves this to a virtual thread. B removes it for the moved types, but Core needs the fix until then.
- **Backups and audit get better.** Point-in-time recovery and an audit table replace blob-only storage.
- **Two implementations of each type during its migration.** Features keep landing. Rule: once a type reaches `dual` or `mirror`, a new feature for it is built on the new store, or on both with a parity test.

## 4. Proposal A: PostgreSQL inside Core

### 4.1 Shape

![Proposal A target](./core-v2-diagrams/06-in-core.svg)

_Source: [`core-v2-diagrams/06-in-core.mmd`](./core-v2-diagrams/06-in-core.mmd)_

- **Core stays one service with every route.** Controllers, the data plane and `AccessService` do not change their callers. New product APIs (conversation listing and search, share lists) are added as routes.
- **A store seam under `ResourceService`.** Its public API (`getResource`, `putResource`, `computeResource`, `deleteResource`, `getMetadata`, `copyResource`, the file upload methods) stays the one every caller uses. Inside, each `ResourceType` is served by one of two stores:
  - the legacy store: today's Redis write-behind cache and blob storage;
  - the PostgreSQL store: rows, keyset listings, transactions and the outbox.
- **`LockService` stays in front of both stores.** Some callers hold a resource lock across several calls: `ComplexResourceService`, `PublicationService`, `FileOperationService` and `CodeInterpreterService` call `lockResource` and then read and write with `lock=false`. Others hold a bucket lock. Row locks inside one store call cannot replace that. Redis locks can go later, caller by caller, once the old store is removed.
- **The setting `resources.store.<type>`** selects the mode of section 3.3 per type: `legacy`, `dual`, `shadow`, `postgres`, `postgres-only`.
- **Collaboration services get their own store interfaces,** with the documents as the legacy implementation and tables as the new one. The `GrantStore` of the [sharing graph design](../sharing-graph/sharing-graph-design.md), section 6.2, is the pattern; org units, rules, publications and notifications follow it.
- **Database access is blocking, on the threads Core already uses for blocking work.** `AsyncTaskExecutor` runs `ResourceService` calls on virtual threads (`useVirtualThreads` defaults to true), so JDBC with a connection pool fits. Core runs on Java 25, where `synchronized` no longer pins a virtual thread. The pool size becomes the limit on parallel database work. Vert.x's reactive PostgreSQL client is the alternative where a path needs it (section 6).
- **Schema migrations** run from Core at startup or as a separate job, with Flyway or Liquibase (open question 13).
- **Events.** The PostgreSQL store publishes to `ResourceTopic` from its outbox after commit, so `/v1/ops/resource/subscribe` keeps one event stream across both stores.
- **Moves across both stores** during the migration behave as they do today: separate steps under bucket locks, without a shared transaction.

### 4.2 Migration inside one process

- **Backfill goes through `ResourceService`.** It reads through the Redis cache, so it never sees a stale blob and needs no flush or export endpoint. It writes rows with Core's ETag values, each under the resource lock.
- **No temporary contracts.** Dual writes, shadow reads and the reconcile report are code inside Core. Nothing crosses a network boundary, and nothing has to be removed from another service afterwards.
- **The order is free.** `AccessService` reads grants through `GrantStore` wherever the resources live, so the sharing graph and conversations do not depend on each other. The order can follow product value.
- **The test suite runs as today.** Each `*ApiTest` runs with the type in `legacy` and in `postgres`.

### 4.3 Phases

| Phase                                       | Content                                                                                                                                                                                                                                                                                                                 | Ends with                                       | Rough effort               |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | -------------------------- |
| 0. Foundations                              | Core OpenSpec change and an ADR. PostgreSQL settings, pool, health check, schema migrations, Testcontainers in the test suite, Helm values. The store seam, the per-type setting, write markers and listing tokens (section 3.3). Outbox to `ResourceTopic`. Conversation parsing off the event loop. Load measurements | Seam in production, every type `legacy`         | 2 months                   |
| 1a. Sharing graph                           | The [sharing graph design](../sharing-graph/sharing-graph-design.md): `GrantStore`, dependency edges, per-user revoke, folder shares, indexed share lists                                                                                                                                                               | Sharing in `postgres`                           | 3 months                   |
| 1b. Conversations and prompts               | The PostgreSQL store for both types with the variant B columns. New listing and search routes. In parallel with 1a                                                                                                                                                                                                      | Both types in `postgres`                        | 3 months                   |
| Chat                                        | chat-api uses the new routes; the sidebar pages and searches on the server. After 1b                                                                                                                                                                                                                                    | Users see the new lists                         | 1 month, one Chat engineer |
| 2. Shared space                             | Org units, public folder rules, publications and review, notifications as tables. The PostgreSQL part of admin export and import                                                                                                                                                                                        | Shared space in `postgres`                      | 3 months                   |
| 3. Applications, toolsets, skills, projects | Definitions and complex-resource manifests in rows, complex-resource files in blob storage                                                                                                                                                                                                                              | All four in `postgres`                          | 2 months                   |
| 4. Files                                    | Metadata rows, indexing in place (section 3.4)                                                                                                                                                                                                                                                                          | Files in `postgres`; this is the bridge release | 2 months                   |
| Soak                                        | The last types stay in `postgres` for one more release                                                                                                                                                                                                                                                                  | Every type `postgres-only`                      | 1 month                    |
| 5. Cleanup                                  | Remove the legacy store paths and add the startup check for unmigrated data                                                                                                                                                                                                                                             | Release                                         | 1 month                    |

![Proposal A plan](./core-v2-diagrams/07-in-core-plan.svg)

_Source: [`core-v2-diagrams/07-in-core-plan.mmd`](./core-v2-diagrams/07-in-core-plan.mmd)_

That is about 11 months of calendar time for two Core engineers working in two tracks, or about 23 person-months with the Chat work. These are judgements from the size of the code involved, not measurements. They assume that each reconcile report comes out clean at the first or second attempt.

Value arrives early:

- **After phase 1a, about five months in,** attachments of a shared chat are readable without any change in Chat. Folder shares, per-user revoke and indexed share lists are available as APIs.
- **After the Chat work, about six months in,** users see lists, search and pagination from PostgreSQL.

### 4.4 What proposal A does not solve

- **Core stays one large service with two jobs.** The data plane and the resource side remain in the `server` module, about 85,500 lines.
- **The Core team builds every resource feature.** The Chat team, which writes TypeScript, can review and specify but not easily implement. New product APIs follow Core's release train.
- **Core team capacity is the bottleneck.** Two engineers for about 11 months come out of Core's roadmap.

## 5. Proposal B: workspace service on Bun next to Core

### 5.1 Shape

Core v2 splits today's Core into two deployables with one public API:

- **Gateway.** Today's Java Core, trimmed to the data plane: authentication, model, application and toolset invocation, routing and balancing, limits and budgets, the MCP proxy, the client channel, the code interpreter, the config store and the admin API. It stays on Java and Vert.x, with Redis and blob storage. It is not rewritten: it is the hot path, tuned for streaming, with Redis-native counters and keys, and it has no use for relational queries.
- **Workspace service.** A new TypeScript service on Bun and PostgreSQL, with file bytes in blob storage (section 5.8 covers the runtime). It owns users' resources and everything that decides who may use them.

The gateway stays the single entry point. It authenticates every request, serves the data plane itself, and forwards workspace routes with a signed identity assertion.

| Area                                                                                                                                      | Today in Core                                                                                                                | Core v2                                                    | Store                      |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | -------------------------- |
| Authentication: identity providers, API keys, project keys, per-request keys                                                              | `security/`, `ApiKeyStore` (`api_key_data`)                                                                                  | Gateway                                                    | Redis, blob                |
| Chat completions, Responses, Anthropic Messages, embeddings, tokenize, rate                                                               | `ChatCompletionsController`, `ResponsesController`, `controller/anthropic/`                                                  | Gateway                                                    | Redis                      |
| Upstream routing and balancing                                                                                                            | `upstream/`                                                                                                                  | Gateway                                                    | memory                     |
| Limits, spend caps, budgets, token stats, user limits and usage                                                                           | `limiter/`, `TokenStatsTracker`                                                                                              | Gateway                                                    | Redis, blob                |
| MCP proxy, toolset sign-in, external service credentials, consent, offline credentials                                                    | `McpProxyController`, `credentials` module, `ConsentService`                                                                 | Gateway                                                    | Redis, blob                |
| Client channel: JSON-RPC relay between an application and the client during a request                                                     | `ClientChannelController`                                                                                                    | Gateway                                                    | Redis pub/sub              |
| Code interpreter                                                                                                                          | `CodeInterpreterController`                                                                                                  | Gateway                                                    | Redis, blob                |
| Application route `/v1/deployments/{id}/route/...`                                                                                        | `ApplicationRouteController`                                                                                                 | Gateway                                                    | none                       |
| Config store and admin: models, roles, keys, routes, policies, schemas, settings, apply, validate, export, reload                         | `ConfigController`, `Admin*Controller`, `config` module                                                                      | Gateway (open question 7)                                  | blob, files                |
| Resource API: files, conversations, prompts, applications and toolsets in user buckets, skills, projects, metadata, move, copy, subscribe | `ResourceController`, `FileMetadataController`, `UniversalFileController`, `ComplexResource*`, `ResourceOperationController` | Workspace                                                  | PostgreSQL, blob for bytes |
| Access model, except the steps that need gateway state                                                                                    | `AccessService`                                                                                                              | Workspace                                                  | PostgreSQL                 |
| Sharing and invitations                                                                                                                   | `ShareService`, `InvitationService`                                                                                          | Workspace                                                  | PostgreSQL                 |
| Publications, rules, review buckets                                                                                                       | `PublicationService`, `RuleService`                                                                                          | Workspace                                                  | PostgreSQL                 |
| Org units                                                                                                                                 | `OrgUnit*`                                                                                                                   | Workspace                                                  | PostgreSQL                 |
| Notifications                                                                                                                             | `NotificationService`                                                                                                        | Workspace                                                  | PostgreSQL                 |
| Applications' resource dependencies, admin and user consents, the rights they add to a per-request key                                    | `ResolveResourceDependenciesFn`, `UserResourceConsentService`                                                                | Gateway, with the target's access decided by the workspace | Redis, blob                |
| Custom application deployment: deploy, undeploy, logs, redeploy                                                                           | `ApplicationOperatorService`                                                                                                 | Workspace                                                  | PostgreSQL                 |

### 5.2 Components

![Proposal B target](./core-v2-diagrams/01-target.svg)

_Source: [`core-v2-diagrams/01-target.mmd`](./core-v2-diagrams/01-target.mmd)_

| Component              | Role                                                                                                                                                                                           |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gateway                | Entry point for every client. Authenticates, serves the data plane, forwards workspace routes with an identity assertion, and caches share decisions (section 5.4) and application definitions |
| `workspace api`        | Stateless service. The v1 resource and collaboration routes, new APIs as additions, and an internal API for the gateway                                                                        |
| `workspace worker`     | Same image. A PostgreSQL job queue (`SKIP LOCKED`) for dependency edges, invitation expiry, outbox delivery, reconcile and retention. Several replicas are safe                                |
| `workspace migrations` | One-shot schema migration job                                                                                                                                                                  |
| PostgreSQL             | Resource rows, the access graph, sharing, publications, org units, notifications, outbox, audit, job queue                                                                                     |
| Blob storage           | File bytes, complex-resource files and large bodies, written directly with no write-behind cache                                                                                               |
| Redis                  | The gateway's state only: per-request keys, counters, caches, pub/sub                                                                                                                          |

### 5.3 Identity: the gateway authenticates, the workspace verifies

- **The gateway authenticates as today:** identity providers, API keys, project keys and per-request keys. It has the only copy of IdP configuration, keys and the bucket encryption key.
- **A forwarded request carries `X-Dial-Identity`.** This is a JWT the gateway signs (EdDSA, audience `dial-workspace`, 60-second lifetime) with:
  - the subject and key kind;
  - the encrypted caller bucket and initiator bucket. An application acting for a user gets the user's bucket, as the spec requirement "Sharing and publications use the initiator bucket" says;
  - the project and display name;
  - the roles and the claims that rules and org-unit predicates match on;
  - the facts only the gateway knows (section 5.4).
- **The workspace verifies the signature** against the gateway's internal key set and rejects any request without a valid assertion. No ingress exposes it. It never sees user tokens and needs no IdP configuration.
- **URLs in request bodies.** The gateway has to know which resources a request touches, to check their buckets and to add the per-request grants. For most routes the URL is in the path. These carry it in a JSON body, so the gateway reads the body, up to a size limit, before it signs:
  - `/v1/ops/resource/` `move`, `copy`, `subscribe`, `list-dependencies`, `share/*` and `per-request-permissions/*`;
  - `/v1/ops/publication/*` and `POST /v1/invitations`;
  - `/v1/ops/application/*`.

  Files and resource bodies are streamed through without parsing.

- **Buckets stay encrypted.** The workspace compares them as opaque strings. Telling a malformed bucket from a foreign one needs the key, so the gateway checks URL buckets before forwarding (open question 8).

### 5.4 Access: one model, two callers

- **The workspace owns the access chain** in today's order and with today's semantics (`AccessService.permissionRules`). Steps marked † use facts from the assertion:
  1. own bucket;
  2. admin †;
  3. global reader †;
  4. auto-shared †;
  5. per-request permissions †;
  6. application resources;
  7. review buckets;
  8. public folder rules;
  9. shares and dependency edges;
  10. application self †;
  11. chained application †;
  12. the star: an application with the user's consent acts with the user's own rights †. Core evaluates those with a second, shorter chain for the request initiator;
  13. org-unit roles.

  `openspec/specs/resource-access-control/spec.md` and `resource-dependencies/spec.md` in Core are the behaviour reference. The chain changes often: 13 commits touched `AccessService` between 30 October and 16 December 2026. Until phase 4 every such change is made twice.

- **Steps that need gateway state are decided from facts** the gateway puts in the assertion:
  - the grants of the per-request key that cover this request's URLs, and the auto-shared attachments (`PerRequestPermissionService`, `getAutoSharedAccess`);
  - the calling application and its chain, and the rights its star gives;
  - whether the caller is an admin or a global reader, evaluated on Core's config.
- **The gateway asks the workspace for its own decisions** with a batch `POST /internal/v1/access/check`. It carries the same `X-Dial-Identity` as a forwarded request, because the answer depends on roles, claims, the calling application and per-request grants, not only on the user:
  - attachments and skills of a model request (`CollectRequestAttachmentsFn`, `CollectResponseAttachmentsFn`, `CollectRequestSkillsFn`);
  - invoking a custom application or toolset (`DeploymentService`, `McpProxyController`, `ApplicationRouteController`);
  - code interpreter file transfers (`CodeInterpreterService`).
- **Only share decisions are cached.** The workspace marks an answer as cacheable when step 9, shares and dependency edges, is what allows it. That answer depends only on the initiator's bucket and the URL, so they are the cache key. Answers that come from any other step, and refusals, are not cached.
- **A cached answer lives at most 15 seconds,** counted from the moment the check was sent. That is the guaranteed bound on a revoke. Usually it is faster: the workspace sends `access.changed` when a grant or a resource location changes, and the gateway evicts the matching entries.
  - If an event arrives while a matching check is in flight, the gateway does not cache that answer. Without this rule an old "allowed" could be stored after its eviction.
  - While the event stream is disconnected, the gateway does not use the cache.
  - Each gateway pod has its own cache and its own event stream.
- **Own-bucket checks need no call.** The gateway decides them locally, so a user's own attachments do not wait on the workspace.

### 5.5 Contracts between gateway and workspace

These four stay after the migration:

| Contract                                                         | Direction           | Use                                                                                                                                                      |
| ---------------------------------------------------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Forwarded workspace routes with `X-Dial-Identity`                | gateway → workspace | Every resource and collaboration request from any client                                                                                                 |
| `POST /internal/v1/access/check`                                 | gateway → workspace | Attachments, skills, custom applications, toolsets and code interpreter files on the data plane                                                          |
| `GET /internal/v1/definitions?url=`                              | gateway → workspace | Custom applications and toolsets in user buckets, read by ETag and cached, when the gateway resolves a deployment such as `applications/<bucket>/<path>` |
| `GET /internal/v1/events` (server-sent events, resumable cursor) | workspace → gateway | `access.changed` and `definition.changed` for cache eviction, delivered to every gateway pod                                                             |

Settings the workspace needs move to its own configuration: sharing limits per role and type, which replace `roles.<role>.share.<TYPE>`, and org-unit and publication settings. Config-driven roles arrive in the assertion, so the workspace does not read Core's config store.

### 5.6 Request flows

![Request flows](./core-v2-diagrams/03-request-flow.svg)

_Source: [`core-v2-diagrams/03-request-flow.mmd`](./core-v2-diagrams/03-request-flow.mmd)_

- **A shared conversation.**
  1. chat-api calls `GET /v1/conversations/<B>/...` with user A's token.
  2. The gateway authenticates A, signs the assertion and forwards the request.
  3. The workspace runs the access chain in process: the bucket is not A's, a grant for A covers the URL.
  4. It reads the row and answers with the v1 body and ETag.
- **A model request with an attachment** from B's bucket shared with A.
  1. The gateway checks the attachment with `access/check`, or uses a share decision it cached less than 15 seconds ago.
  2. It calls the adapter with a per-request key.
  3. The adapter downloads `/v1/files/<B>/...` with that key.
  4. The gateway forwards the download with the per-request grant in the assertion, and the workspace streams the bytes from blob storage.
- **A revoke.** The workspace commits, writes `access.changed` to the outbox, and the gateway evicts A's cached decision for that URL. If the event is lost or late, the decision expires after 15 seconds.

### 5.7 Migration: the gateway is the switch

![Transition](./core-v2-diagrams/02-transition.svg)

_Source: [`core-v2-diagrams/02-transition.mmd`](./core-v2-diagrams/02-transition.mmd)_

**Why the access model moves first.** In Core every resource API depends on the access model, and the access model depends on resources: grants point at resource URLs, and moves rewrite grants. Across a process boundary, one side has to call the other until both have moved:

- **Resources first** would make the workspace ask Core for access decisions, and Core's sharing and publication code would reach into the workspace's storage for every moved type. All of it is thrown away at the end.
- **Access first** builds the permanent `access/check` from the gateway in the first real phase. What stays temporary is narrow: Core's resource events and the workspace reading resource bodies from Core. Both shrink with each type that moves.

Proposal A has no such constraint, because both sides stay in one process (section 4.2).

**Modes** are those of section 3.3, set per module in the gateway as `workspace.modules.<name>`: `legacy`, `mirror`, `shadow`, `freeze`, `workspace`, `workspace-only`. Each switch to `workspace`, and each rollback from it, pauses writes to the module for a few minutes (section 3.3).

**Temporary contracts:**

| Contract                                                                                                                     | From       | Removed in                               |
| ---------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------------------- |
| Core resource event feed (`UPDATED`, `MOVED`, `DELETED`) for types still in Core                                             | phase 0    | the soak after phase 3c                  |
| Workspace reading resource bodies from Core with an internal key, for dependency edges and backfill                          | phase 1    | per type, when the type moves            |
| Export endpoints in Core: shares, org units, publications, then each resource type, with a flush of Redis-cached items first | each phase | after that module's `workspace-only`     |
| Copy through Core's API when a publication approval copies a resource that still lives in Core                               | phase 2    | phase 3c                                 |
| Splitting `/v1/ops/resource/subscribe` requests that mix moved and unmoved types into one stream                             | phase 3a   | phase 3c                                 |
| Write-back from the workspace to Core during each module's soak period; for files it also stores the bytes (section 3.4)     | phase 1    | per module, one release after its switch |

**Never read Core's blob storage while Core writes to it.** Backfills go through Core's API or an export endpoint after a flush.

### 5.8 Runtime: Bun, with Node.js as the fallback

The workspace runs on Bun, written so that the same code runs unchanged on Node.js LTS. Section 6 has the numbers behind the choices below.

- **Why Bun.** Less memory and a faster start by its own figures (section 6.4), and a built-in test runner, bundler, SQL and S3 client. Its throughput is not a reason: with PostgreSQL in the request it is sometimes faster and sometimes slower than Node.js.
- **The cheaper choice** is Node.js LTS from the start. It saves the spike and the second CI run, and Bun can be tried later, because the code runs on both (open question 4).
- **HTTP framework: Hono on `Bun.serve`.** It runs on Bun's own server and also on Node.js. Support for NestJS, which chat-api uses, is unconfirmed on Bun: only its documentation home page was checked. It would run there on the `node:http` compatibility layer, which gives up part of what Bun adds.
- **PostgreSQL: postgres.js** with a thin query builder, or plain SQL. `Bun.sql` has a similar API and can replace it once measured. No full ORM: in TechEmpower, NestJS with TypeORM is 1.7 to 10 times slower than Fastify with raw SQL on the same Node.js (section 6.3).
- **Job queue:** the `SKIP LOCKED` pattern on postgres.js. `pg-boss` depends on `node-postgres` and is used only if the phase 0 spike passes it on Bun.
- **Blob storage:** Core reaches S3, Azure Blob, GCS and the file system through Apache jclouds. The workspace needs all four. `Bun.s3` covers S3. The Azure and GCS SDKs for Node.js are to be verified on Bun.
- **Large bodies.** One Bun process runs JavaScript on one thread, so parsing a 64 MiB conversation blocks every request in that process. Reads return the stored bytes without parsing. Writes above a size threshold are validated in a Worker.
- **Cores:** one process per pod CPU, or `reusePort` on Linux. Scale with pods.
- **Observability:** OpenTelemetry's `http` and `fs` instrumentations work on Bun 1.4. Database and blob spans are added by hand.
- **Phase 0 spike, with exit criteria:**
  - the compatibility suite passes on Bun and on Node.js;
  - p99 latency at the expected load is no worse than on Node.js, and memory is lower;
  - all four blob providers and the four database authentication modes work;
  - traces reach the collector;
  - memory is stable over a 24-hour soak.

  If any criterion fails, the workspace ships on Node.js. CI keeps running the suite on both runtimes, so a later switch is an image change.

### 5.9 Phases

![Phases](./core-v2-diagrams/04-phases.svg)

_Source: [`core-v2-diagrams/04-phases.mmd`](./core-v2-diagrams/04-phases.mmd)_

| Phase                                        | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Ends with                                                | Rough effort               |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------- |
| 0. Foundations                               | Core OpenSpec change and an ADR. Workspace skeleton: three services, probes, database authentication, OpenTelemetry, Testcontainers, the Bun spike (section 5.8). Gateway: identity assertion and key set, reading URLs from request bodies, route switch per module with `freeze`, resource event feed. Load measurements. Compatibility suite: the workspace-side scenarios of Core's `*ApiTest` classes as a black-box HTTP suite run against v1 and v2 | Assertion and switch in production, all modules `legacy` | 2 months                   |
| 1. Access and sharing                        | The sharing service design, sections 6–8 and 13, as the workspace's access module: grants, invitations, dependency edges, `access/check`, share cache with invalidation, new share lists, the star and initiator rules                                                                                                                                                                                                                                     | Sharing in `workspace`                                   | 4.5 months                 |
| 2. Shared space                              | Org units, public folder rules, publications and review, notifications. The access chain is complete in the workspace; approval copies through Core while resources live there. The PostgreSQL part of admin export and import                                                                                                                                                                                                                             | Shared space in `workspace`                              | 3 months                   |
| 3a. Conversations and prompts                | Data model from variant B behind v1 semantics; listing and search; the subscription split                                                                                                                                                                                                                                                                                                                                                                  | Both types in `workspace`                                | 3.5 months                 |
| Chat                                         | chat-api uses the new routes; the sidebar pages and searches on the server. In parallel with 3b                                                                                                                                                                                                                                                                                                                                                            | Users see the new lists                                  | 1 month, one Chat engineer |
| 3b. Applications, toolsets, skills, projects | Definitions read by the gateway through the internal API; complex-resource files in blob storage; application deployment operations                                                                                                                                                                                                                                                                                                                        | All four in `workspace`                                  | 3 months                   |
| 3c. Files                                    | Indexing in place (section 3.4), the universal file API                                                                                                                                                                                                                                                                                                                                                                                                    | Files in `workspace`; this is the bridge release         | 2.5 months                 |
| Soak                                         | The last types stay in `workspace` for one more release; then the event feed and the remaining temporary contracts are switched off                                                                                                                                                                                                                                                                                                                        | Every module `workspace-only`                            | 1 month                    |
| 4. Trim the gateway                          | Delete the moved controllers, services and resource types from Core, and the temporary contracts; release as the gateway                                                                                                                                                                                                                                                                                                                                   | Gateway release                                          | 1.5 months                 |

![Proposal B plan](./core-v2-diagrams/05-plan.svg)

_Source: [`core-v2-diagrams/05-plan.mmd`](./core-v2-diagrams/05-plan.mmd)_

That is about 21 months of calendar time, with three TypeScript engineers on the workspace and one Core engineer at about half time on gateway changes: about 75 person-months with the Chat work. These are rough judgements, not measurements. The moved code grew by about 24% between 30 October and 16 December 2026, mostly in resources, access and skills, and the phases are scaled to its size in December. If Core keeps growing at that pace, this plan gets longer.

After phase 1, about 6.5 months in, sharing gets the sharing graph's features. The conversation routes exist after about 13 months, and users see them after about 14.

### 5.10 Costs specific to proposal B

- **Availability.** The workspace is on the read path of every user resource, including file bytes for model attachments. It needs the gateway's availability target, several replicas and a highly available database.
- **Latency.** A forwarded request adds one hop inside the cluster. A model request with foreign attachments adds a cached check. Both are measured in phases 0 and 1 against today's Redis round trips.
- **A write pause per switch.** Core and the workspace share no lock, so each module stops accepting writes for a few minutes when it switches and when it rolls back (section 3.3). For conversations this means that messages cannot be saved in that time.
- **Two implementations for about 20 months,** and two languages in one product. Either the Core team reviews TypeScript, or the workspace team owns the workspace and the contracts are the review surface (open question 3).
- **A young runtime.** Bun 1.4, the rewrite from Zig to Rust, shipped on 20 August 2026. The Node.js fallback (section 5.8) bounds that risk.
- **Tracing.** `traceparent` crosses the gateway and the workspace. The gateway's analytics log does not change.

## 6. Vert.x and Bun: performance

### 6.1 What is compared

The data plane stays on Vert.x in both proposals, so the comparison matters only for the resource side: CRUD on PostgreSQL rows, listings, access checks and streaming file bytes. Proposal A runs it on Vert.x 4.5.36 on Java 25, as Core does today, with blocking JDBC on virtual threads. Proposal B runs it on Bun 1.4 with postgres.js.

### 6.2 TechEmpower Round 23

TechEmpower's Framework Benchmarks are the broadest public comparison that runs both on the same hardware. They have no entry for Vert.x with JDBC, so the table also lists two Java entries that use JDBC. Round 23 is the latest published round: the run of 30 January 2025, published in March 2025. The numbers below come from the round's raw results (`results/round23/ph.json` on techempower.com). Each is the best requests per second across 16 to 512 connections, with the database tests on PostgreSQL.

| Entry                                                            |      JSON |   1 query | 20 queries |  Fortunes | 20 updates |
| ---------------------------------------------------------------- | --------: | --------: | ---------: | --------: | ---------: |
| Vert.x, raw (`vertx`, `vertx-postgres`, reactive PG client)      | 2,889,592 | 1,315,264 |     88,708 | 1,040,599 |     58,300 |
| Vert.x Web (`vertx-web`, `vertx-web-postgres`)                   | 2,632,083 | 1,262,001 |     85,364 |   856,756 |     43,025 |
| Java, JDBC (`micronaut-jdbc`, raw SQL)                           |           |   689,533 |     49,161 |   560,026 |     29,741 |
| Java, JDBC on virtual threads (`http4k-jettyloom-jdbc`, raw SQL) |   918,432 |   330,230 |     41,149 |   311,828 |     19,566 |
| Bun, Elysia (`elysia`, `elysia-postgres`, raw SQL)               | 1,837,294 |   608,944 |     64,402 |   284,990 |     42,650 |
| Bun, plain `Bun.serve` (`bun`)                                   | 2,097,129 |           |            |           |            |
| Node.js, raw (`nodejs`, `nodejs-postgresjs-raw`, postgres.js)    | 1,147,305 |   371,703 |     53,494 |   283,445 |     45,595 |
| Node.js, Fastify (`fastify`, `fastify-postgres`, raw SQL)        |   844,960 |   437,129 |     76,157 |   265,826 |     53,222 |
| Node.js, NestJS on Fastify (`nestjs-fastify`, TypeORM)           |   768,799 |   164,571 |     12,047 |   160,502 |      5,482 |
| Node.js, NestJS on Express (`nestjs`, TypeORM)                   |   192,742 |    84,218 |     11,070 |    82,444 |      5,384 |
| Java, Spring MVC (`spring`), for reference                       |   326,579 |   205,876 |     31,592 |   243,639 |     29,320 |

`vertx-postgres` ranks between 4th and 14th of about 500 entries on every database test: 6th on one query, 4th on 20 queries, 14th on Fortunes, 6th on 20 updates.

The round also has results at 16 to 64 connections. They are left out, because they say little about the runtimes: between 64 and 128 connections the throughput of `vertx-postgres` grows 12 times while its average latency falls from 1.08 ms to 0.17 ms. At low load something outside the server adds about a millisecond to every request.

### 6.3 What the numbers say

- **They do not show which proposal would be faster.** `vertx-postgres` uses the reactive client; proposal A plans JDBC. The two JDBC entries against Elysia on Bun:
  - slower on 20 queries (24% and 36%) and on 20 updates (30% and 54%);
  - on one query, one is 13% faster and the other 46% slower;
  - on Fortunes, faster: 2.0 and 1.1 times.

  These entries use other web servers than Core, so they are a hint, not a forecast.

- **With its reactive client Vert.x leads Bun by 1.4 to 3.7 times.** Proposal A can use that client where a path needs it:
  - 3.7 times on Fortunes, where the application sorts and renders;
  - 2.2 times on a single query;
  - 1.4 times on 20 queries and on 20 updates.
- **With PostgreSQL in the request, Bun and Node.js are close.** Elysia on Bun against Fastify on Node.js:
  - 39% faster on one query and 7% faster on Fortunes;
  - 15% slower on 20 queries and 20% slower on updates.

  Against the raw postgres.js entry on Node.js, Elysia is 64% faster on one query, 20% faster on 20 queries, equal on Fortunes and 6% slower on updates. Bun's clear lead is plain HTTP: 1.8 to 2.1 million JSON responses a second against 1.1 million.

- **The data layer costs more than the runtime.** On the same Node.js, NestJS with TypeORM against Fastify with raw SQL:
  - 12,047 against 76,157 requests a second on 20 queries;
  - 5,482 against 53,222 on 20 updates;
  - 1.7 to 2.7 times slower on Fortunes and on one query.

  Hence no full ORM in either proposal.

- **The resource side probably runs far below these ceilings, but nobody has measured it.** Phase 0 of either proposal measures today's request rates, save rates and body sizes on Core's resource routes, so the target is a number, not a benchmark.
- **Caveats.**
  - These are small synthetic requests on dedicated hardware.
  - The JavaScript entries start several processes per server to use every core; one Bun or Node.js process runs JavaScript on one thread.
  - Each entry ran the versions it pinned in January 2025. That is before Bun 1.4, and not necessarily Core's Vert.x 4.5.36. Bun's 1.4 notes report lower memory, but no throughput comparison against other runtimes.

### 6.4 Beyond throughput

|                    | Vert.x 4.5 on Java 25 (Core today)                                                                                                                                         | Bun 1.4                                                                                                                                                                                                                                                           |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Threads            | Several event loops in one process, plus virtual threads for blocking work. Core runs `ResourceService` calls on virtual threads (`AsyncTaskExecutor`)                     | One JavaScript thread per process. More cores need more processes (`reusePort`, Linux only, or `node:cluster`) or more pods. Workers for CPU-heavy tasks                                                                                                          |
| A 64 MiB JSON body | Today Core parses a saved conversation on the event loop and blocks the requests on that loop. On a virtual thread it would occupy one CPU core while other requests go on | `JSON.parse` stops every request in that process until it finishes, unless it runs in a Worker                                                                                                                                                                    |
| Memory             | JVM heap plus metaspace, sized per pod                                                                                                                                     | Bun's own benchmark of 1 million requests at 64 connections: peak 36 MB for `Bun.serve`, 55 MB for Elysia, 81 MB for `node:http` on Bun against 107 MB on Node.js 26                                                                                              |
| Startup            | Seconds, then JIT warm-up                                                                                                                                                  | Bun 1.4 notes say it "starts 50% faster on Linux"                                                                                                                                                                                                                 |
| Garbage collection | G1 or ZGC with tunable pause targets                                                                                                                                       | JavaScriptCore's collector, few settings                                                                                                                                                                                                                          |
| PostgreSQL driver  | pgjdbc with a pool on virtual threads, or the reactive `vertx-pg-client` behind `vertx-postgres` above                                                                     | `Bun.sql` built in; postgres.js runs on both Bun and Node.js                                                                                                                                                                                                      |
| Blob storage       | Core's `BlobStorage` on Apache jclouds: S3, Azure Blob, GCS, file system                                                                                                   | `Bun.s3` for S3; the Azure and GCS Node.js SDKs to be verified                                                                                                                                                                                                    |
| Observability      | `vertx-opentelemetry` and Micrometer, in Core today                                                                                                                        | OpenTelemetry `http` and `fs` instrumentations work; full auto-instrumentation not verified                                                                                                                                                                       |
| Maturity           | Vert.x 4.5 line; Core is on 4.5.36                                                                                                                                         | 1.4 (20 August 2026) is the rewrite from Zig to Rust; 1.4.5 (19 November 2026) is the latest. Bun's own notes: "not 100% compatible with Node.js yet"; `node:http`, `node:fs` and `node:cluster` pass 97% of Node's tests. Owned by Anthropic since December 2025 |
| Frameworks         | Vert.x core HTTP server; Core does not use Vert.x Web                                                                                                                      | Hono and Elysia run on `Bun.serve`; NestJS support is unconfirmed                                                                                                                                                                                                 |

### 6.5 Conclusion

- **Performance does not decide between the proposals.** The data plane is Vert.x in both. For the resource side, no public benchmark covers the stack of proposal A, and our own load has not been measured. Phase 0 should do that.
- **Proposal A needs no new runtime,** and has a faster database client in reserve.
- **Proposal B on Bun gains** memory footprint, startup and built-in tooling. Its throughput with PostgreSQL is about that of Node.js.
- **Proposal B on Bun costs** a runtime months after its largest rewrite, unconfirmed NestJS support, and a spike.
- **Both have to move the parsing of large bodies** off the thread that serves requests.
- **For proposal B, the data layer and the handling of large bodies matter more than Bun against Node.js.** The Node.js fallback keeps that choice open.

## 7. Comparison

|                                               | Proposal A: PostgreSQL inside Core                | Proposal B: workspace service on Bun                                                                    |
| --------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Builders                                      | Core team, Java                                   | Chat team, TypeScript, plus half a Core engineer                                                        |
| Code rewritten                                | The storage layer of each moved type              | The resource, access, sharing, publication, org-unit and notification logic, about 20,600 lines of Java |
| Deployables                                   | Core and PostgreSQL                               | Gateway, workspace `api`, `worker`, `migrations`, and PostgreSQL                                        |
| New runtime                                   | None                                              | Bun, with a Node.js fallback                                                                            |
| Added network hops                            | None                                              | One per resource request; an `access/check` for foreign attachments, cached for shares                  |
| Write pause per switch                        | None                                              | A few minutes                                                                                           |
| Permanent contracts                           | None                                              | Four (section 5.5)                                                                                      |
| Temporary contracts                           | None; dual writes are code inside Core            | Six (section 5.7)                                                                                       |
| Migration order                               | Free; sharing and conversations in parallel       | Access first, forced by the process boundary                                                            |
| First value: sharing                          | About 5 months                                    | About 6.5 months                                                                                        |
| First value: lists and search visible in Chat | About 6 months                                    | About 14 months                                                                                         |
| Duration                                      | About 11 months                                   | About 21 months                                                                                         |
| Team                                          | Two Core engineers, one month of a Chat engineer  | Three TypeScript engineers, half a Core engineer, one month of a Chat engineer                          |
| Work                                          | About 23 person-months                            | About 75 person-months                                                                                  |
| Compatibility testing                         | Core's `*ApiTest` classes, per type in both modes | The same scenarios extracted into a black-box suite, run against both deployables                       |
| Who adds resource features afterwards         | Core team                                         | Chat team                                                                                               |
| End state                                     | Core with a database, one large service           | Java gateway and TypeScript workspace                                                                   |
| PostgreSQL mandatory                          | Yes                                               | Yes                                                                                                     |

## 8. Recommendation

- **Proposal A, if the Core team can give two engineers for about 11 months.** It takes about a third of the work, it keeps business logic in place, it adds no hop, runtime or contract, and its first value lands in about five months.
- **Proposal B, if it cannot,** and the Chat team takes ownership of users' data and its features. Run it on Bun only behind the phase 0 spike and with the Node.js fallback (section 5.8).
- **The conversation index alone, if slow lists are the only urgent problem** (section 2.1). The decision between A and B can then wait.
- **Proposal A does not close the door to proposal B.** After A, the data is in PostgreSQL behind store interfaces. A later split would move code and add the contracts, but the costliest part of B, moving data out of blobs and Redis documents and the temporary contracts that requires, would already be done.

## 9. Relation to other designs

- **[Sharing graph in Core](../sharing-graph/sharing-graph-design.md)** is phase 1a of proposal A, with one addition: its switch from `shadow` to `graph` follows the rules of section 3.3, so share operations keep today's bucket locks until the old documents are gone. In proposal B its model becomes the workspace's access module, no longer in Java.
- **[Sharing as a DIAL application](../sharing-service/sharing-service-design.md)** is phase 1 of proposal B.
  - **Kept:** the data model, `access/check`, the lifecycle events, the create, accept and move flows, and the modes.
  - **Dropped:** the application framing:
    - no application route or identity through `/v1/user/info`: the assertion replaces both;
    - a `global-reader` key only until the types move, after which reads are internal;
    - forwarding the old share routes is routing, not a temporary contract.
  - **Added:** push invalidation on top of the 15-second TTL, which stays the guaranteed bound on a revoke.
- **[Variant B](../conversation-storage/conversation-service-design.md):** its data model is phase 1b of A and phase 3a of B. Behind the v1 API, its two largest costs disappear: rebuilding sharing and move, and bridging publications into Core.
- **[Variant A](../conversation-storage/conversation-index-design.md)** is the cheaper alternative of section 2.1. Neither end state needs it, because the new tables are the index. As a stopgap it makes most sense before proposal B, where users wait about 14 months for better lists.

## 10. Open questions

1. **Which proposal?** Can the Core team give two engineers for about 11 months (A), does the Chat team take ownership of users' data (B), or is the conversation index enough for now (section 2.1)?
2. Is PostgreSQL acceptable as a mandatory dependency for every installation? Which minimum version, and managed or bundled in the Helm chart?
3. B: does the Core team accept a TypeScript service as part of Core? Who owns the workspace, the gateway and the contracts between them?
4. B: Bun behind a spike with a Node.js fallback, or Node.js LTS from the start?
5. B: the gateway is not rewritten. Is that the agreed scope?
6. B: which repository and release train? A new `ai-dial-core-workspace`, or a module inside `ai-dial-core`? One release train, or contract versioning?
7. Does the config store stay where it is for good? In B the gateway reads it on every request.
8. B: bucket encryption key: does the gateway validate URL buckets before forwarding, or does the workspace get the key too?
9. B: which claims must the assertion carry for rules and org-unit predicates? Size limit and privacy review?
10. New APIs such as stable conversation identifiers, search and share lists: additions under `/v1`, or a new family? Core already uses `/v2` for skills and projects.
11. Files: index the existing blob objects in place (proposed), or copy them into a new layout?
12. Admin export and import copy the `public` and `platform` buckets as blobs. Does the archive get a PostgreSQL part, or does it keep the blob format and convert?
13. A: Flyway or Liquibase, and migrations at startup or as a separate job? JDBC on virtual threads everywhere, or the reactive client on some paths?
14. Size threshold for bodies kept in the row rather than in blob storage: is 1 MiB right?
15. The feature rule during migration (section 3.6): is it acceptable to the Core and Chat roadmaps?
16. Message search: how much text per conversation is indexed, and with which language setting?
17. How long is the bridge release supported, and from which Core version must an upgrade be possible?
18. B: is a write pause of a few minutes per switch acceptable, conversations included? The alternative is a lock shared by Core and the workspace for the time of the switch.

## 11. Evidence

Read for this sketch, at Core `development` `0dafd23a3` (16 December 2026) and Chat `9db7584ae`. Growth figures compare with `e99be9b37` (30 October 2026).

- **Routes:** `server/.../data/RouteTemplate.java` (every route family in section 5.1) and `server/.../controller/ControllerSelector.java`.
- **Storage:**
  - `storage/.../service/ResourceService.java`: Redis cache with blob sync, resource topic, locks through `LockService`, and the public API of section 4.1;
  - `server/src/main/resources/aidial.settings.json` `resources`: `maxSize` 64 MiB, `maxSizeToCache` 1 MiB, `syncPeriod` 60 s, `syncDelay` 120 s;
  - `storage/.../resource/ResourceTypes.java`: 42 types;
  - `storage/.../blobstore/BlobStorage.java` on Apache jclouds.
- **Threads:** `server/.../vertx/AsyncTaskExecutor.java`, with `useVirtualThreads` defaulting to true. Java toolchain 25 (`build.gradle`). Vert.x 4.5.36 (`gradle.properties`), without Vert.x Web.
- **Body parsing:** `ResourceController.putResource` and `validateRequestBody`, which run before `AsyncTaskExecutor.submit`.
- **Locks held by callers:** `lockResource` and `tryLockResource` in `ComplexResourceService`, `PublicationService`, `FileOperationService`, `CodeInterpreterService` and `BudgetCounterSweepService`; bucket locks in `ShareController`, `ShareService`, `ResourceOperationController` and others.
- **Admin export and import:** `docs/admin-system-export.md`, `docs/admin-system-import.md`.
- **Release pace:** a minor Core release about once a month, 0.44.0 to 0.51.0 between June and December 2026.
- **Gateway state on the same store:** `ApiKeyStore` (`api_key_data`), `RateLimiter` and `TokenStatsTracker`, `ClientChannelController` (JSON-RPC relay over Redis pub/sub).
- **Data-plane callers of `AccessService`:** `CollectRequestAttachmentsFn`, `CollectResponseAttachmentsFn`, `CollectRequestSkillsFn`, `AutoShareDeploymentFn`, `ResolveResourceDependenciesFn`, `DeploymentService`, `McpProxyController`, `ApplicationRouteController`, `CodeInterpreterService`, `PerRequestPermissionService`.
- **Access chain:** `AccessService.lookupPermissions` and the step methods `getOwnResourcesAccess`, `getAdminAccess`, `getGlobalReaderAccess`, `getAutoSharedAccess`, `getSharedAccess`, `getPublicAccess`, `getReviewAccess`, `getStarAccess`, `getUnitRoleAccess`; `initiatorPermissionRules` for the request initiator.
- **Sizes:**
  - `server` main code about 85,500 lines (61,700 on 30 October), about 20,600 of them (16,600) in classes for resources, access, sharing, publications, org units and notifications. This is a rough count on class names;
  - `storage` 5,500, `config` 4,800 and `credentials` 4,700 lines;
  - tests about 173,100 lines, with 127 `*ApiTest` classes.
- **Chat side:** `apps/chat-api/src/conversations/listing/`, `libs/conversation-panel/src/utils/conversation-filter.ts` (title search in the browser), `apps/chat-api/src/conversations/utils/conversation.utils.ts`, `apps/chat-api/src/share/`, as cited in the conversation index and sharing graph designs.
- **Benchmarks and runtime:**
  - TechEmpower Framework Benchmarks Round 23 raw results, `https://www.techempower.com/benchmarks/results/round23/ph.json` (run "Continuous Benchmarking Run 2025-01-30", environment Citrine). Requests per second are `totalRequests` divided by the run's duration, and match the published table, for example `elysia-postgres` Fortunes 284,990;
  - Bun 1.4 release notes, `https://bun.com/blog/bun-v1.4`: release date, the Rust rewrite, memory table, startup, module compatibility, OpenTelemetry;
  - `https://bun.com/blog/bun-in-rust`: ownership by Anthropic since December 2025;
  - `https://github.com/oven-sh/bun/releases`: 1.4.5 as the latest release;
  - `https://bun.com/guides/http/cluster`: `reusePort` and `node:cluster`;
  - `https://docs.nestjs.com`: the home page does not mention Bun; other pages were not checked.
- **Earlier designs:** the sharing service, sharing graph and conversation storage documents linked above.
