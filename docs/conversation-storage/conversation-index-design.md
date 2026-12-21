# Conversation Metadata Index in PostgreSQL (Variant A)

**Status:** Proposal. Nothing in this document is implemented.
**Updated:** 2026-11-27
**Components:** `apps/chat-api`, PostgreSQL (new, optional), DIAL Core (unchanged), Chat frontend (phase 3 only)
**Scope:** Listing a user's conversations: display names, ordering, pagination and search
**Alternative:** [Variant B: standalone conversation service](./conversation-service-design.md)

[Diagram sources and regeneration](./conversation-index-diagrams/README.md) · [Русская версия](./conversation-index-design.ru.md)

## 1. Decision

DIAL Core remains the only store of conversation bodies and the only authority on access. chat-api adds an optional PostgreSQL index. For each conversation it holds the fields that the list needs and that Core's metadata listing cannot return: the display name, the deployment, the time of last activity and a few flags.

- chat-api writes an index row after every conversation write it makes.
- It reconciles each bucket against Core in the background.
- It serves the user's own conversations from the index.
- Core still lists public and shared conversations, because only Core decides who may see them. The index supplies their titles.

Without a configured database, chat-api behaves exactly as it does today.

## 2. Goals and non-goals

Goals:

- List a user's own conversations without walking every Core metadata page and without reading bodies.
- Show the name stored in the body (`name`) for every conversation, including after a rename. Own conversations need no `isTitlePending` round trip.
- Order by the conversation's own `lastActivityDate` instead of Core's blob `updatedAt`.
- Page by activity with a real cursor, and search titles of own conversations (phase 3).
- Keep titles of shared and public conversations in a cache that survives restarts and is shared by all pods.
- Let new conversations use a path that does not carry the title (phase 4), so a rename never has to change a path.

Non-goals:

- Moving conversation bodies out of Core. Opening, saving and streaming a conversation do not change.
- Changing sharing, publications, move or copy. They stay Core operations, and the index follows them.
- Project conversations (`projects/…/conversations/`), which live inside a Core PROJECT resource. They have the same title problem and can reuse this design later.
- Storing message content. Full-text search over messages is out of scope; see variant B.

## 3. Current state

### 3.1 What Core's metadata listing returns

Core stores a conversation as one resource of its generic `ResourceService` (`ai-dial-core`: `storage/src/main/java/com/epam/aidial/core/storage/service/ResourceService.java`):

- the body is gzip-compressed JSON in the blob store;
- `etag`, `createdAt`, `updatedAt` and `author` are blob metadata;
- writes go to Redis first and reach S3 through a write-behind sync (`syncDelay` 120 s, `syncPeriod` 60 s by default).

`GET /v1/metadata/conversations/{bucket}/{path}?recursive=true&limit=…&token=…` returns, per item, only what the blob key and its metadata hold (`storageToResourceMetadata` in the same file): `name` (the last path segment), `parentPath`, `bucket`, `url`, `nodeType`, `resourceType`, `permissions`, `sharedBy`/`sharedWith`, `createdAt`, `updatedAt` and `author`.

- It returns no `etag` and nothing from the body.
- The share list (`POST /v1/ops/resource/share/list`) returns no `updatedAt` at all.
- A page holds at most 1000 items, ordered by key rather than by activity.

The fields the list actually shows (display name, model and last activity) exist only in the body.

### 3.2 How chat-api works around it

![Current listing](./conversation-index-diagrams/01-current-listing.svg)

_Source: [`conversation-index-diagrams/01-current-listing.mmd`](./conversation-index-diagrams/01-current-listing.mmd)_

- **The title is encoded in the path.** New conversations are stored as `{deploymentKey}__{title}`, with a `__{uuid}` suffix to break collisions. `getConversationTitleFromName` in [`conversation.utils.ts`](../../apps/chat-api/src/conversations/utils/conversation.utils.ts) parses it back, with special handling for versioned application deployment ids. The deployment is parsed from the path the same way. The title in the path is cut to what a file name can hold (`getConversationTitleMaxBytes`).
- **A rename does not move the file.** `PATCH /api/v1/conversations` writes only `name` and `llmNamingDone` into the body (`renameConversation` in [`conversation-lifecycle.service.ts`](../../apps/chat-api/src/conversations/lifecycle/conversation-lifecycle.service.ts)), and the path keeps the old title. Duplicate explicitly prefers the body `name` over the path title.
- **So the list cannot trust the path.** Without pagination, `GET /api/v1/conversations/list` ([`conversation-listing.service.ts`](../../apps/chat-api/src/conversations/listing/conversation-listing.service.ts)) does all of the following on every request:
  - follows every page of the user bucket and of the public bucket;
  - fetches the shared-with-me list;
  - reads three client-data files under `.client_data/`: pins, viewed ids and read baseline;
  - merges everything and sorts by `updatedAt` in memory.
