# DIAL Core v2: PostgreSQL for User Resources

**Status:** Draft for discussion, not agreed with the Core team
**Updated:** 2026-12-17
**Full version:** [core-v2-design.full.md](./core-v2-design.full.md)
**Decision needed:** proposal A (PostgreSQL inside Core), proposal B (a new service on Bun next to Core), or only a conversation index for now

## 1. Problem

Core stores conversations, prompts, files, shares, publications and org units as blobs. Resources up to 1 MiB go to Redis first and reach blob storage two to three minutes later. The only way to find a resource is to list a path prefix. This causes the following problems:

- **Conversation lists are slow.** Core's listing does not return the title, model or last activity, because they are inside the body. It is ordered by path, so Chat cannot ask for the 50 most recent conversations. To show the sidebar, chat-api reads all pages of the user's and the public bucket, then merges and sorts them in memory. A title missing from its cache costs a read of the whole body.
- **There is no search by message text.** Title search works only because the browser loads the complete list.
- **Titles are part of the path.** A rename changes the body but not the path, so the two disagree.
- **Sharing can become inconsistent.** Each share is written to two documents, the owner's and the recipient's, without a transaction. Access checks parse the recipient's whole document. Attachments added after sharing return `403` to the recipient.

### A cheaper alternative for the first problem

A [conversation index](../conversation-storage/conversation-index-design.md) in chat-api's own PostgreSQL gives ordering, pagination and title search for the user's own conversations. It takes four to six weeks for one engineer and needs no change in Core.

It does not fix sharing or add message search. Core has no change feed, so a conversation written outside chat-api appears in the list with a delay of up to about 10 minutes. The index is thrown away if A or B follows.

## 2. What both proposals do

- Resource records, shares, publications, org units and notifications move to PostgreSQL.
- File bytes stay in blob storage and are not copied. Only their metadata moves.
- Keys, limits, counters and caches stay in Redis. The config store does not change.
- The v1 API does not change, so existing clients keep working. Core's `*ApiTest` classes check this. Faster lists and search are new routes, and Chat has to start using them.
- Message search covers the title and the first part of the text. The size of that part is open.
- Resource types move one at a time. For each type the new store first receives a copy of the data, then its answers are compared with the old store, then it takes over. Both stores are written until the next release, so a setting can switch back without losing data.

Costs:

- PostgreSQL becomes mandatory for every DIAL installation, including self-hosted ones.
- Model calls that use attachments or custom applications stop working when PostgreSQL is down, so it has to be highly available.
- Every installation has to run one "bridge" release that can read both stores. The release that removes the old store refuses to start if the data has not been moved. A small installation can stop Core, run the migration job and start again.

## 3. Proposal A: PostgreSQL inside Core

![Proposal A](./core-v2-diagrams/06-in-core.svg)

Core stays one Java service. `ResourceService` keeps its API and its Redis locks, and a setting per resource type selects the old store or PostgreSQL. Sharing, publications and org units get the same switch. Business logic stays where it is.

Core already runs blocking storage calls on virtual threads, so a regular JDBC driver with a connection pool fits.

| Phase                                                                   | Duration                   |
| ----------------------------------------------------------------------- | -------------------------- |
| 0. PostgreSQL setup, store switch                                       | 2 months                   |
| 1a. [Sharing graph](../sharing-graph/sharing-graph-design.md)           | 3 months                   |
| 1b. Conversations and prompts, in parallel with 1a                      | 3 months                   |
| Chat: server-side list and search in chat-api and the sidebar, after 1b | 1 month, one Chat engineer |
| 2. Publications, org units, notifications, in parallel with 3 and 4     | 3 months                   |
| 3. Applications, toolsets, skills, projects                             | 2 months                   |
| 4. Files                                                                | 2 months                   |
| Both stores written for one more release                                | 1 month                    |
| 5. Removal of the old store                                             | 1 month                    |

Total: about 11 months for two Core engineers, plus one month of Chat work.

Downsides:

- It takes two engineers from the Core roadmap.
- The Core team keeps building every resource feature. The Chat team works in TypeScript and can contribute little.
- Core remains one large service.

## 4. Proposal B: a new service on Bun

![Proposal B](./core-v2-diagrams/01-target.svg)

Core becomes a gateway. It keeps authentication, model calls, limits, the MCP proxy and configuration. A new TypeScript service, called "workspace" here, owns resources, access rules, sharing, publications, org units and notifications. About 20,600 lines of Java are rewritten.

All requests still enter through the gateway, which authenticates them and forwards resource requests with a signed identity token. The gateway also calls the workspace to check access to attachments and to read custom application definitions. It caches only answers that come from a share, for at most 15 seconds, and drops them earlier when the workspace reports a change.

Access rules have to move first. Every resource API depends on them, and otherwise the new service would keep calling Core for each decision.

| Phase                                                                       | Duration                   |
| --------------------------------------------------------------------------- | -------------------------- |
| 0. Service setup, identity token, routing switch, Bun trial                 | 2 months                   |
| 1. Access rules and [sharing](../sharing-service/sharing-service-design.md) | 4.5 months                 |
| 2. Publications, org units, notifications                                   | 3 months                   |
| 3a. Conversations and prompts                                               | 3.5 months                 |
| Chat: server-side list and search, in parallel with 3b                      | 1 month, one Chat engineer |
| 3b. Applications, toolsets, skills, projects                                | 3 months                   |
| 3c. Files                                                                   | 2.5 months                 |
| Both stores written for one more release                                    | 1 month                    |
| 4. Removal of the moved code from Core                                      | 1.5 months                 |

