# Sharing as an Access Graph in DIAL Core

**Status:** Proposal. Nothing in this document is implemented.
**Updated:** 2026-11-28
**Components:** DIAL Core: `ShareService`, `InvitationService`, `AccessService`, `ResourceOperationService`, `ResourceController`, `ApplicationService`; a new grant store (PostgreSQL); DIAL Chat (no change required)
**Scope:** How Core stores, checks and lists shares and invitations, and how access follows a shared resource's dependencies
**Related:** [Conversation index (variant A)](../conversation-storage/conversation-index-design.md), [Conversation service (variant B)](../conversation-storage/conversation-service-design.md)

[Diagram sources and regeneration](./sharing-graph-diagrams/README.md) · [Русская версия](./sharing-graph-design.ru.md)

## 1. Decision

Sharing stays inside DIAL Core, and its storage changes from per-bucket JSON documents to an access graph in one transactional store.

- **Nodes:** subjects (user and project buckets), resources (URLs, where folders end with `/`) and invitations.
- **Stored edges:**
  - grants, with their provenance: who granted, through which invitation, and on top of which re-share;
  - dependency edges, which Core derives from resource bodies: a conversation depends on its attachments, and an application on the files in its properties.
- **Implied edges:** folder parents are implied by the URL and not stored.

`AccessService` keeps its rule chain. Only the "shared" step moves onto the graph: grants on the URL and its ancestors, then READ through dependency edges inside the owner's bucket.

Every public route and payload stays the same. The recommended store is PostgreSQL behind a `GrantStore` interface; section 6 also gives the Redis alternative. Existing data moves through dual writes, a backfill, shadow checks and a switch that can be rolled back.

## 2. Why sharing first

In both conversation storage variants, sharing was the expensive and fragile part:

- recipients cannot read attachments unless every attachment is shared explicitly;
- the same share is recorded twice, with no transaction between the two records;
- a move rewrites several documents;
- in variant B the whole share model would have had to be rebuilt next to Core.

Fixing sharing inside Core first removes the attachment problem for every client, makes "shared with me" and "shared by me" cheap indexed queries, and gives later work one place to ask "who may read this, and why".

## 3. Goals and non-goals

Goals:

- One normalised record per grant, with no owner and recipient copies, and an atomic transaction per share operation.
- A check keyed by the resource, with folder inheritance, costing a bounded number of indexed lookups instead of parsing a document whose size grows with the number of shares.
- READ access along dependency edges that Core derives itself: recipients of a conversation can read its attachments, including attachments added after the share.
- Provenance on every grant, enabling audit, per-user revoke and cascading revoke later.
- Listings by recipient and by owner from indexes.
- A move that rewrites one resource's grants, invitations and dependency edges in one transaction.
- Unchanged API and client behaviour, apart from the intended changes in section 10.
- Room for more subject kinds (roles, groups, org units) without another storage change.

Non-goals:

- Replacing the rule-based steps of `AccessService`: own bucket, admin, global reader, public folder rules, org-unit roles, per-request keys, attachments auto-shared with a per-request key, review copies.
- Changing publications.
- New sharing UX such as per-user revoke or sharing with a group. The model allows it, but this design does not deliver it.
- Moving conversations out of Core.

## 4. Current state

### 4.1 Storage

![Current model](./sharing-graph-diagrams/01-current-model.svg)

_Source: [`sharing-graph-diagrams/01-current-model.mmd`](./sharing-graph-diagrams/01-current-model.mmd)_

Core keeps sharing in three kinds of JSON documents, written through `ResourceService` (Redis cache in front of the blob store). The code is in `ai-dial-core`: `server/src/main/java/com/epam/aidial/core/server/service/ShareService.java`, `InvitationService.java` and `data/SharedResources.java`, `SharedByMeDto.java`, `Invitation.java`.

| Document                      | Owner of the bucket | Content                                                                                                              |
| ----------------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `shared_with_me/<type>/share` | Recipient           | `SharedResources`: per URL, `permissions`, `author`, `sharedBy[{user, permissions, acceptedAt}]`, `shareCredentials` |
| `shared_by_me/<type>/share`   | Owner               | `SharedByMeDto`: per permission, URL → recipient bucket locations; `limits` per URL; `userIdToDisplayName`           |
| `invitations/invitations`     | Invitation creator  | `InvitationsMap`: id → `resources`, `createdAt`, `expireAt`, `author`, `maxAcceptedUsers`, `acceptedUserLocations`   |

