# chat-api-http-adapter-boundary Specification

## Purpose

Keeps Express (and multer, cookie-parser, compression, `@nestjs/platform-express`) at the HTTP adapter edge of `apps/chat-api`: handlers, guards, interceptors, filters and domain code compile against `HttpRequest`, `HttpResponse` and the operations exported from `apps/chat-api/src/http/index.ts`, with no externally observable behavior change, so a later adapter switch touches only `apps/chat-api/src/http/express/` and the bootstrap.

## Requirements

### Requirement: Express-specific code is confined to the HTTP adapter edge

In `apps/chat-api/src`, production code SHALL import `express`, `express-serve-static-core`, `multer`, `cookie-parser`, `compression` or `@nestjs/platform-express`, or reference the global `Express` namespace in a type position (`Express.Multer.File`, `Express.Request`, or any other `Express.*` member), only in these files, which form the HTTP adapter edge:

- `apps/chat-api/src/bootstrap.ts`;
- every file under `apps/chat-api/src/http/express/`;
- the `app/` serving middleware `apps/chat-api/src/app/static-assets.ts`, `apps/chat-api/src/app/precompressed-assets.ts` and `apps/chat-api/src/app/response-compression.ts`.

`apps/chat-api/eslint.config.mjs` SHALL enforce this on `src/**/*.ts` in one block. The block excludes the edge files above, `src/**/*.spec.ts` and `src/**/tests/**`, and uses two rules:

- `@typescript-eslint/no-restricted-imports` for the packages above, type-only imports included, and for any relative path into `http/express/`. Code outside the edge imports the seam only through `apps/chat-api/src/http/index.ts`;
- `no-restricted-syntax` for qualified names rooted at `Express`, including interface extension and class implementation clauses. Dynamic imports and inline import types with literal paths SHALL enforce the same package and adapter restrictions as static imports.

Each message SHALL name the adapter-neutral replacement (`HttpRequest`, `HttpResponse`, `UploadedDiskFile`/`UploadedMemoryFile`, or the operations exported from `apps/chat-api/src/http/`). The block SHALL keep every existing `no-restricted-syntax` entry for these files, because flat config replaces a rule's options instead of merging them. The `@typescript-eslint/` import rule name keeps the root config's core `no-restricted-imports` options intact.

A spec at `tools/chat-api-http-boundary.spec.mjs`, modelled on `tools/module-boundaries.spec.mjs`, SHALL run in the `lint:boundaries:test` npm script. It lints in-memory fixtures with `ESLint.lintText` and a `filePath` inside `apps/chat-api/src`, so the real `apps/chat-api/eslint.config.mjs` applies. It SHALL assert:

- an error, in a domain file, for each banned package import, for `Express.Multer.File` and `Express.Locals`, and for an import of `../http/express/express-response`;
- no error for the same code under `src/http/express/`, in `src/bootstrap.ts` and in a `*.spec.ts`, and none for a domain file importing `../http`;
- that the existing logger and `as string` selectors still fire in a domain file.

`toHttpResponse(res)` in `apps/chat-api/src/http/express/express-bridge.ts` converts an Express `Response` into an `HttpResponse`. Edge middleware uses it, for example the legacy-cookie middleware that calls `clearLegacyCookies(req, toHttpResponse(res), configService)` after cookie parsing and before traceparent handling. During the migration, a call site that is not migrated yet may also use it to pass its Express response to an already-migrated helper. After the migration, no file outside the edge uses it, which the `http/express/` import ban enforces.

`helmet` is not restricted. Its options builder in `apps/chat-api/src/config/csp.ts` only produces header policy.

**RTL / i18n / feature flag / endpoint / OpenAPI impact:** none.

#### Scenario: A controller importing Express fails lint

- **WHEN** a file under `apps/chat-api/src/themes/` adds `import type { Response } from 'express'`
- **THEN** `npm exec nx lint chat-api` reports a `@typescript-eslint/no-restricted-imports` error on that line, and the message names `HttpResponse`

#### Scenario: Any member of the Express namespace fails lint

- **WHEN** a domain file references `Express.Multer.File` or `Express.Locals` in a type
- **THEN** lint reports a `no-restricted-syntax` error that names the `http/` replacement

#### Scenario: The adapter edge may import Express

- **WHEN** a file under `apps/chat-api/src/http/express/` imports `multer`
- **THEN** lint reports no restricted-import error

