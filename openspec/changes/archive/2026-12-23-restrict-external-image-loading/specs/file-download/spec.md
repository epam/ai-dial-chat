## MODIFIED Requirements

### Requirement: Download file from DIAL Core via BFF
The system SHALL expose `GET /api/v1/files/download` accepting `bucket` and `path` query parameters, validate all inputs, proxy the request to DIAL Core `GET /v1/files/{bucket}/{path}` under the authenticated user's session, and stream the binary response back to the browser.

The handler SHALL forward an explicit allowlist of safe response headers from the DIAL Core response: `content-type`, `content-disposition`, `content-length`. All other DIAL Core headers SHALL be stripped. The allowlist is `SAFE_DOWNLOAD_HEADERS` in `apps/chat-api/src/files/download/files-download.service.ts`. When the forwarded `content-type` starts with `text/html` (HTML previews load this route via `src=`), the handler SHALL additionally set its own `Content-Security-Policy` from `createHtmlPreviewCspHeader` using the configured frame ancestors, content image origins and optional reporting URL, remove any `Content-Security-Policy-Report-Only`, and rewrite a leading `attachment` in `Content-Disposition` to `inline`. When the forwarded `content-type` is an XML document type that runs script (`image/svg+xml`, `application/xhtml+xml`, any other `+xml` subtype, `text/xml`, `application/xml`; matched case-insensitively, ignoring parameters), the handler SHALL instead set `Content-Security-Policy` to `SVG_CONTENT_SECURITY_POLICY` (`apps/chat-api/src/common/utils/svg-content-security-policy.ts`, which carries the `sandbox` directive) and remove any `Content-Security-Policy-Report-Only`, so a script inside an uploaded SVG never runs on the chat origin; rendering through `<img>` is unaffected. The project file/output download route (`ProjectsController.streamDownload`) and `GET /api/v1/skills/files/download` apply the same XML rule. The endpoint SHALL not buffer the response body — it SHALL pipe the DIAL Core `fetch` response body stream directly to the response, through `pipeResponseBody` from `apps/chat-api/src/http/` on the controller's `HttpResponse`.

- **HTTP method**: `GET`
- **Route**: `/api/v1/files/download` (query-param shape chosen over path params; see design.md Decision 3)
- **operationId**: `downloadFile` → generated SDK method `filesApi.downloadFile(...)` / `filesApi.downloadFileRaw(...)`.
- **Response content-type**: `application/octet-stream` (or whatever DIAL Core returns, forwarded verbatim from the allowlist).

**Query parameters:**
| Parameter | Type   | Validation |
|-----------|--------|------------|
| `bucket`  | string | Required; `@Matches(BUCKET_NAME_PATTERN)` (`/^[\w.-]+$/`) |
| `path`    | string | Required; `@IsDialCorePath()` — must not start with `/`, have a `.`/`..` segment (raw or encoded), or contain a control character, `{`, `}`, `"` or `\`; `&`, `:`, `;`, `,`, `=` and a literal `%` are accepted |

**Success response (200):** Binary stream. Swagger annotated as `@ApiProduces('application/octet-stream')` with `@ApiResponse({ status: 200, description: 'Binary file content', schema: { type: 'string', format: 'binary' } })`.

**Error codes:** 400, 401, 403, 404, 429, 502, 503, 500.

**OpenAPI generator gap:** The generator emits `Blob | void` for binary responses, which loses stream semantics. The frontend wrapper (`createFilesApiClient`, re-exported through `files.api.ts`) SHALL use `filesApi.downloadFileRaw()` to obtain the raw `fetch` `Response` object, document this as a generator gap, and expose a typed helper. This pattern mirrors `auth.api.ts`:`getCurrentUserRaw()`.

#### Scenario: Successful file download
- **WHEN** an authenticated user sends `GET /api/v1/files/download?bucket=my-bucket&path=folder/file.pdf`
- **THEN** the system returns `200 OK` with the binary file content and the forwarded `Content-Type`, `Content-Disposition`, and `Content-Length` headers from DIAL Core

#### Scenario: Downloaded file headers forwarded correctly
- **WHEN** DIAL Core responds with `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="report.pdf"`, and `Content-Length: 204800`
- **THEN** the BFF response includes exactly those three headers and no additional DIAL Core headers (for a non-HTML `Content-Type`)

#### Scenario: SVG and other active XML downloads are sandboxed
- **WHEN** DIAL Core responds with `Content-Type: image/svg+xml` (or `application/xhtml+xml`, `text/xml`, `application/xml`)
- **THEN** the BFF response carries `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox`, no `Content-Security-Policy-Report-Only`, and the forwarded `Content-Type` unchanged

#### Scenario: Unauthenticated download attempt
- **WHEN** the request carries no valid session cookie
- **THEN** the system returns `401 Unauthorized` without forwarding the request to DIAL Core

#### Scenario: Invalid path — traversal attempt
- **WHEN** the `path` query parameter contains `..` or `%2E%2E`
- **THEN** the system returns `400 Bad Request` and does not forward the request to DIAL Core

#### Scenario: Invalid bucket format
- **WHEN** the `bucket` query parameter contains a slash or colon
- **THEN** the system returns `400 Bad Request`

#### Scenario: File not found in DIAL Core
- **WHEN** DIAL Core returns `404 Not Found`
- **THEN** the system returns `404 Not Found` to the browser

#### Scenario: User lacks permission for the file
- **WHEN** DIAL Core returns `403 Forbidden`
- **THEN** the system returns `403 Forbidden` to the browser

#### Scenario: DIAL Core rate-limits the request
- **WHEN** DIAL Core returns `429 Too Many Requests`
- **THEN** the system returns `429 Too Many Requests` to the browser

#### Scenario: DIAL Core download times out
- **WHEN** the fetch to DIAL Core exceeds `FILE_TRANSFER_TIMEOUT_MS`
- **THEN** the system aborts the connection and returns `503 Service Unavailable`

#### Scenario: Browser disconnects before the body is streamed
- **WHEN** the browser closes the connection before the DIAL Core body is piped (for example, an HTML preview iframe reloads)
- **THEN** the system destroys the response and cancels the DIAL Core body at once, releasing the upstream connection instead of holding it until `FILE_TRANSFER_TIMEOUT_MS`: `pipeResponseBody` (exported from `apps/chat-api/src/http/`, implemented under `apps/chat-api/src/http/express/`) destroys both ends when the pipe fails, as the former `pipeWebBody` did
- **AND** a late error on that body never becomes an uncaught `'error'` event, so the BFF process keeps running

#### Scenario: DIAL Core returns unexpected 5xx
- **WHEN** DIAL Core returns a 5xx response
- **THEN** the system logs the error and returns `502 Bad Gateway`

#### Scenario: HTML downloads use the content policy
- **WHEN** a file is served as `text/html; charset=utf-8` with an attachment disposition
- **THEN** the response uses the enforced preview policy from `chat-content-security-policy`, rewrites the disposition to inline and removes the report-only policy
- **AND** adding UI origins leaves this response and the separate XML sandbox unchanged