- An invitation id is the encrypted path of its document plus a random key, so Core can find the document from the id alone (`getInvitationResource`).
- Expired invitations are evicted lazily, when they are read.

### 4.2 Access check

![Access chain](./sharing-graph-diagrams/02-access-chain.svg)

_Source: [`sharing-graph-diagrams/02-access-chain.mmd`](./sharing-graph-diagrams/02-access-chain.mmd)_

`AccessService.lookupPermissions` runs a chain of rules and stops for a resource once it has every requested permission: own bucket, admin, global reader, auto-shared attachments of a per-request key, per-request permissions, application resources, review copies, public folder rules, **shared access**, application self access, chained schema-rich applications and, last, org-unit roles.

The shared step (`getSharedAccess` → `ShareService.getPermissions`) uses the initiator's bucket, as the `resource-access-control` spec requires. It loads the caller's whole `shared_with_me` document for the resource type and unions the permissions recorded for the URL and for each ancestor folder. Checks run on `taskExecutor`, off the event loop (`AccessControlBaseController`).

### 4.3 Operations

| Operation                      | What Core does today                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `share/create`                 | Validates (no empty list, no `SHARE` alone, one owner bucket). Adds the files of a shared application (`addCustomApplicationRelatedFiles`, from the application type schema) and the global credentials of a toolset shared with `shareCredentials`. Checks re-share rights against the caller's `shared_with_me` (`SHARE`, never with `WRITE`). Records per-resource limits from role `share` settings in the owner's `shared_by_me`. Appends the invitation; its TTL is the smallest per-type TTL. |
| `invitations/{id}?accept=true` | Inside an update of the invitations document, adds the recipient to `acceptedUserLocations` and checks `maxAcceptedUsers`; an expired invitation is dropped instead. Within that update, under the owner's bucket lock, checks per-resource limits and adds the recipient to `shared_by_me`. Then, under the recipient's bucket lock, adds the URLs to `shared_with_me`.                                                                                                                             |
| `share/revoke`                 | Under the owner's bucket lock: strips permissions from pending invitations; removes them from every recipient's `shared_with_me`; then rewrites `shared_by_me`. Applies to all recipients of the resource; there is no per-user revoke.                                                                                                                                                                                                                                                              |
| `share/discard`                | Under the recipient's bucket lock: removes the URLs from the caller's `shared_with_me` and the caller from the owner's `shared_by_me`.                                                                                                                                                                                                                                                                                                                                                               |
| `share/copy`, move             | Copy adds every recipient of the source to the destination in both kinds of documents. A move within a bucket is copy, then revoke, plus moving invitation links. A move to another bucket revokes.                                                                                                                                                                                                                                                                                                  |
| Delete                         | Under the bucket lock: removes the resource from invitations (dropping empty invitations) and revokes it.                                                                                                                                                                                                                                                                                                                                                                                            |
| `share/list`                   | `with: me` parses the caller's `shared_with_me` documents. `with: others` parses the caller's `shared_by_me` documents. Both add `createdAt`/`updatedAt` by reading resource metadata.                                                                                                                                                                                                                                                                                                               |

### 4.4 Dependencies today

Core already follows dependencies in three places, each in its own way:

- **Application files.** `share/create` adds the files an application's type schema points to (`ApplicationSchemaService.getFiles`), and fails if any of them is outside the sharer's bucket. Revoking the application does not revoke those files.
- **Toolset credentials.** With `shareCredentials`, `share/create` adds a READ grant on the toolset's global credentials, and revoke removes it (`addSharedCredentialsToRevoke`).
- **Attachments of a request.** A per-request key carries the files, folders, prompts, skills and deployments attached to the request (`getAutoSharedAccess`). This covers an application that handles a request, not a user who received a share.

Core does not follow a conversation's attachments at all. Its `Conversation` model does not even read `custom_content`.

### 4.5 How Chat compensates

Chat's BFF (`apps/chat-api/src/share/`) closes some of these gaps on the client side, and lives with others:

- **Conversation attachments are added to the share request.**
  - `createShareLink` reads the conversation and collects every `url` and `reference_url` of message attachments, stage attachments and citation sources that starts with `files/` (`collectConversationResourceUrls` in [`share-resource.util.ts`](../../apps/chat-api/src/share/utils/share-resource.util.ts)).
  - It keeps the ones in the conversation's own bucket and sends them in the same `share/create` call, with the same permissions ([`share-invitation.service.ts`](../../apps/chat-api/src/share/invitation/share-invitation.service.ts)).
  - Files in other buckets are dropped, because Core rejects requests that mix owners.
