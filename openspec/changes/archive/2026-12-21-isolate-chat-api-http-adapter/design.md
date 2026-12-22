## Context

`apps/chat-api` is a NestJS 12 BFF on the Express adapter. `main.ts` starts OpenTelemetry and then runs `import('./bootstrap')`. `bootstrap.ts` creates `NestExpressApplication`, attaches the raw-server lifecycle listener and timeouts, and mounts eight `app.use` middlewares: request timing, response compression, `cookie-parser`, legacy-cookie clearing, traceparent, `helmet`, Permissions-Policy and the SPA static middleware. It also configures `useBodyParser('json', { limit })`, CORS, URI versioning and Swagger.

Express types reach about 77 production files. The coupling, by kind:

| Concern | Where today |
| --- | --- |
| `Request` headers, cookies, `user` | every `@Req()` handler (196), `csrf.guard.ts`, `session.guard.ts`, `optional-session.guard.ts`, `feature.guard.ts`, auth strategies |
| `Request` beyond headers and cookies | `req.body`, `req.is('application/json')`, `req.query` in `custom-api/custom-api-request.ts`; `req.params`, `req.body` in `deployment-route/deployment-route.controller.ts`; `req.path` in `config/cors.ts` |
| Connection events | `createDisconnectSignal(req, res)` in `common/utils/request-abort.ts`: request `aborted` + response `close`, used by `metadata-generation` and `text-refinement`. `watchClientDisconnect(req)` and `closeConnectionAfterResponse(req, res)` in `files/upload/streamed-upload-request.ts`: `req.complete`-aware, early-rejection socket close. `req.on('close', abort)`: 4× in `skills.controller.ts`, 1× in `projects.controller.ts` |
| `Response` side effects | 53 `@Res()` (22 passthrough, 31 bare in 15 controllers), 57 `setHeader`, 6 `res.cookie` (4 in `auth/cookies/cookie-options.ts`, 2 in `auth/auth.controller.ts`), 3 `redirect`, `res.send` of complete bodies (theme icon, user picture, HTML preview frame, celebrations, theme asset `response.send(asset.body)`, content sources `res.send(asset.bytes)`, MCP App `res.set(headers)` + `res.send(body)`, deployment-route's buffered `arrayBuffer()`) |
| Response reads outside handlers | `MetricsInterceptor` reads `response.statusCode`. `TraceparentErrorFilter` reads `response.headersSent` and writes `response.status().json()` |
| SSE | `SseSink` exists (`common/utils/sse.ts`) but only the titles stream uses it. `ConversationCompletionsResponder`, client-channel, conversation watch and project watch use `startSseResponse`/`writeSseChunk`/`waitForDrain`/`res.on('close')`/`res.writableLength`/`releaseSseResponse` on an Express `Response`. `ResponsesAdapter.relay` writes `res.write` (it has no production caller today; specs call it) |
| Body streaming | `pipeWebBody` in `common/utils/stream.ts` (compression passthrough, destroy both ends on failure), `files.controller.ts`, `projects.controller.ts`, `skills.controller.ts` (downloads and archives). `applyHtmlPreviewHeaders` (`common/utils/html-preview-headers.ts`) and the SVG CSP helpers (`common/utils/svg-content-security-policy.ts`) take an Express `Response` and are shared by the files, projects, skills, content-sources, theme-asset and theme controllers |
| Uploads | multer called directly in `files/disk-file-upload.interceptor.ts` (base of `FileUploadInterceptor`, `ArchiveUploadInterceptor`), `skills/import/skill-archive-upload.interceptor.ts`, `projects/project-context-upload.interceptor.ts`. `MulterModule.registerAsync` in `skills/skills.module.ts`. NestJS's `AnyFilesInterceptor`/`FileInterceptor` in `skills.controller.ts`, which add default limits, prototype-poisoning rejection, error mapping and cleanup (D6). `Express.Multer.File` in controllers. `originalname`/`mimetype` read by `files-upload.service.ts`, `files-folder.service.ts`, `skills-upload.service.ts`, `skills-package.service.ts`, `skills-archive-extraction.service.ts` |
| Telemetry route | `resolveRouteTemplate` in `telemetry/http-metrics.ts` reads `req.route.path`. Three callers: `http-lifecycle-listener.ts`, `request-timing.ts`, `common/interceptors/metrics.interceptor.ts` |
| Session typing | `auth/session/express.d.ts` augments `express-serve-static-core` `Request` with `user`, `authSource` |

Constraints:
- No wire-behavior change (`chat-api-http-adapter-boundary`, "The seam changes no externally observable behavior").
- Generation is backend-owned: a client disconnect never stops it (`backend-owned-generation-persistence`).
- The OpenTelemetry import order applies (`observability-telemetry`), and the lifecycle listener stays the first registration on the raw server.
- Conventions follow `apps/chat-api/AGENTS.md`; this change updates its `@Res()` guidance.

Existing specs that name a helper this change moves get a delta spec: `chat-api-code-conventions`, `files-service-decomposition`, `file-manager-upload-archive`, `conversation-service-decomposition`, `skills-service-decomposition`, `projects-watch-sse`, `file-download`, and the keepalive requirement of `backend-owned-generation-persistence`. Requirements that describe response lifecycle in terms of the underlying Node response (`res.end`, `res.destroy`, `res.writableLength`, …) keep holding as written, through the 1:1 mapping in D3.

## Goals / Non-Goals

**Goals:**
- One place (`src/http/express/`, plus `bootstrap.ts` and the three `app/` serving modules) knows the HTTP adapter.
- Handlers, guards, interceptors, filters and services compile against chat-api's own HTTP types.
- A tested lint rule keeps it that way.
- A later Fastify change replaces the edge, not the domains.

**Non-Goals:**
- Changing the adapter or dependencies.
- Rewriting `bootstrap.ts` middleware for Fastify.
- Converting `@Res()` handlers to return values where that changes bytes or headers.
- Migrating specs that build Express apps through `supertest`.
- Touching `apps/mcp-app-sandbox`.

## Decisions

### D1. Request side: a structural `HttpRequest` plus accessor functions for everything else

`src/http/http-request.ts`:

```ts
export interface HttpRequest {
  readonly headers: IncomingHttpHeaders;
  readonly method: string;
  readonly url: string;
  readonly cookies?: Readonly<Record<string, string | undefined>>;
  user?: SessionUser;
  authSource?: AuthSource;
}
```

These six fields exist under the same names on Express's `Request` and on a `FastifyRequest` with `@fastify/cookie`, so header, cookie and session reads retype mechanically. Everything else Express adds is parser- or router-specific, and goes through functions in `src/http/express/express-request.ts` that return exactly what the Express field returns today.

| Current access | Replacement | Why not a Nest decorator |
| --- | --- | --- |
| `req.path` (`config/cors.ts`) | `getRequestPath(req)` | CORS delegates run outside routing. `isCorsDeniedPath` relies on Express's path-without-query form |
| `req.body` (`custom-api-request.ts`) | `getRequestBody(req)` | A `@Body()` class would be whitelisted by the global `ValidationPipe` and strip the opaque body (the existing comment in `custom-api.controller.ts`) |
| `req.is('application/json')` (`custom-api-request.ts`) | `isJsonRequest(req)` | Keeps `type-is` matching (parameters, case). No decorator exists |
| `req.query` (`custom-api-request.ts`) | `getRequestQuery(req)` | The operation-level allowlist parses Express's query object as is. `@Query()` without a class gives the same object, but a parity spec would be needed. Not worth it in this change |
| `req.params`, `req.body` (`deployment-route.controller.ts`) | `getRouteParams(req)`, `getRequestBody(req)` | The `*path` wildcard yields an array in Express 5. Keeping the function avoids re-proving `@Param()` through the pipe |

The rule in the spec: a decorator may replace a function only with a parity spec. The default is the function, because the point of this change is zero behavior change.

`GenerationCredentialsService` (`auth/credentials/generation-credentials.service.ts`) is classed as auth transport, not as a domain service, and takes `HttpRequest`. It keys a `WeakMap` by the request object in `bind` (called from `cookie-session.strategy.ts`) and `acquire`, which also reads `req.user`, so the bound session lives exactly as long as the request. A separate request-identity type was considered and rejected: the service needs the identity and the session fields of the same object, and a wrapper would have to be created once per request and threaded through the strategy and the responder for no portability gain. The `chat-api-code-conventions` delta records this transport exception.

- *Alternative: an opaque `HttpRequest` with accessors for headers too.* Rejected: about 200 call sites would change to function calls with no portability gain.
- *Alternative: Node `IncomingMessage`.* Rejected: Fastify's `@Req()` is not one, and it has no `cookies`.

The OIDC callback is also a transport operation. In `AuthCallbackService.completeCallback`, openid-client's `callbackParams` in `auth/callback/auth-callback.service.ts` takes `method`, `url` and the parsed `body` from an `IncomingMessage`. `getNodeRequest(req)` in `express-request.ts` hands it over, so the service holds no cast and the assumption that the adapter's request is a Node request stays at the edge.

`express.d.ts` is deleted only in the cleanup slice (tasks §10), after every reader of `req.user` is on `HttpRequest`. Until then both declarations coexist without conflict.

### D2. Connection events: four operations, not one merged signal

`src/http/express/express-connection.ts` implements the four connection operations below. The raw body accessor lives in `src/http/express/express-request.ts` alongside the D1 request accessors.

```ts
interface DisconnectWatch { signal: AbortSignal; dispose(): void }

watchResponseDisconnect(req, res): DisconnectWatch;      // = createDisconnectSignal
watchIncompleteRequestBody(req): DisconnectWatch;        // = watchClientDisconnect (req.complete-aware)
watchRequestClose(req): DisconnectWatch;                 // = req.on('close', abort) in skills/projects
closeConnectionAfterResponse(req, res): void;            // = same name in streamed-upload-request.ts
getRequestBodyStream(req): Readable;                     // express-request.ts, PUT /api/v1/files/content
```

Consumers keep their current helper's semantics one for one:

- metadata generation and text refinement: `watchResponseDisconnect`;
- the raw-body upload: `watchIncompleteRequestBody`, `closeConnectionAfterResponse` and `getRequestBodyStream`;
- all skill and project calls currently using request close: `watchRequestClose`.

Two helpers stay in their modules:
- `runWithDeadline` (`common/utils/request-abort.ts`) works on an `AbortSignal` and a timeout and never sees the request, so it stays unchanged;
- `runUntilRequestClose` (`common/utils/request-abort.ts`, added in this change) wraps `watchRequestClose`: it runs the call with the watch's signal and calls `dispose` in `finally`. The skill and project calls that used request close go through it, so no call site repeats the `try`/`finally`;
- `readStreamedUploadSize` (`files/upload/streamed-upload-request.ts`) only reads headers, so it is retyped over `HttpRequest`.

For a completion stream, `SseSink.onClose` moves the response to `ClientClosed` while the generation continues. For attach, the responder checks for a closed sink before lookup and watches for close while awaiting the background plan. It removes that listener in `finally` and skips subscription if the client has left. An active subscriber owns its own close listener. Only its replay signal is aborted on disconnect. Explicit Stop cancels the generation.

### D3. Response side: an opaque `HttpResponse` plus one operations module

Response APIs differ between adapters, so a structural type would lock in Express. `src/http/http-response.ts` declares a branded opaque type, and `src/http/index.ts` re-exports the operations from `src/http/express/express-response.ts`:

| Operation | Replaces |
| --- | --- |
| `setResponseHeader`, `getResponseHeader`, `removeResponseHeader`, `setResponseHeaders(res, record)` | `res.setHeader/getHeader/removeHeader` |
| `getResponseStatus(res)`, `setResponseStatus(res, code)` | `response.statusCode` (MetricsInterceptor), `res.status()` |
| `isResponseHeadersSent(res)` | `res.headersSent` (TraceparentErrorFilter, responder) |
| `sendResponseJson(res, status, body)` | `response.status(status).json(body)` (TraceparentErrorFilter) |
| `setResponseCookie(res, name, value, options)`, `expireResponseCookie(res, name, options)` with chat-api `CookieOptions` | `res.cookie` in `cookie-options.ts` and `auth.controller.ts` |
| `redirectResponse(res, url, status?)` | `res.redirect` |
| `sendResponseBody(res, body)` | `res.send` for `Buffer`/`string`, keeping Express's `Content-Length`, default `Content-Type`, `ETag` and `If-None-Match` → `304` |
| `pipeResponseBody(res, body, { signal })` | `pipeWebBody` and `pipeline(stream, res)`, keeping `skipResponseCompression` and destroy-both-ends on failure |
| `flushResponseHeaders`, `onResponseClose`, `isResponseEnded`, `endResponse`, `destroyResponse` | `res.flushHeaders`, `res.on('close')`, `res.writableEnded`, `res.end`, `res.destroy` |
| `createSseSink(res)` | the Express `createSseSink` in `common/utils/sse.ts` |

Inside the module, `HttpResponse` is cast to Express `Response` once (`toExpress(res)`). That is the only cast. `sendResponseBody` is literally `toExpress(res).send(body)`, which is why it keeps `ETag` and `304`. `skipResponseCompression` (`common/utils/compression-passthrough.ts`, a `WeakSet` marker) is adapter-free and stays where it is.

Sink and operations map 1:1 onto Node response calls:

| Operation | Underlying call |
| --- | --- |
| `write` | `res.write`; a throw propagates |
| `finish(false)` / `finish(true)` | `end` / `destroy` |
| `release` | `end`, then `destroy` after the bound |
| `onClose` | `'close'` |
| `bufferedBytes` | `writableLength` |
| `isEnded` | `writableEnded` |
| `headersSent` | `headersSent` |

This keeps `backend-owned-generation-persistence`'s `res.*`-phrased requirements true without rewriting them, and lets `completion-response-lifecycle.spec.ts` keep asserting on the `Writable` it spies on.

- *Alternative: inject a `ResponseWriter` through a custom param decorator.* Rejected: Nest treats a response as handled only when the handler takes `@Res()` without passthrough. A custom decorator cannot carry that flag reliably, and a mistake would double-send.
- *Alternative: return `Buffer` or `StreamableFile` for complete bodies.* Rejected after an experiment on the installed Nest 12 with the Express adapter. A returned `Buffer` is serialized as JSON (4 PNG bytes became a 39-byte JSON body with a different `ETag`). `StreamableFile` sends the right bytes but drops `ETag`, and with it `304`.

### D4. `SseSink` becomes the only SSE writer

The port grows the members the remaining writers read: `headersSent`, `isEnded`, `isDestroyed` (the client-channel cleanup log), `bufferedBytes` and `release(timeoutMs)`. `startSseResponse`, `writeSseChunk`, `waitForDrain` and `releaseSseResponse` move into `http/express/express-sse-sink.ts` as helpers private to the adapter after cleanup. `common/utils/sse.ts` keeps the interface, the drain result (string enum `SseDrainResult`), constants, enums and pure helpers. Declare the drain result in this module so the interface no longer depends on `typeof waitForDrain`.

Who builds the sink: the controller, from its `@Res()`. `ConversationCompletionsResponder` takes `HttpResponse` (it owns the completion request and response) and builds its sink with `createSseSink`. `ResponsesAdapter.relay` takes an `SseSink` from its caller.

Order, matching tasks §3 and §4: first the backend-owned completion streams (`ConversationCompletionsResponder` with its two controllers, then `ResponsesAdapter.relay`), behind disconnect specs written beforehand; then the subscription streams (client channel, conversation watch, titles, project watch). During the migration, `common/utils/sse.ts` re-exports the moved helpers and delegates the old `createSseSink(res: Response)` signature to the new factory via `toHttpResponse`. Remove that compatibility function in task 10.1. Specs that import a moved helper (`conversation-title-stream.service.spec.ts` imports `createSseSink`) switch to `src/http` in the slice that migrates their subject. The re-exports go in the cleanup slice.

### D5. One `@Res()` policy

| Kind | Form | Handlers |
| --- | --- | --- |
| JSON value | return it; `@Header()`/`@HttpCode()` for static metadata | all JSON endpoints (already the case) |
| JSON value plus runtime header or cookie | `@Res({ passthrough: true }) res: HttpResponse` + header/cookie operations | `getCurrentUser` (`X-CSRF-Token`), the other 21 passthrough uses |
| Transport semantics Nest cannot express | bare `@Res() res: HttpResponse` + operations | SSE (conversation generation ×3, project conversations ×3, watch, titles, client channel, projects watch); streamed bodies (files download and archive download, project and skill downloads); auth `login`/`callback`/`logout`; complete bodies whose `Content-Length`/`ETag`/`304` matter (`getThemeIcon`, `getCurrentUserPicture`, `getHtmlPreviewFrame`, celebrations ×3, theme asset, content-source asset, MCP App resource, deployment-route proxy) |

A complete body is one the handler already holds as a `Buffer` or `string` before it responds. It always goes through `sendResponseBody`, never `pipeResponseBody`. The reviewer's experiment on Express with `supertest` showed why: for the same four PNG bytes, `res.send` returns `Content-Length: 4`, an `ETag` and `304` for a matching `If-None-Match`, while `pipeline` returns no `Content-Length`, no `ETag` and `200`. Theme asset (`response.send(asset.body)`), content sources (`res.send(asset.bytes)`) and MCP App (`res.set(headers)` then `res.send(body)`, where `McpAppService` returns a string) are therefore complete-body handlers. The other methods of those controllers keep their disconnect handling as it is.

Every `@Res()` is typed `HttpResponse`. No handler converts to a return value in this change. A later conversion needs a parity spec for status, headers (`ETag`, `Content-Length`), bytes and `304`.

`apps/chat-api/AGENTS.md` changes: the "Use `@Res()` only when you must set custom headers" rule becomes this table, and the `ThemeController` example becomes `@Res() res: HttpResponse` with `setResponseHeader` + `sendResponseBody`.

### D6. Uploads: NestJS interceptors and multer engines at the edge, interceptors in domains, HTTP types end at the controller

Two kinds of multipart parsing exist today, and each keeps exactly the guarantees it has now.

**Memory uploads (skill create, update and file routes) keep NestJS's interceptors.** `AnyFilesInterceptor()` and `FileInterceptor('file')` do more than call multer. Checked in the installed `@nestjs/platform-express` (`multer/interceptors/any-files.interceptor.js`, `file.interceptor.js`, `multer/multer/multer.constants.js`, `multer.utils.js`), they add:

| NestJS step | Guarantee |
| --- | --- |
| `MulterModule.registerAsync` options (injected as `MULTER_MODULE_OPTIONS`) | memory storage; `fileSize` and `fieldSize` = `SKILL_FILE_UPLOAD_MAX_BYTES` (default 1048576); `files` = `SKILL_UPLOAD_MAX_FILES` (default 100) |
| `applyDefaultLimits` | `fieldNestingDepth` 32, `fieldArrayIndexLimit` 1000, `parts` 1000, unless configured |
| `rejectPrototypePoisoning` | rejects field names such as `__proto__[x]` and `constructor[prototype][x]`, and removes files already stored |
| `runMulter` + `transformException` | the current statuses and `multerExceptions` messages |
| `removeFilesOnPipeRejection` | cleanup when a pipe rejects the request after parsing |

Reimplementing these on top of multer would be a security regression waiting to happen. Instead, `http/express/upload/memory-upload.ts` wraps them:
- `SkillsModule` passes `ConfigModule`, the `ConfigService` injection token and a factory returning only `{ fileSize, fieldSize, files }` to `MemoryUploadModule.registerAsync`. The wrapper forwards the imports and injection tokens to `MulterModule.registerAsync` and wraps the factory result as `{ storage: memoryStorage(), limits }`. Only the Express adapter imports `memoryStorage` or types from multer. The same Nest provider supplies the options to both interceptors.
- `MemoryFilesUploadInterceptor()` returns `AnyFilesInterceptor()`, and `MemoryFileUploadInterceptor(fieldName)` returns `FileInterceptor(fieldName)`;
- `@UploadedMemoryFiles()` and `@UploadedMemoryFile()` read what Nest stored and map each `Express.Multer.File` to `UploadedMemoryFile`.

The Nest mixins are returned as they are, not subclassed, so their DI of `MULTER_MODULE_OPTIONS` and every step above stay untouched. A Fastify change replaces this file with `@fastify/multipart`-based equivalents that must re-prove the same table.

**Disk and project-context uploads preserve their existing parsers.** The two engines live in `http/express/upload/`.
- `disk-file-upload.engine.ts` handles a single file for file uploads, file archives and skill archive imports. It preserves the configured limit, error mapping and temporary-file cleanup for each caller. A missing part yields `undefined` so each controller retains its existing `400` response.
- `project-context-upload.engine.ts` returns `UploadedMemoryFile[]` in multipart order. Its memory storage and total-byte counter are created once per request. Keep the per-file, count, text-field and aggregate limits and the project-specific error codes.

These interceptors call multer directly today, without NestJS's default limits or prototype-poisoning check. The engines copy the current behavior exactly: closing that pre-existing gap would change behavior and is recorded below as a follow-up.

Engines and the memory decorators return chat-api types:

```ts
interface UploadedPartMeta { fieldName: string; originalName: string; mimeType: string; size: number }
export interface UploadedDiskFile extends UploadedPartMeta { path: string }
export interface UploadedMemoryFile extends UploadedPartMeta { buffer: Buffer }
```

The disk and project-context interceptors keep their names, paths and injection. They expose the engine results through Nest's `@UploadedFile()` or `@UploadedFiles()`. `SkillsController.importSkillArchive` keeps `SkillArchiveUploadInterceptor` and `@UploadedFile() file: UploadedDiskFile | undefined`. It passes `file.originalName` and `file.path` to the import service while the file is staged. Only skill create, update and single-file upload use the memory wrappers.

Services already declare their own input contracts, and none of them names `Express.Multer.File`:
- `StagedUploadFile`, `UploadedArchiveFile` and `BufferedUploadFile` in `files/upload/files-upload.service.ts`;
- `UploadedSkillFile` in `skills/package/skills-package.service.ts` (`buffer`, `mimetype`), used by `SkillsUploadService` and `SkillsArchiveExtractionService`.

Upload services keep these contracts. Controllers convert the parts before calling them.
- `files/upload/uploaded-file.mapper.ts` maps `UploadedDiskFile` to `StagedUploadFile` for individual files (`mimeType` → `mimetype`, `originalName` → `originalname`) and to `UploadedArchiveFile` for archives (`path`, `size`).
- `skills/upload/uploaded-file.mapper.ts` maps `UploadedMemoryFile` to `UploadedSkillFile` (`buffer`, `mimetype`).
- Project create and update map the ordered memory parts to `UploadedContextFile[]` (`{ buffer }`) next to `ProjectContextUploadInterceptor`. An absent collection still becomes `[]`.

`files-folder.service.ts` builds its zero-byte marker as a `BufferedUploadFile` itself and is unaffected.

`SkillsModule` imports `MemoryUploadModule.registerAsync` instead of `MulterModule.registerAsync`, which needs a `skills-service-decomposition` delta.

Parity is pinned before and after the swap (tasks 1.9 and 5.4): file size and field size at the limit and one byte over, file count at `SKILL_UPLOAD_MAX_FILES` and one over, 1001 parts, nesting depth 33, array index 1001, `__proto__[x]` and `constructor[prototype][x]` field names, each with its status and message, and file cleanup after a pipe rejection.

- *Alternative: a memory engine that calls multer with the `SkillsModule` limits.* Rejected after review: it silently drops `applyDefaultLimits`, `rejectPrototypePoisoning`, the exception mapping and pipe-rejection cleanup.
- *Alternative: move the domain interceptors into `http/express/`.* Rejected: their names and paths are cited by `file-upload`, `skill-archive-import` and `project-create-api`, and the env-limit knowledge is domain-level.
- *Alternative: services take `UploadedDiskFile` directly.* Rejected: that couples services to the HTTP layer, which is exactly the coupling this change removes.

### D7. Bootstrap middleware and telemetry

`request-timing.ts` and `traceparent.middleware.ts` are retyped to Node `(req: IncomingMessage, res: ServerResponse, next)`. Express passes Node objects to `app.use`, as `@fastify/middie` would.

`resolveRouteTemplate` moves to `http/express/route-template.ts` with the same route matching and unmatched fallback. Its three consumers are `http-lifecycle-listener.ts`, `request-timing.ts` and `MetricsInterceptor`. `telemetry/http-metrics.ts` keeps `UNMATCHED_ROUTE` and `httpServerRequestDuration` and temporarily re-exports `resolveRouteTemplate` until all three consumers have moved. `resolveTransportKind` stays in `telemetry/http-lifecycle-metrics.ts`. `MetricsInterceptor` also switches to `getResponseStatus`. `TraceparentErrorFilter` switches to `isResponseHeadersSent` and `sendResponseJson`.

`config/cors.ts` types its delegate over `HttpRequest` and uses `getRequestPath`. The three `app/` modules stay Express edge modules.

The inline middleware in `bootstrap.ts` moves to named factories in `http/express/middleware.ts`. The auth slice moves legacy-cookie clearing alongside the `clearLegacyCookies` retype. The factory captures the existing `configService` and calls `clearLegacyCookies(req, toHttpResponse(res), configService)` before `next()`. Registration stays between cookie parsing and traceparent handling. Permissions-Policy moves in the bootstrap slice.

### D7a. The bridge between Express objects and the seam

`http/express/express-bridge.ts` exports `toHttpResponse(res: Response): HttpResponse` (and `toHttpRequest` for symmetry). It is the inverse of the internal `toExpress` cast. Two uses are allowed:
- **permanent**, inside `http/express/**` and `bootstrap.ts`, where Express middleware calls a retyped function (the legacy-cookie middleware above);
- **temporary**, in an unmigrated production call site that needs to pass an Express `Response` to a retyped helper. Examples include the old `createSseSink` entry point until cleanup and calls to `applyHtmlPreviewHeaders` and `applyXmlSandboxHeaders` between tasks 6.1 and 6.2.

`toHttpResponse` is not exported from `src/http/index.ts`. A temporary call site imports `http/express/express-bridge` directly, which the D8 lint block forbids once it turns on; so the cleanup slice greps for it and the lint makes any leftover fail.

### D8. Enforcement, tested

`apps/chat-api/eslint.config.mjs`:

1. Extract the current `no-restricted-syntax` entries (logger guard, `as string`) into a module constant `PRODUCTION_SYNTAX_RESTRICTIONS`. The existing block spreads it, unchanged.
2. Add one block on `src/**/*.ts`. It ignores `src/**/*.spec.ts`, `src/**/tests/**`, `src/bootstrap.ts`, `src/http/express/**` and the three `src/app/` modules, and sets:
   - `@typescript-eslint/no-restricted-imports` with `paths` for `express`, `express-serve-static-core`, `multer`, `cookie-parser`, `compression` and `@nestjs/platform-express` (`allowTypeImports: false`), and `patterns` that ban any relative specifier reaching into `http/express/` (`**/http/express`, `**/http/express/**`). Domains import the seam only through `src/http/index.ts`, which is what keeps `toHttpResponse` and the raw Express helpers at the edge;
   - `no-restricted-syntax` retains `PRODUCTION_SYNTAX_RESTRICTIONS` and checks dynamic imports and inline import types for both packages and adapter paths. It matches `TSQualifiedName` for `Express.Multer.File` and `MemberExpression` for `extends Express.Request` and `implements Express.Locals`.

   Repeating the shared entries matters: flat config replaces a rule's options per file, so without them the new block would silently drop the logger and `as string` guards for every domain file.
3. Add `tools/chat-api-http-boundary.spec.mjs`, modelled on `tools/module-boundaries.spec.mjs` (`ESLint.lintText` with a `filePath` under `apps/chat-api/src`), and append it to the `lint:boundaries:test` script. It holds positive and negative fixtures for each banned import, for a relative import of `../http/express/express-bridge`, and for the namespace selector; an allowed import of `../http`; edge and spec exemptions; and a check that the logger and `as string` selectors still fire.

The block turns on in the cleanup slice, once the tree is clean, so it never needs a temporary allowlist.

### D9. Tests move with the code

Each slice updates the unit specs that mock the signatures it retypes, in the same slice. Hand-made `{ setHeader: vi.fn() } as unknown as Response` mocks become either mocks of the `src/http` operations or the shared fake in `http/express/tests/fake-http-response.ts`. Integration specs using `supertest` against `app.getHttpServer()` are untouched; they prove parity.

New specs in `http/express/tests/`:
- `express-response.spec.ts`: each operation through `supertest`, including `sendResponseBody` byte, `Content-Length`, `ETag` and `304` parity with `res.send`;
- `express-sse-sink.spec.ts`;
- `express-request.spec.ts`: `getRequestPath`, `isJsonRequest`, `getRequestQuery`, `getRouteParams` against real Express requests;
- `express-connection.spec.ts` covers the four connection operations. Keep the HTTP integration cases in `files.controller.upload.spec.ts`.
- `route-template.spec.ts`;
- `http/express/upload/tests/`: the engines and the memory wrappers.

Parity specs are written **before** their handlers are retyped and pass on both sides:
- complete bodies (theme icon, user picture, theme asset, content-source asset, MCP App resource): exact bytes, `Content-Type`, `Content-Length`, `ETag` and `If-None-Match` → `304`;
- skill multipart: the boundary list in D6.

The backend-owned completion path needs more than `completion-response-lifecycle.spec.ts`, which stubs `streamCompletion` with a generator that records its own `persisted` event: that proves the responder keeps consuming, not that the message is saved. A new `conversations/tests/completion-disconnect.integration.spec.ts` wires the real generation controller, `ConversationCompletionsResponder` and `ConversationStreamingService` (built through `conversations/streaming/tests/conversation-streaming.fixtures.ts`) against a stubbed DIAL Core. It closes the client connection mid-stream and asserts that persistence is called with the full assistant message and that the `AbortSignal` passed to DIAL Core is not aborted. A second case calls Stop and asserts the signal is aborted.

Specs that import a helper this change moves migrate in the slice that migrates the helper's production callers, before the old export is deleted: `app/tests/response-compression.spec.ts` (`pipeWebBody`) with the files downloads, `conversations/listing/tests/conversation-title-stream.service.spec.ts` (`createSseSink`) with the titles stream. `common/utils/tests/sse.spec.ts` and `sse-sink.spec.ts` are deleted, and `stream.spec.ts` and `request-abort.spec.ts` lose their moved cases, in the cleanup slice, when those cases already live in `http/express/tests/`.

## Risks / Trade-offs

- [A client disconnect starts cancelling a backend-owned generation] → the completion paths use only `SseSink.onClose` (state change). Explicit specs in slice 3, written before the responder moves: the lifecycle spec, plus an integration spec with the real streaming service and a stubbed DIAL Core proving that closing the response still persists the full message and does not abort the upstream signal, and that Stop still cancels.
- [Skill uploads lose a NestJS multipart guarantee: default limits, prototype-poisoning rejection, error mapping, cleanup] → NestJS's interceptors and `MulterModule` stay, only wrapped (D6). The boundary parity spec runs before and after the swap.
- [A complete body is piped and loses `Content-Length`, `ETag` and `304`] → complete bodies always go through `sendResponseBody`; parity specs for every one of them.
- [A cookie attribute changes] → `setResponseCookie` passes options to `res.cookie` unchanged. Keep the auth HTTP assertions and verify the full `Set-Cookie` list for a three-chunk session with fixed inputs and clock.
- [`ETag`/`304` or `Content-Length` changes on a complete body] → no handler converts to a return value. `sendResponseBody` is `res.send`, and parity specs are written first.
- [An Express parser detail changes: `req.path`, `req.is`, `req.query`, wildcard params] → accessor functions return the Express fields themselves, and `express-request.spec.ts` pins each one.
- [The lint block drops the existing syntax guards] → shared constant plus a boundary spec that checks they still fire.
- [`http.route` changes] → the function body moves verbatim, with one consumer list, a temporary re-export, and the telemetry specs.
- [An intermediate slice fails to compile because a type moved early] → temporary re-exports (`sse.ts`, `http-metrics.ts`), `express.d.ts` deletion deferred to cleanup, and `toHttpResponse` for call sites that reach a retyped helper first (D7a). A retyped function and its Express-side caller move in the same task (`clearLegacyCookies` and the bootstrap middleware; the HTML/SVG header helpers and the files downloads). Mocks and spec imports migrate with their production code. Before deleting an old export, the cleanup slice greps production code, specs and fixtures for it.
- [Large diff, ~70 files] → slices per domain, each green and revertible.

## Migration Plan

1. Add the seam with specs, including the complete-body and skill-multipart parity specs. Nothing uses it yet.
2. Migrate domains in slices (tasks.md), each green on its own, with their mocks.
3. Cleanup: remove the re-exports, the Express helpers in `common/utils/` and `express.d.ts`. Turn on the lint block and its spec.
4. Update the docs. Run the full verification and `openapi:check`.

**Rollback:** revert the change as a whole; it lands as one change, not one commit per slice. No data, config, dependency or deployment change.

**Out-of-scope findings (recorded, not fixed here):**
- `ResponsesAdapter.relay` has no production caller; only specs use it. Whether to delete it belongs to a Responses API change.
- `config-registry-and-env-provider` still says `files.module.ts` holds a `MulterModule` fallback, which the code no longer has. That staleness predates this change.
- The disk uploads (`DiskFileUploadInterceptor`, so file upload and archive upload), the skill archive import and the project-context upload call multer directly. Unlike the skill memory routes, they get no `fieldNestingDepth`/`fieldArrayIndexLimit`/`parts` defaults and no prototype-poisoning check. This change moves them verbatim; adding those guards changes behavior and belongs to a security follow-up with its own specs.

**Phase 2** (a separate change, not a task here): a Fastify adapter decided on a benchmark. See the proposal's Non-goals.

## Open Questions

- Should the three `app/` serving modules move under `src/http/express/`? The default is to keep them in place and exempt them in lint, because moving them touches `spa-static-asset-404`, `chat-cold-load-performance` and `chat-content-security-policy` references. A Fastify change rewrites them anyway.
