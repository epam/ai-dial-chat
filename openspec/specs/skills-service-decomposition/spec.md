# skills-service-decomposition Specification

## Purpose
TBD - created by archiving change add-skills-bff-api. Update Purpose after archive.
## Requirements
### Requirement: Skills domain service ownership map
The skills domain SHALL be decomposed into focused injectable services plus a thin facade, each owning a disjoint set of responsibilities, mirroring `deployments-toolsets-service-decomposition`.

- `SkillsListingService` SHALL own `listSkills`, `listCatalogSkills`, `listSkillFiles`, `getSkillMetadata`, pagination forwarding, mapping DIAL Core `MetadataBase` into BFF DTOs, and normalization/rejection of malformed upstream metadata.
- `SkillsLookupService` SHALL own resolving one skill from a `skills/{bucket}/{path}` resource URL into a normalized single-skill DTO for the post-share-accept-invitation lookup path, mirroring `DeploymentsLookupService.resolveDeploymentItem`.
- `SkillsPackageService` SHALL own validating a create/update request's `filePaths`/`files` parity, per-path safety/reservation/duplicate/not-`SKILL.md` rules, file-count/per-file/total-size limits against real received byte lengths, and building the outbound per-file `FormData` (`skillManifest` → a `SKILL.md` part, each supporting file → its own part) DIAL Core's whole-skill write operation requires. It never constructs, receives, or forwards a ZIP. It has no controller-facing operation of its own and is not exported by `SkillsModule`.
- `SkillsUploadService` SHALL own `createSkill`, `updateSkill`, `uploadSkillFile`, delegating package validation/multipart construction to `SkillsPackageService`, choosing which conditional header to send (`If-None-Match: '*'` for create, the caller's concrete `If-Match` for update — never both), translating a create-attempt's upstream `412` to `409 Conflict`, and returning new aggregate ETags. Rejecting an update with no `If-Match` as `428` before calling DIAL Core is done by `SkillsController` itself, before it reaches the facade.
- `SkillsDownloadService` SHALL own `downloadSkill`, `downloadSkillFile`, upstream stream acquisition, safe response-header forwarding, cancellation on client disconnect, and grouping-folder-download rejection.
- `SkillsMutationService` SHALL own `deleteSkill`, `deleteSkillFile`, `createSkillGroupingFolder`, `deleteSkillGroupingFolder`, `If-Match` forwarding where supported, non-empty-folder conflict mapping, precondition-failure mapping, and mutation ETags.
- `SkillsImportService` (`apps/chat-api/src/skills/import/skills-import.service.ts`) SHALL own `importSkillArchive`: it picks `SkillsArchiveExtractionService` (ZIP extraction) or `SkillsManifestImportService` (standalone `SKILL.md`) and hands the result to the unmodified `SkillsUploadService.createSkill`. `SkillArchiveUploadInterceptor` bounds the import upload; none of these four is exported by `SkillsModule`.
- `SkillsService` SHALL act as a facade that delegates every public method to exactly one of the services above via bound-property delegation, contains no SDK calls, no DTO mapping, no validation/streaming/multipart/ETag/error-mapping logic, and stays under 150 lines.

#### Scenario: Facade delegates a listing call
- **WHEN** `SkillsController` calls `SkillsService.listSkills(...)`
- **THEN** the facade delegates to `SkillsListingService.listSkills(...)` and returns its result unchanged

#### Scenario: Facade delegates a create call
- **WHEN** `SkillsController` calls `SkillsService.createSkill(...)`
- **THEN** the facade delegates to `SkillsUploadService.createSkill(...)` and returns its result unchanged

#### Scenario: Facade delegates an update call
- **WHEN** `SkillsController` calls `SkillsService.updateSkill(...)`
- **THEN** the facade delegates to `SkillsUploadService.updateSkill(...)` and returns its result unchanged

#### Scenario: Facade delegates a download call
- **WHEN** `SkillsController` calls `SkillsService.downloadSkill(...)`
- **THEN** the facade delegates to `SkillsDownloadService.downloadSkill(...)` and returns its result unchanged

#### Scenario: Facade delegates a mutation call
- **WHEN** `SkillsController` calls `SkillsService.deleteSkill(...)` or `SkillsService.createSkillGroupingFolder(...)`
- **THEN** the facade delegates to `SkillsMutationService`'s matching method and returns its result unchanged

#### Scenario: Facade never exposes SkillsLookupService
- **WHEN** any code needs `SkillsLookupService.resolveSkillItem`
- **THEN** it injects `SkillsLookupService` directly rather than calling through the `SkillsService` facade, because `resolveSkillItem` is intentionally not one of the facade's bound properties

#### Scenario: SkillsPackageService is used only by SkillsUploadService
- **WHEN** any code needs `filePaths`/`files` validation or outbound multipart construction
- **THEN** only `SkillsUploadService` injects `SkillsPackageService` — it is not bound on the `SkillsService` facade and no other domain injects it (the import path reuses it only indirectly, through `SkillsUploadService.createSkill`)

### Requirement: No dedicated grouping-folder service
Grouping-folder creation and deletion SHALL be owned by `SkillsMutationService`, not a separate service, because they share no state, cache, or additional dependency with the domain's other structural mutations.

#### Scenario: Grouping-folder mutations live in SkillsMutationService
- **WHEN** `createSkillGroupingFolder` or `deleteSkillGroupingFolder` is implemented
- **THEN** the implementation lives in `apps/chat-api/src/skills/mutation/skills-mutation.service.ts`, not a separate `skills/grouping-folder/` sub-service

### Requirement: Cross-domain dependencies use the narrowest exported service
Other domains that need a skills capability SHALL inject the narrowest focused skills service that satisfies their need, never the full `SkillsService` facade, mirroring `ToolsetsListingService`'s direct dependency on `DeploymentsDetailsService`.

`SkillsModule` SHALL export `SkillsService` and `SkillsLookupService` only — not `SkillsListingService`, `SkillsUploadService`, `SkillsDownloadService`, or `SkillsMutationService` — since no verified cross-domain consumer needs them directly.

No skills sub-service SHALL inject `ShareService`, `ShareInvitationService`, `ShareManagementService`, or `PublishService`. No `forwardRef` SHALL be introduced between the skills domain and any other domain.

#### Scenario: ShareInvitationService depends on SkillsLookupService directly
- **WHEN** `ShareInvitationService.acceptInvitation` (`apps/chat-api/src/share/invitation/share-invitation.service.ts`) needs to resolve a just-accepted shared skill into a summary DTO
- **THEN** `ShareModule` imports `SkillsModule` and `ShareInvitationService` injects `SkillsLookupService` directly, not `SkillsService`

#### Scenario: PublishService has no skills dependency
- **WHEN** `PublishService` is constructed
- **THEN** it does not inject any skills service — no verified consumer need exists for publish to look up skill details in this change

### Requirement: Module composition
`SkillsModule` SHALL explicitly register `SkillsController` as its controller and `SkillsService`, `SkillsListingService`, `SkillsLookupService`, `SkillsPackageService`, `SkillsDownloadService`, `SkillsUploadService`, `SkillsMutationService`, `SkillArchiveUploadInterceptor`, `SkillsArchiveExtractionService`, `SkillsManifestImportService`, and `SkillsImportService` as providers. It SHALL configure skill multipart uploads through `MemoryUploadModule.registerAsync` from `apps/chat-api/src/http/`, passing a `ConfigService`-backed factory that returns only the limits. `fileSize` and `fieldSize` SHALL be set to `SKILL_FILE_UPLOAD_MAX_BYTES` (default 1048576), and `files` SHALL be set to `SKILL_UPLOAD_MAX_FILES` (default 100). The adapter SHALL supply `memoryStorage()` and these limits through NestJS's `MulterModule.registerAsync`. Only skill create, update and single-file upload SHALL use `MemoryFilesUploadInterceptor()` and `MemoryFileUploadInterceptor('file')`, which delegate to NestJS's `AnyFilesInterceptor()` and `FileInterceptor('file')`, so NestJS's default limits, prototype-poisoning rejection, error mapping and cleanup keep applying. `POST /api/v1/skills/import` SHALL keep disk staging through `SkillArchiveUploadInterceptor`. No file under `apps/chat-api/src/skills/` SHALL import `@nestjs/platform-express` or `multer`. `SkillsModule` SHALL be registered in `apps/chat-api/src/app/app.module.ts`.

#### Scenario: SkillsModule is registered in AppModule
- **WHEN** `AppModule`'s `imports` array is inspected
- **THEN** it includes `SkillsModule`, matching every other business domain module

#### Scenario: SkillsPackageService is registered but not exported
- **WHEN** `SkillsModule`'s provider/export lists are inspected
- **THEN** `SkillsPackageService` is a provider but is absent from `SkillsModule`'s `exports` array

#### Scenario: Skill uploads keep NestJS's multipart guarantees through the adapter
- **WHEN** `SkillsModule`'s `imports` array is inspected
- **THEN** it uses `MemoryUploadModule.registerAsync(...)` with a limits-only factory, and the adapter supplies memory storage through NestJS
- **AND** a skill create request with more files than `SKILL_UPLOAD_MAX_FILES`, a file larger than `SKILL_FILE_UPLOAD_MAX_BYTES`, more than 1000 parts, or a field named `__proto__[x]` is rejected with the same status and message as before this change

### Requirement: Skills domain has no pre-split baseline to preserve
Unlike `deployments-toolsets-service-decomposition` (a refactor of an existing monolithic service with a pre-split baseline to preserve), the skills domain SHALL be authored directly as a facade-plus-focused-services domain with no pre-existing monolithic implementation to compare against.

#### Scenario: No pre-split baseline exists
- **WHEN** this change is implemented
- **THEN** `SkillsService` is authored directly as a facade from the first commit — there is no intermediate monolithic `SkillsService` that is later split