- **That set is frozen at share time.** Attachments added later are not shared, and neither are the attachments of chats inside a shared project; Chat's own archived project-sharing design records the resulting `403`.
- **Applications** get their `dial-prompt` skills and an uploaded icon file added, on a best-effort basis. That is a different set from the schema files Core adds on its own (section 4.4).
- **Permissions:** View sends `READ`, and Edit sends `READ` and `WRITE`. Chat never requests `SHARE`, so re-sharing never starts from Chat. Conversations are always view-only.
- **No folder shares from Chat.** `POST /api/v1/share` rejects folder URLs, and the conversation and prompt listings drop folder entries. Chat never creates share links for files; it only lists, revokes and discards file shares.
- **Workarounds for Core's answers:**
  - accept returns an empty body, so the BFF reads the invitation first to learn what was shared;
  - error kinds are recognised by substring;
  - revoke cannot target one recipient;
  - discarding something that was never shared is a silent `200`, so the BFF checks first.

Dependency edges make the attachment collection unnecessary, and also cover the cases it misses: attachments added later, and other clients that do not collect attachments at all.

### 4.6 Problems

1. **Every grant is stored twice.** The recipient copy decides access and the owner copy feeds "shared by me" and limits. They are updated in separate steps under different bucket locks, with no transaction, so a failure between the steps leaves them disagreeing.
2. **Lost updates on the owner document.** `revokeSharedAccess` rewrites `shared_by_me` from the copy it read before removing recipients (`state` at `ShareService.java:535`), not from the `ownerState` that `computeResource` passes in. Revoke holds the owner's bucket lock, but `share/discard` (recipient's lock) and the limit update in `share/create` (no lock) also write that document, so their concurrent changes can be lost.
3. **Check cost grows with the number of shares.** Every check of a foreign private resource parses the caller's whole `shared_with_me` document for that type. Every accept and revoke rewrites whole documents.
4. **No provenance.** A re-share is recorded as a direct recipient of the owner, and `sharedBy` keeps only a display name. There is no per-user revoke, and nothing records which grant a re-share depends on.
5. **Dependencies are ad hoc.** Application files are added on create but not removed on revoke. Toolset credentials have their own path. Conversation attachments are left to the client, and attachments added after the share stay unreadable for recipients.
6. **Moves are multi-document.** A move rewrites the owner document, every recipient document and the invitations document in separate steps.
7. **Subjects are bucket locations only.** Sharing with a role, group or org unit has nowhere to live.

## 5. Target model

![Graph model](./sharing-graph-diagrams/03-graph-model.svg)

Thick arrows are stored grants (subject → grant → resource). Thin arrows are stored dependency edges and grant provenance (invitation, parent grant). Dotted arrows are folder containment implied by the URL and are never stored. The owner A has no grant: ownership comes from the bucket.

_Source: [`sharing-graph-diagrams/03-graph-model.mmd`](./sharing-graph-diagrams/03-graph-model.mmd)_

### 5.1 Nodes

- **Subject:** a bucket, `Users/<sub>/` for a user or `Keys/<project>/` for a project key, stored encrypted as in resource URLs. Later: role, group, org unit.
- **Resource:** a URL `<type>/<bucket>/<path>`. A folder ends with `/`. The owner is the URL's bucket.
- **Invitation:** a pending offer of permissions on a set of resources of one owner bucket.

### 5.2 Edges

| Edge         | From → to             | Stored               | Attributes                                                                                                                |
| ------------ | --------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `owner`      | subject → its bucket  | No (bucket match)    | Full access, decided earlier in the chain                                                                                 |
| `grant`      | subject → resource    | Yes                  | permissions (READ, WRITE, SHARE), `granted_by`, invitation, parent grant for a re-share, `acceptedAt`, `shareCredentials` |
| `parent`     | resource → folder     | No (URL prefix)      | —                                                                                                                         |
| `depends_on` | resource → resource   | Yes, derived by Core | kind: `ATTACHMENT` or `APPLICATION_FILE`                                                                                  |
| `offers`     | invitation → resource | Yes                  | permissions, `shareCredentials`, author                                                                                   |

### 5.3 Permission rules

