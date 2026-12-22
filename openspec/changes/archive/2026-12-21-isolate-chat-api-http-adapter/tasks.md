Slicing strategy: **contract-first, then risk-ordered vertical slices.**

- Slice 1 builds the whole seam with its specs and writes parity specs against today's behavior. Nothing uses the seam yet.
- Every later slice migrates one area end to end. It updates the spec mocks of the signatures it retypes in the same slice, keeps every existing HTTP assertion unchanged, and is green and revertible on its own.
- Old symbols stay available through temporary re-exports (`common/utils/sse.ts`, `telemetry/http-metrics.ts`), and `auth/session/express.d.ts` stays, until the cleanup slice. A retyped helper moves in the same task as its Express-side caller (`clearLegacyCookies` with the bootstrap middleware, the HTML/SVG header helpers with the files downloads). An unmigrated call site that reaches an already-retyped helper wraps its response with `toHttpResponse` (design D7a) until its own task. No intermediate slice therefore breaks a file it does not touch.
- The highest-risk areas come first: auth cookies, then the backend-owned generation's disconnect behavior. The lint guard turns on last.

Paths are relative to `apps/chat-api/src/` unless they start with `apps/`, `docs/`, `tools/` or `openspec/`. Follow `apps/chat-api/AGENTS.md`. Specs go in the folder's `tests/` subfolder.

## 1. Seam and parity baseline (no consumers yet)

- [x] 1.1 Add `http/http-request.ts` (`HttpRequest`, design D1), `http/http-response.ts` (opaque `HttpResponse`, chat-api `CookieOptions`), `http/uploaded-file.ts` (`UploadedDiskFile`, `UploadedMemoryFile`, D6), and `http/index.ts` re-exporting the public types, operations and multipart wrappers from 1.2–1.7. Keep the Express bridge private to the adapter. Use extensionless relative imports.
  - Verification: `npm exec nx -- run chat-api:typecheck`. Add each public re-export in the task that creates its implementation.
- [x] 1.2 Add `http/express/express-response.ts` with every D3 operation:
  - header get, set and remove;
  - `getResponseStatus`, `setResponseStatus`, `isResponseHeadersSent`, `sendResponseJson`;
  - `setResponseCookie`, `expireResponseCookie`;
  - `redirectResponse`;
  - `sendResponseBody`, which is `res.send`;
  - `pipeResponseBody`, which keeps `skipResponseCompression` and destroy-both-ends from `pipeWebBody` in `common/utils/stream.ts`;
  - flush, close, end and destroy.

  All of it goes through one internal `toExpress(res)` cast. Add `http/express/express-bridge.ts` with `toHttpResponse(res)` and `toHttpRequest(req)` (design D7a), not re-exported from `http/index.ts`. Add the shared spec fake `http/express/tests/fake-http-response.ts`.
  - Verification: `http/express/tests/express-response.spec.ts`. It drives each operation through `supertest` and asserts `sendResponseBody` byte, `Content-Length`, `ETag` and `If-None-Match` → `304` parity with `res.send`, plus `pipeResponseBody` destroying both ends on a failed pipe: `npm run test:file -- apps/chat-api/src/http/express/tests/express-response.spec.ts`
- [x] 1.3 Add `http/express/express-sse-sink.ts` with `createSseSink(res: HttpResponse)` and the extended `SseSink` members (`headersSent`, `isEnded`, `bufferedBytes`, `release(timeoutMs)`), each mapping 1:1 onto the Node response call. Move `startSseResponse`, `writeSseChunk`, `waitForDrain` and `releaseSseResponse` there, and extend the interface in `common/utils/sse.ts`. Keep the drain result type in the neutral module. Until 10.1, re-export the moved helpers and retain an Express-compatible `createSseSink` entry point for existing callers, delegating through the bridge from 1.2. The public `http/` factory accepts only `HttpResponse`.
  - Verification: move the transport cases of `common/utils/tests/sse.spec.ts` and `common/utils/tests/sse-sink.spec.ts` into `http/express/tests/express-sse-sink.spec.ts`, plus cases for the new members; both old files are deleted once their cases have moved: `npm run test:file -- apps/chat-api/src/http/express/tests/express-sse-sink.spec.ts`
- [x] 1.4 Add `http/express/express-request.ts` with `getRequestPath`, `getRequestBody`, `isJsonRequest`, `getRequestQuery`, `getRouteParams`, `getRequestBodyStream` and `getNodeRequest` (D1).
  - Verification: `http/express/tests/express-request.spec.ts` against real Express requests: path without query; `isJsonRequest` for `application/json; charset=utf-8`, `application/vnd.x+json` and `text/plain` (matching `req.is('application/json')`); array query values; a `*path` wildcard array. `npm run test:file -- apps/chat-api/src/http/express/tests/express-request.spec.ts`
