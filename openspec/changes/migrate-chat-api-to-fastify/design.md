# Native Fastify integration for chat-api

## Context

NestJS owns controllers, guards, pipes and filters. The current bootstrap creates the Express application in `apps/chat-api/src/bootstrap.ts:53`. Transport operations already live behind `apps/chat-api/src/http/index.ts`. Keep this boundary and the OpenTelemetry import order in `apps/chat-api/src/main.ts`. The sandbox is a separate application.

## Goals / Non-Goals

Reduce CPU cost or increase sustainable capacity under representative load. Keep the existing API, auth and streaming contracts. Avoid a second production adapter, copies of Express or Nest internals, and new business logic in the HTTP layer.

## Decisions

### D1. Measure the business case before migrating

Run the same harness twice. Section 1 compares the isolated prototype with an unchanged Express build. After a pass, section 2 establishes the corrected Express CORS baseline for functional tests. Section 7 compares the complete migration with a fresh build of that corrected Express baseline. Within each pair use the same source revision apart from adapter changes.

- Use the production build, identical Node version, CPU and memory quotas, telemetry, auth and payload sizes. Run the load generator and deterministic Core stub outside the measured process. Record revisions, hardware, process settings, workload mix, concurrency, upstream timings and raw samples.
- Measure four workloads separately. Use authenticated `GET /api/v1/deployments` with a warm cache, the same endpoint with a cold cache, `POST /api/v1/conversations/completions` alone, and a representative mix of both JSON cases with concurrent streams. Use independent conversations and realistic stream lengths. Support the prerequisite Core calls for session, metadata and persistence. Check response content, events and completion. Separately measure `GET /api/v1/auth/providers` with a fixed, non-empty provider registry after startup. Assert the exact public provider list and zero outbound Core or IdP calls for those requests. Report latency, throughput and CPU separately. This route, assets and health are diagnostics only. Exclude them from the mix, thresholds and guardrails. Repeat an invalid diagnostic separately.
- Replay the same seeded user and interface filter distribution. `DeploymentsListingService` caches by user and filter for 30 seconds. Prime hit keys outside measurement and renew the fixture between windows before expiry. Use disjoint, previously unseen user keys for misses. Even cache hits call `getInstalledIds` and `getSharedResourceUrlSets`. Keep their fixtures and timings consistent across adapters. Count the stub's deployment lookups separately from enrichment and generation calls. Require zero lookups for hits and one per forced miss. Report the observed hit ratio and reject pairs that miss the planned distribution.
- The prototype must exercise the actual Nest routes, guards, validation, cookie parsing, security headers, compression, telemetry and stream relay on both adapters. Use the same prebuilt frontend for the asset check. Skip unrelated domains in both prototype runs if necessary. A synthetic health loop cannot authorize migration.
- Record the workload mix, user distribution, cache hit ratio, fixed load, latency/error budgets and agreed CPU and throughput targets in the benchmark configuration before collecting comparison data. Use the same configuration for both decisions. Changing a target requires a fresh comparison of both adapters at both stages. Run at least three alternating pairs after warm-up, covering multiple complete stream lifetimes. Measure CPU time per 1,000 successful requests at fixed load and maximum sustained throughput at the same latency and error budgets. Report per-route p50/p99, errors, peak RSS, event-loop lag, concurrent streams, chunk delay and added time to first token (TTFT).
- Pair the client's time to first content token through chat-api with a direct request to the same stub using the same scripted delay. Exclude SSE comments, headers and empty frames. Report p95 and maximum added TTFT.
- Proposed targets are 15% lower CPU per 1,000 successes or 20% higher sustainable throughput. Compare medians on the mixed workload against the recorded targets. At least one target must be met. Require no new errors, no more than 5% p99 regression per workload, at most 10% peak RSS growth and at most 100 ms added TTFT per measured stream ([performance targets](../../../docs/architecture.md#performance-targets)). Repeat noisy results. An inconclusive result, invalid response or failed guardrail blocks rollout even when throughput improves.

### D2. Bootstrap and plugin ownership

Build `NestFastifyApplication` with `FastifyAdapter` matching the Nest core major. In `src/http/fastify/` register compatible official plugins once, before route initialization, with the scope required by Nest controllers. Preserve proxy setup, raw listener precedence, timeouts, shutdown handling, class-validator DI, configured global prefix (default `api`), URI versioning, filters and the existing global validation pipe. Keep NestOtelLogger. Bind explicitly for container access. Register non-production Swagger before `listen` and verify its assets, including the Fastify static plugin dependency.

Create the adapter in `src/http/fastify/fastify-adapter.ts` and expose a shared factory via `src/http/index.ts`. Both `src/bootstrap.ts` and the offline generator `src/openapi-spec.ts` pass it explicitly to `NestFactory.create`. The generator keeps its environment setup, prefix, versioning and document options, checks `app.getHttpAdapter().getType()` before generating, and closes the app without listening. It must work without the sandbox's Express dependency. Use the same plugin registration function for HTTP tests and production. Keep adapter-specific imports inside bootstrap, the adapter and the three existing serving modules. Keep the existing ESLint exception for `src/http/index.ts` limited to public re-exports from `./fastify/…`. Direct platform imports remain forbidden there. Use Nest return values or Fastify replies for complete responses. Reserve raw Node output for operations needing direct stream control.

### D3. Request parsing, routing and response contracts

Use Fastify content-type parsers and the configured conversation limit. Register form parsing once where needed. For raw uploads, select the stream path before consumption and enforce the existing length and early rejection policy. Select parsers narrowly so JSON, multipart and opaque proxy bodies never compete for the same stream. Preserve supported encodings, field values and validation errors. Add a scoped parser only where a documented input or client test requires it. Keep unsafe input rejection and enforce limits on decoded payloads.

Keep existing query and wildcard shapes, case and slash handling, long encoded IDs and exactly one decode. Split wildcard segments before decoding if required. Test OIDC callbacks with the Node request view. Use native JSON, redirect and complete-body APIs. Supply explicit content types and cache validators where required, including binary icons and pictures. Reuse a maintained validator helper when needed. Preserve explicit upstream validators. Never hash a streamed body.

### D4. Sessions and policy

Register `@fastify/cookie` before legacy-cookie cleanup, session guards and CSRF checks. Keep encryption and chunking in auth. Translate millisecond lifetimes at the boundary, derive Max-Age seconds and Expires from the same clock, preserve Path, prefix and flags, and append each cookie independently. Use `getCookieOptions` for issuance and expiry. Test login, callback, refresh and logout with a fixed clock in secure ordinary mode (Lax), secure embedded mode (None) and insecure local mode (Lax, no Secure or `__Host-`). Cover duplicate names, missing iframe origins and legacy cleanup. A failed login or callback makes no controller cookie writes. Preserve separate expirations for configured legacy cookies present on the request.

Use the public `serialize` export of `@fastify/cookie` in the existing set and expire operations. Append each value immediately with `reply.header('Set-Cookie', value)`, including stale chunk expirations. This keeps the complete list available before `onSend`, which a hijacked reply bypasses. Use this single write path for ordinary and raw replies, without also queueing the cookies via `reply.setCookie`. Copy the full list to the Node response as separate values before flushing. Preserve `X-CSRF-Token`, trace, security and CORS headers.

Apply `@fastify/helmet` with the policy from `src/config/csp.ts` and preserve Permissions-Policy. Run request timing before cookie parsing, then legacy cleanup, traceparent, Helmet and Permissions-Policy before CORS can finish a preflight. Nest's [FastifyAdapter](https://github.com/nestjs/nest/blob/v12.7.3/packages/platform-fastify/adapters/fastify-adapter.ts#L638-L656) handles default CORS in its constructor hook. Use one `app.enableCors` registration with [`@fastify/cors` options](https://github.com/fastify/fastify-cors#customizing-the-hook) `{ hook: 'preParsing', delegator }` after those `onRequest` hooks. Return all six methods (`GET, HEAD, PUT, PATCH, POST, DELETE`) for allowed routes and preserve origin, credentials, requested headers and exposed headers. Verify real OPTIONS responses as well as actual requests. A preflight stays outside controller metrics and keeps the Express route label.

Express parses JSON before Helmet, Permissions-Policy and CORS. Fastify runs these hooks earlier. For a JSON parser rejection that precedes CORS on Express, suppress all pending `Access-Control-*` headers before sending the error, including any copied to the raw response. Keep trace and cookie headers. Additional configured Helmet and Permissions-Policy headers are acceptable on these responses. Identify the rejection by its parser stage, never by status alone. DTO, guard and controller errors keep normal route policy. Verify both paths against the same allowed origin.

After the section 1 prototype passes, correct the shared delegate on Express in section 2. Pass the configured `API_PREFIX` to `buildCorsOptionsDelegate`. Compare the query-free path against literal prefix segments (including dots), a version, `toolsets`, one nonempty toolset segment and either `mcp-app-resource` or `mcp-app-tool-call`. Match static segments case-insensitively as the router does. Keep the existing end or slash boundary, including the trailing slash and subpaths. Deny origin and credentials for these paths on both OPTIONS and actual requests. All other paths retain the configured policy. This intentional tightening fixes the hard-coded lowercase `/api` match. Use the corrected Express behavior as the contract for Fastify.

### D5. Multipart integration

Use [Nest's Fastify multipart support](https://docs.nestjs.com/techniques/file-upload#fastify) behind the existing upload operations. Give the adapter sole ownership of `@fastify/multipart` registration (`multipart: true` for eager registration, including interceptors created outside DI). Do not register it again or enable `attachFieldsToBody`. Consume each request once.

- Wrap `MultipartModule.registerAsync`, `AnyFilesInterceptor` and `FileInterceptor` from `@nestjs/platform-fastify/multipart` for memory-staged skills. Retain the existing limits factory and map Nest metadata to the public upload types.
- Use `FileInterceptor('file')` with `diskStorage` for file and archive routes. Keep generated temporary names, route-specific errors and idempotent removal after success, rejection, cancellation or validation failure.
- Use `FilesInterceptor` for ordered project files. Enforce the per-request aggregate budget during ingestion. If standard storage cannot enforce it, cover the failure with a test and adapt only the storage engine.
- Check empty uploads explicitly. The plugin supplies `request.file()` and `request.files()`. Ensure Nest decorators receive staged data, `undefined` for a missing single file or an empty list for a fileless project. Never expose a plugin method as uploaded data.

Test exact limits and overflow, file names and types, nested and unsafe field names, JSON-typed text fields, truncation and the DTO seen by pipes. Set per-route part and field limits explicitly so plugin defaults do not truncate valid project name lists or reject supported file counts. Preserve the existing statuses and messages. Require a failing contract test for any custom handling. Keep it local to the affected route or operation, without duplicating Nest's parser or buffering a disk upload.

### D6. Serving and compression

Keep HTML rendering in `src/app/static-assets.ts`. Resolve direct index requests, root navigation and deep links for chat and the enabled overlay through the document renderer. Disable automatic index serving and prevent static or precompressed variants from serving those templates. Generate a fresh nonce per response and apply it to the template and strict policy together. Preserve per-document script hashes, reporting, legacy template startup checks, the chat PDF worker policy and overlay restrictions from `chat-content-security-policy`. Return `no-store`, a full 200 for conditional GET and matching headers without a body for HEAD.

Use `@fastify/static` for static files in both roots. Isolate their prefixes, avoid duplicate reply decoration and wildcard collisions with Swagger, and scope the SPA fallback to navigation requests. Keep the BFF-only build operational without frontend files. Verify missing assets, hashed cache policy, validators, range behavior and precompressed negotiation.

Use `@fastify/compress` for eligible JSON with the current threshold and negotiation. Exclude streams, proxied bytes, ranges, already encoded responses and static variants. Test the order of serialization, validator calculation and compression.

### D7. Streaming and observability

Constructing `SseSink` only wraps the reply. Allow close listeners and state checks during upstream setup. Keep Nest in control through admission, lookup and any pre-stream error. Only `sink.start()` may call `reply.hijack()` for SSE. At that point transfer status and pending headers including D4 cookies to `reply.raw`, take ownership once, flush SSE headers and write the initial comment. A disconnect before start must not open the stream. Preserve framing, timers, bounded drain, release and terminal events. Abort disposable upstream subscriptions and downloads on disconnect. An owned generation continues after the browser disconnects and persists its result. Explicit Stop retains its separate semantics.

For downloads, keep the controller's existing `flushResponseHeaders` and `pipeResponseBody` operations. A raw write must transfer status, cookies and all pending headers before committing bytes. Reuse an existing takeover when piping after a flush. Keep setup failures under Nest control until the first commit and destroy both ends on a late failure.

Keep the raw request listener ahead of Fastify. Bridge timing and traceparent through native hooks. Record a bounded template per raw request in a WeakMap. Resolve both the Fastify wrapper and the Node request to the same key. Normalize wildcards and keep `unmatched` for preflights completed by CORS and early parser failures, even if Fastify selected a route before parsing. Verify actual span and metric counts, including hijacked streams. Add dedicated Fastify instrumentation only for a demonstrated gap and prevent duplicate HTTP spans.

## Risks / Trade-offs

Native defaults can differ from Express. Pin behavior required by existing specs and clients with Express tests first. Permit incidental differences such as header order and unused redirect prose only where no contract or client assertion depends on them. A conflict requires an explicit decision before rollout. Do not weaken existing tests to pass the switch.

## Migration Plan

1. Run D1 in an isolated prototype. On failure retain reusable benchmark tooling and measurements and record the decision. Close the proposal without syncing unimplemented requirements.
2. On success, capture contracts on Express and apply the scoped CORS correction in D4 before using the shared fixtures on Fastify. Reuse reviewed prototype helpers and tests in the candidate edge as they pass the corresponding section checks. Remove benchmark-only wiring from application code. Keep production on Express until the switch.
3. Switch bootstrap, the offline generator, HTTP exports and the test factory together. Delete the old adapter, clean dependencies and verify both image layouts, development startup and client generation.
4. Repeat D1 against the full build. Block release on any regression beyond the thresholds. Roll back by redeploying the previous image or reverting the migration changes. There is no data conversion or runtime toggle.
