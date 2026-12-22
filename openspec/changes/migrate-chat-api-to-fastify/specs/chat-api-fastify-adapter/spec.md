## ADDED Requirements

### Requirement: Migration requires measurable benefit on representative traffic

The team SHALL compare the prototype and the final production build separately against Express using authenticated JSON requests and simultaneous conversation streams with deterministic Core responses. Each comparison SHALL record the setup, raw results, repeated paired runs and decision using design D1. The team SHALL record the agreed CPU and throughput targets and workload configuration before comparing adapters and use them for both decisions. Health and static throughput alone SHALL NOT authorize the switch.

#### Scenario: Cache behavior is comparable

- **WHEN** the harness runs authenticated deployment cache hits, deployment cache misses, conversation streams and mixed traffic
- **THEN** each workload has separate results with the same seeded users, filter distribution and planned hit ratio on both adapters
- **AND** the harness verifies hit and miss counts against Core stub calls, reports the actual hit ratio for JSON traffic and rejects mismatched runs

#### Scenario: A local JSON response isolates adapter overhead

- **WHEN** each build serves `GET /api/v1/auth/providers` after registry initialization with the same provider fixture
- **THEN** the harness verifies the expected JSON and no per-request Core or IdP calls and reports latency, CPU and throughput separately
- **AND** diagnostic samples do not enter any of the four workload results, targets or guardrails

#### Scenario: The candidate earns a rollout

- **WHEN** the team compares median results at the same resource limits and workload mix
- **THEN** the mixed workload meets at least one recorded target for CPU savings per 1,000 successful requests at fixed load or sustained throughput growth at the same service levels
- **AND** there are no new errors, invalid responses or lost events, p99 latency rises at most 5% per workload, peak RSS rises at most 10% and the BFF adds at most 100 ms to each first content token compared with direct Core access

#### Scenario: The prototype passes

- **WHEN** the prototype meets the mixed workload target and all guardrails
- **THEN** tested helpers and tests may be reused after the same review and verification as new code, and benchmark-only wiring stays out of the production build

#### Scenario: A comparison fails

- **WHEN** the prototype misses the mixed workload threshold, violates a guardrail or yields inconclusive results
- **THEN** the migration stops before production changes and the decision is recorded
- **AND** benchmark tooling and its root npm script may remain, with no change to production wiring, runtime dependencies or their lockfile resolution
- **AND** the same failure on the final build blocks release

### Requirement: Nest starts with native Fastify plugins

`apps/chat-api/src/bootstrap.ts` SHALL use `NestFastifyApplication` with `FastifyAdapter`, the configured API prefix, URI versioning, existing global filter and `ValidationPipe`, proxy setup, DI, shutdown hooks and server timeouts. The production integration SHALL use native Fastify plugins. It SHALL NOT require Express, multer, cookie-parser, the Nest Express adapter or an application-managed Connect middleware stack.

#### Scenario: Offline generation uses Fastify

- **WHEN** `npm run openapi:spec` runs `apps/chat-api/src/openapi-spec.ts`
- **THEN** the generator uses the same explicit adapter factory as runtime and fails if the adapter type is not `fastify`, even when the sandbox makes Express available
- **AND** it generates the unchanged OpenAPI document without opening a listening socket and closes the application

#### Scenario: Production serves the API from a container

- **WHEN** the built application starts with the default prefix in its container
- **THEN** another host can reach `GET /api/health` and versioned endpoints under `/api/v1`, Swagger is disabled and the existing keep-alive and shutdown tests pass

#### Scenario: Developers open Swagger

- **WHEN** the application starts outside production
- **THEN** Swagger routes are registered before listening and `/api/docs`, its assets and the OpenAPI document are accessible

### Requirement: Query strings and path parameters decode as Express decodes them

The adapter SHALL retain query values, repeated keys, wildcard segment arrays, case handling, slash matching, HEAD routing and single decoding of encoded IDs. It SHALL accept identifiers up to the existing application limits.

#### Scenario: Encoded names survive route lookup