- [x] 1.5 Add `http/express/express-connection.ts` with `watchResponseDisconnect` (= `createDisconnectSignal` in `common/utils/request-abort.ts`), `watchIncompleteRequestBody` (= `watchClientDisconnect`), `watchRequestClose` (= `req.on('close', abort)`) and `closeConnectionAfterResponse` (= the function in `files/upload/streamed-upload-request.ts`) (D2). The old functions stay in place until task 10.2.
  - Verification: `http/express/tests/express-connection.spec.ts`, with cases copied from `common/utils/tests/request-abort.spec.ts` and the connection cases of `files/tests/files.controller.upload.spec.ts` (already-aborted request; complete body not aborting; `Connection: close` plus request destroyed after an early rejection; no-op once headers are sent): `npm run test:file -- apps/chat-api/src/http/express/tests/express-connection.spec.ts`
- [x] 1.6 Add `http/express/route-template.ts`, moving `resolveRouteTemplate` from `telemetry/http-metrics.ts` verbatim. `http-metrics.ts` re-exports it until task 10.1, so its three consumers (`telemetry/http-lifecycle-listener.ts`, `telemetry/request-timing.ts`, `common/interceptors/metrics.interceptor.ts`) are untouched here.
  - Verification: move the route cases of `telemetry/tests/http-metrics.spec.ts` into `http/express/tests/route-template.spec.ts`: `npm run test:file -- apps/chat-api/src/http/express/tests/route-template.spec.ts`, `npm run test:file -- apps/chat-api/src/telemetry/tests/http-metrics.spec.ts`
- [x] 1.7 Add the multipart edge under `http/express/upload/` (D6):
  - `memory-upload.ts` exports `MemoryUploadModule.registerAsync`. Accept a limits-only factory with its Nest imports and injection tokens. Inside the adapter, preserve that injection context and supply `{ storage: memoryStorage(), limits }` to `MulterModule.registerAsync` through its factory. Export `MemoryFilesUploadInterceptor()` and `MemoryFileUploadInterceptor(fieldName)` returning the original `AnyFilesInterceptor()` and `FileInterceptor(fieldName)` mixins. The parameter decorators `@UploadedMemoryFiles()` and `@UploadedMemoryFile()` map parsed parts to `UploadedMemoryFile` and preserve missing-part handling.
  - `disk-file-upload.engine.ts` preserves the single-file disk configuration, per-route error mapping and cleanup for individual files, file archives and skill archives. Return `UploadedDiskFile | undefined`.
  - `project-context-upload.engine.ts` preserves the request-local memory storage, file order, per-file, count, text-field and aggregate limits and project error mapping. Return `UploadedMemoryFile[]`. Both direct multer engines retain their current defaults.

  No interceptor or module uses them yet.
  - Verification: `http/express/upload/tests/memory-upload.spec.ts` (a test module with `MemoryUploadModule.registerAsync` and a route per interceptor: the factory limits apply, `parts` 1000 applies by default, `__proto__[x]` is rejected, parts map to `UploadedMemoryFile`); `disk-file-upload.engine.spec.ts` (limits, `413` messages and cleanup on success, handler error and rejection), `project-context-upload.engine.spec.ts` (ordered buffers, limits, typed errors and independent budgets across requests). `npm run test:file -- apps/chat-api/src/http/express/upload/tests/memory-upload.spec.ts` and the two sibling specs
- [x] 1.8 Complete-body parity baseline, written against today's handlers so it passes before and after. Add cases asserting exact bytes, `Content-Type`, `Content-Length`, `ETag` and `If-None-Match` → `304` for:
  - `GET /api/themes/icon` with a PNG and with an SVG (plus the SVG `Content-Security-Policy`), in `themes/tests/theme.controller.spec.ts`;
  - `GET /api/v1/auth/me/picture` (plus `Cache-Control`), in `auth/tests/auth.controller.userinfo.spec.ts`;
  - `GET /api/v1/files/html-preview-frame`, in `files/tests/files.controller.download.spec.ts`;
  - the theme asset route (`response.send(asset.body)`), in `themes/tests/theme-asset.controller.spec.ts`;
  - the content-source asset route (`res.send(asset.bytes)`), in `content-sources/tests/content-sources.controller.spec.ts`;
  - the MCP App resource route (`res.set(headers)` + `res.send(body)`, every header from `McpAppService` included), in `toolsets/tests/mcp-app.controller.integration.spec.ts`.
  - Verification: `npm run test:file -- apps/chat-api/src/themes/tests/theme.controller.spec.ts`, `npm run test:file -- apps/chat-api/src/auth/tests/auth.controller.userinfo.spec.ts`, `npm run test:file -- apps/chat-api/src/files/tests/files.controller.download.spec.ts`, `npm run test:file -- apps/chat-api/src/themes/tests/theme-asset.controller.spec.ts`, `npm run test:file -- apps/chat-api/src/content-sources/tests/content-sources.controller.spec.ts`, `npm run test:file -- apps/chat-api/src/toolsets/tests/mcp-app.controller.integration.spec.ts`