For a subject `U` and a private resource `R` in another bucket, where `anc(R)` is `R` with all its ancestor folders:

```text
grants(U, R)  = union of grant(U, X).permissions for X in anc(R)

write(U, R)   = WRITE in grants(U, R)
share(U, R)   = SHARE in grants(U, R)             -- a re-share may offer READ only, as today
read(U, R)    = READ in grants(U, R)
             or exists D, X in anc(R): depends_on(D, X) and read(U, D)   -- depth <= maxDepth
```

In Zanzibar-style notation, for readers who know it:

```text
definition file {
  relation parent: folder
  relation viewer: subject
  relation editor: subject
  relation sharer: subject
  relation dependent_of: conversation | application   // same bucket only, derived by Core
  permission read  = viewer + editor + parent->read + dependent_of->read
  permission write = editor + parent->write
  permission share = sharer + parent->share
}
```

### 5.4 Dependency rules

- **Same bucket only.** An edge exists only when the target is in the source's bucket. A reference to a file in another bucket (for example, a file shared with the owner) creates no edge, so a share can never pass on access the sharer does not own.
- **READ only.** WRITE and SHARE never travel along dependency edges.
- **Core derives edges from stored bodies** and never accepts them from a client.
- **Depth limit:** `maxDepth`, default 2. The v1 edges need only one hop. A folder attachment covers the files under it through `anc(R)`, not through depth.
- **Private buckets only.** No edges exist for the public bucket or review buckets; public folder rules and review access already decide those.

## 6. Storage

### 6.1 Options

| Criterion                                                          | PostgreSQL                                                       | Redis as the primary store                                           | Restructured `ResourceService` documents |
| ------------------------------------------------------------------ | ---------------------------------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------- |
| Atomic multi-row update (accept, move)                             | Yes, transactions                                                | Only within one hash slot (one owner) through Lua                    | No                                       |
| Indexed lookups by owner, recipient, URL prefix, dependency target | Yes                                                              | Hand-built indexes, each updated separately                          | No                                       |
| Durability and point-in-time recovery                              | Standard                                                         | Depends on AOF and backup settings; Core uses Redis as a cache today | Blob store                               |
| Audit and ad-hoc queries                                           | SQL                                                              | Scans                                                                | Scans of blob documents                  |
| New dependency for installations                                   | Yes                                                              | No, but needs a separate no-eviction database                        | No                                       |
| Fit with Core today                                                | New. Core has no relational database (no JDBC in `build.gradle`) | Redisson is already used                                             | Status quo                               |

### 6.2 Recommendation

- **PostgreSQL, behind a `GrantStore` interface.** The model is relational: rows with several indexes, multi-row transactions and prefix queries. Shares are human actions, so the volume is modest, and dependency edges grow with attachments.
- **Calls are blocking, which is acceptable here.** Share operations and checks already run on `taskExecutor`, off the event loop, so a JDBC driver with a pool fits the existing threading model.
- **The legacy documents are a second `GrantStore` implementation.** That is what makes dual writes, shadow checks and rollback possible.
- **Requirement for installations:** once `sharing.store` leaves `legacy`, every installation needs PostgreSQL. This is the main decision for the Core team (section 18).

### 6.3 PostgreSQL schema

