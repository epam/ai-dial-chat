## Why

`apps/chat-api` runs Nest on the Express adapter (`NestFactory.create<NestExpressApplication>` at `apps/chat-api/src/bootstrap.ts:53`), and Express types are spread through controllers, guards, interceptors and helpers rather than kept at the HTTP edge. Any later change of HTTP adapter (Fastify was proposed) would have to touch about 77 production files at once, including auth, SSE and uploads. Isolating Express behind a thin seam now is worth doing even if we never switch: it makes handlers read as plain Nest code, puts each transport concern in one place, and makes a later adapter switch a contained, reviewable change.

This change is **Phase 1 only**. Switching to `@nestjs/platform-fastify` is a separate, later change, decided after this seam exists and a benchmark shows it is worth doing (see Non-goals).

### Corrections to the source task

The task this change came from was generated, and a review of the code found several claims out of date. This proposal relies on the verified facts below.

| Source task says | Verified in the code (2026-12-18) |
| --- | --- |
| `NestFactory.create` is in `main.ts` | `main.ts` only starts telemetry and then runs `import('./bootstrap')`. Nest is created in `apps/chat-api/src/bootstrap.ts:53` |
| `@nestjs/platform-express ^11.2.6`, `express ^5.2.1` | NestJS **12** (`@nestjs/platform-express ^12.7.2`, 12.6.3 installed), `express ^5.3.0`, `multer` pinned to `2.5.0` |
| 71 `express` imports in ~46 files | 77 production files import from `express` (79 counting test fixtures) |
| `res.setHeader` / `res.cookie` / `res.redirect` = 30 / 21 / 5 | 57 / 6 (4 in `auth/cookies/cookie-options.ts`, 2 in `auth/auth.controller.ts`) / 3 |
| SSE in both generation adapters must move to a new abstraction | An `SseSink` port already exists (`apps/chat-api/src/common/utils/sse.ts:129`), and `ChatCompletionsAdapter` no longer touches Express (`responses-api-generation` spec). Express response writers remain in `ResponsesAdapter.relay`, `ConversationCompletionsResponder`, client-channel, conversation watch and project watch |
| multer is used in 5 places, behind 2 interceptors | multer is used directly in 3 interceptors (`files/disk-file-upload.interceptor.ts`, `skills/import/skill-archive-upload.interceptor.ts`, `projects/project-context-upload.interceptor.ts`), in `MulterModule` in `skills/skills.module.ts`, and through `AnyFilesInterceptor`/`FileInterceptor` from `@nestjs/platform-express` in `skills/skills.controller.ts`. `files/archive-upload.interceptor.ts` is a 6-line subclass of `DiskFileUploadInterceptor` |
| (not mentioned) | `bootstrap.ts` also mounts `compression`, `useBodyParser('json', { limit })`, request timing, traceparent, legacy-cookie clearing and Permissions-Policy middleware, and serves the SPA through `express.static` |
| (not mentioned) | `PUT /api/v1/files/content` reads a raw `application/octet-stream` body (`files/upload/streamed-upload-request.ts`). Fastify rejects unknown content types with `415` unless a parser is registered |
| (not mentioned) | The `http.route` telemetry attribute comes from Express's `req.route.path` (`telemetry/http-metrics.ts:40`). Fastify has no such field, so dashboards would show every route as unmatched |
| (not mentioned) | `apps/mcp-app-sandbox` also uses `@nestjs/platform-express` and `express`, so the root `package.json` cannot drop them in a chat-api-only change |
| e2e suite must stay green | There is no chat-api e2e project. HTTP behavior is covered by 79 `supertest` specs inside `apps/chat-api/src` |
| 51 specs import `express` or use `supertest` | 103 spec/fixture files do |

## What Changes

