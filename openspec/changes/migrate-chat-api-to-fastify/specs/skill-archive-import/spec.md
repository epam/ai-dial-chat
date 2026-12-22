## MODIFIED Requirements

### Requirement: `SKILL_ARCHIVE_UPLOAD_MAX_BYTES` environment configuration

The system SHALL define `SKILL_ARCHIVE_UPLOAD_MAX_BYTES` as a validated (`@IsInt() @Min(1)`), optional environment variable in `EnvironmentVariables` (`apps/chat-api/src/config/environment.config.ts`), with a documented default of `20971520` (20 MiB), enforced by the route-scoped `SkillArchiveUploadInterceptor` (streamed disk staging with `@fastify/multipart`, `413` when the size limit is exceeded). The variable SHALL be distinct from the retired `SKILL_UPLOAD_MAX_BYTES` and from the existing decompressed-content limits (`SKILL_UPLOAD_MAX_FILES`, `SKILL_FILE_UPLOAD_MAX_BYTES`, `SKILL_UPLOAD_MAX_TOTAL_BYTES`). The variable and its default SHALL be documented in `apps/chat-api/README.md` and present in `apps/chat-api/.env.template`.

#### Scenario: Default applies when unset
- **WHEN** `SKILL_ARCHIVE_UPLOAD_MAX_BYTES` is not set in the environment
- **THEN** the system uses its documented default compressed-ingress limit

#### Scenario: Configured value overrides the default
- **WHEN** `SKILL_ARCHIVE_UPLOAD_MAX_BYTES` is set to a valid positive integer
- **THEN** the system enforces that value as the maximum accepted compressed archive size