- [x] 1.9 Skill multipart parity baseline, written against today's `AnyFilesInterceptor()`/`FileInterceptor('file')` routes so it passes before and after task 5.4. Add `skills/tests/skills.controller.multipart.integration.spec.ts` (real `SkillsModule` upload configuration, stubbed services) asserting status and message for:
  - a file of exactly `SKILL_FILE_UPLOAD_MAX_BYTES` (accepted) and one byte over (rejected);
  - a text field of exactly the field-size limit and one byte over;
  - `SKILL_UPLOAD_MAX_FILES` files (accepted) and one more (rejected);
  - 1001 parts; field-name nesting depth 33; array index 1001;
  - field names `__proto__[x]` and `constructor[prototype][x]`;
  - an unexpected file field on the single-file route;
  - a request rejected by a pipe after parsing, with the original multipart file buffer removed after the response closes.
  - Verification: `npm run test:file -- apps/chat-api/src/skills/tests/skills.controller.multipart.integration.spec.ts`
- [x] 1.10 Slice gate: `npm run verify:changed`

## 2. Auth, session and cookies

- [x] 2.1 Retype `auth/cookies/cookie-options.ts` (`setCookieValue`, `clearCookieValue`, `clearLegacyCookies`, `readCookieValue`) to `HttpRequest`/`HttpResponse` and the cookie operations, and update its spec mocks. In the same task, move the inline legacy-cookie middleware of `bootstrap.ts` into a named factory in `http/express/middleware.ts` that captures the current `configService` and calls `clearLegacyCookies(req, toHttpResponse(res), configService)` before `next()`. Register it after `cookieParser()` and before `traceparentMiddleware`.
  - Verification: `npm run test:file -- apps/chat-api/src/auth/cookies/cookie-options.spec.ts`. Add a case asserting the full `Set-Cookie` list for a three-chunk session cookie with a fixed clock and deterministic cookie inputs. Add `http/express/tests/middleware.spec.ts` asserting that a request carrying a legacy cookie gets the same expiring `Set-Cookie` as before and that `next()` runs once with or without a legacy cookie. Run `npm run test:file -- apps/chat-api/src/http/express/tests/middleware.spec.ts` and `npm exec nx build chat-api`.
- [x] 2.2 Retype `auth/strategies/auth-strategy.interface.ts`, `cookie-session.strategy.ts`, `header-token.strategy.ts`, `auth/session/session.service.ts` (`decryptFromRequest`), `auth/session/session.guard.ts`, `optional-session.guard.ts`, `auth/csrf/csrf.guard.ts` and `auth/credentials/generation-credentials.service.ts` to `HttpRequest`, with their spec mocks. `GenerationCredentialsService` is auth transport (delta `chat-api-code-conventions`): its `WeakMap` stays keyed by the request object, and `acquire` keeps reading `req.user`. `auth/session/express.d.ts` stays until task 10.3, because unmigrated controllers still read `req.user` from Express `Request`.
  - Verification: `npm run test:file -- apps/chat-api/src/auth/session/tests/session.guard.spec.ts`, `npm run test:file -- apps/chat-api/src/auth/session/tests/optional-session.guard.spec.ts`, `npm run test:file -- apps/chat-api/src/auth/csrf/csrf.guard.spec.ts`
- [x] 2.3 Migrate `auth/auth.controller.ts`:
  - `login`, `callback` and `logout` keep a bare `@Res() res: HttpResponse`, with the two direct `res.cookie` calls moving to the cookie operations;
  - `getCurrentUser` keeps passthrough and uses `setResponseHeader`;
  - `getCurrentUserPicture` keeps a bare `@Res()` and uses `setResponseHeader` + `sendResponseBody` (D5).

  Update the controller spec mocks in the same change.
  - Verification, with no edits to status, header, cookie or body assertions: `npm run test:file -- apps/chat-api/src/auth/tests/auth.controller.login.spec.ts`, `npm run test:file -- apps/chat-api/src/auth/tests/auth.controller.callback.spec.ts`, `npm run test:file -- apps/chat-api/src/auth/tests/auth.controller.logout.spec.ts`, `npm run test:file -- apps/chat-api/src/auth/tests/auth.controller.session.spec.ts`, `npm run test:file -- apps/chat-api/src/auth/tests/auth.controller.userinfo.spec.ts` (the 1.8 parity cases included)