#### Scenario: The boundary configuration is tested

- **WHEN** `npm run lint:boundaries:test` runs `tools/chat-api-http-boundary.spec.mjs`
- **THEN** every positive fixture produces the expected error, every negative fixture produces none, and the pre-existing logger and `as string` selectors still fire

#### Scenario: The migrated tree has no Express import outside the edge

- **WHEN** production files in `apps/chat-api/src` (excluding `*.spec.ts` and `tests/`) are searched for `from 'express'`, `from 'multer'`, `from 'cookie-parser'`, `from 'compression'` and `from '@nestjs/platform-express'`
- **THEN** every match is in `bootstrap.ts`, under `http/express/`, or in the three `app/` serving middleware modules

### Requirement: Handlers, guards, interceptors and filters read the request as `HttpRequest`

`apps/chat-api/src/http/http-request.ts` SHALL export `HttpRequest`, a structural interface with only the fields chat-api reads by name in both adapters: `headers` (Node `IncomingHttpHeaders`), `method`, `url`, `cookies` (a record of parsed cookie values, possibly absent), and the session fields `user?: SessionUser` and `authSource?: AuthSource`. Every `@Req()` parameter, and every `context.switchToHttp().getRequest<…>()` call in a guard, interceptor or filter, SHALL use `HttpRequest`. The `express-serve-static-core` augmentation in the former `apps/chat-api/src/auth/session/express.d.ts` SHALL be removed once no file outside the edge reads `user` or `authSource` from an Express `Request`. Those fields then live on `HttpRequest`.

Every other request access SHALL go through a function exported from `apps/chat-api/src/http/` and implemented in `apps/chat-api/src/http/express/`. Each function SHALL keep the current Express result exactly.

| Function | Keeps the semantics of | Used by |
| --- | --- | --- |
| `getRequestPath(req)` | `req.path`: the path without the query string | `config/cors.ts` (`isCorsDeniedPath`) |
| `getRequestBody(req)` | `req.body` as the JSON body parser produced it, unvalidated and not stripped by the global `ValidationPipe` | `custom-api/custom-api-request.ts`, `deployment-route/deployment-route.controller.ts` |
| `isJsonRequest(req)` | `req.is('application/json')`, including its media-type and parameter matching | `custom-api/custom-api-request.ts` |
| `getRequestQuery(req)` | `req.query` as Express's query parser produced it | `custom-api/custom-api-request.ts` |
| `getRouteParams(req)` | `req.params`, including the array a `*path` wildcard produces | `deployment-route/deployment-route.controller.ts` |
| `getRequestBodyStream(req)` | the request itself as a Node `Readable` | `PUT /api/v1/files/content` |
| `getNodeRequest(req)` | the request itself as a Node `IncomingMessage`, for a library that reads one | `auth/callback/auth-callback.service.ts` (openid-client `callbackParams`) |

