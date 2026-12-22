## MODIFIED Requirements

### Requirement: Module composition
`SkillsModule` SHALL explicitly register `SkillsController` as its controller and `SkillsService`, `SkillsListingService`, `SkillsLookupService`, `SkillsPackageService`, `SkillsDownloadService`, `SkillsUploadService`, `SkillsMutationService`, `SkillArchiveUploadInterceptor`, `SkillsArchiveExtractionService`, `SkillsManifestImportService`, and `SkillsImportService` as providers. It SHALL configure skill multipart uploads through `MemoryUploadModule.registerAsync` from `apps/chat-api/src/http/`, passing a `ConfigService`-backed factory that returns only the limits. `fileSize` and `fieldSize` SHALL be set to `SKILL_FILE_UPLOAD_MAX_BYTES` (default 1048576), and `files` SHALL be set to `SKILL_UPLOAD_MAX_FILES` (default 100). The HTTP edge SHALL wrap Nest's Fastify `MultipartModule`, `AnyFilesInterceptor` and `FileInterceptor` backed by `@fastify/multipart`. Skills SHALL use `MemoryFilesUploadInterceptor()` and `MemoryFileUploadInterceptor('file')` for skill create, update and single-file upload only. Preserve field validation, bounded buffers, status and message mapping and cleanup as required by `chat-api-http-adapter-boundary`. `POST /api/v1/skills/import` SHALL keep disk staging through `SkillArchiveUploadInterceptor`. No file under `apps/chat-api/src/skills/` SHALL import `@nestjs/platform-express`, `@nestjs/platform-fastify`, `fastify` or `multer`. `SkillsModule` SHALL be registered in `apps/chat-api/src/app/app.module.ts`.

#### Scenario: SkillsModule is registered in AppModule
- **WHEN** `AppModule`'s `imports` array is inspected
- **THEN** it includes `SkillsModule`, matching every other business domain module

#### Scenario: SkillsPackageService is registered but not exported
- **WHEN** `SkillsModule`'s provider/export lists are inspected
- **THEN** `SkillsPackageService` is a provider but is absent from `SkillsModule`'s `exports` array

#### Scenario: Skill uploads keep NestJS's multipart guarantees through the adapter
- **WHEN** `SkillsModule`'s `imports` array is inspected
- **THEN** it uses `MemoryUploadModule.registerAsync(...)` with a limits-only factory, and the adapter bounds memory use while consuming native multipart streams
- **AND** a skill create request with more files than `SKILL_UPLOAD_MAX_FILES`, a file larger than `SKILL_FILE_UPLOAD_MAX_BYTES`, more than 1000 parts, or a field named `__proto__[x]` is rejected with the same status and message as before this change