Total: about 21 months for three TypeScript engineers and half a Core engineer, plus one month of Chat work.

Downsides:

- Every resource request gets one more network hop.
- The workspace needs the same availability as the gateway, because models read attachments through it.
- Two implementations have to be maintained for about 20 months. Temporary event, export and write-back APIs are needed between them.
- Core and the workspace share no locks. Each switch of a resource type therefore stops writes to that type for a few minutes.
- Core's access rules change often: 13 commits touched `AccessService` in the seven weeks to 16 December 2026. Until Core's version is removed, each such change has to be made twice.

**Why Bun.** By its own figures it uses about a third of the memory of Node.js for a plain HTTP server and starts faster. It also has a built-in test runner, bundler and SQL client. The risk is its age: version 1.4, rewritten from Zig to Rust, came out in August 2026.

To limit that risk, the service also has to run on Node.js without code changes. Phase 0 tests it on Bun with all blob providers (S3, Azure, GCS, file system), tracing and a 24-hour load test. If that fails, it ships on Node.js. Starting on Node.js LTS would save the trial and the second CI run (question 4). Support for NestJS on Bun is unconfirmed, so the plan assumes Hono and postgres.js, which run on both.

## 5. Vert.x and Bun performance

Model traffic stays on Vert.x in both proposals. The comparison matters only for resource requests.

TechEmpower Round 23, best requests per second, PostgreSQL:

|                                                         |   1 query | 20 queries |  Fortunes | 20 updates |
| ------------------------------------------------------- | --------: | ---------: | --------: | ---------: |
| Vert.x, reactive client (`vertx-postgres`)              | 1,315,264 |     88,708 | 1,040,599 |     58,300 |
| Java, JDBC (`micronaut-jdbc`)                           |   689,533 |     49,161 |   560,026 |     29,741 |
| Java, JDBC on virtual threads (`http4k-jettyloom-jdbc`) |   330,230 |     41,149 |   311,828 |     19,566 |
| Bun with Elysia (`elysia-postgres`)                     |   608,944 |     64,402 |   284,990 |     42,650 |
| Node.js with Fastify (`fastify-postgres`)               |   437,129 |     76,157 |   265,826 |     53,222 |
| Node.js, NestJS with TypeORM (`nestjs-fastify`)         |   164,571 |     12,047 |   160,502 |      5,482 |

Fortunes is one query followed by sorting and HTML rendering.

- **The benchmark does not show which proposal would be faster.** Proposal A uses Vert.x with JDBC, and there is no such entry. The two JDBC entries are slower than Bun on 20 queries and 20 updates, and mixed on the other tests.
- Vert.x with its reactive client is 1.4 to 3.7 times faster than Bun. Proposal A can use that client on paths that need it.
- Bun is 39% faster than Fastify on Node.js on one query and 7% on Fortunes. It is 15% slower on 20 queries and 20% slower on updates.
- NestJS with TypeORM is the slowest in every test, so proposal B should avoid a full ORM.
- **Large conversations need work in both proposals.** The limit is 64 MiB. Core parses a conversation on the Vert.x event loop when it is saved, which blocks other requests on that loop. This parsing has to move to a virtual thread. In Bun it has to move to a Worker.

The round was run in January 2025, before Bun 1.4, and uses small synthetic requests. We have not measured our own load. Phase 0 should do that.

Speed is unlikely to decide between the proposals. Team capacity and ownership matter more.

## 6. Comparison

|                                        | A: inside Core         | B: service on Bun                            |
| -------------------------------------- | ---------------------- | -------------------------------------------- |
| Team                                   | 2 Core engineers       | 3 TypeScript engineers, half a Core engineer |
| Duration                               | About 11 months        | About 21 months                              |
| Work, including Chat                   | About 23 person-months | About 75 person-months                       |
| Attachments of shared chats readable   | After 5 months         | After 6.5 months                             |
| Fast lists and search visible to users | After 6 months         | After 14 months                              |
| Code rewritten                         | Storage layer          | Storage and business logic                   |
| New services                           | None                   | Workspace                                    |
| Write pause at each switch             | None                   | A few minutes                                |
| Resource features built by             | Core team              | Chat team                                    |

Durations are estimates based on the size of the code.

## 7. Recommendation

Choose A if the Core team can give two engineers for about 11 months. It takes about a third of the work, adds no new service, and gives users fast lists eight months earlier.

Choose B if the Core team cannot, or if the Chat team should own user resources in the long term.

If slow lists are the only urgent problem, build the conversation index and postpone this decision.

A does not rule out B. Once the data is in PostgreSQL, a separate service can be split out later without another data migration.

## 8. Open questions

1. Can the Core team give two engineers for about 11 months?
2. Is PostgreSQL acceptable as a mandatory dependency for every installation?
3. B: does the Core team accept a TypeScript service as part of Core, and who owns it?
4. B: Bun with Node.js as a fallback, or Node.js LTS from the start?
5. During the migration, are new features built in the old store, the new one, or both?

## 9. Sources

- Core `development` at `0dafd23a3` (16 December 2026): `ResourceService`, `ResourceController`, `AccessService`, `ShareService`, `AsyncTaskExecutor`, `aidial.settings.json`.
- Chat at `9db7584ae`: [conversation listing analysis](../conversation-storage/conversation-index-design.md), [sharing analysis](../sharing-graph/sharing-graph-design.md).
- [TechEmpower Round 23 raw results](https://www.techempower.com/benchmarks/results/round23/ph.json), [Bun 1.4 release notes](https://bun.com/blog/bun-v1.4).
- [Diagrams](./core-v2-diagrams/README.md), including the plans and the migration steps of proposal B.