- **WHEN** a caller uses a 150-character encoded project ID, an encoded slash in an output name, or a literal percent escape encoded twice
- **THEN** the handler receives each parameter decoded exactly once and a valid long ID reaches the handler

#### Scenario: A proxy receives a nested path

- **WHEN** a deployment request contains an encoded slash within one wildcard segment and repeated query keys
- **THEN** both segment boundaries and query values match the Express baseline

### Requirement: Parsing preserves application input and validation contracts

Native parsers SHALL retain accepted media types and content encodings, configured limits, opaque proxy inputs and existing application error formats. The global validation pipe SHALL keep `whitelist`, `forbidNonWhitelisted` and `transform`. Only the designated upload handler SHALL consume a raw upload.

#### Scenario: The same DTO reaches the handler

- **WHEN** clients submit valid DTOs, extra properties or invalid field values
- **THEN** transformations, rejection statuses and validation response bodies match the existing API

#### Scenario: Parser failures remain bounded

- **WHEN** tests exercise malformed, empty, compressed and oversized JSON and missing or unsupported content types
- **THEN** valid application inputs reach their intended handlers, invalid requests follow the applicable error contract and decoded payloads cannot exceed configured limits

#### Scenario: Early JSON failures preserve cross-origin restrictions

- **WHEN** an otherwise allowed origin sends malformed JSON or a JSON body above the configured limit to an ordinary POST route
- **THEN** the response matches the Express parser error status and body (400 or 413 respectively), has no `Access-Control-*` headers and keeps the existing trace context
- **AND** Fastify may additionally send the configured Helmet and Permissions-Policy headers
- **AND** an early parser failure stays `unmatched` and never invokes the controller

#### Scenario: A parsed request fails validation

- **WHEN** the same origin sends well-formed JSON with a forbidden DTO property to that route
- **THEN** the existing validation response retains its normal CORS headers and matched route label

#### Scenario: A raw file bypasses JSON parsing

- **WHEN** a client sends `PUT /api/v1/files/content` with a valid length
- **THEN** the handler streams the original bytes without buffering and retains the existing length checks and cancellation policy

### Requirement: Session cookies preserve their security and lifetime

`@fastify/cookie` SHALL parse and emit cookies through existing auth operations. Encryption, chunk boundaries, order of auth strategies, CSRF checks and legacy cleanup SHALL remain unchanged. The adapter SHALL convert millisecond lifetimes to seconds and preserve explicit expiry and path semantics.

The policy in `overlay-external-login` SHALL apply to transaction and session cookies, including chunks and expirations. Secure embedding requires both `OVERLAY_ENABLED=true` and a nonempty `ALLOWED_IFRAME_ORIGINS` list.

#### Scenario: Cookie policy follows deployment settings

- **WHEN** login, callback, refresh and logout issue or expire cookies using the default names
- **THEN** secure deployments keep `Secure` and the `__Host-` prefix, with `SameSite=None` for overlay embedding and `SameSite=Lax` otherwise
- **AND** with `AUTH_COOKIE_SECURE=false`, cookies use `SameSite=Lax` without `Secure` or the prefix, even when embedding is enabled
- **AND** each mode retains `HttpOnly`, `Path=/` and the existing lifetimes

#### Scenario: Callback and refresh issue encrypted session cookies

- **WHEN** a fixed-clock callback or refresh returns a single or chunked session
- **THEN** every cookie keeps its value, lifetime, Expires, Path, HttpOnly, SameSite and Secure attributes and the existing secure `__Host-` prefix policy
- **AND** the following authenticated request reassembles and decrypts the session

#### Scenario: A completion refreshes a session before the first event

- **WHEN** a valid cookie session needs a transparent refresh and the client opens a completion stream
- **THEN** the first response headers include the unchanged `X-CSRF-Token` and every refreshed `Set-Cookie` and required stale chunk expiration exactly once, with separate header values
- **AND** the browser's resulting cookie set authenticates the next request without the old session or another refresh
- **AND** the same guarantees hold for single and chunked cookies, including a refresh that reduces the chunk count

