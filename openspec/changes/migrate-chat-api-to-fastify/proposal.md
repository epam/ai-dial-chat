# Migrate chat-api to native Fastify plugins

## Why

### Problem

The chat BFF may spend less CPU per request with Fastify. The size of that saving under authenticated traffic and long-lived streams is unknown. The existing HTTP boundary makes it possible to measure the benefit before committing to a migration.

## What Changes

### Solution

1. Compare Express and an isolated Fastify prototype under controlled cache hits, cache misses, streams and mixed traffic. Freeze the decision criteria before measuring. Stop if D1 fails. Reuse tested integration code after a pass.
2. Keep the public operations of `apps/chat-api/src/http/index.ts`. Follow the existing controller and sink pattern in `apps/chat-api/src/conversations/streaming/conversation-completions.responder.ts:126`. Move transport integration behind those operations to the Nest Fastify adapter and official plugins.
3. Preserve application contracts with focused tests. Use native plugins for cookies, compression, security headers and static files. Use Nest's Fastify multipart interceptors for uploads, extending them only for proven gaps in route contracts. Keep dynamic HTML rendering and preserve errors and session updates before SSE starts. Correct the MCP App CORS exclusions on Express for configured prefixes and all accepted path casing before switching adapters. Remove Express and multer from chat-api.
4. Use the same explicit adapter for runtime and offline OpenAPI generation. Verify the production build against the same workloads and the existing OpenAPI, auth, streaming, asset and observability contracts before shipping.

### Alternatives

| Option | Compatibility and security | Cost and performance | Rollback |
| --- | --- | --- | --- |
| Keep Express | Existing behavior and controls | Lowest cost. Baseline for measurements | No deployment |
| Native Fastify plugins | Check each contract, especially upload limits, cookies and CSP | Integration work up front. Potential CPU savings | Redeploy previous image |
| Fastify with Express middleware and copied framework code | Preserves some incidental behavior but duplicates sensitive parsing and cleanup logic | Highest ongoing maintenance. Benefit unknown | Redeploy previous image |

Choose native plugins only if measurements justify the work. Keeping Express remains the default when the evidence is inconclusive.

### Non-goals

No dual production stack, Express emulation, schema-driven response filtering, logger replacement, sandbox migration, new endpoints or change to generation ownership.

## Capabilities

### New Capabilities

- `chat-api-fastify-adapter` — plugin integration, contract tests and performance criteria.

### Modified Capabilities

- `chat-api-backend` — align the Nest adapter with the core major for each app.
- `chat-api-http-adapter-boundary` — confine platform code and define compatibility by application behavior.
- `chat-api-code-conventions` — implement the SSE port on the Fastify reply.
- `auth-callback-service` — describe login and callback writes through the existing HTTP operations.
- `file-upload` — keep streamed disk staging, limits and errors with native multipart.
- `file-manager-upload` — retain server enforcement when the client size check is bypassed.
- `client-config-endpoint` — keep the published attachment size aligned with upload enforcement.
- `config-registry-and-env-provider` — use the existing upload limit and default for both checks.
- `project-create-api` — preserve context file ordering, size and count limits and typed errors during ingestion.
- `file-download` — preserve immediate cancellation and late error handling through the public HTTP operations.
- `skill-archive-import` — apply the archive ceiling during native disk staging.
- `skills-service-decomposition` — supply upload limits through the existing module.
- `conversation-watch-sse` — preserve backpressure and cancellation through the sink.
- `project-detail-api` — decode encoded IDs and file names once.
- `observability-telemetry` — preserve SDK startup order.
- `prometheus-metrics-endpoint` — keep the scrape listener independent of the application adapter.
- `bff-http-lifecycle-metrics` — observe requests before adapter processing, including preflight.

## Impact

Changes are limited to `apps/chat-api`, workspace dependencies and tooling, tests and documentation. No UI, state ownership, i18n, RTL, generated client, storage, deployment configuration or feature flag changes. The sandbox retains its own dependencies. Keep the previous image available for rollback. No data migration is required.

## Acceptance criteria

- Both benchmark decisions pass with reproducible results. A failed prototype leaves production on Express.
- The built app serves API, SPA and sandbox routes correctly. Auth, validation, upload, download, SSE, cache and telemetry tests pass on Fastify. MCP App routes remain same-origin under every supported prefix and path casing. Early JSON parser errors keep their CORS restrictions and may gain the configured protective headers. Other client contracts and generated OpenAPI stay unchanged.
- Production chat-api uses native plugins and contains no Express or multer integration. Boundary tests, project checks and documentation validation pass.