- [x] 2.4 Slice gate: `npm run verify:changed`

## 3. Backend-owned completion streams (disconnect-sensitive)

- [x] 3.1 Cover the responder lifecycle in `conversations/tests/completion-response-lifecycle.spec.ts`. Preserve the existing disconnect and Stop behavior and cover the early disconnect race found during review.
  - **disconnect**: emitting `'close'` on the completion response stops writes, the generation is consumed to its terminal outcome, the assistant message is persisted, and the `AbortSignal` passed upstream is not aborted;
  - **attach**: closing an attach response during lookup prevents replay. Closing a live subscription stops forwarding events.
  - **Stop**: `POST /api/v1/conversations/completions/stop` cancels a running generation whether or not a client connection is open.

  That spec stubs `streamCompletion`, so it proves only that the responder keeps consuming. Also add `conversations/tests/completion-disconnect.integration.spec.ts`, with the real generation controller, `ConversationCompletionsResponder` and `ConversationStreamingService` (built through `conversations/streaming/tests/conversation-streaming.fixtures.ts`) and a stubbed DIAL Core that streams several chunks:
  - close the client connection mid-stream, then assert that persistence is called once with the full assistant message (every chunk, including those after the close) and that the `AbortSignal` passed to DIAL Core is not aborted;
  - close an attached subscriber during a foreground generation and verify the original generation saves the full answer exactly once after disconnect.
  - in a separate case, call Stop mid-stream and assert the signal is aborted.
  - Verification: `npm run test:file -- apps/chat-api/src/conversations/tests/completion-response-lifecycle.spec.ts`, `npm run test:file -- apps/chat-api/src/conversations/tests/completion-disconnect.integration.spec.ts`
- [x] 3.2 Migrate `conversations/streaming/conversation-completions.responder.ts` to take `HttpRequest`/`HttpResponse` and build its sinks with `createSseSink`. Use `sink.onClose` only to move `SseResponseState` to `ClientClosed`, never to abort the generation. Replace `res.writableLength`, `res.headersSent` and `releaseSseResponse` with `sink.bufferedBytes`, `sink.headersSent` and `sink.release()`. Retype `conversations/conversation-generation.controller.ts` and `projects/conversations/project-conversations.controller.ts` (`@Res() res: HttpResponse`), and update their spec mocks.
  - Verification: `npm run test:file -- apps/chat-api/src/conversations/tests/completion-response-lifecycle.spec.ts`, `npm run test:file -- apps/chat-api/src/conversations/tests/completion-disconnect.integration.spec.ts`, `npm run test:file -- apps/chat-api/src/conversations/tests/completions.integration.spec.ts`
- [x] 3.3 Change `ResponsesAdapter.relay` in `conversations/generation/responses.adapter.ts` to take an `SseSink` instead of an Express `Response` (it has no production caller today), and update its spec.
  - Verification: `npm run test:file -- apps/chat-api/src/conversations/generation/tests/responses.adapter.relay.spec.ts`
- [x] 3.4 Slice gate: `npm run verify:changed`

## 4. Subscription SSE streams

- [x] 4.1 Migrate `client-channel/client-channel.controller.ts` onto `createSseSink` with `@Res() res: HttpResponse`. A disconnect still aborts the upstream subscription and clears the keepalive.
  - Verification: `npm run test:file -- apps/chat-api/src/client-channel/tests/client-channel.controller.spec.ts`
- [x] 4.2 Migrate `conversations/conversation-watch.controller.ts` and `conversations/conversation-titles.controller.ts`. Switch the `createSseSink` import of `conversations/listing/tests/conversation-title-stream.service.spec.ts` from `common/utils/sse` to `http/index.ts`, so task 10.1 can drop the re-export.
  - Verification: `npm run test:file -- apps/chat-api/src/conversations/tests/conversation-watch.controller.spec.ts`, `npm run test:file -- apps/chat-api/src/conversations/tests/conversation-title-stream.controller.integration.spec.ts`, `npm run test:file -- apps/chat-api/src/conversations/listing/tests/conversation-title-stream.service.spec.ts`
- [x] 4.3 Migrate `watchProjects` in `projects/projects.controller.ts` (delta `projects-watch-sse`).
  - Verification: `npm run test:file -- apps/chat-api/src/projects/tests/projects.controller.spec.ts`
- [x] 4.4 Slice gate: `npm run verify:changed`

## 5. Uploads