- **New adapter-neutral HTTP seam** under `apps/chat-api/src/http/`:
  - `HttpRequest`: a structural request type (headers, method, url, cookies, `user`, `authSource`). It replaces Express `Request` in handlers, guards, interceptors, filters and helpers, and the `express-serve-static-core` augmentation in `auth/session/express.d.ts`.
  - Request accessors for everything else Express provides: `getRequestPath`, `getRequestBody`, `isJsonRequest`, `getRequestQuery`, `getRouteParams`, `getRequestBodyStream`. Each returns exactly what today's Express field returns.
  - Connection operations with today's separate contracts: `watchResponseDisconnect`, `watchIncompleteRequestBody`, `watchRequestClose`, `closeConnectionAfterResponse`.
  - `HttpResponse`: an opaque type for `@Res()`, plus one response-operations module. It covers headers, status read and write, `headersSent`, JSON error body, cookies, redirect, `sendResponseBody` (Express `res.send` semantics, including `ETag` and `304`), `pipeResponseBody` (the `pipeWebBody` semantics), close/end/destroy, and `createSseSink`.
  - `UploadedDiskFile` / `UploadedMemoryFile` in place of `Express.Multer.File`. Controllers map them into the services' existing input types (`StagedUploadFile`, `UploadedSkillFile`), so services never see the HTTP layer.
  - Multipart parsing at the edge, keeping each route's current guarantees. The skill memory routes keep NestJS's `AnyFilesInterceptor`/`FileInterceptor` and `MulterModule`, wrapped as `MemoryUploadModule`, `MemoryFilesUploadInterceptor` and `MemoryFileUploadInterceptor`, so NestJS's default limits (`parts`, nesting depth, array index), prototype-poisoning rejection, error messages and pipe-rejection cleanup stay. The disk and project-context routes, which call multer directly today, move verbatim to engines.
- **One Express implementation** under `apps/chat-api/src/http/express/`. It is the only place, together with `bootstrap.ts` and the `app/` serving middleware (static assets, precompressed assets, response compression), that imports `express`, `multer`, `cookie-parser`, `compression` or `@nestjs/platform-express`. It holds the operations, `createSseSink`, route-template resolution, the multer upload engines behind the domain upload interceptors, and the middleware that `bootstrap.ts` mounts.
- **One `@Res()` policy.** JSON values are returned. Passthrough is used for runtime headers and cookies. A bare `@Res()` is used for SSE, streams, auth redirects, and complete bodies whose `ETag`/`304` and `Content-Length` must match `res.send` (theme icon, user picture, HTML preview frame, celebrations, theme asset, content-source asset, MCP App resource, deployment-route proxy). A complete body always goes through `sendResponseBody`, never a pipe, because a pipe drops `Content-Length` and `ETag` and turns a conditional `304` into `200`. Every `@Res()` is typed `HttpResponse`. No handler is converted to a return value in this change: a returned `Buffer` becomes JSON, and `StreamableFile` drops `ETag`.
- **Remaining Express response writers move onto the seam:** `ResponsesAdapter.relay`, `ConversationCompletionsResponder`, client-channel subscribe, conversation watch and project watch. `SessionService.decryptFromRequest` and `GenerationCredentialsService` (auth transport, keyed by the request object) read `HttpRequest`. `MetricsInterceptor` and `TraceparentErrorFilter` use the response operations.
- **Disconnect behavior is preserved per route.** A backend-owned completion keeps generating and persisting after the client leaves. Attach, watch and client channel abort their subscription. Metadata generation, text refinement and the skill and project upstream calls abort upstream. A raw-body upload aborts only on an incomplete body. Explicit Stop is unchanged.
- **Tested lint guard**: in `apps/chat-api/eslint.config.mjs`, `@typescript-eslint/no-restricted-imports` bans those packages, and a `no-restricted-syntax` selector bans the whole `Express.*` namespace, in production code outside the edge. Domains import the seam only through `src/http/index.ts`: relative imports into `http/express/` (and so the temporary `toHttpResponse` bridge) are banned too. The existing syntax guards are kept, and `tools/chat-api-http-boundary.spec.mjs` covers both rules.
- **Docs**: `apps/chat-api/AGENTS.md` (the `@Res()` guidance and the `ThemeController` example), `apps/chat-api/README.md`, `docs/architecture.md` and `docs/observability.md` describe the seam.
- No change to any route, DTO, status code, header, `ETag`/`304`, cookie, SSE frame, disconnect effect, upload limit, error message or telemetry attribute. **Not breaking.**

## Capabilities

### New Capabilities