- **Unknown titles cost body reads.** Items whose cached title is unknown carry `isTitlePending`. The client resolves them through `POST /api/v1/conversations/titles` (or its stream), which reads whole bodies from Core: at most 25 ids per call and 25 reads in flight per pod ([`conversation-title-cache.service.ts`](../../apps/chat-api/src/conversations/listing/conversation-title-cache.service.ts)). The cache is process-local, with a 5-minute TTL and at most 5000 entries.
- **Explicit pagination is not by activity.** With `limit` and `nextToken`, chat-api returns one Core page per bucket in key order. The client therefore asks for the full list.
- **Ordering uses Core's `updatedAt`.** It changes on every write, including an LLM rename. Shared items have none and sort last. A published copy carries the time of the copy.

### 3.3 Writers that bypass chat-api

- `dial-scheduler` writes each run on behalf of the user with `PUT /v1/conversations/{bucket}/.scheduler/{scheduleId}/…/{deployment}__{name}__{runId}` (`dial-scheduler`: `src/lib/clients/dial_client.py`, `src/worker/conversation.py`).
- Core itself creates the public copy when an administrator approves a publication in DIAL Admin.
- Any other client of Core's `/v1/conversations` API, including older Chat releases.

Core offers an external service no feed of changes across buckets: `POST /v1/ops/resource/subscribe` works only with the caller's token and for named resources. The index must therefore reconcile, not just listen.

## 4. Architecture

![High-level architecture](./conversation-index-diagrams/02-high-level-architecture.svg)

_Source: [`conversation-index-diagrams/02-high-level-architecture.mmd`](./conversation-index-diagrams/02-high-level-architecture.mmd)_

- **ConversationRepository port (phase 0).** Every chat-api call that reads or writes a conversation through Core goes through one port with a Core implementation. Today [`conversation-persistence.port.ts`](../../apps/chat-api/src/conversations/conversation-persistence.port.ts) covers generation and naming only; `listing/` and `lifecycle/` call the SDK directly. The port is where index writes hook in, and it is the same seam variant B needs.
- **ConversationIndex module.** Owns the PostgreSQL pool, the queries below and a circuit breaker. It is registered only when `CONVERSATION_INDEX_DATABASE_URL` is set.
- **Reconciler.** Runs in every chat-api pod. A per-bucket lease in PostgreSQL ensures that only one pod at a time reconciles a given bucket.
- **Core is untouched.** Phases 0 to 3 need no Core change.

chat-api still scales horizontally, but it gains its first stateful dependency: today it has no database and no Redis, and the session lives in an encrypted cookie. That is why the index is optional and every path falls back to today's behaviour.