- [x] 5.1 Point `files/disk-file-upload.interceptor.ts` at the disk engine. Keep `FileUploadInterceptor` and `ArchiveUploadInterceptor`. In `files/files.controller.ts`, use `@UploadedFile() file: UploadedDiskFile | undefined` for both `uploadFile` and `uploadArchive`. Keep the missing-file errors. In `files/upload/uploaded-file.mapper.ts`, map individual files to `StagedUploadFile` and archives to `UploadedArchiveFile` (`path`, `size`). Keep the service signatures unchanged.
  - Verification: `npm run test:file -- apps/chat-api/src/files/tests/files.controller.upload.spec.ts`
- [x] 5.2 Point `skills/import/skill-archive-upload.interceptor.ts` at the disk engine. In `skills/skills.controller.ts`, keep `SkillArchiveUploadInterceptor` and `@UploadedFile() file: UploadedDiskFile | undefined` on `importSkillArchive`. Preserve the missing-file `400`, pass `file.originalName` and `file.path` to the service, and retain cleanup after the handler settles.
  - Verification: `npm run test:file -- apps/chat-api/src/skills/import/tests/skill-archive-upload.interceptor.spec.ts` and `npm run test:file -- apps/chat-api/src/skills/tests/skills.controller.spec.ts`. For `POST /api/v1/skills/import`, assert the original ZIP name and verify the staged bytes are readable at the supplied path during the service call.
- [x] 5.3 Point `projects/project-context-upload.interceptor.ts` at the project-context engine. In `projects/projects.controller.ts`, map `@UploadedFiles()` memory parts to `UploadedContextFile[]` for create and update through a mapper next to the interceptor. Preserve file order, the buffers, and the empty-array fallback.
  - Verification: `npm run test:file -- apps/chat-api/src/projects/tests/project-context-upload.interceptor.spec.ts` and `npm run test:file -- apps/chat-api/src/projects/tests/projects.controller.spec.ts`
- [x] 5.4 In `skills/skills.controller.ts`, change only the memory-staged routes. Use `MemoryFilesUploadInterceptor()` and `@UploadedMemoryFiles()` for `POST /api/v1/skills` and `PUT /api/v1/skills`. Use `MemoryFileUploadInterceptor('file')` and `@UploadedMemoryFile()` for `PUT /api/v1/skills/files`. Import the wrappers from `http/index.ts`. Keep the disk import from 5.2 intact. Replace the local `UploadedMulterFile` with `UploadedMemoryFile` and map it to `UploadedSkillFile` in `skills/upload/uploaded-file.mapper.ts`. In `skills/skills.module.ts`, supply the existing `ConfigModule` and `ConfigService` dependencies and a factory returning only `{ fileSize, fieldSize, files }` to `MemoryUploadModule.registerAsync`. Remove the `memoryStorage()` call and both adapter-package imports from the module.
  - Verification: the 1.9 parity spec unchanged, `npm run test:file -- apps/chat-api/src/skills/tests/skills.controller.multipart.integration.spec.ts`, `npm run test:file -- apps/chat-api/src/skills/tests/skills.controller.spec.ts`. Check for imports from `@nestjs/platform-express` and `multer` in `apps/chat-api/src/skills/`. Expect none.
- [x] 5.5 Move `PUT /api/v1/files/content` (`files/files.controller.ts`, `files/upload/streamed-upload-request.ts`) onto `HttpRequest`, `getRequestBodyStream`, `watchIncompleteRequestBody` and `closeConnectionAfterResponse`. `readStreamedUploadSize` stays in `streamed-upload-request.ts`, typed over `HttpRequest`.
  - Verification: `npm run test:file -- apps/chat-api/src/files/tests/files.controller.upload.spec.ts`. Check the `201` response and exact forwarded byte count as well as `411`, `413`, `415`, early rejection with `Connection: close` and disconnect mid-body.
- [x] 5.6 Slice gate: `npm run verify:changed`

## 6. Downloads, asset bodies and proxies

- [x] 6.1 In `files/files.controller.ts` (`downloadFile`, `downloadArchive`), replace `pipeWebBody`/`pipeline(stream, res)` with `pipeResponseBody`, `setResponseHeaders`, `flushResponseHeaders` and `onResponseClose` (deltas `file-download`, `files-service-decomposition`). In the same task:
  - retype `common/utils/html-preview-headers.ts` (`applyHtmlPreviewHeaders`) and the helpers of `common/utils/svg-content-security-policy.ts` (`applyXmlSandboxHeaders` and siblings) to `HttpResponse` and the header operations, since the files downloads are their first migrated consumer;
  - at unmigrated call sites of `applyHtmlPreviewHeaders` or `applyXmlSandboxHeaders`, use `toHttpResponse(res)` from `http/express/express-bridge` until the consumer migrates. Imports of constants and content-type predicates need no bridge.
  - switch `app/tests/response-compression.spec.ts` from `pipeWebBody` to `pipeResponseBody`, so task 10.2 can delete `pipeWebBody`.
  - Verification: `npm run test:file -- apps/chat-api/src/files/tests/files.controller.download.spec.ts`, `npm run test:file -- apps/chat-api/src/common/utils/tests/stream.spec.ts`, `npm run test:file -- apps/chat-api/src/app/tests/response-compression.spec.ts`, `npm exec nx build chat-api`