```sql
CREATE TABLE share_grant (
  id                bigserial   PRIMARY KEY,
  owner_bucket      text        NOT NULL,  -- encrypted owner bucket, the second segment of resource_url
  resource_url      text        NOT NULL,  -- conversations/<b1>/folder/ or files/<b1>/a.png; folders end with /
  resource_type     text        NOT NULL,  -- CONVERSATION, FILE, PROMPT, APPLICATION, TOOL_SET, SKILL, PROJECT, CREDENTIALS
  subject_bucket    text        NOT NULL,  -- encrypted recipient bucket
  subject_name      text,                  -- recipient display name at accept time
  permissions       smallint    NOT NULL,  -- bit mask: 1 READ, 2 WRITE, 4 SHARE
  granted_by_bucket text        NOT NULL,  -- creator of the invitation: the owner or a re-sharer
  granted_by_name   text,
  author            text,                  -- original author shown to recipients
  invitation_id     text,
  parent_grant_id   bigint      REFERENCES share_grant (id) ON DELETE SET NULL, -- the re-sharer's own grant
  share_credentials boolean     NOT NULL DEFAULT false,
  accepted_at       timestamptz NOT NULL,
  UNIQUE (resource_url, subject_bucket, granted_by_bucket)
);

CREATE INDEX share_grant_check   ON share_grant (owner_bucket, subject_bucket, resource_url);
CREATE INDEX share_grant_with_me ON share_grant (subject_bucket, resource_type);
CREATE INDEX share_grant_by_me   ON share_grant (owner_bucket, resource_type);
CREATE INDEX share_grant_prefix  ON share_grant (resource_url text_pattern_ops);

CREATE TABLE share_dependency (
  owner_bucket text NOT NULL,
  target_url   text NOT NULL,  -- file or folder in the owner's bucket
  source_url   text NOT NULL,  -- conversation or application in the same bucket
  kind         text NOT NULL,  -- ATTACHMENT | APPLICATION_FILE
  PRIMARY KEY (owner_bucket, target_url, source_url)
);
CREATE INDEX share_dependency_source ON share_dependency (owner_bucket, source_url);

CREATE TABLE share_dependency_backfill (
  owner_bucket text        PRIMARY KEY,  -- every historic source of this bucket has its edges
  completed_at timestamptz NOT NULL
);

CREATE TABLE share_invitation (
  id                 text        PRIMARY KEY, -- today's format, so existing links keep working
  owner_bucket       text        NOT NULL,    -- creator's (initiator's) bucket
  author_name        text,
  created_at         timestamptz NOT NULL,
  expire_at          timestamptz NOT NULL,
  max_accepted_users integer     NOT NULL
);

CREATE TABLE share_invitation_resource (
  invitation_id     text     NOT NULL REFERENCES share_invitation (id) ON DELETE CASCADE,
  resource_url      text     NOT NULL,
  permissions       smallint NOT NULL,
  share_credentials boolean  NOT NULL DEFAULT false,
  author            text,
  PRIMARY KEY (invitation_id, resource_url)
);

CREATE TABLE share_invitation_acceptance (
  invitation_id  text        NOT NULL REFERENCES share_invitation (id) ON DELETE CASCADE,
  subject_bucket text        NOT NULL,
  accepted_at    timestamptz NOT NULL,
  PRIMARY KEY (invitation_id, subject_bucket)
);

CREATE TABLE share_limit (
  resource_url       text    PRIMARY KEY,
  owner_bucket       text    NOT NULL,
  max_accepted_users integer NOT NULL    -- from the sharer's role share settings at share time
);
```

One recipient can hold the same resource from several sharers, as `sharedBy` allows today. That gives one row per sharer, and the effective permissions are `bit_or(permissions)`.

### 6.4 Redis alternative

If the Core team does not accept PostgreSQL:

- **Separate database.** A Redis database separate from the cache, with `noeviction` and AOF persistence.
- **Owner-side keys share one hash slot,** `share:{<owner>}:…`, so Lua scripts can update one owner's data atomically:
  - `grants:<url>` is a hash, subject → `permissions|granted_by|parent|acceptedAt`;
  - `deps:<target>` is a set of sources;
  - `limits` is a hash;
  - `inv:<id>` holds one invitation.
- **Checks** read `grants:<url>` for the URL and its ancestors in one pipelined `HMGET`, all in the owner's slot.
- **The "shared with me" index** `share:{<subject>}:with-me:<type>` lives in the recipient's slot. It is written after the owner-side script and therefore only eventually consistent, so a repair job rebuilds it from the owner side.
- **What this loses:** cross-owner transactions, point-in-time recovery, SQL for audit, and memory headroom for dependency edges.

## 7. Operations on the graph

![Accept](./sharing-graph-diagrams/04-accept.svg)

_Source: [`sharing-graph-diagrams/04-accept.mmd`](./sharing-graph-diagrams/04-accept.mmd)_

Every operation is one transaction. The bucket locks around share documents are no longer needed; resource operations keep their own bucket lock.