A Nest decorator (`@Body()`, `@Query()`, `@Param()`) MAY replace one of these functions only where a spec proves that it yields the same value. That includes passing the global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`) unchanged. `custom-api` SHALL keep reading the body through `getRequestBody`, because a `@Body()`-bound class would whitelist away the opaque JSON body it forwards.

Request-reading semantics SHALL NOT change: cookie names and values, header lookups, the `HeaderTokenStrategy`/`CookieSessionStrategy` order, the CSRF comparison, and the CORS deny-by-default paths.

**RTL / i18n / feature flag / endpoint / OpenAPI impact:** none.

#### Scenario: The session guard compiles against `HttpRequest`

- **WHEN** the imports of `apps/chat-api/src/auth/session/session.guard.ts` are listed
- **THEN** none of them is from `express`, and it assigns `request.user` and `request.authSource` on an `HttpRequest`

#### Scenario: CORS still denies by path without the query string

- **WHEN** a cross-origin request hits a path matched by `isCorsDeniedPath`, with a query string appended
- **THEN** the CORS delegate denies it as before this change, because `getRequestPath` excludes the query

#### Scenario: A custom API write keeps its JSON detection

- **WHEN** `POST /api/v1/custom-api/:id` arrives with `Content-Type: application/json; charset=utf-8` and an object body
- **THEN** `isJsonRequest` is true and the body forwarded upstream is the parsed object, with no property stripped
- **AND** a request with a non-JSON `Content-Type` is rejected with the same `400` as before this change

#### Scenario: A deployment-route wildcard keeps its segments

- **WHEN** `GET /api/v1/deployment-route/:id/a/b/c` is proxied
- **THEN** `getRouteParams(req).path` is the same value as `req.params.path` was before this change

### Requirement: Client disconnects keep their per-route effect

`apps/chat-api/src/http/` SHALL export connection operations, implemented once in `apps/chat-api/src/http/express/`, that keep today's separate contracts instead of merging them:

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

`apps/chat-api/src/http/http-response.ts` SHALL export an opaque `HttpResponse` type. `apps/chat-api/src/http/` SHALL export response operations, implemented once in `apps/chat-api/src/http/express/`, that cover every response access chat-api performs outside the edge:

- set, get and remove a header;
- read and set the status code (`MetricsInterceptor` reads it);
- report whether headers were sent (`TraceparentErrorFilter` and the completion responder read it);
- send a JSON error body with a status (`TraceparentErrorFilter`);
- set a cookie and expire a cookie, taking chat-api's own `CookieOptions` type (`httpOnly`, `secure`, `sameSite`, `path`, `maxAge`, `expires`);
- redirect to a URL;
- send a complete body with the semantics of Express `res.send`;
- pipe a Node or web stream as the body;
- flush headers;
- watch for the response's close, and end or destroy it;
- create an `SseSink`.

A handler, guard, interceptor or filter SHALL NOT call a method on its response object directly. Nest's declarative features (`@Header()`, `@HttpCode()`, `@Redirect()`, a returned JSON value) are adapter-neutral and SHALL be preferred when the value is known statically and the body is a JSON value.

`sendResponseBody(res, body)` SHALL behave as Express `res.send` does today for a `Buffer` or a `string`:

- it sets `Content-Length`;
- it keeps a `Content-Type` already set, and otherwise picks the default `res.send` picks;
- it generates the same `ETag`;
- it answers a matching `If-None-Match` with `304` and no body.

A controller SHALL NOT return a raw `Buffer`, which Nest serializes as JSON. It SHALL NOT switch a binary or text body to `StreamableFile` either, because that drops the `ETag` and the `304` handling.

`pipeResponseBody(res, body, options)` SHALL keep the behavior of `pipeWebBody` in `apps/chat-api/src/common/utils/stream.ts`:

- it marks the response with `skipResponseCompression` before the first byte;
- when the pipe fails, it destroys both the response and the upstream body;
- a late error on the upstream body never becomes an uncaught `'error'` event.

`apps/chat-api/src/auth/cookies/cookie-options.ts` and `AuthController` (which writes the transaction cookie in `login` and clears it in `callback`) SHALL write cookies only through the cookie operations. They SHALL produce the same `Set-Cookie` header values as before this change: name (including the `__Host-` prefix and the insecure-mode strip), value chunking, `HttpOnly`, `Secure`, `SameSite`, `Path`, `Max-Age` and `Expires`.

Existing requirements that state response-lifecycle behavior in terms of the underlying Node response (`res.write`, `res.end`, `res.destroy`, `res.on('close')`, `res.writableLength`, `res.writableEnded`, `res.headersSent`), notably in `backend-owned-generation-persistence`, keep holding verbatim. The `SseSink` and the response operations map 1:1 onto those calls:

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

**RTL / i18n / feature flag / endpoint / OpenAPI impact:** none. No route, status code, header or cookie changes.

#### Scenario: Login sets the same transaction cookie and redirect

- **WHEN** `GET /api/v1/auth/login/:providerId` is handled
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

### Requirement: One `@Res()` policy

Every chat-api handler SHALL follow one policy:

- **JSON responses are returned.** A handler whose body is a JSON value returns it and lets Nest serialize it. Statically known headers and status codes use `@Header()`/`@HttpCode()`.
- **`@Res({ passthrough: true })` for dynamic headers and cookies.** A handler that returns a JSON value but must set a header or cookie decided at runtime takes `@Res({ passthrough: true }) res: HttpResponse` and uses the header or cookie operations. An example is `AuthController.getCurrentUser` setting `X-CSRF-Token`.
- **Bare `@Res()` for transport semantics that Nest cannot express declaratively.** This covers:
  - SSE routes;
  - streamed bodies: proxied DIAL Core file, project and skill bodies, and archive download;
  - redirects combined with cookies or a runtime choice between redirect and `200`: auth `login`, `callback`, `logout`;
  - complete binary or text bodies whose `ETag`/`304` and `Content-Length` must match Express `res.send`: the theme icon, the user picture, the HTML preview frame, the celebration catalog, pack and asset bodies with negotiated `Content-Encoding`, the theme asset (`ThemeAssetController`, which sends a loaded `asset.body`), the content-source asset (`ContentSourcesController`, which sends `asset.bytes`), the MCP App resource (`McpAppController`, which sends the string `McpAppService` returns, after setting its headers), and the deployment-route proxy, which buffers the upstream body with `arrayBuffer()`. These SHALL use `sendResponseBody`, never `pipeResponseBody`: piping a complete body drops `Content-Length` and `ETag` and turns a matching `If-None-Match` from `304` into `200`.

  These handlers write through the response operations.

Every `@Res()` parameter, bare or passthrough, SHALL be typed `HttpResponse`. Converting a bare-`@Res()` handler to a returned value is allowed only with a spec that proves identical status, headers (including `ETag` and `Content-Length`) and body bytes, and the same `304` behavior.

**RTL / i18n / feature flag / endpoint / OpenAPI impact:** none. Handlers keep their `operationId`, status codes, headers and body bytes.

#### Scenario: The HTML preview frame keeps its headers

- **WHEN** `GET /api/v1/files/html-preview-frame` is requested
- **THEN** the response has the same `Content-Type`, `Content-Security-Policy`, `Cache-Control` and `ETag` headers, no `Content-Security-Policy-Report-Only` header, and the same document body as before this change

#### Scenario: Complete asset bodies keep `Content-Length`, `ETag` and `304`

- **WHEN** a theme asset, a content-source asset or an MCP App resource is requested, and then requested again with its `ETag` in `If-None-Match`
- **THEN** the first response has the same bytes, `Content-Type`, `Content-Length`, `ETag` and handler-set headers as before this change, and the second is `304` with no body

#### Scenario: Every `@Res()` is typed `HttpResponse`

- **WHEN** production files in `apps/chat-api/src` outside the edge are searched for `@Res(`
- **THEN** every match types its parameter `HttpResponse`

#### Scenario: A streaming download keeps its `@Res()`

- **WHEN** the parameters of `FilesController.downloadFile` are listed
- **THEN** it takes `@Res() res: HttpResponse` and pipes the DIAL Core body through `pipeResponseBody`

### Requirement: Multipart parsing stays behind the adapter, with every current guarantee

Multipart parsing SHALL run only in code under `apps/chat-api/src/http/express/upload/`. No file outside the adapter edge imports `multer` or a `@nestjs/platform-express` interceptor. Each route keeps the parser it uses today, so no route gains or loses a guarantee.

**Memory-staged skill routes keep NestJS's own multer interceptors.** The skill create and update routes (`AnyFilesInterceptor()`) and the skill file route (`FileInterceptor('file')`) in `SkillsController` SHALL keep running NestJS's interceptors, wrapped by the adapter. The adapter exports:

- `MemoryUploadModule.registerAsync(…)` accepts the domain's limits factory and its Nest injection context. The adapter SHALL preserve the factory dependencies and use `MulterModule.registerAsync` with a factory returning `{ storage: memoryStorage(), limits }`. Only the adapter creates the storage.
- `MemoryFilesUploadInterceptor()` and `MemoryFileUploadInterceptor(fieldName)`: mixins that delegate to `AnyFilesInterceptor()` and `FileInterceptor(fieldName)`;
- the parameter decorators `@UploadedMemoryFiles()` and `@UploadedMemoryFile()`, which map the parsed parts to `UploadedMemoryFile`.

`SkillsModule` SHALL supply only the following limit values through its factory, using the existing `ConfigService` injection:
- `fileSize` and `fieldSize` are both `SKILL_FILE_UPLOAD_MAX_BYTES` (default `1048576`);
- `files` is `SKILL_UPLOAD_MAX_FILES` (default `100`).

Because NestJS's interceptors still run, these routes SHALL keep every guarantee they add over plain multer:

- the default limits from `applyDefaultLimits`: `fieldNestingDepth` 32, `fieldArrayIndexLimit` 1000, `parts` 1000;
- rejection of field names that put a `__proto__` key or a `constructor.prototype` path in the body (`rejectPrototypePoisoning`), with stored files removed;
- the HTTP statuses and messages of `transformException` for every multer error (`Too many parts`, `File too large`, `Too many files`, `Field value too long`, `Unexpected file field`, `Field name nesting too deep`, `Field name array index too large`, `Invalid field name`, …);
- request destruction on a parse error while the body is still arriving (`runMulter`);
- removal of stored files when a pipe rejects the request (`removeFilesOnPipeRejection`).

**Disk-staged and project-context routes keep their current direct multer configuration.** `DiskFileUploadInterceptor` (behind `FileUploadInterceptor` and `ArchiveUploadInterceptor`), `SkillArchiveUploadInterceptor` and `ProjectContextUploadInterceptor` call multer directly today. Their configuration, error mapping and temp-file cleanup SHALL move verbatim into `disk-file-upload.engine.ts` and `project-context-upload.engine.ts` under `apps/chat-api/src/http/express/upload/`. The interceptors stay in their domains, because they hold domain knowledge (which environment limit applies and which `413` message to use), and they call an engine.

The disk engine SHALL return `UploadedDiskFile | undefined` for each single-file upload. `SkillsController.importSkillArchive` SHALL keep `SkillArchiveUploadInterceptor` and Nest's `@UploadedFile()` for `POST /api/v1/skills/import`. Only the skill create, update and single-file upload routes use the memory wrappers.

The project-context engine SHALL return `UploadedMemoryFile[]` in multipart order using a separate total-byte budget for each request. Project create and update SHALL pass ordered `{ buffer }` entries to the existing `UploadedContextFile[]` contract, preserving the empty array when no files are supplied.

This change SHALL NOT add or remove limits on these routes. That they lack the NestJS defaults above is a pre-existing gap, recorded as a follow-up in `design.md`.

`apps/chat-api/src/http/uploaded-file.ts` SHALL export two types:

- `UploadedDiskFile` (`fieldName`, `originalName`, `mimeType`, `size`, `path`) for disk-staged files;
- `UploadedMemoryFile` (`fieldName`, `originalName`, `mimeType`, `size`, `buffer`) for memory-staged files.

Domain services SHALL NOT take these HTTP types, and their existing input contracts SHALL NOT change: `StagedUploadFile`, `UploadedArchiveFile` and `BufferedUploadFile` (`apps/chat-api/src/files/upload/files-upload.service.ts`), and `UploadedSkillFile` (`apps/chat-api/src/skills/package/skills-package.service.ts`, also read by `SkillsUploadService` and `SkillsArchiveExtractionService`). Controllers SHALL map parts to these contracts before calling services. For `FilesController.uploadArchive`, the service input contains the staged path and size.

Every route SHALL keep every existing limit (`FILE_UPLOAD_MAX_BYTES`, `ARCHIVE_UPLOAD_MAX_BYTES`, `SKILL_ARCHIVE_UPLOAD_MAX_BYTES`, `SKILL_FILE_UPLOAD_MAX_BYTES`, `SKILL_UPLOAD_MAX_FILES`, and the project-context per-file, count and total limits). It SHALL keep every status code and message, and SHALL delete disk-staged temporary files on success, on a handler error, on a parse rejection and on a pipe rejection, as before this change.

**RTL / i18n / feature flag / endpoint / OpenAPI impact:** none. The multipart OpenAPI schemas (`@ApiConsumes`, `@ApiBody`) do not change.

#### Scenario: Skill archive import keeps the staged path and original name

- **WHEN** `POST /api/v1/skills/import` receives a valid ZIP file named `skill.zip`
- **THEN** the service receives the session bucket, `skill.zip` from `file.originalName`, and a readable temporary `file.path` containing the uploaded bytes
- **AND** the temporary file is removed after the handler settles, including on failure
- **AND** a missing file still produces `400` with `file is required`

#### Scenario: Project context files stay in memory and in order

- **WHEN** a project is created or updated with two valid context files and their corresponding names
- **THEN** the service receives both buffers in the same order as the multipart file parts
- **AND** a subsequent request starts with its full configured aggregate byte budget

#### Scenario: An oversized archive is still rejected with the same message

- **WHEN** `POST /api/v1/files/upload-archive` receives a `file` part larger than `ARCHIVE_UPLOAD_MAX_BYTES`
- **THEN** the response is `413` with the message `Archive payload too large`, and no temporary file remains under `os.tmpdir()`

#### Scenario: Skill multipart boundaries behave as before

- **WHEN** a skill create request crosses one boundary at a time (a file part over `SKILL_FILE_UPLOAD_MAX_BYTES`, a `skillManifest` field over the same limit, more than `SKILL_UPLOAD_MAX_FILES` files, more than 1000 parts, a field name nested deeper than 32, an array index above 1000)
- **THEN** each request gets the same status and message as before this change, as recorded by the baseline spec written before the migration

#### Scenario: Prototype-poisoning field names are still rejected

- **WHEN** a skill create or update request carries a field named `__proto__[x]` or `constructor[prototype][x]`
- **THEN** the request is rejected with the same status and message as before this change, and no parsed file is left behind

#### Scenario: The skills controller no longer imports the Express platform package

- **WHEN** the imports of `apps/chat-api/src/skills/skills.controller.ts` and `apps/chat-api/src/skills/skills.module.ts` are listed
- **THEN** none of them is from `@nestjs/platform-express` or `multer`, and the memory-staged skill routes still run NestJS's `AnyFilesInterceptor`/`FileInterceptor` through the adapter

#### Scenario: Services stay free of HTTP upload types

- **WHEN** the imports of `apps/chat-api/src/files/upload/files-upload.service.ts` and `apps/chat-api/src/skills/upload/skills-upload.service.ts` are listed
- **THEN** none of them is from `express`, `multer` or `apps/chat-api/src/http/`

### Requirement: Bootstrap middleware and telemetry use adapter-neutral types

Middleware that `bootstrap.ts` mounts with `app.use` and that lives outside the adapter edge (request timing in `apps/chat-api/src/telemetry/request-timing.ts`, traceparent in `apps/chat-api/src/telemetry/traceparent.middleware.ts`) SHALL be typed against Node's `IncomingMessage` and `ServerResponse` and a `next` callback, not against Express types.

The route template SHALL come from `resolveRouteTemplate`, exported from `apps/chat-api/src/http/` and implemented in `apps/chat-api/src/http/express/route-template.ts`, which reads the matched Express route. All three consumers use it: `apps/chat-api/src/telemetry/http-lifecycle-listener.ts`, `apps/chat-api/src/telemetry/request-timing.ts` and `apps/chat-api/src/common/interceptors/metrics.interceptor.ts`. `apps/chat-api/src/telemetry/http-metrics.ts` SHALL NOT read `req.route` itself. The CORS delegate in `apps/chat-api/src/config/cors.ts` SHALL take an `HttpRequest` and read its path through `getRequestPath`.

The recorded `http.route`, `http.response.status_code`, `dial.chat.http.transport_kind` and span names SHALL be identical to those before this change, including the unmatched-route value. The lifecycle listener SHALL still attach to the raw server's `request` event before every other registration in `bootstrap.ts`.

**RTL / i18n / feature flag / endpoint / OpenAPI impact:** none. **Observability:** no metric, attribute or span name changes. Dashboards under `docs/examples/dashboards/` need no edit.

#### Scenario: Route template is unchanged for a parameterised route

- **WHEN** a request to a route with a path parameter completes
- **THEN** `http.server.request.duration`, the `request.timing` span and the `MetricsInterceptor` record carry the same `http.route` template (with the parameter placeholder, not the concrete value) as before this change

#### Scenario: Unmatched routes keep their bucket

- **WHEN** a request matches no route
- **THEN** `http.route` is the same unmatched-route value as before this change

### Requirement: The seam changes no externally observable behavior

Introducing the HTTP seam SHALL NOT change any request or response that crosses the network: routes, versions, status codes, headers, `ETag` and `304` answers, `Set-Cookie` values, redirects, SSE framing (the `: init` comment, keepalives, event bytes), streaming backpressure and drain timeout, the per-route disconnect effects, upload limits and error messages, compression decisions, or the OpenAPI document. The existing `supertest` specs in `apps/chat-api/src` SHALL pass without changes to their HTTP assertions. Where a spec mocks a retyped signature, only its mock setup changes, in the same slice as the production change.

**RTL / i18n / feature flag / endpoint / OpenAPI impact:** none.

#### Scenario: OpenAPI drift is verified

- **WHEN** `npm run openapi` and then `npm run openapi:check` run after the change
- **THEN** the generated spec and client have no diff

#### Scenario: Behaviour specs pass unchanged

- **WHEN** `npm exec nx test chat-api` runs
- **THEN** every `supertest`-based spec passes, and no `expect` on a status, header, cookie or body was edited by this change