## 5. Data model

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE conversation_index (
  id               text        PRIMARY KEY, -- Core resource URL as Core returns it: conversations/{bucket}/{path}
  bucket           text        NOT NULL,    -- bucket segment of the URL; 'public' for public copies
  folder_path      text        NOT NULL,    -- decoded parent path inside the bucket, '' at the root
  title            text        NOT NULL,    -- body.name, falling back to the path title
  deployment_id    text,                    -- body.model.id
  last_activity_at timestamptz NOT NULL,    -- body.lastActivityDate, falling back to Core updatedAt
  flags            jsonb       NOT NULL DEFAULT '{}', -- llmNamingDone, scheduled-task run, ...
  core_updated_at  bigint      NOT NULL,    -- Core updatedAt (ms) of the indexed version
  core_etag        text,                    -- known after a write or a single read
  indexed_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX conversation_index_recent ON conversation_index (bucket, last_activity_at DESC, id DESC);
CREATE INDEX conversation_index_folder ON conversation_index (bucket, folder_path);
CREATE INDEX conversation_index_title  ON conversation_index USING gin (title gin_trgm_ops);

CREATE TABLE bucket_index_state (
  bucket             text        PRIMARY KEY,
  status             text        NOT NULL,                -- pending | indexed
  last_reconciled_at timestamptz,                         -- start time of the last complete reconcile
  lease_until        timestamptz NOT NULL DEFAULT 'epoch',
  lease_owner        text
);
```

Every write is a guarded upsert, so an older version never overwrites a newer one, whichever pod writes last:

```sql
INSERT INTO conversation_index AS c
  (id, bucket, folder_path, title, deployment_id, last_activity_at, flags, core_updated_at, core_etag)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
ON CONFLICT (id) DO UPDATE SET
  folder_path      = EXCLUDED.folder_path,
  title            = EXCLUDED.title,
  deployment_id    = EXCLUDED.deployment_id,
  last_activity_at = EXCLUDED.last_activity_at,
  flags            = EXCLUDED.flags,
  core_updated_at  = EXCLUDED.core_updated_at,
  core_etag        = EXCLUDED.core_etag,
  indexed_at       = now()
WHERE c.core_updated_at <= EXCLUDED.core_updated_at;
```

- **One row per Core URL**, whichever request wrote it. A row for a shared conversation describes the owner's conversation at that `core_updated_at`, and it is valid no matter whose request indexed it.
- **No message content.** A row takes a few hundred bytes. As an estimate, a million conversations take on the order of a gigabyte including indexes.
- **Pins, viewed ids and read state stay in Core files.** Moving them into tables would make PostgreSQL their source of truth. That is a separate decision (section 15).

## 6. Write path

![Write path](./conversation-index-diagrams/03-write-path.svg)

_Source: [`conversation-index-diagrams/03-write-path.mmd`](./conversation-index-diagrams/03-write-path.mmd)_

Every chat-api code path that writes a conversation goes through the repository port: create, save, conditional save, rename, duplicate, delete, batch delete and the background-generation writes. After Core answers `200`, the port upserts the row from the body it just wrote and the metadata Core returned. Core's `PUT` responds with the resource metadata, including `etag` and `updatedAt`. A delete removes the row.

- The index write runs after the Core write and does not affect the response: an index failure is counted and logged, never returned to the client. The next reconcile of the bucket repairs the row.
- A Core `412` leaves the index untouched. The existing retry logic (`updateConversation`, `CONDITIONAL_WRITE_ATTEMPTS`) does not change.
- A move or copy that chat-api performs through Core writes rows for the target URLs and deletes the source rows. Anything else is picked up by reconcile.

## 7. List path

![List path](./conversation-index-diagrams/04-list-read-path.svg)

_Source: [`conversation-index-diagrams/04-list-read-path.mmd`](./conversation-index-diagrams/04-list-read-path.mmd)_

### 7.1 Phase 2: same response, different source

`GET /api/v1/conversations/list` keeps its response shape. For a bucket whose state is `indexed`:

- **Own conversations:** `SELECT … WHERE bucket = $sessionBucket` replaces every page of the user bucket and every body read for their titles.
- **Public and shared conversations:** Core lists them exactly as today, and their titles come from the index by `id = ANY($urlsCoreReturned)`. Misses keep `isTitlePending`. Once `POST /conversations/titles` resolves a miss, chat-api upserts it, so each version is read from Core once for the whole deployment.
- **Pins, viewed ids and read baseline:** read from Core files as today.
- **Staleness:** if `last_reconciled_at` is older than `CONVERSATION_INDEX_RECONCILE_INTERVAL_MS`, a reconcile is scheduled after the response.

For a bucket that is not indexed yet, or while the circuit breaker is open, the request takes today's path and schedules a backfill.

### 7.2 Phase 3: cursor pagination and search

A new, additive contract pages the own bucket by activity, for example `GET /api/v1/conversations/list?scope=own&limit=50&cursor=…&q=…`:

```sql
SELECT id, title, deployment_id, last_activity_at, flags
FROM conversation_index
WHERE bucket = $1
  AND ($2::timestamptz IS NULL OR (last_activity_at, id) < ($2, $3))
  AND ($4::text IS NULL OR title ILIKE '%' || $4 || '%')  -- $4 with %, _ and \ escaped
ORDER BY last_activity_at DESC, id DESC
LIMIT $5;
```

- The cursor is the opaque, signed pair `(last_activity_at, id)` of the last row.
- Public and shared conversations come back as separate lists, because Core can neither order nor page them by activity.
- The frontend change belongs to this phase: incremental sidebar loading and server-side search.

### 7.3 Access rules

- Rows are returned in only two ways:
  - by `bucket` equal to the session bucket, which chat-api resolves from Core `/v1/bucket` at sign-in;
  - by `id = ANY(…)` over URLs that Core returned to this user in this request.
- No query lists rows by another user's bucket or by `bucket = 'public'`. Core's publication rules decide which public folders a user may see.
- The index never grants access to a body. Opening a conversation always goes to Core with the user's token.

## 8. Reconciliation and backfill

![Reconcile](./conversation-index-diagrams/05-reconcile.svg)

_Source: [`conversation-index-diagrams/05-reconcile.mmd`](./conversation-index-diagrams/05-reconcile.mmd)_

Reconcile makes the index match what Core holds for one bucket. It runs:

- on the first list request of a bucket (backfill, status `pending`);
- when `last_reconciled_at` is older than the reconcile interval (10 minutes by default, to be tuned);
- for a single conversation, when chat-api receives a Core resource event for a conversation it watches.

Steps:

1. Take the lease: `UPDATE bucket_index_state SET lease_until = now() + interval, lease_owner = $pod WHERE bucket = $1 AND lease_until < now()`. Zero rows means another pod already holds it.
2. Record `listingStartedAt`, then follow every Core metadata page of the bucket with the user's token.
3. Diff against the bucket's rows by URL and `updatedAt`.
4. Read the bodies of new and changed conversations through the read gate the title cache already uses, and upsert them.
5. Delete rows that Core no longer lists **and** that were indexed before `listingStartedAt`, so a conversation created during the listing is not lost:

   ```sql
   DELETE FROM conversation_index
   WHERE bucket = $1 AND NOT (id = ANY($2)) AND indexed_at < $3;
   ```

6. Set `status = 'indexed'` and `last_reconciled_at = listingStartedAt`, then release the lease.

Constraints:

- **No service identity.** chat-api has no identity that can read every bucket, so it uses the token of the user whose request triggered the run. If the token expires midway, the run stops. Rows already written stay valid, and the next request resumes.
- **First visit is unchanged.** A user's first visit after rollout takes today's path and is as slow as today. It triggers the backfill, and the second visit is served from the index.
- **Writes outside chat-api lag.** A conversation written by the scheduler, by a publication approval or by another client appears within one reconcile interval, or sooner if the conversation is watched.

## 9. Display name independent of the path

![Stable path](./conversation-index-diagrams/06-stable-path.svg)

_Source: [`conversation-index-diagrams/06-stable-path.mmd`](./conversation-index-diagrams/06-stable-path.mmd)_

Today the title lives in two places, the path and the body, and the list trusts the path. With the index, the body `name` is the only title and the path no longer needs one. Phase 4 therefore stores new conversations at `{deploymentKey}__{uuid}`:

- A rename writes the body and the row, and the path never changes. Links, share grants, publications, pins and read state that hold the URL stay valid.
- The title is no longer cut to the file-name limit.
- Existing conversations keep their paths. No mass move is needed.

Preconditions, all outside phases 0 to 3:

- **The index is mandatory in every deployment.** Without it, a stable-path conversation shows `{deployment}__{uuid}` until its body is read. That is today's `isTitlePending` path: correct, but slow.
- **Path parsers switch first.** Every reader that takes the title from the path must read the body `name` or the index instead:
  - `dial-scheduler`, whose leaf is `{deployment}__{name}__{runId}`;
  - DIAL Admin asset lists, which split paths on `__` (`ai-dial-admin-frontend`: `BaseAssetList.tsx`; the inspected checkout is from 2026-05-20 and must be rechecked);
  - older Chat releases still in use.

## 10. Configuration and degradation

Proposed environment variables. When this is implemented, add them to `apps/chat-api/README.md` and `apps/chat-api/.env.template`.

| Variable                                   | Default  | Meaning                                                                                                        |
| ------------------------------------------ | -------- | -------------------------------------------------------------------------------------------------------------- |
| `CONVERSATION_INDEX_DATABASE_URL`          | unset    | PostgreSQL connection string; unset disables the index                                                         |
| `CONVERSATION_INDEX_MODE`                  | `off`    | `off`, `write` (write-through and backfill only), `shadow` (also compare answers), `on` (serve from the index) |
| `CONVERSATION_INDEX_RECONCILE_INTERVAL_MS` | `600000` | age after which a list request schedules a reconcile                                                           |
| `CONVERSATION_INDEX_POOL_MAX`              | `10`     | connections per pod                                                                                            |

- **Migrations** run at startup under an advisory lock, or as a separate job. The tool is an open decision (section 15).
- **Circuit breaker:** it opens after consecutive PostgreSQL errors. While it is open, reads take today's path and writes skip the index. A PostgreSQL outage never surfaces to the user.
- **Health:** the index is not part of the readiness probe; its state is reported as a metric.

## 11. Security and privacy

- Titles are user content and may contain personal data. The table falls under the same retention, deletion and encryption-at-rest policies as Core storage. A user's rows are removed when reconcile finds the bucket empty; an explicit "delete my data" path is an open question.
- No message text is stored.
- Titles and URLs are never logged; logs carry hashed bucket ids.
- Only chat-api can reach the database. Credentials come from the environment and are validated at boot, like the other domains in `apps/chat-api/src/config/env`.
- The access rules are in section 7.3, and a unit test guards each rule.

## 12. Observability

- `conversation_list_source{source=index|core|fallback}`, and list latency by source.
- `conversation_index_write_failed_total` and `conversation_index_circuit_open`.
- Reconcile duration, items listed, items changed, bodies read, rows deleted and lease conflicts.
- Index lag: the distribution of `now() - last_reconciled_at` over active buckets.
- In `shadow` mode, `conversation_index_shadow_mismatch_total{kind=missing|extra|title|order}`.

## 13. Rollout

| Phase | Content                                                                                   | Exit criterion                                     |
| ----- | ----------------------------------------------------------------------------------------- | -------------------------------------------------- |
| 0     | Repository port in front of every Core conversation call; no behaviour change             | Tests green; no Core conversation call outside it  |
| 1     | Index module, write-through, backfill, reconcile; `mode=write`, then `shadow`             | Mismatch rate below an agreed threshold for a week |
| 2     | Own bucket and titles served from the index, `mode=on`, one environment at a time         | p95 of the list below today's; same counts         |
| 3     | Cursor pagination and title search; incremental sidebar and server search in the frontend | Product sign-off                                   |
| 4     | Stable paths for new conversations; index mandatory                                       | Scheduler and Admin read the body `name`           |
| Later | The same index for project conversations                                                  | —                                                  |

## 14. Effort

These are rough judgements from the size of the code involved, not measurements:

- Phase 0: three to five days.
- Phases 1 and 2: two to three weeks for one engineer. Most of the work is reconcile, backfill and the fallbacks, not the SQL.
- Phase 3: one to two weeks, including the frontend.
- Phase 4: about a week in Chat, plus coordination with the scheduler and Admin teams.

## 15. Risks and open questions

1. **Is the list slow enough to justify this?** First measure the p95 of `GET /api/v1/conversations/list` and the distribution of conversations per user on a real environment.
2. **PostgreSQL in every installation.** It stays optional until phase 4, which makes it mandatory.
3. **Public bucket size.** Core still lists public items on every request, so a large public space keeps that cost. A possible follow-up is caching the public listing per role set.
4. **Staleness of writes outside chat-api** is bounded by the reconcile interval. Is that acceptable for scheduled-task runs, or should chat-api index a run as soon as it learns about it?
5. **Token lifetime versus large buckets.** Backfilling a bucket with tens of thousands of conversations may take several visits.
6. **Migration tool and SQL client** (`pg` with `node-pg-migrate`, Kysely or Drizzle): to decide with the team. The choice must fit how `chat-api` is bundled.
7. **Pins and read state in PostgreSQL.** This would remove three file reads per list and their read-modify-write races, but would make PostgreSQL their source of truth.
8. **Readers that parse titles from paths** (section 9) must change before phase 4.

## 16. Comparison with variant B

|                                      | Variant A: index                 | [Variant B: service](./conversation-service-design.md)      |
| ------------------------------------ | -------------------------------- | ----------------------------------------------------------- |
| Source of truth                      | Core                             | PostgreSQL                                                  |
| Core changes                         | None                             | None required; Core no longer holds chat conversations      |
| Sharing, publications, move          | Unchanged                        | Sharing and move rebuilt; publications bridged through Core |
| Display name without moving the file | Yes                              | Yes                                                         |
| Pagination and title search          | Yes                              | Yes                                                         |
| Message search and analytics         | No                               | Possible                                                    |
| Writes outside chat-api              | Visible after a reconcile        | Must be rerouted to the service                             |
| Operational cost                     | Optional PostgreSQL for chat-api | A new service, PostgreSQL and a data migration              |
| Rough effort                         | 2–4 weeks for phases 0–2         | MVP 1.5–2 months; parity 3–5 months or more                 |

## 17. Evidence

Read in local checkouts, not exercised against a deployment: Chat `6ad9fb3fa` (2026-11-27), Core `cb6a3e3a7` (2026-10-30), `dial-scheduler` `974c48a` (2026-08-14), and the Admin frontend `6acd24cff` (2026-05-20, stale).