- [x] 6.2 Migrate the project downloads in `projects/projects.controller.ts` and the skill downloads in `skills/skills.controller.ts`, dropping their `toHttpResponse` wraps. Replace their `req.on('close', abort)` calls (4 in skills, 1 in projects) with `watchRequestClose`, disposing in `finally`.
  - Verification: `npm run test:file -- apps/chat-api/src/projects/tests/projects.controller.spec.ts`, `npm run test:file -- apps/chat-api/src/skills/tests/skills.controller.spec.ts`
- [x] 6.3 Migrate the complete-body handlers `themes/theme-asset.controller.ts` (`response.send(asset.body)`), `content-sources/content-sources.controller.ts` (`res.send(asset.bytes)`) and `toolsets/mcp-app.controller.ts` (`res.set(headers)` + `res.send(body)`) to a bare `@Res() res: HttpResponse` with the header operations (`res.set(headers)` → `setResponseHeaders`) and `sendResponseBody`, never `pipeResponseBody` (D5). Keep every header they set today, and drop the `toHttpResponse` wraps. Other methods of the same controllers keep their disconnect handling unchanged.
  - Verification: the 1.8 parity cases unchanged. `npm run test:file -- apps/chat-api/src/themes/tests/theme-asset.controller.spec.ts`, `npm run test:file -- apps/chat-api/src/content-sources/tests/content-sources.controller.spec.ts`, `npm run test:file -- apps/chat-api/src/toolsets/tests/mcp-app.controller.integration.spec.ts`
- [x] 6.4 Migrate `deployment-route/deployment-route.controller.ts`: `getRouteParams`, `getRequestBody`, and `sendResponseBody` for the buffered `arrayBuffer()` body. Migrate `custom-api/custom-api-request.ts` and `custom-api/custom-api.controller.ts`: `getRequestBody`, `isJsonRequest`, `getRequestQuery`.
  - Verification: `npm run test:file -- apps/chat-api/src/deployment-route/tests/deployment-route.controller.spec.ts`, `npm run test:file -- apps/chat-api/src/custom-api/tests/custom-api-request.spec.ts`, `npm run test:file -- apps/chat-api/src/custom-api/tests/custom-api.controller.spec.ts`
- [x] 6.5 Slice gate: `npm run verify:changed`

## 7. Complete-body handlers

- [x] 7.1 Migrate `ThemeController.getThemeIcon` (`themes/theme.controller.ts`) and `FilesController.getHtmlPreviewFrame` (`files/files.controller.ts`) to a bare `@Res() res: HttpResponse` with `setResponseHeader`/`removeResponseHeader` + `sendResponseBody`, dropping their `toHttpResponse` wraps (the header helpers were retyped in task 6.1). Do not convert them to returned values (D5).
  - Verification: the 1.8 parity cases unchanged. `npm run test:file -- apps/chat-api/src/themes/tests/theme.controller.spec.ts`, `npm run test:file -- apps/chat-api/src/files/tests/files.controller.download.spec.ts`
- [x] 7.2 Migrate `celebrations/celebrations.controller.ts` and `celebrations/response-encoding.ts` (`sendCelebrationResponse`) onto the header and `sendResponseBody` operations.
  - Verification: `npm run test:file -- apps/chat-api/src/celebrations/tests/celebrations.controller.spec.ts`
- [x] 7.3 Slice gate: `npm run verify:changed`

## 8. Remaining controllers and cross-cutting readers

- [x] 8.1 Migrate `metadata-generation/metadata-generation.controller.ts` (2 calls) and `text-refinement/text-refinement.controller.ts` (1 call) from `createDisconnectSignal` to `watchResponseDisconnect`, keeping `runWithDeadline`, and retype them.
  - Verification: `npm run test:file -- apps/chat-api/src/text-refinement/tests/text-refinement.controller.spec.ts`, `npm run test:file -- apps/chat-api/src/text-refinement/tests/text-refinement.controller.integration.spec.ts`, `npm run test:file -- apps/chat-api/src/metadata-generation/tests/metadata-generation.description.integration.spec.ts`, `npm run test:file -- apps/chat-api/src/metadata-generation/tests/metadata-generation.icon.integration.spec.ts`. Add a case to the text-refinement integration spec that closing the connection aborts the upstream request