| Operation                        | On the graph                                                                                                                                                                                                                                                                          |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `share/create`                   | Same validation and messages. A re-share requires `share(U, R)` on the graph. Applications keep their file auto-add and toolsets their credentials. Ensures the owner bucket's dependency backfill (section 9). Upserts `share_limit`, then inserts the invitation and its resources. |
| `GET /v1/invitations/{id}`       | Select by id. If expired, delete it and answer `404`.                                                                                                                                                                                                                                 |
| Accept                           | Lock the invitation row. Check expiry and own-bucket resources. Take `pg_advisory_xact_lock` per resource URL, count distinct acceptors against `share_limit`, insert grants (`parent_grant_id` set for a re-share) and the acceptance.                                               |
| `share/list` with `me`           | `WHERE subject_bucket = $1 AND resource_type = ANY($2)`, grouped by URL with `bit_or`. `sharedBy` and `author` come from the rows.                                                                                                                                                    |
| `share/list` with `others`       | `WHERE owner_bucket = $1 AND resource_type = ANY($2)`. `sharedWith` comes from the rows.                                                                                                                                                                                              |
| `share/revoke`                   | `permissions = permissions & ~mask` for every grant on the URLs, deleting rows that end at 0. Also strips the permissions from pending invitations, and removes the invitations of re-sharers who lost `SHARE`.                                                                       |
| `share/discard`                  | Delete the caller's grants on the URLs, and the caller's re-share invitations for them.                                                                                                                                                                                               |
| `share/copy`                     | `INSERT … SELECT` the source's grants with the destination URL.                                                                                                                                                                                                                       |
| Move within a bucket             | Under the existing bucket lock, in one transaction, rewrite `resource_url` in grants, invitation resources, limits and dependency edges (as source and as target).                                                                                                                    |
| Move to another bucket, delete   | Delete the resource's grants, invitation resources (dropping empty invitations), limits and dependency edges.                                                                                                                                                                         |
| Metadata with `permissions=true` | `AccessService.populatePermissions`, now backed by the graph.                                                                                                                                                                                                                         |

Re-share semantics stay as they are today:

- an owner's revoke removes every grant on the resource, whoever granted it;
- an intermediary's discard leaves downstream grants in place (`parent_grant_id` becomes `NULL`).

Cascading revoke becomes possible because the provenance is stored; whether to adopt it is a product decision (section 18).

## 8. Access check

![Check](./sharing-graph-diagrams/05-check.svg)

_Source: [`sharing-graph-diagrams/05-check.mmd`](./sharing-graph-diagrams/05-check.mmd)_

`getSharedAccess` keeps its place in the chain and calls `AccessGraph.permissions(subjectBucket, resources)`:

```text
permissions(subject, resources, depth = 0):
  for each owner bucket among the private resources:
    keys  = url and ancestors of each resource
    rows  = SELECT resource_url, bit_or(permissions) FROM share_grant
            WHERE owner_bucket = owner AND subject_bucket = subject AND resource_url = ANY(keys)
            GROUP BY resource_url
    perms[r] = union of rows over anc(r)
    missingRead = resources without READ
    if dependencies enabled and depth < maxDepth and missingRead is not empty:
      edges   = SELECT target_url, source_url FROM share_dependency
                WHERE owner_bucket = owner AND target_url = ANY(anc of missingRead)
      sources = permissions(subject, distinct source_url, depth + 1)
      add READ to every r in missingRead that has a source with READ
  return perms
```

- **Query budget:** at most two indexed queries per owner bucket per level, and v1 needs one level. Checks that the owner, admin or public folder rules decide never reach this step. Org-unit roles come after it, so resources in the public bucket do reach it; they are skipped without a query, because nothing there can be shared.
- **Freshness:** checks read committed data from the primary, so a revoke takes effect on the next request. v1 adds no cache. If measurements call for one, it would be a per-(subject, owner) Redis cache invalidated by a version counter that each mutation bumps.
- **Per-request keys:** the graph uses the initiator's bucket, exactly like today's step.

## 9. Dependency edges

![Dependency maintenance](./sharing-graph-diagrams/06-dependency-maintenance.svg)

_Source: [`sharing-graph-diagrams/06-dependency-maintenance.mmd`](./sharing-graph-diagrams/06-dependency-maintenance.mmd)_

**Extractors:**

- **Conversation:** the `url` of every item in `messages[].custom_content.attachments[]` and `messages[].custom_content.stages[].attachments[]`.
  - A `metadata/` prefix (a folder reference) is stripped, and the URL is decoded.
  - Only `files/<same bucket>/…` is kept. External links and other buckets are ignored.
  - `ResourceController` already parses the body for validation (`validateRequestBody`); the `Conversation` model gains the attachment fields.