#### Scenario: Logout clears all chunks

- **WHEN** a request contains three session chunks plus legacy cookies
- **THEN** every required expiration is sent as a separate cookie and the logout status and redirect target stay unchanged

### Requirement: Native replies preserve client-facing behavior

Complete replies SHALL use Nest or Fastify response APIs. Existing status, body, media type, redirect target, cache policy, explicit ETags and conditional GET and HEAD contracts SHALL hold. The adapter SHALL NOT duplicate Express response algorithms to reproduce incidental header ordering or unused redirect prose.

#### Scenario: A cached picture is revalidated

- **WHEN** a client repeats a picture or theme icon GET with its matching validator
- **THEN** the first response has the expected bytes and headers and the repeat returns 304 without a body

### Requirement: Security headers and static serving remain scoped

`@fastify/helmet` SHALL apply the existing security policy including document-specific CSP. Nest CORS through `@fastify/cors` SHALL preserve the configured origin, credentials and exposed headers. The MCP App exclusions SHALL apply to every supported `API_PREFIX` and every path casing accepted by the router. `@fastify/static` SHALL serve static assets with the existing caching, range and precompressed variant rules. The application SHALL render chat and overlay HTML through the existing dynamic renderer under `chat-content-security-policy`. Static serving SHALL never return the unrendered nonce template.

#### Scenario: Document requests retain the nonce and caching contract

- **WHEN** a browser requests the root, a direct index or a deep link under either enabled document root, then repeats the GET with `If-None-Match`
- **THEN** both responses are full 200 documents with `Cache-Control: no-store` and distinct fresh nonces matching their respective strict policies
- **AND** HEAD returns the corresponding document headers and no body

#### Scenario: Enforcement and reporting are preserved

- **WHEN** chat and overlay documents are served in `enforce` and `report-only` modes
- **THEN** the enforced policy, report-only candidate when applicable, configured reporting destination, document hashes and PDF worker permissions match the existing CSP contracts
- **AND** a legacy template without the nonce marker fails startup in enforce mode and is served unchanged with a warning only in report-only mode

#### Scenario: Navigation and missing files take different paths

- **WHEN** a browser navigates to a SPA route, loads the overlay document, requests a missing hashed asset or calls an unknown API route
- **THEN** each document receives its own CSP hashes and Permissions-Policy, the missing asset returns 404 and the API response never contains the SPA fallback

#### Scenario: A browser negotiates precompressed assets

- **WHEN** the browser requests a hashed asset with Brotli, gzip or identity accepted
- **THEN** the selected bytes, Content-Encoding, Vary, validators and cache lifetime match the existing asset contract

#### Scenario: Cross-origin writes pass preflight

- **WHEN** a permitted origin sends OPTIONS for an allowed route with `Access-Control-Request-Method` set to PUT, PATCH or DELETE and requests `X-CSRF-Token`
- **THEN** the preflight permits the requested header and advertises the same six methods as Express (`GET, HEAD, PUT, PATCH, POST, DELETE`)
- **AND** the actual response preserves the configured origin, credentials and exposed headers

#### Scenario: Preflight completes after security and telemetry setup

- **WHEN** an allowed OPTIONS preflight to a monitored API route completes with tracing and metrics enabled
- **THEN** the response matches Express for status, Helmet headers and Permissions-Policy and carries a valid `traceparent` for the active trace
- **AND** the request produces one server span, one `request.timing` span, one lifecycle start and terminal observation, and one observation per timing phase (`total`, `core`, `analytics`, `chat`)
- **AND** the route remains `unmatched`, active requests return to baseline and no controller runs

#### Scenario: Denied routes stay inaccessible across origins

- **WHEN** the client sends preflight and actual requests to the `mcp-app-resource` and `mcp-app-tool-call` toolset routes, under `api`, `chat/api` and `v-1.api_x~y`, including mixed case, trailing slashes and query strings
- **THEN** even an otherwise permitted origin receives neither `Access-Control-Allow-Origin` nor `Access-Control-Allow-Credentials`
- **AND** requests from other origins to ordinary routes cannot obtain CORS access beyond the configured policy