- [x] 8.2 Retype every remaining `@Req()` and passthrough `@Res()` controller to `HttpRequest`/`HttpResponse`, updating their spec mocks: `app-config/app-config.controller.ts`, `application-schemas/application-schemas.controller.ts`, `applications/applications.controller.ts`, `chat/chat.controller.ts`, `consent/consent.controller.ts`, `conversations/conversation.controller.ts`, `conversations/conversation-publish.controller.ts`, `conversations/conversation-publish-dependencies.controller.ts`, `deployments/deployments.controller.ts`, `deployments/user-limits.controller.ts`, `external-services/external-services.controller.ts`, `models/models.controller.ts`, `models/catalog/model-catalog.controller.ts`, `offline-credentials/offline-credentials.controller.ts`, `org-units/org-units.controller.ts`, `prompts/prompt.controller.ts`, `publish/publish.controller.ts`, `publish/publish-dependencies.controller.ts`, `publish/publish-rules.controller.ts`, `rate/rate.controller.ts`, `scheduled-tasks/scheduled-tasks.controller.ts`, `share/share.controller.ts`, `toolsets/toolsets.controller.ts`, `transcription/transcription.controller.ts`, `usage-history/user-usage-history.controller.ts`, `usage-history/user-usage-sessions.controller.ts`, `usage-history/user-usage-totals.controller.ts`, `user-budgets/user-budgets.controller.ts` and `user-config/user-config.controller.ts`. Change only parameter types, `req.*`/`res.*` accesses and helper calls that take Express types; touch nothing else in these files.
  - Verification: the `tests/*.controller*.spec.ts` of each touched folder, run with `npm run test:file -- <path>`
- [x] 8.3 Retype `app-config/feature-flags/feature.guard.ts` to `HttpRequest`. Move `common/interceptors/metrics.interceptor.ts` to `resolveRouteTemplate` from `http/index.ts` and `getResponseStatus`. Move `common/filters/traceparent-error.filter.ts` to `isResponseHeadersSent` and `sendResponseJson`.
  - Verification: `npm run test:file -- apps/chat-api/src/common/filters/tests/traceparent-error.filter.spec.ts`, `npm run test:file -- apps/chat-api/src/common/interceptors/tests/metrics.interceptor.spec.ts`, `npm run test:file -- apps/chat-api/src/app-config/tests/feature-flags/feature.guard.spec.ts`
- [x] 8.4 Retype `config/cors.ts` to `CorsOptionsDelegate<HttpRequest>` with `getRequestPath`. It has no spec today, so add `config/tests/cors.spec.ts` pinning `isCorsDeniedPath` and the delegate for an allowed origin, a denied path with a query string, and a missing `Origin`.
  - Verification: `npm run test:file -- apps/chat-api/src/config/tests/cors.spec.ts`
- [x] 8.5 Slice gate: `npm run verify:changed`

## 9. Bootstrap middleware and telemetry

- [x] 9.1 Retype `telemetry/request-timing.ts` and `telemetry/traceparent.middleware.ts` to Node `IncomingMessage`/`ServerResponse`. Point them and `telemetry/http-lifecycle-listener.ts` at `resolveRouteTemplate` from `http/index.ts`.
  - Verification: `npm run test:file -- apps/chat-api/src/telemetry/tests/request-timing.spec.ts`, `npm run test:file -- apps/chat-api/src/telemetry/tests/request-timing.integration.spec.ts`, `npm run test:file -- apps/chat-api/src/telemetry/tests/traceparent.middleware.spec.ts`, `npm run test:file -- apps/chat-api/src/telemetry/tests/http-lifecycle.integration.spec.ts`, `npm run test:file -- apps/chat-api/src/telemetry/tests/http-lifecycle-metrics.spec.ts`
- [x] 9.2 Move the inline Permissions-Policy middleware of `bootstrap.ts` into a named factory in `http/express/middleware.ts`, next to the legacy-cookie factory from task 2.1. `attachHttpLifecycleListener` stays the first registration. The `main.ts` import-order comment and the `bootstrap.ts` header comment stay accurate.
  - Verification: `npm run test:file -- apps/chat-api/src/app/tests/static-assets.spec.ts`, `npm run test:file -- apps/chat-api/src/app/tests/response-compression.spec.ts`, `npm exec nx build chat-api`
- [x] 9.3 Slice gate: `npm run verify:changed`

## 10. Cleanup and lint guard

