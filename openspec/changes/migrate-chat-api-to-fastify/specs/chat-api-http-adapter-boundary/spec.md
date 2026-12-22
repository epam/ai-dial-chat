## RENAMED Requirements

- FROM: `### Requirement: Express-specific code is confined to the HTTP adapter edge`
- TO: `### Requirement: Adapter-specific code is confined to the HTTP adapter edge`

## MODIFIED Requirements

### Requirement: Adapter-specific code is confined to the HTTP adapter edge

In `apps/chat-api/src`, production code SHALL import the following only in the HTTP adapter edge listed below:

- `fastify`, any `@fastify/*` package, `@nestjs/platform-fastify` and its subpaths, including `@nestjs/platform-fastify/multipart`;
- `express`, `express-serve-static-core`, `@nestjs/platform-express`;
- `multer`, `cookie-parser`, `cookie`, `body-parser`, `finalhandler`, `type-is`, `etag`, `fresh`, `encodeurl`, `serve-static`, `compression`.

The same applies to a type-position reference to the global `Express` namespace (`Express.Multer.File`, `Express.Request`, or any other `Express.*` member). The edge is:

- `apps/chat-api/src/bootstrap.ts`;
- every file under `apps/chat-api/src/http/fastify/`;
- the `app/` serving modules `apps/chat-api/src/app/static-assets.ts`, `apps/chat-api/src/app/precompressed-assets.ts` and `apps/chat-api/src/app/response-compression.ts`.

Remove the former `apps/chat-api/src/http/express/` implementation. No production file, including the adapter edge, SHALL import `express`, `express-serve-static-core`, `@nestjs/platform-express`, `multer`, `cookie-parser`, `body-parser`, `serve-static` or `compression`, or reference the Express namespace.

`apps/chat-api/eslint.config.mjs` SHALL forbid retired packages across production, including the edge. A second restriction for domain code excludes the edge files above, `src/**/*.spec.ts`, `src/**/tests/**` and `src/http/testing/**`, and uses two rules:

- `@typescript-eslint/no-restricted-imports` for the packages above, type-only imports included, and for relative paths into `http/fastify/` or `http/testing/`, subject to the single re-export exception below. Domain code imports the seam only through `apps/chat-api/src/http/index.ts`;
- `no-restricted-syntax` for qualified names rooted at `Express`, including interface extension and class implementation clauses. Dynamic imports and inline import types with literal paths SHALL enforce the same package and adapter restrictions as static imports.

Only `apps/chat-api/src/http/index.ts` MAY re-export the public HTTP operations, types and adapter factory from relative `./fastify/…` paths. This exception SHALL NOT permit direct platform package imports, access to `http/testing/`, or re-export of private bridge helpers. Domain files SHALL continue to use only the public HTTP exports.

Each message SHALL name the adapter-neutral replacement (`HttpRequest`, `HttpResponse`, `UploadedDiskFile`/`UploadedMemoryFile`, or the operations exported from `apps/chat-api/src/http/`). The block SHALL keep every existing `no-restricted-syntax` entry for these files, because flat config replaces a rule's options instead of merging them. Because the import rule is `@typescript-eslint/no-restricted-imports`, the root config's core `no-restricted-imports` options stay intact.

A spec at `tools/chat-api-http-boundary.spec.mjs`, modelled on `tools/module-boundaries.spec.mjs`, SHALL run in the `lint:boundaries:test` npm script. It lints in-memory fixtures with `ESLint.lintText` and a `filePath` inside `apps/chat-api/src`, so the real `apps/chat-api/eslint.config.mjs` applies. It SHALL assert:

- an error, in a domain file, for each banned package import (including `fastify`, `@fastify/multipart`, `@nestjs/platform-fastify`, `@nestjs/platform-fastify/multipart`, `cookie` and `express`), for `Express.Multer.File` and `Express.Locals`, and for imports of `../http/fastify/fastify-response` and `../http/testing/create-http-test-app`;
- no error for native Fastify plugins under `src/http/fastify/`, in `src/bootstrap.ts` or in a `*.spec.ts`, and none for a domain file importing `../http`. Legacy platform imports remain forbidden throughout production code.
- a successful re-export of the factory from `./fastify/fastify-adapter` in `src/http/index.ts`, an error for a direct `fastify` import there and an error for a domain re-export from `../http/fastify/fastify-adapter`;
- that the existing logger and `as string` selectors still fire in a domain file.