- **Application:** `ApplicationSchemaService.getFiles(application)` (the list `share/create` uses today), `getPrompts(application)` and an uploaded icon file, keeping only the same bucket. This union covers both today's Core set and Chat's set (section 4.5); whether `getPrompts` sees the `dial-prompt` skills Chat adds must be checked.
- **Project conversations** live inside a PROJECT resource, not as `CONVERSATION` resources, so they need a separate extractor over the project's conversation files. That is a follow-up (section 18).
- **Toolset credentials stay an explicit grant,** because a share asks for them per share through `shareCredentials`.

**Maintenance:**

- **On every successful write** of a private conversation or application (`ResourceController` PUT, `ApplicationService`, copy and move destinations), the source's edge set is replaced in one statement before the response. A delete removes the source's edges.
- **When an edge update fails,** the write still succeeds and a repair is queued for the source. A missing edge only denies access. A stale edge (an attachment removed from the body) keeps READ on that file until the repair runs; this is the one residual risk (section 14).
- **Historic data:** the first `share/create` of a bucket, or the migration of a bucket that already has grants, starts a backfill of that bucket's conversations and applications and records `share_dependency_backfill`. Until the backfill completes, recipients may get `403` on attachments, which is no worse than today. A rate-limited background sweep can backfill the remaining buckets.

**Other uses of the same edges:**

- Chat can stop sharing attachments explicitly in a later release; explicit grants stay valid.
- Publication could read the same edges instead of having clients compute dependencies.

## 10. API compatibility and behaviour changes

**Unchanged:**

- Every route, request and response of `share/*`, `invitations`, metadata with `permissions=true`, move, copy and delete.
- Error messages and status codes.
- Invitation ids and links.
- Role `share` limits and TTLs.
- Per-request key rules.

**Intended changes:**

1. **Dependency READ.** Recipients of a conversation can read its attachments, including attachments added later, and recipients of an application can read its files, without explicit file grants. This needs a delta in Core's `resource-access-control` spec: a new requirement, "Dependencies of a shared resource are readable", with scenarios for an attachment, a folder attachment, a file in another bucket (not readable) and WRITE (not granted).
2. **No drift.** Revoke and discard are exact.
3. **Migration corrections.** "Shared by me" entries that exist only in owner documents, and therefore grant nothing today, disappear after migration (section 11).

## 11. Migration

![Migration](./sharing-graph-diagrams/07-migration.svg)

_Source: [`sharing-graph-diagrams/07-migration.mmd`](./sharing-graph-diagrams/07-migration.mmd)_

The static setting `sharing.store` moves through `legacy` → `dual` → `shadow` → `graph` → `cleanup`. Each step is a release or a rolling restart, and every pod must run `dual` before any pod moves to `shadow`.

- **`dual`:** mutations write the documents first and the graph second. A failed graph write is logged and corrected by the backfill. Checks and lists use the documents.
- **Backfill:** a Core background job under a distributed lock lists the buckets that hold share documents (the `shared_with_me`, `shared_by_me` and `invitations` prefixes under `Users/` and `Keys/` in the blob store) and imports them idempotently.
  - **Grants come from recipient documents,** because those decide access today.
  - **Owner documents supply limits and display names.**
  - **Entries present only in owner documents are counted and not imported,** since they grant nothing today.
  - **Entries present only in recipient documents are imported and counted.**
  - **Invitations keep their ids.**
  - **Output:** a reconciliation report with these counts.
- **`shadow`:** checks run both ways and differences are counted and logged; the documents decide.
- **`graph`:** the graph decides. Documents are still written, so returning to `shadow` is a setting change.
- **`cleanup`:** document writes stop. The documents are kept read-only for a period and then deleted.

## 12. Configuration

Static settings (`aidial.settings.json`), proposed:

```json
"sharing": {
  "store": "legacy",
  "database": {
    "url": "jdbc:postgresql://postgres:5432/dial_core",
    "user": "dial_core",
    "password": "<secret>",
    "maxPoolSize": 16
  },
  "dependencies": {
    "enabled": false,
    "maxDepth": 2
  }
}
```

- `dependencies.enabled` is separate from `store`, so propagation can be switched on after the store cutover.
- Schema migrations run at startup under an advisory lock. The tool is open (Flyway or Liquibase).

## 13. Consistency and concurrency

- **Share operations:** one transaction each. Accepts on the same resource serialise on the advisory lock, so limits hold under concurrency.
- **Resource operations:** move and delete keep their bucket lock and update the graph in one transaction inside it. The order matches today's: a delete revokes first, then deletes; a move copies the resource, rewrites the graph, then deletes the source. A failure between the resource steps leaves the same partial states as today, but the graph itself is never half-updated.
- **Checks** read from the primary; read replicas are not used for authorization.
- **Dependency edges** are written after the resource write (section 9).

