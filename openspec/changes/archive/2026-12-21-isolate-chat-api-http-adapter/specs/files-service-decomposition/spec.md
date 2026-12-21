## MODIFIED Requirements

### Requirement: HTTP-agnostic archive download contract

`FilesArchiveDownloadService`'s public method for building a ZIP archive SHALL return a stream and header metadata (mirroring the existing `FilesDownloadService.downloadFile` → `{ stream, headers }` contract) rather than accepting a response object. `FilesController` SHALL be the only place in the files domain that writes a download route's response, and it SHALL do so through the HTTP response operations of `apps/chat-api/src/http/` on an `HttpResponse`, never through an Express `Response`.

#### Scenario: Archive download route pipes a returned stream

- **WHEN** `POST /api/v1/files/download-archive` is handled
- **THEN** `FilesController` calls the facade and receives a `{ stream, headers, abortOnDisconnect }` result. Through the response operations, it applies the headers, flushes them, aborts the archive when the response closes before it ends, and pipes the stream as the body. No `FilesService` or sub-service method receives `@Res()` as a parameter
- **AND** the response headers, the bytes and the disconnect behavior are the same as before this change

#### Scenario: No Express types in the service layer

- **WHEN** `apps/chat-api/src/files/**/*.service.ts` (excluding the controller) is searched for `express`/`Response`/`Request` imports
- **THEN** no matches are found