`toHttpRequest(request)` and `toHttpResponse(reply)` in `apps/chat-api/src/http/fastify/fastify-bridge.ts` convert a Fastify request and reply into the seam types. Only edge code uses them, for example the legacy-cookie hook and the Nest-side helpers that receive Fastify objects. No file outside the edge uses them, which the `http/fastify/` import ban enforces.

`apps/chat-api/src/config/csp.ts` MAY use Helmet policy types. Only the edge registers `@fastify/helmet`.

**RTL / i18n / feature flag / endpoint / OpenAPI impact:** none.

#### Scenario: A controller importing Fastify fails lint

- **WHEN** a file under `apps/chat-api/src/themes/` adds `import type { FastifyReply } from 'fastify'`
- **THEN** `npm exec nx lint chat-api` reports a `@typescript-eslint/no-restricted-imports` error on that line, and the message names `HttpResponse`

#### Scenario: A controller importing Express still fails lint

- **WHEN** a file under `apps/chat-api/src/themes/` adds `import type { Response } from 'express'`
- **THEN** lint reports a `@typescript-eslint/no-restricted-imports` error that names `HttpResponse`

#### Scenario: Any member of the Express namespace fails lint

- **WHEN** a domain file references `Express.Multer.File` or `Express.Locals` in a type
- **THEN** lint reports a `no-restricted-syntax` error that names the `http/` replacement

#### Scenario: The adapter edge may import native plugins

- **WHEN** a file under `apps/chat-api/src/http/fastify/` imports `fastify` and `@fastify/multipart`
- **THEN** lint reports no restricted-import error

#### Scenario: The HTTP entry point can expose the adapter factory

- **WHEN** ESLint checks the public factory re-export in `src/http/index.ts` and the same adapter access from a domain file
- **THEN** only the public entry point passes and direct platform imports there still fail

#### Scenario: The boundary configuration is tested

- **WHEN** `npm run lint:boundaries:test` runs `tools/chat-api-http-boundary.spec.mjs`
- **THEN** every positive fixture produces the expected error, every negative fixture produces none, and the pre-existing logger and `as string` selectors still fire

#### Scenario: The migrated tree has no adapter import outside the edge

- **WHEN** production files in `apps/chat-api/src` (excluding `*.spec.ts`, `tests/` and `http/testing/`) are searched for imports of `express`, `fastify`, `@fastify/`, `@nestjs/platform-fastify`, `@nestjs/platform-express`, `multer`, `cookie-parser`, `cookie`, `body-parser`, `type-is`, `serve-static` and `compression`
- **THEN** only permitted packages appear in the designated edge and no production file imports a retired package

### Requirement: Handlers, guards, interceptors and filters read the request as `HttpRequest`

`apps/chat-api/src/http/http-request.ts` SHALL export `HttpRequest`, a structural interface with only the fields chat-api reads by name: `headers` (Node `IncomingHttpHeaders`), `method`, `url`, `cookies` (a record of parsed cookie values, possibly absent), and the session fields `user?: SessionUser` and `authSource?: AuthSource`. `@fastify/cookie` supplies `request.cookies`. The edge decorates `user` and `authSource`. `url` is the raw request URL with its query string, as Express's `req.url` was for chat-api's unmounted routes. Every `@Req()` parameter, and every `context.switchToHttp().getRequest<…>()` call in a guard, interceptor or filter, SHALL use `HttpRequest`.

Every other request access SHALL go through the operations exported from `apps/chat-api/src/http/` and implemented in `apps/chat-api/src/http/fastify/fastify-request.ts`. Tests SHALL pin their application semantics on Express before the switch.

| Function | Keeps the semantics of | Fastify implementation | Used by |
| --- | --- | --- | --- |
| `getRequestPath(req)` | Express `req.path`: the path without the query string | the raw URL up to `?`, not decoded | `config/cors.ts` (`isCorsDeniedPath`) |
| `getRequestBody(req)` | Parsed body before DTO validation, undefined when no parser ran | `request.body` from native parsers | `custom-api/custom-api-request.ts`, `deployment-route/deployment-route.controller.ts` |
| `isJsonRequest(req)` | Match application/json with media-type parameters | Check request media type and body presence | `custom-api/custom-api-request.ts` |
| `getRequestQuery(req)` | Express 5's `simple` query parser (Node `querystring.parse`) | `request.query` from the adapter's `querystringParser` | `custom-api/custom-api-request.ts` |
| `getRouteParams(req)` | Express `req.params`, including the array a `*path` wildcard produces | `request.params`, with wildcard boundaries preserved before decoding | `deployment-route/deployment-route.controller.ts` |
| `getRequestBodyStream(req)` | the request itself as a Node `Readable` | `request.raw`, unread | `PUT /api/v1/files/content` |
| `getNodeRequest(req)` | the request itself as a Node `IncomingMessage`, for a library that reads one | `request.raw`, with `body` set from `request.body` for openid-client | `auth/callback/auth-callback.service.ts` (openid-client `callbackParams`) |