#### Scenario: The prefix and route name are matched literally

- **WHEN** the configured prefix contains a dot or multiple segments
- **THEN** the delegate denies both MCP App routes under that prefix and leaves adjacent toolset routes on the default policy
- **AND** a different prefix matching only if the dot were a wildcard, or a longer route name sharing the same initial characters, does not trigger the exclusion

### Requirement: Compression excludes streams and encoded bodies

`@fastify/compress` SHALL compress eligible JSON from 1024 bytes with the current negotiation rules. It SHALL skip SSE, marked proxy bodies, ranges and already encoded content.

#### Scenario: Compression respects the payload

- **WHEN** the same client requests JSON below and at the threshold, an SSE stream, a ranged file and a precompressed asset
- **THEN** only eligible JSON receives new compression, negotiation headers are correct and each decoded payload is intact

### Requirement: Streamed responses take over the reply

`createSseSink` SHALL leave the reply under Nest control. Only `sink.start()` SHALL take ownership of an SSE response with `reply.hijack()`, exactly once, preserving status and all pending headers on `reply.raw` before flushing. All streams SHALL respect backpressure, release bounds and route-specific cancellation.

#### Scenario: An error occurs before streaming starts

- **WHEN** attach finds no generation (404), completion encounters a generation conflict (409), or watch setup fails with a mapped upstream error (502)
- **THEN** Nest returns the existing status and JSON error body through `TraceparentErrorFilter` without hijacking, SSE headers or an initial comment

#### Scenario: A client leaves during setup

- **WHEN** the client disconnects after the sink registers its close listener but before the stream starts
- **THEN** route-specific disconnect handling runs without hijacking the reply, flushing headers or starting a keepalive timer

#### Scenario: A slow subscriber disconnects

- **WHEN** a watch client stops reading and then closes the connection
- **THEN** the relay pauses upstream reads while waiting for drain, cancels the subscription and releases timers without a duplicate response

#### Scenario: A browser closes during owned generation

- **WHEN** the browser disconnects during a conversation generation
- **THEN** the downstream writer detaches while generation and persistence continue, and an explicit Stop still stops generation

#### Scenario: Tokens arrive progressively

- **WHEN** Core emits ten spaced chunks
- **THEN** the client receives the initial comment, keepalives when due and ordered chunks without buffering or SSE compression

### Requirement: Native multipart enforces per-route limits

The adapter SHALL use the official Nest Fastify multipart interceptors backed by a single registration of `@fastify/multipart` with the existing file types, sizes, counts, field protections, error responses and cleanup behavior defined by `chat-api-http-adapter-boundary`. It SHALL stream disk routes and bound in-memory routes separately.

#### Scenario: Native interceptors own the upload

- **WHEN** the application initializes and a client submits a multipart request
- **THEN** the multipart plugin is registered once and the route consumes each part once
- **AND** any custom handling is confined to a documented incompatibility covered by a regression test

#### Scenario: A multipart stream is truncated

- **WHEN** a client exceeds a file limit or disconnects during staging
- **THEN** no partial file reaches the service, temporary files are removed and connected clients receive the existing error status and message

### Requirement: The route template is recorded per raw request

The adapter SHALL expose bounded route templates to all telemetry consumers. Raw request observation SHALL cover early failures, unmatched paths and hijacked replies without double counting.

#### Scenario: A request ends outside a normal handler

- **WHEN** a parser rejects a request, a guard denies it, a route is missing or a stream disconnects
- **THEN** metric counts, route labels, transport classification and span names match the baseline without exposing concrete resource IDs

### Requirement: HTTP tests use the production adapter configuration

Nest HTTP tests SHALL use `apps/chat-api/src/http/testing/create-http-test-app.ts` with the shared registration functions and explicit fixture overrides.

#### Scenario: Supertest exercises Fastify

- **WHEN** the factory initializes a Nest test application
- **THEN** it awaits Nest initialization and Fastify readiness before exposing `app.getHttpServer()` to Supertest and releases resources after each suite
