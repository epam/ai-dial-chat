# Standalone Conversation Service on PostgreSQL (Variant B)

**Status:** Proposal. Nothing in this document is implemented.
**Updated:** 2026-11-27
**Components:** New `conversation-service` (NestJS and PostgreSQL), `apps/chat-api`, DIAL Core (no change required), `dial-scheduler`, DIAL Admin (unchanged for publications)
**Scope:** Storage, listing, sharing, change events and migration of private chat conversations
**Alternative:** [Variant A: metadata index next to Core](./conversation-index-design.md)

[Diagram sources and regeneration](./conversation-service-diagrams/README.md) · [Русская версия](./conversation-service-design.ru.md)

## 1. Decision

Private chat conversations move from DIAL Core to a new conversation service whose source of truth is PostgreSQL. chat-api calls this service, not Core, for every conversation operation.

- **Core keeps:** identity, attachments (Files), publications and the public bucket.
- **The service rebuilds:** sharing and move.
- **Publication is bridged:** the service writes a snapshot into Core and submits an ordinary Core publication.
- **Migration:** existing data moves one bucket at a time. During a soak period Core is still written as well, so a rollback is a switch, not a data move.

## 2. Goals and non-goals

Goals:

- A schema the product controls: title, deployment, activity and flags as columns, and the body as a JSON document.
- Listing, ordering, pagination and search, including message text, expressed as queries.
- Transactions and conditional writes without Core's write-behind cache.
- Stable display names and paths: a rename never moves a conversation.
- Room for product features (retention, analytics, message-level operations) without Core changes.

Non-goals:

- Files and attachments, which stay in Core Files.
- Publications and the public bucket, which stay in Core (section 9).
- Project conversations inside Core PROJECT resources. They come in a phase after parity.
- Changes to DIAL Core. The design needs none, but it changes what Core's `/v1/conversations` holds (section 11).

## 3. What Core provides today

![Core coupling](./conversation-service-diagrams/01-current-core-coupling.svg)

_Source: [`conversation-service-diagrams/01-current-core-coupling.mmd`](./conversation-service-diagrams/01-current-core-coupling.mmd)_

In Core, a conversation is not a feature of its own. It is one of about 35 resource types (`ai-dial-core`: `storage/src/main/java/com/epam/aidial/core/storage/resource/ResourceTypes.java`) handled by shared machinery. Core has little code specific to conversations:

- a schema check on upload (`server/…/data/Conversation.java`, `ResourceController.validateRequestBody`);
- link rewriting during publication (`PublicationService`, `PublicationUtil.replaceConversationLinks`).

Everything else a conversation has comes from being a Core resource:

| Core mechanism                      | What it gives a conversation                                                                                                    | In variant B                               |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `ResourceService`                   | get, put, delete; `ETag` with `If-Match`/`If-None-Match`; locks; Redis write-behind to S3 (`syncDelay` 120 s, `maxSize` 64 MiB) | Rebuilt on PostgreSQL                      |
| Metadata listing                    | folders by prefix; recursive pages of up to 1000 items                                                                          | Rebuilt as queries                         |
| `ShareService`, `InvitationService` | invitation links, accept, revoke, discard, shared-with-me lists, folder shares                                                  | Rebuilt (section 8)                        |
| `ResourceOperationService`          | move and copy; on move, carries share grants and invitations along                                                              | Rebuilt                                    |
| `PublicationService`                | review bucket, admin approval, copy into the public bucket, attachment link rewrite, folder rules                               | Kept in Core through snapshots (section 9) |
| `ResourceTopic`                     | events for `POST /v1/ops/resource/subscribe`                                                                                    | Rebuilt (section 10)                       |
| `OrgUnitService`                    | unit folders in the shared space, conversations included                                                                        | Stays in Core (public space)               |

chat-api talks to Core today through the generated SDK client: `getConversation`, `saveConversation`, `deleteConversation`, `getConversationMetadata`, `getSharedResources`, `shareResource`, `createPublication`, `moveResource`, `subscribeToResources` and the invitation calls. The browser never calls Core for conversations.