- `chat-api-http-adapter-boundary`: where Express-specific code may live in `apps/chat-api`, the adapter-neutral request, response, upload and disconnect types that the rest of the app uses, the lint rule that enforces the boundary, and the no-behavior-change guarantee.

### Modified Capabilities

- `chat-api-code-conventions` moves `createSseSink` into the Express adapter and documents the transport operations that use the HTTP abstraction. These include `ResponsesAdapter.relay`, `ConversationCompletionsResponder`, `SessionService.decryptFromRequest`, `AuthCallbackService.completeCallback` and `GenerationCredentialsService`.
- `files-service-decomposition`: "HTTP-agnostic archive download contract" says the controller applies the archive headers, close handling and piping through the response operations instead of `res.setHeader`/`res.on('close')`/`pipeline(stream, res)` on an Express `Response`.
- `file-manager-upload-archive`: the `uploadArchive` signature in "POST /api/v1/files/upload-archive endpoint" takes `UploadedDiskFile` and `HttpRequest` instead of `Express.Multer.File` and Express `Request`.
- `conversation-service-decomposition`: the scenario "Streaming service has no HTTP dependency" says the controller delegates SSE handling to `ConversationCompletionsResponder`, which writes through an `SseSink` built from `HttpResponse`, rather than to `express.Response`.
- `skills-service-decomposition`: "Module composition" configures skill uploads through `MemoryUploadModule.registerAsync`, the adapter wrapper over NestJS's `MulterModule.registerAsync`. `SkillsModule` supplies the existing limits and the adapter supplies `memoryStorage()`. The skill memory routes keep NestJS's interceptors through the adapter, and no skills file imports `@nestjs/platform-express` or `multer`.
- `projects-watch-sse`: "The BFF subscribes once per request through the SDK and owns the stream lifecycle" writes through an `SseSink` instead of naming `startSseResponse`/`writeSseChunk`/`waitForDrain`.
- `file-download`: "Download file from DIAL Core via BFF" names `pipeResponseBody` instead of `pipeWebBody`. It keeps the destroy-both-ends behavior.
- `backend-owned-generation-persistence`: "The completion response sends a periodic SSE keepalive while streaming" starts its timer after the sink's `start()` instead of `startSseResponse(res)`. Its `res.*`-phrased lifecycle requirements are unchanged: the sink maps 1:1 onto those calls (`chat-api-http-adapter-boundary`).

## Solution, alternatives and decision

| Option | Correctness | Delivery risk | Later switch to Fastify | Verdict |
| --- | --- | --- | --- | --- |
| A. Do nothing (baseline) | unchanged | none | touches ~77 files plus auth, SSE and uploads in one change | Rejected: keeps the coupling the task is about |
| B. Switch to Fastify directly, both phases in one change | high regression risk in cookies, SSE, uploads and `http.route` | very high; the source task admits the latency gain is modest because chat-api is upstream-bound | done | Rejected for now: user decision; benchmark first |
| **C. Phase 1 seam on Express (this change)** | behavior-preserving refactor; existing supertest specs prove parity | moderate, incremental per domain | replace `http/express/**`, `bootstrap.ts` and the `app/` serving middleware | **Picked** |
| D. Type handlers against Node `IncomingMessage`/`ServerResponse` | works for middleware; Fastify's `@Req()`/`@Res()` are not Node objects | low | handlers would still break | Used only for `app.use` middleware, which receives Node objects under both adapters |

Closest existing patterns: the `SseSink` port (`apps/chat-api/src/common/utils/sse.ts:129`), and `FilesArchiveDownloadService` returning `{ stream, headers }` instead of taking a response (`files-service-decomposition`).

## Non-goals

- Switching to `@nestjs/platform-fastify`, `@fastify/*` plugins or `@fastify/middie`, and removing `express`, `multer`, `cookie-parser` or `compression` from any `package.json`. This is the follow-up change.
- `apps/mcp-app-sandbox`, which keeps Express.
- API contract, DTO or OpenAPI changes.
- Migrating every spec off Express mocks. Specs change only where a production signature they mock changes, in the same slice. `supertest` specs keep working because they run against `app.getHttpServer()`.
- Converting `@Res()` handlers to returned values. That would change bytes or drop `ETag`/`304`, and a later conversion needs its own parity spec.
- Adding NestJS's default multipart limits and prototype-poisoning check to the disk and project-context uploads, which call multer directly and lack them today. That changes behavior and is a recorded security follow-up (`design.md`, out-of-scope findings).
- DIAL Core client performance (Undici keep-alive, pooling), tracked separately.