A Nest decorator (`@Body()`, `@Query()`, `@Param()`) MAY replace one of these functions only where a spec proves that it yields the same value. That includes passing the global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`) unchanged. `custom-api` SHALL keep reading the body through `getRequestBody`, because a `@Body()`-bound class would whitelist away the opaque JSON body it forwards.

Request-reading semantics SHALL NOT change:
- cookie names and values;
- header lookups;
- the `HeaderTokenStrategy`/`CookieSessionStrategy` order;
- the CSRF comparison;
- the six allowed CORS methods and the MCP App exclusions applied to the configured prefix and accepted casing as specified by `chat-api-fastify-adapter`.

**RTL / i18n / feature flag / endpoint / OpenAPI impact:** none.

#### Scenario: The session guard compiles against `HttpRequest`

- **WHEN** the imports of `apps/chat-api/src/auth/session/session.guard.ts` are listed
- **THEN** none of them is from `express` or `fastify`, and it assigns `request.user` and `request.authSource` on an `HttpRequest`

#### Scenario: CORS still denies by path without the query string

- **WHEN** a cross-origin request hits a path matched by `isCorsDeniedPath`, with a query string appended
- **THEN** the CORS delegate evaluates only the path against the configured prefix and denies it on both adapters

#### Scenario: A custom API write keeps its JSON detection

- **WHEN** `POST /api/v1/custom-api/:id` arrives with `Content-Type: application/json; charset=utf-8` and an object body
- **THEN** `isJsonRequest` is true and the body forwarded upstream is the parsed object, with no property stripped
- **AND** a request with a non-JSON `Content-Type` is rejected with the same `400` as before the adapter switch

#### Scenario: A deployment-route wildcard keeps its segments

- **WHEN** `GET /api/v1/deployment-route/:id/a/b/c` is proxied
- **THEN** `getRouteParams(req).path` is the same value as `req.params.path` was on Express

#### Scenario: The OIDC callback still parses its parameters

- **WHEN** `GET /api/v1/auth/callback/:providerId?code=…&state=…` is handled
- **THEN** openid-client's `callbackParams` receives a Node request with the same `method`, `url` and `body` as on Express, and the callback completes as before

### Requirement: Client disconnects keep their per-route effect

`apps/chat-api/src/http/` SHALL export connection operations, implemented once in `apps/chat-api/src/http/fastify/` on the Node request and response behind the Fastify request and reply (`request.raw`, `reply.raw`), that keep today's separate contracts instead of merging them:

```ts
interface DisconnectWatch {
  signal: AbortSignal;
  dispose(): void;
}