## 14. Security

- **Propagation boundaries:** within the owner's bucket only, READ only, depth-limited, never for public or review buckets, and only from edges Core derives.
- **Residual risk:** a stale edge after a failed update keeps READ on a file removed from a shared conversation until the repair runs. Repairs are retried and alerted on. As an option, Core can verify on check that the source still references the target, using a per-ETag cache of the reference set (section 18).
- **Revocation** is immediate, because v1 has no authorization cache.
- **Stored data:** subjects as encrypted bucket ids, and display names as today. Only Core can reach the database.
- **Audit:** provenance columns answer who gave whom access, and through which invitation.

## 15. Observability

- Check latency of the shared step, queries per check, and READ results that came through dependency edges.
- Mutation errors by operation; accept rejections by reason (expired, limit, own bucket).
- `dual`: graph write failures. `shadow`: mismatches by kind.
- Backfill: buckets processed, the reconciliation counts, and dependency backfill progress per bucket.
- Dependency repair queue depth and age.

## 16. Rollout and effort

| Phase | Content                                                                                        | Rough effort |
| ----- | ---------------------------------------------------------------------------------------------- | ------------ |
| 0     | Core OpenSpec change (proposal, design, spec deltas), `GrantStore` interface, schema, settings | 1 week       |
| 1     | PostgreSQL store; `ShareService` and `InvitationService` on it; `dual` mode                    | 2–3 weeks    |
| 2     | `AccessGraph` in `AccessService`; `shadow` mode; metrics                                       | 1–2 weeks    |
| 3     | Backfill job and reconciliation report                                                         | 1–2 weeks    |
| 4     | Dependency extractors, write hooks, bucket backfill, propagation behind `dependencies.enabled` | 2–3 weeks    |
| 5     | Cutover to `graph`, soak, `cleanup`                                                            | 2+ weeks     |

That is about two to three months for one engineer who knows Core. These are judgements from the size of the code involved, not measurements.

## 17. Relation to conversation storage

![Roadmap](./sharing-graph-diagrams/08-roadmap.svg)

_Source: [`sharing-graph-diagrams/08-roadmap.mmd`](./sharing-graph-diagrams/08-roadmap.mmd)_

- **Variant A** (index next to Core) gets indexed "shared with me" lists with real timestamps, and attachments that recipients can read without client-side sharing.
- **Variant B** (service) lacked a way to keep sharing in one place. The graph is keyed by URL, not by where the bytes live, so a later Core extension could let an external service register its resources and dependency edges and call a check API instead of rebuilding sharing. That extension is not part of this design.

## 18. Risks and open questions

1. **PostgreSQL as a required Core dependency** for every installation, against the Redis alternative.
2. **Ownership:** this is an upstream Core change and needs the Core team's design review and an OpenSpec change.
3. **Product and security sign-off on propagation:** live attachments, folder attachments, and application files.
4. **Drift in legacy documents:** its size is unknown until the reconciliation report runs.
5. **Re-share revoke:** keep today's semantics, or cascade through `parent_grant_id`?
6. **Verify-on-check for dependency edges** (section 14): adopt it, or rely on repairs?
7. **Dependency backfill:** the cost of the per-bucket backfill, and the `403` window before it completes.
8. **Subjects beyond buckets** (roles, groups, org units): the model allows them, but the API does not yet.
9. **Explicit attachment shares from Chat:** keep them, or remove them after the change ships (section 4.5).
10. **The application edge set:** today Core adds schema files and Chat adds `dial-prompt` skills and the icon. The extractor should be their union, which needs checking against `getPrompts`.
11. **Project conversations:** an extractor over PROJECT resources, so that attachments of chats in a shared project become readable.
12. **Re-share provenance in practice:** Chat never requests `SHARE`, so re-shares come only from other clients and direct API use. Measure how many exist before investing in cascade semantics.

## 19. Evidence

Read in local checkouts, not exercised against a deployment: Core `cb6a3e3a7` (2026-10-30), including `openspec/specs/resource-access-control/spec.md`, `ShareService`, `InvitationService`, `AccessService`, `ShareController` and `ResourceOperationService`; Chat `6ad9fb3fa` (2026-11-27).