## Acceptance criteria

- `npm exec nx lint chat-api` fails on a new `import … from 'express'` (or `multer`, `cookie-parser`, `compression`, `@nestjs/platform-express`) or any `Express.*` type reference in production code outside `src/bootstrap.ts`, `src/http/express/**` and the three `src/app/` serving middleware modules, and passes on the migrated tree. `npm run lint:boundaries:test` proves the rule with positive and negative fixtures and shows that the existing logger and `as string` guards still fire.
- No controller, guard, interceptor, filter or service outside that edge imports Express. Every `@Res()` follows the single policy in `design.md` D5 and is typed `HttpResponse`.
- Login, logout, callback, refresh and CSRF produce byte-identical `Set-Cookie` headers and redirects. The existing auth controller specs pass without changes to their assertions.
- The theme icon, user picture, HTML preview frame, theme asset, content-source asset and MCP App resource keep their exact bytes, `Content-Type`, `Content-Length` and `ETag`, and answer a matching `If-None-Match` with `304`. New parity specs, written before the retype, assert this.
- SSE routes (completions, attach, Responses relay, watch, client channel, titles, projects watch) keep the `: init` comment, keepalives, drain timeout and buffered-bytes limits.
- Client disconnects keep their per-route effect:
  - closing the tab during a completion stops writes but not the generation, which still persists;
  - attach, watch and client channel abort only their subscription;
  - metadata generation, text refinement and the skill and project upstream calls abort upstream;
  - a raw-body upload aborts only on an incomplete body and still answers an early rejection with `Connection: close`.

  Explicit Stop still cancels a generation. Disconnect and Stop are verified separately. Persistence after a disconnect is proven by an integration spec with the real streaming service and a stubbed DIAL Core, not only by the stubbed lifecycle spec.
- File, archive, skill and project-context uploads keep their size limits, `413`/`400`/`415`/`411` codes and messages, and still delete their temporary files. Memory-staged skill uploads keep every NestJS multipart guarantee (default `parts`, nesting-depth and array-index limits, `__proto__`/`constructor.prototype` field rejection, error messages, cleanup after a pipe rejection), proven by a parity spec written before the swap.
- `http.route` and `dial.chat.http.transport_kind` values are unchanged (the telemetry specs pass).
- `npm run openapi && npm run openapi:check` show no contract drift.
- `nx test chat-api`, `nx lint chat-api`, `nx build chat-api`, `npm run validate:specs` and `npm run validate:docs` pass.

## Rollback / compatibility

The change is internal and does not break anything: the wire behavior and dependencies stay the same. It lands as one change, so a rollback reverts it as a whole; the slices in `tasks.md` order the work and are not separate commits. The lint guard is one config block; reverting it removes the enforcement without touching runtime code.

## Impact

- **Code**: `apps/chat-api/src` (new `http/` and `http/express/`, about 70 controller, guard and helper files retyped, `bootstrap.ts`, the upload interceptors, `telemetry/http-metrics.ts`, `request-timing.ts` and `traceparent.middleware.ts`, `common/interceptors/metrics.interceptor.ts`, `common/filters/traceparent-error.filter.ts`, `config/cors.ts`, `custom-api/custom-api-request.ts`, `auth/cookies/cookie-options.ts`), `apps/chat-api/eslint.config.mjs`, `tools/chat-api-http-boundary.spec.mjs`, the `lint:boundaries:test` script, and the specs that mock the retyped signatures.
- **Dependencies**: none added or removed.
- **Shared libs / global providers**: none. `libs/*` are not touched.
- **i18n**: no new user-visible strings.
- **UI / loading skeletons**: none. Backend only.
- **Docs**: `apps/chat-api/AGENTS.md`, `apps/chat-api/README.md`, `docs/architecture.md`, `docs/observability.md`.