[Variant A, section 3](./conversation-index-design.md#3-current-state) describes what the list cannot get from Core and how chat-api works around it. That description applies here unchanged.

## 4. Architecture

![High-level architecture](./conversation-service-diagrams/02-high-level-architecture.svg)

_Source: [`conversation-service-diagrams/02-high-level-architecture.mmd`](./conversation-service-diagrams/02-high-level-architecture.mmd)_

### 4.1 Where the service lives

- **Recommended:** a new Nx application, `apps/conversation-service`. It follows the conventions of `apps/chat-api`: versioned URI routes, DTOs with `class-validator`, and OpenAPI as in `.claude/rules/nestjs-best-practices.md`. chat-api consumes it through a generated client.
  - A generated client lib needs the same exception that `libs/chat-api-client` has in `AGENTS.md`, or chat-api has to use the OpenAPI types directly.
  - `docs/architecture.md` must record the new app when it is added.
- **Alternative:** a separate repository with its own release, as `ai-dial-config-studio` has. That is better if other DIAL products should use the service, and costlier for a team that owns Chat.
- **Recommendation:** start in this monorepo and split it out later if a second product needs it.

### 4.2 chat-api integration

- The repository port that phase 0 introduces (shared with variant A) gets a second implementation, `ServiceConversationRepository`. chat-api chooses the implementation per bucket from the bucket's migration state (section 12).
- chat-api keeps everything that is not storage: completions and streaming, LLM naming, scheduled-task unread state, pins and read state (Core files keyed by conversation URL), and the publication UI flows.
- Public conversations still come from Core. chat-api merges them with the service's private ones, the same way it merges buckets today.
- chat-api's own API, `/api/v1/conversations/*`, keeps its shape in the first version. The browser does not see the switch.

### 4.3 Core side effects need the user's token

The service holds no Core credential that can act for a user. Each Core side effect therefore runs inside the request, with the token of the user it acts for: creating or accepting the Core invitation for attachments, revoking it, and creating or deleting a publication snapshot. When one of these fails, it stays in the `outbox` table and is replayed on the next request that carries that user's token. It is never dropped silently. For an inactive user, a revoke can stay pending until that user returns (section 17).

## 5. Identity and access

![Identity](./conversation-service-diagrams/03-identity.svg)

_Source: [`conversation-service-diagrams/03-identity.mmd`](./conversation-service-diagrams/03-identity.mmd)_

### 5.1 Recommended: direct call with the user's token

- **Two credentials per call.** chat-api forwards the user's access token (`req.user.at`) and proves its own identity with a service credential: mTLS inside the cluster, or a signed header with a key from the environment. Network policy lets only chat-api and dial-scheduler reach the service.
- **Identity comes from Core.** The service resolves identity through Core with the user's token:
  - `GET /v1/bucket` returns the owner bucket, the same string Core uses in conversation URLs;
  - `GET /v1/user/info` returns the user id and roles.

  The result is cached by `sha256(token)` until the token's `exp`, in a bounded LRU.

- **The caller cannot assert a bucket.** chat-api already resolves the bucket at sign-in (`BucketService.getUserBucket`) and could pass it, but the service must not trust a bucket the caller asserts.
- **API keys.** dial-scheduler's on-behalf-of credentials go through the same two calls. It still has to be verified that `/v1/bucket` returns the user's bucket for those credentials.

### 5.2 Alternative: a Core application runner

Config Studio (`ai-dial-config-studio`: `docs/core-integration.md`) registers its backend as a Core application:

- Core admits the caller by the application's `userRoles` and replaces `API-KEY` with a per-request key.
- On every request, uncached, the backend verifies that key with `GET /v1/bucket`, `GET /openai/applications/{id}` and `GET /v1/user/info`.

For conversations this would mean three extra Core calls and an extra hop on every save after every message. Per-request keys also cannot use the Share API, which section 8 needs. This shape fits exposing conversations to other DIAL applications later, not the chat hot path.

### 5.3 Authorization

- **Owner:** `owner_bucket` equals the resolved bucket. Full access.
- **Recipient:** a `share_grant` row for the conversation, or for a folder that contains it, whose `grantee_bucket` equals the resolved bucket. Read access, or read/write as granted.
- **Anyone else:** `404`, the same answer as for a missing conversation.
- Every query carries the bucket predicate. The first version has no administrator path.

## 6. Data model

![Data model](./conversation-service-diagrams/04-data-model.svg)

_Source: [`conversation-service-diagrams/04-data-model.mmd`](./conversation-service-diagrams/04-data-model.mmd)_

```sql
CREATE TABLE conversation (
  id               uuid        PRIMARY KEY,
  resource_url     text        NOT NULL UNIQUE, -- conversations/{bucket}/{path}, as clients use it today
  owner_bucket     text        NOT NULL,
  folder_path      text        NOT NULL,        -- decoded, '' at the root
  leaf_name        text        NOT NULL,        -- last path segment
  title            text        NOT NULL,        -- body.name
  deployment_id    text,                        -- body.model.id
  created_at       timestamptz NOT NULL,
  updated_at       timestamptz NOT NULL,
  last_activity_at timestamptz NOT NULL,
  version          bigint      NOT NULL,        -- source of the ETag
  body             jsonb       NOT NULL,
  body_bytes       integer     NOT NULL,
  search           tsvector    NOT NULL         -- maintained on write from title and message text, capped
);

CREATE INDEX conversation_recent ON conversation (owner_bucket, last_activity_at DESC, id DESC);
CREATE INDEX conversation_folder ON conversation (owner_bucket, folder_path);
CREATE INDEX conversation_search ON conversation USING gin (search);

CREATE TABLE share_grant (
  id              uuid        PRIMARY KEY,
  owner_bucket    text        NOT NULL,
  conversation_id uuid        REFERENCES conversation (id) ON DELETE CASCADE,
  folder_path     text,                          -- set for a folder share instead of conversation_id
  grantee_bucket  text        NOT NULL,
  permissions     text        NOT NULL,          -- READ | READ_WRITE
  accepted_at     timestamptz NOT NULL,
  CHECK ((conversation_id IS NULL) <> (folder_path IS NULL))
);

CREATE INDEX share_grant_grantee ON share_grant (grantee_bucket);
```

The diagram also shows `folder`, `share_invitation`, `share_invitation_item`, `outbox` and `bucket_migration`, which follow the same pattern.

### 6.1 Identifiers

- **`resource_url` keeps today's URL form.** The frontend, pins, viewed ids, read state, share links, scheduled-task records and Core publications all reference a conversation by URL, and they keep working without translation. Migrated conversations keep their exact URLs.
- **New conversations get the leaf `{deploymentKey}__{uuid}`.** The title lives only in `title` and in the body. A rename changes `title`, never `resource_url`.
- **A move changes the URL.** It changes `folder_path` and `resource_url`, as Core's move does today, and moves share grants in the same transaction.
- **Readers that parse the title from the path** are the same ones listed in [variant A, section 9](./conversation-index-design.md#9-display-name-independent-of-the-path).

### 6.2 Versions and conditional writes

- `ETag` is `"<version>"`.
- `PUT` with `If-Match` runs `UPDATE … SET …, version = version + 1 WHERE id = $1 AND version = $2`. Zero rows means `412`.
- `PUT` with `If-None-Match: *` runs `INSERT … ON CONFLICT DO NOTHING`. Zero rows means `412`.
- These semantics match `saveConversationIfMatch` and `updateConversation` in [`conversation-persistence.port.ts`](../../apps/chat-api/src/conversations/conversation-persistence.port.ts), so the generation code does not change.
- There is no write-behind cache: a write is durable when it commits. Reads go to PostgreSQL; v1 plans no read cache.

### 6.3 Folders

Folders are implicit in `folder_path`, the way Core folders are key prefixes. The `folder` table holds explicitly created folders so that an empty folder survives. Whether Chat needs empty conversation folders is an open question.

### 6.4 Limits

- Core's default `maxSize` is 64 MiB per resource. The service enforces its own limit: the same 64 MiB at the API, and an alert above 1 MiB.
- PostgreSQL compresses large `jsonb` values out of line (TOAST).
- `search` is capped at a fixed amount of text per conversation. The cap and the text-search configuration (`simple` or per locale) are open questions.

## 7. Service API

All routes are versioned under `/v1`. Item routes take the conversation URL as a query parameter, as chat-api's own `?path=` routes do.

| Service route                                                                                               | Replaces in Core                                                         |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `GET /v1/conversations` with `folder`, `recursive`, `cursor`, `limit`, `q`                                  | `GET /v1/metadata/conversations/{bucket}/{path}`                         |
| `GET /v1/conversations/shared`                                                                              | `POST /v1/ops/resource/share/list` with `with: me`                       |
| `GET /v1/conversation?url=`                                                                                 | `GET /v1/conversations/{bucket}/{path}`                                  |
| `PUT /v1/conversation?url=` with `If-Match` or `If-None-Match`                                              | `PUT /v1/conversations/{bucket}/{path}`                                  |
| `DELETE /v1/conversation?url=` with `If-Match`                                                              | `DELETE /v1/conversations/{bucket}/{path}`                               |
| `POST /v1/conversations/move`, `POST /v1/conversations/copy`                                                | `POST /v1/ops/resource/move`, `/v1/ops/resource/copy`                    |
| `POST /v1/conversations/deletions`                                                                          | A series of `DELETE` calls                                               |
| `POST /v1/shares/invitations`, `GET /v1/shares/invitations/{id}`, `POST /v1/shares/invitations/{id}/accept` | `POST /v1/ops/resource/share/create`, `/v1/invitations/{id}`             |
| `POST /v1/shares/revoke`, `POST /v1/shares/discard`, `GET /v1/shares/by-me`                                 | `/v1/ops/resource/share/revoke`, `/discard`, `/list` with `with: others` |
| `POST /v1/conversation/publish?url=`                                                                        | Still calls `POST /v1/ops/publication/create` (section 9)                |
| `GET /v1/watch?urls=` (SSE)                                                                                 | `POST /v1/ops/resource/subscribe`                                        |

## 8. Sharing

![Sharing](./conversation-service-diagrams/05-sharing.svg)

_Source: [`conversation-service-diagrams/05-sharing.mmd`](./conversation-service-diagrams/05-sharing.mmd)_

- **The service owns grants and invitations.** A folder share grants everything below the folder, as in Core.
- **Attachments are Core files, and the recipient must be able to read them.** When the service creates its own invitation, it also creates a Core invitation for the attachment files, with the owner's token. When the recipient accepts, it accepts that Core invitation with the recipient's token. The user handles one link.
- **Accept:** Core first, then the grant row. A retry is idempotent on both sides.
- **Revoke and discard:** the grant rows go first, then the Core file grants are revoked. A failed Core step waits in the outbox for the owner's next request, because only the owner's token can revoke (section 4.3).
- **Attachments added after a share:** the service must extend the Core grant, by re-inviting or another way. Today's Core behaviour for this case still needs checking.
- **Shares that exist in Core before migration** are moved as described in section 12.2.

## 9. Publication

![Publication](./conversation-service-diagrams/06-publication.svg)

_Source: [`conversation-service-diagrams/06-publication.mmd`](./conversation-service-diagrams/06-publication.mmd)_

- **Why publication stays in Core:** DIAL Admin reviews and approves publications there, and the public bucket, its folder rules and org-unit folders are Core concepts.
- **How the service publishes:**
  1. It writes the current body as a snapshot into the author's Core bucket, at `conversations/{bucket}/.publication-snapshots/{uuid}`.
  2. It calls `POST /v1/ops/publication/create` with the snapshot and its attachment files.
  3. From there Core works exactly as today: it copies the snapshot into the review bucket, Admin reviews it, and approval copies it into the public bucket and rewrites the attachment links.
- **Records:** the service records the link between the conversation, the snapshot and the publication. chat-api's `publish-history` and `unpublish` keep using the Core publication APIs.
- **Clean-up:** after approval, rejection or deletion, the snapshot is deleted (through the outbox, with the author's token).
- **Duplicate:** duplicating a public conversation reads it from Core and writes the copy into the service.

## 10. Change notifications

![Watch](./conversation-service-diagrams/07-watch.svg)

_Source: [`conversation-service-diagrams/07-watch.mmd`](./conversation-service-diagrams/07-watch.mmd)_

- **Every write commits a `NOTIFY conversation_changes`.** The payload is small: the URL hash, the version and the owner bucket hash, well under PostgreSQL's 8000-byte payload limit.
- **Fan-out:** each service pod keeps one `LISTEN` connection and fans events out to its SSE subscribers. Access is checked when a client subscribes.
- **chat-api:** `POST /api/v1/conversations/watch` proxies the service stream instead of Core's, in the same event shape.
- **`NOTIFY` is not durable.** On reconnect the client re-reads the version. A pod restart loses only in-flight events.
- **PgBouncer:** in transaction mode it does not support `LISTEN`, so the listener uses a direct connection.

## 11. Other writers and readers

| Party                                                     | Today                                                                                    | In variant B                                                                                                     |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `dial-scheduler`                                          | `PUT /v1/conversations/{bucket}/.scheduler/{scheduleId}/…` with on-behalf-of credentials | Writes runs to the service; its client and path builder change; identity as in section 5.1, still to be verified |
| Clients of Core `/v1/conversations` other than Chat today | Read and write user conversations                                                        | No longer see migrated conversations; inventory them before cutover                                              |
| Older Chat releases                                       | Same as above                                                                            | Same as above; cutover requires every deployed Chat to use the service                                           |
| DIAL Admin                                                | Reviews publications; may list user assets                                               | Publications unchanged (snapshots in Core); views of user conversations lose migrated data                       |
| Project conversations                                     | Stored inside Core PROJECT resources                                                     | Unchanged; a later phase                                                                                         |

A permanent compatibility mirror, where Core keeps being written forever, is possible but not recommended beyond the soak period: it doubles every write, and Core's copy would remain the one other clients see.

## 12. Migration

![Migration](./conversation-service-diagrams/08-migration.svg)

_Source: [`conversation-service-diagrams/08-migration.mmd`](./conversation-service-diagrams/08-migration.mmd)_

### 12.1 Copying conversations

- **The unit of migration is a bucket,** and `bucket_migration` records its state.
- **Read bodies through the Core API.** That way, writes still sitting in Redis are included, and gzip and blob metadata stay Core's concern.
- **Credentials:** an active user's bucket is copied on their visit, with their token. The long tail of inactive buckets needs a migration job with a credential that can read any bucket, for example Core administrator access, which must be confirmed.
- **Reading S3 directly is not recommended.** It would couple the job to Core's storage layout, compression and blob metadata. It would also require each bucket to be quiet for longer than `syncDelay` plus `syncPeriod` (about three minutes by default) before copying.
- **What each conversation keeps:** its URL, `createdAt`, `updatedAt` and `author` from the metadata, and its body.

### 12.2 Copying shares

- **Owner side:** `POST /v1/ops/resource/share/list` with `with: others`, using the owner's token, returns the grants. They become `share_grant` rows. The Core file grants for attachments stay as they are.
- **Recipient side:** a recipient's Core shared-with-me list keeps entries for conversations whose owners have not migrated yet. Until every owner is migrated, chat-api merges two sources:
  - Core shared items, for owners not yet migrated;
  - service shared items, for owners already migrated.

  A Core entry whose owner has migrated is hidden, and discarded on the recipient's next visit.

- **Pending Core invitations for conversations:** Core honours them until the owner migrates. After that they are either re-created in the service or expire; this is an open question.

### 12.3 Cutover and rollback

| State          | Primary | Writes                                                  | Reads   |
| -------------- | ------- | ------------------------------------------------------- | ------- |
| `legacy`       | Core    | Core                                                    | Core    |
| `copying`      | Core    | Core                                                    | Core    |
| `shadow`       | Core    | Core first, the service second; the job compares copies | Core    |
| `migrated`     | Service | Service first, Core second during the soak              | Service |
| `core_cleaned` | Service | Service                                                 | Service |

- **Moving a bucket between states** happens behind a short per-bucket write fence: the state change and the last delta copy run under a lock. A conditional write that crosses the switch gets `412`, and the client retries as it does today.
- **Rollback** from `migrated` is switching the state back, because Core received every write during the soak.
- **`core_cleaned`:** after the soak, the Core copies are deleted through the Core API and dual writes stop.

### 12.4 Scale

Volume and duration depend on the number and size of conversations, which have to be measured first. Core's read throughput bounds the bulk copy; PostgreSQL does not.

## 13. Operations

- PostgreSQL with high availability and point-in-time recovery. Backups follow the retention rules for conversation data.
- **Sizing:** body bytes dominate. Estimate them from Core storage metrics before choosing an instance class.
- **Connections:** service pods × pool size, plus one `LISTEN` connection per pod.
- **Every Chat deployment** must now run the service and PostgreSQL. Helm charts and installation docs change.
- **User deletion:** deleting a user in Core does not notify the service, so a periodic job or a Core-side hook is needed (open question).

## 14. Security and privacy

- **Conversation bodies leave Core storage.** They hold the full chat content, including personal data, and leave Core's encryption and retention controls with it. The PostgreSQL instance must meet the same requirements: encryption at rest, a restricted network, audited access and retention.
- **Only chat-api and dial-scheduler can reach the service.** Every call carries a service credential and a user token, and identity always comes from Core.
- **Bucket filtering:** every query filters by the resolved bucket, with a test per rule. No route accepts a bucket from the caller.
- **Logs:** no body, title or URL; only hashed bucket ids.
- **DTO validation** follows `.claude/rules/nestjs-best-practices.md`, including `@Matches` allowlists for every path segment and URL.

## 15. Observability

- Request latency per route, PostgreSQL query latency and pool saturation.
- Identity cache hit rate and the latency of Core identity calls.
- Outbox depth and age, and failures of Core side effects.
- `NOTIFY` fan-out lag and SSE subscribers per pod.
- Migration: buckets per state, copy throughput, shadow mismatches and rollbacks.

## 16. Rollout and effort

| Phase | Content                                                                                                                             | Rough effort |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| 0     | Repository port in chat-api (shared with variant A)                                                                                 | 3–5 days     |
| 1     | Service skeleton: identity, CRUD, listing, conditional writes, watch; chat-api implementation behind a flag; test environments only | 3–4 weeks    |
| 2     | Migration job, shadow mode, per-bucket cutover and rollback                                                                         | 2–3 weeks    |
| 3     | Sharing with attachment bridging, and migration of shares                                                                           | 3–4 weeks    |
| 4     | Publication through snapshots; scheduler integration                                                                                | 2–3 weeks    |
| 5     | Soak, Core clean-up, operations (Helm, backups, runbooks)                                                                           | 2+ weeks     |

- **MVP (phases 0–2):** about 1.5 to 2 months to a service running in a test environment.
- **Production cutover needs phases 3 and 4 as well,** because a migrated user must still be able to share and publish. Parity in production takes 3 to 5 months or more.
- These are judgements from the size of the code involved, not measurements.

## 17. Risks and open questions

1. **Motivation and volume.** Which problem justifies moving the source of truth: message search, analytics, retention or Core cost? How many conversations and bytes does a bucket hold?
2. **Other clients of Core `/v1/conversations`.** Who reads or writes them besides chat-api and dial-scheduler?
3. **dial-scheduler identity.** Does `/v1/bucket` return the user's bucket for its on-behalf-of credentials?
4. **Migration credential.** Can the job read inactive buckets with a Core administrator credential, or is migration lazy only?
5. **Attachments added after a share,** and today's Core behaviour for them.
6. **Pending Core invitations** at the owner's cutover.
7. **Core side effects for inactive users** (section 4.3): a revoke may wait until the owner returns.
8. **User deletion and retention.**
9. **Empty conversation folders.**
10. **Search:** the text-search configuration and the size cap of `search`.
11. **Where the code lives:** a monorepo app or a separate repository, and the generated client's exception to the lib isolation rule.

## 18. Comparison with variant A

|                                      | [Variant A: index](./conversation-index-design.md) | Variant B: service                                          |
| ------------------------------------ | -------------------------------------------------- | ----------------------------------------------------------- |
| Source of truth                      | Core                                               | PostgreSQL                                                  |
| Core changes                         | None                                               | None required; Core no longer holds chat conversations      |
| Sharing, publications, move          | Unchanged                                          | Sharing and move rebuilt; publications bridged through Core |
| Display name without moving the file | Yes                                                | Yes                                                         |
| Pagination and title search          | Yes                                                | Yes                                                         |
| Message search and analytics         | No                                                 | Possible                                                    |
| Writes outside chat-api              | Visible after a reconcile                          | Must be rerouted to the service                             |
| Operational cost                     | Optional PostgreSQL for chat-api                   | A new service, PostgreSQL and a data migration              |
| Rough effort                         | 2–4 weeks for phases 0–2                           | MVP 1.5–2 months; parity 3–5 months or more                 |

Variant A solves the display-name, ordering, pagination and title-search problems at a fraction of the cost. Variant B is justified only when the source of truth itself has to move. Both start with the same phase 0.

## 19. Evidence

Read in local checkouts, not exercised against a deployment: Chat `6ad9fb3fa` (2026-11-27), Core `cb6a3e3a7` (2026-10-30), `dial-scheduler` `974c48a` (2026-08-14), Config Studio `docs/core-integration.md` (local checkout), and the Admin frontend `6acd24cff` (2026-05-20, stale).