- [x] 10.1 Before removing anything, grep `apps/chat-api/src` (production code, specs and fixtures) for every import of `startSseResponse`, `writeSseChunk`, `waitForDrain`, `releaseSseResponse`, `createSseSink` from `common/utils/sse`, `resolveRouteTemplate` from `telemetry/http-metrics`, `createDisconnectSignal`, `pipeWebBody`, `watchClientDisconnect` and the old `closeConnectionAfterResponse`, and check production domain code for direct imports into `http/express/`, including `toHttpResponse`. Keep the public re-exports in `http/index.ts` and the test and edge exemptions in D8. Migrate any remaining consumer before continuing. Then remove the temporary `createSseSink` compatibility function and the re-exports of the SSE helpers from `common/utils/sse.ts`, which must no longer import `express` (delta `chat-api-code-conventions`), and `resolveRouteTemplate` from `telemetry/http-metrics.ts`.
  - Verification: `npm run test:file -- apps/chat-api/src/http/express/tests/express-sse-sink.spec.ts`, `npm run test:file -- apps/chat-api/src/telemetry/tests/http-metrics.spec.ts`
- [x] 10.2 Delete the Express helpers that no longer have callers: `createDisconnectSignal` (keep `runWithDeadline`) in `common/utils/request-abort.ts`; `pipeWebBody` in `common/utils/stream.ts` (keep `readableFromWeb` if still used); `watchClientDisconnect` and `closeConnectionAfterResponse` in `files/upload/streamed-upload-request.ts`. Move remaining helper-level tests to `http/express/tests/` before removing duplicate cases. Keep the end-to-end HTTP assertions for raw uploads and compressed responses in their original suites.
  - Verification: `npm run test:file -- apps/chat-api/src/common/utils/tests/request-abort.spec.ts`, `npm run test:file -- apps/chat-api/src/common/utils/tests/stream.spec.ts`
- [x] 10.3 Delete `auth/session/express.d.ts`. Every reader of `user`/`authSource` is on `HttpRequest` by now.
  - Verification: `npm exec nx build chat-api`, `npm exec nx test chat-api`
- [x] 10.4 In `apps/chat-api/eslint.config.mjs`, extract the current `no-restricted-syntax` entries into `PRODUCTION_SYNTAX_RESTRICTIONS`, then add the D8 block on `src/**/*.ts`. It ignores specs, `tests/`, `bootstrap.ts`, `http/express/**` and the three `app/` modules, and sets:
  - `@typescript-eslint/no-restricted-imports` for `express`, `express-serve-static-core`, `multer`, `cookie-parser`, `compression` and `@nestjs/platform-express`, plus `patterns` banning any relative import into `http/express/` (domains import only `http/index.ts`);
  - `no-restricted-syntax` keeps `PRODUCTION_SYNTAX_RESTRICTIONS` and checks qualified names, heritage clauses, dynamic imports and inline import types for references to the adapter.

  Each message names the `http/` replacement.
  - Verification: `npm exec nx lint chat-api` passes. A grep for the banned imports in production code outside the edge returns nothing
- [x] 10.5 Add `tools/chat-api-http-boundary.spec.mjs`, modelled on `tools/module-boundaries.spec.mjs`, and append it to the `lint:boundaries:test` script in `package.json`. Positive fixtures in a domain file: each banned import, `Express.Multer.File`, `Express.Locals`, `import { toHttpResponse } from '../http/express/express-bridge'` and an import of `../http/express/express-response`. Negative fixtures: the same code under `src/http/express/`, in `src/bootstrap.ts` and in a `*.spec.ts`, and a domain file importing `../http`. Also check that a raw `logger.error(err.message)` and an `as string` still fail in a domain file.
  - Verification: `npm run lint:boundaries:test`
- [x] 10.6 Slice gate: `npm run verify:changed`

## 11. Docs

- [x] 11.1 `apps/chat-api/AGENTS.md`: replace the `@Res()` guidance and the `ThemeController` example with the D5 policy (`@Res() res: HttpResponse` + `setResponseHeader` + `sendResponseBody`), and add an "HTTP adapter boundary" section pointing to `src/http/` and the connection operations.
- [x] 11.2 `apps/chat-api/README.md`: update the bootstrap and HTTP-lifecycle passages that name Express. `docs/architecture.md`: describe the edge (`bootstrap.ts`, `src/http/express/`, the `app/` serving modules) where it mentions Express. `docs/observability.md`: name where `http.route` is resolved.
- [x] 11.3 Run `npm run validate:docs` and `npm run validate:specs`.

## 12. Close-out

- [x] 12.1 `npm run openapi && npm run openapi:check`: no diff in `libs/chat-api-client/openapi.json` or the generated client.
- [x] 12.2 Run `npm run verify:full` and `npm exec nx build chat-api` on the final tree, including cleanup and the lint guard.