watchResponseDisconnect(req: HttpRequest, res: HttpResponse): DisconnectWatch;
watchIncompleteRequestBody(req: HttpRequest): DisconnectWatch;
watchRequestClose(req: HttpRequest): DisconnectWatch;
closeConnectionAfterResponse(req: HttpRequest, res: HttpResponse): void;
```

- `watchResponseDisconnect` keeps the conditions of `createDisconnectSignal` in `apps/chat-api/src/common/utils/request-abort.ts`: the request's `aborted` event or the response's `close` event, aborting at once when either has already happened.
- `watchIncompleteRequestBody` keeps `watchClientDisconnect` in `apps/chat-api/src/files/upload/streamed-upload-request.ts`: it aborts on the request's `close` only while the body has not fully arrived (`req.complete` is false).
- `watchRequestClose` keeps the `req.on('close', …)` abort used by the upstream calls in `apps/chat-api/src/skills/skills.controller.ts` and `apps/chat-api/src/projects/projects.controller.ts`.
- `closeConnectionAfterResponse` keeps the function of the same name in `streamed-upload-request.ts`: after an early rejection of an unread body, it sets `Connection: close` and destroys the request once the response is flushed, so the server never drains a body that may be hundreds of megabytes. It does nothing when the body is complete, the request is destroyed, or headers were already sent.

What a client disconnect does SHALL stay exactly as it is today for each route:

| Route | Effect of a client disconnect |
| --- | --- |
| `POST /api/v1/conversations/completions` (and the project-conversation equivalent) | Writes to the client stop. The generation and its persistence continue to their natural terminal outcome (`backend-owned-generation-persistence`, "A closed downstream response does not alter generation persistence or outcome"). The disconnect never aborts the generation's `AbortController` |
| `POST /api/v1/conversations/completions/attach` | The subscription or replay stops. The original generation and its persistence are unaffected |
| `POST /api/v1/conversations/completions/stop` (explicit Stop) | Unchanged: Stop cancels the generation. It is the only way a user ends a running generation |
| Client-channel subscribe, conversation watch, projects watch | The upstream subscription is aborted and the keepalive timer cleared |
| Metadata generation, text refinement | The upstream DIAL Core request is aborted (`watchResponseDisconnect`) |
| Skill and project upstream calls that watch `req.on('close')` today | The upstream request is aborted (`watchRequestClose`) |
| `PUT /api/v1/files/content` | The upload is aborted only when the body did not arrive completely (`watchIncompleteRequestBody`). An early DIAL Core rejection still answers with `Connection: close` without draining the body (`closeConnectionAfterResponse`) |

**RTL / i18n / feature flag / endpoint / OpenAPI impact:** none.

#### Scenario: Closing the tab does not stop a backend-owned generation

- **WHEN** the browser closes the connection while `POST /api/v1/conversations/completions` is streaming
- **THEN** the handler stops writing to the response, keeps consuming the generation to its terminal outcome, and the assistant message is persisted exactly as if the client had stayed
- **AND** the outbound DIAL Core request is not aborted

#### Scenario: An explicit Stop still cancels the generation

- **WHEN** `POST /api/v1/conversations/completions/stop` is called for a running generation
- **THEN** the generation is cancelled and finalized exactly as before this change, independently of whether a client connection is open

#### Scenario: Leaving the attach stream does not affect the generation

- **WHEN** the client closes `POST /api/v1/conversations/completions/attach`
- **THEN** the subscription or replay stops, and the original generation keeps running and persists its result

#### Scenario: An attach client disconnects before the background lookup returns

- **WHEN** the attach response closes while the server is resolving the background generation
- **THEN** the server aborts the subscriber's replay signal, removes the temporary close listener when the lookup settles, and starts neither a replay nor a local subscription
- **AND** the original generation and its persistence continue independently

#### Scenario: A watch disconnect closes the Core subscription

- **WHEN** the browser aborts the client-channel, conversation-watch or projects-watch stream
- **THEN** the `AbortSignal` passed to DIAL Core is aborted and the keepalive timer is cleared

#### Scenario: Text refinement is abandoned on disconnect

- **WHEN** the browser closes the connection while text refinement waits for DIAL Core
- **THEN** the `watchResponseDisconnect` signal aborts and the upstream request is cancelled

#### Scenario: Raw file upload preserves its HTTP contract

- **WHEN** an authenticated client sends a valid `PUT /api/v1/files/content` request with `application/octet-stream` and a decimal `Content-Length` within the configured limit
- **THEN** the handler forwards exactly the declared bytes to DIAL Core as a stream and returns `201` with the existing `FileUploadResponseDto` on success
- **AND** an unsupported media type, a missing length and an excessive size still yield `415`, `411` and `413` respectively, as specified in `file-upload`

#### Scenario: A completed raw-body upload is not treated as a disconnect

- **WHEN** a `PUT /api/v1/files/content` body has fully arrived and the connection then closes
- **THEN** the upload's `watchIncompleteRequestBody` signal does not abort

#### Scenario: An early upload rejection does not drain the body

- **WHEN** DIAL Core rejects a raw-body upload before the browser has finished sending it
- **THEN** the response carries `Connection: close` and the request is destroyed once the response is flushed, as `files/tests/files.controller.upload.spec.ts` asserts today

### Requirement: Response side effects go through the HTTP response operations

`apps/chat-api/src/http/http-response.ts` SHALL export an opaque `HttpResponse` type. `apps/chat-api/src/http/` SHALL export response operations, implemented once in `apps/chat-api/src/http/fastify/`, that cover every response access chat-api performs outside the edge:

- set, get and remove a header;
- read and set the status code (`MetricsInterceptor` reads it);
- report whether headers were sent (`TraceparentErrorFilter` and the completion responder read it);
- send a JSON error body with a status (`TraceparentErrorFilter`);
- set a cookie and expire a cookie, taking chat-api's own `CookieOptions` type (`httpOnly`, `secure`, `sameSite`, `path`, `maxAge`, `expires`);
- redirect to a URL;
- send a complete binary or text body with the required media type and cache semantics.
- pipe a Node or web stream as the body;
- flush headers;
- watch for the response's close, and end or destroy it;
- create an `SseSink`.

A handler, guard, interceptor or filter SHALL NOT call a method on its response object directly. Nest's declarative features (`@Header()`, `@HttpCode()`, `@Redirect()`, a returned JSON value) are adapter-neutral and SHALL be preferred when the value is known statically and the body is a JSON value.

`sendResponseBody(res, body)` SHALL send a `Buffer` or string through the native reply API and meet the following obligations for complete bodies:

- it sets `Content-Length`;
- it preserves the caller’s media type and supplies the established binary or text default when absent.
- it generates the same `ETag`;
- it answers a matching `If-None-Match` with `304` and no body.

Controllers SHALL use `sendResponseBody` for these binary and text responses so that validators and conditional handling remain centralized.

`pipeResponseBody(res, body, options)` SHALL stream Node and web bodies with backpressure and honor the optional abort signal. For a web body, use `readableFromWeb` from `apps/chat-api/src/common/utils/stream.ts`. The following guarantees apply to both sources.

- it marks the response with `skipResponseCompression` before the first byte;
- when the pipe fails, it destroys both the response and the upstream body;
- a late error on the upstream body never becomes an uncaught `'error'` event.

`apps/chat-api/src/auth/cookies/cookie-options.ts` and `AuthController` (which writes the transaction cookie in `login` and clears it in `callback`) SHALL write cookies only through the cookie operations. They SHALL produce the same `Set-Cookie` header values as before this change: name (including the `__Host-` prefix and the insecure-mode strip), value chunking, `HttpOnly`, `Secure`, `SameSite`, `Path`, `Max-Age` and `Expires`.

Existing requirements that state response-lifecycle behavior in terms of the underlying Node response (`res.write`, `res.end`, `res.destroy`, `res.on('close')`, `res.writableLength`, `res.writableEnded`, `res.headersSent`), notably in `backend-owned-generation-persistence`, keep holding verbatim. The `SseSink` and the response operations map 1:1 onto those calls on the Node response behind the reply (`reply.raw`), with close observation and state reads available before `sink.start()` and SSE writes only after takeover (`chat-api-fastify-adapter`, "Streamed responses take over the reply"):

| Operation | Underlying call |
| --- | --- |
| `write` | `res.write`; a throw propagates |
| `finish(false)` | `res.end` |
| `finish(true)` | `res.destroy` |
| `release` | `res.end`, then `res.destroy` after the bound |
| `onClose` | `'close'` |
| `bufferedBytes` | `writableLength` |
| `isEnded` | `writableEnded` |
| `isDestroyed` | `destroyed` |
| `headersSent` | `headersSent` |

Specs that assert those requirements keep asserting on the underlying response.

**RTL / i18n / feature flag / endpoint / OpenAPI impact** — none.

#### Scenario: Archive download takes ownership once

- **WHEN** `FilesController.downloadArchive` receives the prepared stream and headers, calls `flushResponseHeaders` and then `pipeResponseBody`
- **THEN** the adapter commits status and all pending headers exactly once, streams the ZIP without compression and never sends a second response
- **AND** a premature close invokes `abortOnDisconnect` and cancels outstanding downloads, while a normal finish does not

#### Scenario: Login sets the same transaction cookie and redirect

- **WHEN** `GET /api/v1/auth/login/:providerId` succeeds in a secure deployment without overlay embedding
- **THEN** the response has the same `Set-Cookie` header for the transaction cookie (name, value, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, `Max-Age`) and the same `302` `Location` as before this change
- **AND** `AuthController` performs both through the response operations, not through methods of an Express `Response`

#### Scenario: Logout clears every session chunk

- **WHEN** `POST /api/v1/auth/logout` is called with a session cookie split into three chunks
- **THEN** the response expires the session cookie and all three chunks, with the same attributes as before this change

#### Scenario: A theme icon keeps its bytes, ETag and conditional response

- **WHEN** `GET /api/themes/icon` serves a PNG icon
- **THEN** the body is the exact icon bytes, and `Content-Type`, `Content-Length` and `ETag` equal those before this change
- **AND** a repeat request with that `ETag` in `If-None-Match` is answered `304` with no body

#### Scenario: The user picture keeps its bytes, ETag and conditional response

- **WHEN** `GET /api/v1/auth/me/picture` returns an image
- **THEN** the body is the exact image bytes with the same `Content-Type`, `Cache-Control`, `Content-Length` and `ETag`, and a matching `If-None-Match` is answered `304`

#### Scenario: The metrics interceptor reads status through the operations

- **WHEN** a request completes through `MetricsInterceptor`
- **THEN** it reads the route template from `resolveRouteTemplate` and the status from the status operation, and records the same `http.route` and `http.response.status_code` as before this change

#### Scenario: The error filter does not rewrite a streamed response

- **WHEN** an exception reaches `TraceparentErrorFilter` after SSE headers were flushed
- **THEN** the filter sees `headersSent` through the operations and leaves the response alone, as before this change

### Requirement: Multipart parsing stays behind the adapter, with every current guarantee

The HTTP edge in `apps/chat-api/src/http/fastify/upload/` SHALL wrap `@nestjs/platform-fastify/multipart` backed by `@fastify/multipart`. Nest owns parsing and storage by default. The edge SHALL enforce route-specific limits and file type checks, reject truncation and keep plugin types out of domain modules. Any custom storage, field handling or error mapping SHALL address a specific gap demonstrated by a contract test.

**Memory-staged skills.** `apps/chat-api/src/http/fastify/upload/memory-upload.ts` SHALL expose the existing operations through the HTTP boundary.

- `MemoryUploadModule.registerAsync(…)` delegates to `MultipartModule.registerAsync` with the existing injection context and limits factory.
- `MemoryFilesUploadInterceptor()` and `MemoryFileUploadInterceptor(fieldName)` wrap `AnyFilesInterceptor()` and `FileInterceptor(fieldName)` respectively with bounded memory storage.
- The parameter decorators `@UploadedMemoryFiles()` and `@UploadedMemoryFile()` map Nest file metadata to `UploadedMemoryFile`.

Text fields SHALL populate the DTO input before pipes run, retaining the existing nested field shape and rejecting unsafe keys before constructing nested objects.

`SkillsModule` SHALL supply only the following limit values through its factory, using the existing `ConfigService` injection:
- `fileSize` and `fieldSize` are both `SKILL_FILE_UPLOAD_MAX_BYTES` (default `1048576`);
- `files` is `SKILL_UPLOAD_MAX_FILES` (default `100`).

These routes SHALL retain the existing guarantees through native plugin limits and focused application checks.

- Limit field nesting to 32, array indices to 1000 and parts to 1000.
- Reject `__proto__` keys and `constructor.prototype` paths and discard staged data.
- Preserve the existing HTTP statuses and messages for invalid fields, depth, indices, names, size, count, unexpected files and excessive parts.
- Terminate an incomplete request on a parse failure according to the existing connection policy.
- Release staged data when validation fails.

**Disk and project uploads.** `DiskFileUploadInterceptor`, `SkillArchiveUploadInterceptor` and `ProjectContextUploadInterceptor` SHALL delegate to `disk-file-upload.engine.ts` and `project-context-upload.engine.ts` under `apps/chat-api/src/http/fastify/upload/`. Use `FileInterceptor('file')` with `diskStorage` for disk uploads and `FilesInterceptor` for project context files. Stream disk files directly to bounded temporary storage and preserve per-route error mapping. Keep domain configuration in the existing interceptors.

The disk engine SHALL return `UploadedDiskFile | undefined` for each single-file upload. `SkillsController.importSkillArchive` SHALL keep `SkillArchiveUploadInterceptor` and Nest's `@UploadedFile()` for `POST /api/v1/skills/import`. Only the skill create, update and single-file upload routes use the memory interceptors.

The project-context engine SHALL return `UploadedMemoryFile[]` in multipart order and enforce a separate total-byte budget per request while reading, before buffering any bytes beyond the budget. Project create and update SHALL pass ordered `{ buffer }` entries to the existing `UploadedContextFile[]` contract. When no files are supplied, they pass an empty array.

Preserve existing route limits explicitly so plugin defaults cannot silently reduce supported upload sizes.

`apps/chat-api/src/http/uploaded-file.ts` SHALL export two types:

- `UploadedDiskFile` (`fieldName`, `originalName`, `mimeType`, `size`, `path`) for disk-staged files;
- `UploadedMemoryFile` (`fieldName`, `originalName`, `mimeType`, `size`, `buffer`) for memory-staged files.

Domain services SHALL NOT take these HTTP types, and their existing input contracts SHALL NOT change:
- `StagedUploadFile`, `UploadedArchiveFile` and `BufferedUploadFile` in `apps/chat-api/src/files/upload/files-upload.service.ts`;
- `UploadedSkillFile` in `apps/chat-api/src/skills/package/skills-package.service.ts`, also read by `SkillsUploadService` and `SkillsArchiveExtractionService`.

Controllers SHALL map parts to these contracts before calling services. For `FilesController.uploadArchive`, the service input contains the staged path and size.

Every route SHALL keep every existing limit: `FILE_UPLOAD_MAX_BYTES`, `ARCHIVE_UPLOAD_MAX_BYTES`, `SKILL_ARCHIVE_UPLOAD_MAX_BYTES`, `SKILL_FILE_UPLOAD_MAX_BYTES`, `SKILL_UPLOAD_MAX_FILES`, and the project-context per-file, count and total limits. It SHALL keep every status code and message. It SHALL delete disk-staged temporary files on success, on a handler error, on a parse rejection and on a pipe rejection, as on Express.

**RTL / i18n / feature flag / endpoint / OpenAPI impact:** none. The multipart OpenAPI schemas (`@ApiConsumes`, `@ApiBody`) do not change.

#### Scenario: Skill archive import keeps the staged path and original name

- **WHEN** `POST /api/v1/skills/import` receives a valid ZIP file named `skill.zip`
- **THEN** the service receives the session bucket, `skill.zip` from `file.originalName`, and a readable temporary `file.path` containing the uploaded bytes
- **AND** the temporary file is removed after the handler settles, including on failure
- **AND** a missing file still produces `400` with `file is required`

#### Scenario: Nest decorators distinguish missing data from plugin methods

- **WHEN** a multipart request with valid text fields contains no files
- **THEN** `@UploadedFile()` and `@UploadedMemoryFile()` receive `undefined` on their respective single-file routes and the existing missing-file errors are preserved
- **AND** a project with no context files reaches the service with `[]`
- **AND** neither the plugin's `request.file` nor its `request.files` function is ever passed as uploaded data

#### Scenario: Project context files stay in memory and in order

- **WHEN** a project is created or updated with two valid context files and their corresponding names
- **THEN** the service receives both buffers in the same order as the multipart file parts
- **AND** a subsequent request starts with its full configured aggregate byte budget

#### Scenario: The project budget is enforced during ingestion

- **WHEN** individually valid files together exceed the project context limit
- **THEN** staging stops at the aggregate budget and the existing error is returned without calling the project service
- **AND** a concurrent request retains its own full budget

#### Scenario: An oversized archive is still rejected with the same message

- **WHEN** `POST /api/v1/files/upload-archive` receives a `file` part larger than `ARCHIVE_UPLOAD_MAX_BYTES`
- **THEN** the response is `413` with the message `Archive payload too large`, and no temporary file remains under `os.tmpdir()`

#### Scenario: Skill multipart boundaries behave as before

- **WHEN** a skill create request crosses one boundary at a time (a file part over `SKILL_FILE_UPLOAD_MAX_BYTES`, a `skillManifest` field over the same limit, more than `SKILL_UPLOAD_MAX_FILES` files, more than 1000 parts, a field name nested deeper than 32, an array index above 1000)
- **THEN** each request gets the same status and message as the Phase 1 baseline spec records

#### Scenario: Prototype-poisoning field names are still rejected

- **WHEN** a skill create or update request carries a field named `__proto__[x]` or `constructor[prototype][x]`
- **THEN** the request is rejected with the same status and message as the Phase 1 baseline records, and no parsed file is left behind

#### Scenario: The skills controller imports no platform package

- **WHEN** the imports of `apps/chat-api/src/skills/skills.controller.ts` and `apps/chat-api/src/skills/skills.module.ts` are listed
- **THEN** none of them is from `@nestjs/platform-express`, `@nestjs/platform-fastify`, `fastify` or `multer`, and the memory-staged skill routes run the adapter's memory interceptors

#### Scenario: Services stay free of HTTP upload types

- **WHEN** the imports of `apps/chat-api/src/files/upload/files-upload.service.ts` and `apps/chat-api/src/skills/upload/skills-upload.service.ts` are listed
- **THEN** none of them is from `express`, `fastify`, `multer` or `apps/chat-api/src/http/`

### Requirement: Bootstrap middleware and telemetry use adapter-neutral types

Fastify hooks SHALL bridge request timing in `apps/chat-api/src/telemetry/request-timing.ts` and traceparent in `apps/chat-api/src/telemetry/traceparent.middleware.ts` to their existing Node request and response types. Fastify imports stay inside the adapter edge.

The route template SHALL come from `resolveRouteTemplate`, exported from `apps/chat-api/src/http/` and implemented in `apps/chat-api/src/http/fastify/route-template.ts`. It reads the template that the adapter's `onRequest` hook stores per raw request (`chat-api-fastify-adapter`, "The route template is recorded per raw request"). All three consumers use it: `apps/chat-api/src/telemetry/http-lifecycle-listener.ts`, `apps/chat-api/src/telemetry/request-timing.ts` and `apps/chat-api/src/common/interceptors/metrics.interceptor.ts`. `apps/chat-api/src/telemetry/http-metrics.ts` SHALL NOT read a route from the request itself. The CORS delegate in `apps/chat-api/src/config/cors.ts` SHALL take an `HttpRequest`, read its path through `getRequestPath` and use the configured `API_PREFIX`. Timing, traceparent and security headers SHALL be established before CORS may end an OPTIONS request.

For equivalent requests against the corrected Express baseline, the recorded `http.route`, `http.response.status_code`, `dial.chat.http.transport_kind` and span names SHALL match that baseline, including the unmatched-route value. The lifecycle listener SHALL still attach to the raw server's `request` event before every other registration in `bootstrap.ts`, and before Fastify's own `'request'` listener.

**RTL / i18n / feature flag / endpoint / OpenAPI impact:** none. **Observability:** no metric, attribute or span name changes. Dashboards under `docs/examples/dashboards/` need no edit.

#### Scenario: Route template is unchanged for a parameterised route

- **WHEN** a request to a route with a path parameter completes
- **THEN** `http.server.request.duration`, the `request.timing` span and the `MetricsInterceptor` record carry the same `http.route` template (with the parameter placeholder, not the concrete value) as on Express

#### Scenario: Unmatched routes keep their bucket

- **WHEN** a request matches no route
- **THEN** `http.route` is the same unmatched-route value as on Express

#### Scenario: The lifecycle listener still runs first

- **WHEN** the listeners of `app.getHttpServer()`'s `'request'` event are listed after bootstrap
- **THEN** the lifecycle listener is first, ahead of Fastify's handler

### Requirement: The seam changes no externally observable behavior

Section 1 SHALL compare performance against the unchanged Express application. Only after the prototype passes SHALL section 2 correct the MCP App CORS exclusions on Express for configured prefixes and accepted casing, before comparing the functional contracts on both adapters. With that baseline the application SHALL preserve client contracts for routes, versions, methods, status codes, DTOs, error messages, headers, validators, cookies, redirect targets, SSE, per-route disconnect handling, uploads, compression and OpenAPI. The additional protective headers on early JSON errors allowed by `chat-api-fastify-adapter` SHALL NOT grant cross-origin access. Existing HTTP assertions SHALL pass. Header order and unused redirect prose may vary only where no requirement or client test depends on them. Test application construction uses `createHttpTestApp`.

**RTL / i18n / feature flag / endpoint / OpenAPI impact:** none.

#### Scenario: OpenAPI drift is verified

- **WHEN** `npm run openapi` and then `npm run openapi:check` run after the change
- **THEN** `apps/chat-api/src/openapi-spec.ts` selects Fastify explicitly via the shared factory exported from `apps/chat-api/src/http/index.ts`, and the generated spec and client have no diff

#### Scenario: Behaviour specs pass unchanged

- **WHEN** `npm exec nx test chat-api` runs
- **THEN** every `supertest`-based spec passes, and no `expect` on a status, header, cookie or body was edited by this change
