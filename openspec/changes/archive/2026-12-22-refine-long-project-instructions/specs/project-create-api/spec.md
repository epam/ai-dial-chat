## MODIFIED Requirements

### Requirement: POST /api/v1/projects creates a project in the caller's bucket

The BFF SHALL expose `POST /api/v1/projects` on `ProjectsController` (`apps/chat-api/src/projects/projects.controller.ts`):

- The handler is `createProject`, with OpenAPI `operationId: 'createProject'`, `@HttpCode(201)` and `@ApiConsumes('multipart/form-data')`.
- It inherits the controller-level `FeatureGuard` + `@RequireFeature(FeatureKey.ProjectsEnabled)`.
- It reads `{ at, bucket }` from the `SessionUser` and always creates the project at the root of that bucket, at `projects/{bucket}/{name}`. The request has no bucket or path field.
- The controller stays thin. It aborts the upstream call when the request emits `close`, the way `SkillsController.createSkill` does, and it delegates to `ProjectsService.createProject`.

The request is `multipart/form-data`, validated by `CreateProjectDto`, which uses `class-validator` + `@ApiProperty` on every field:

| Field | Required | Rule |
| --- | --- | --- |
| `name` | yes | the project-name rule in "Project names are validated with the DIAL entity-name allowlist" |
| `description` | no | string, at most 4,000 code points, defaults to `''` |
| `instructions` | no | string, at most `PROJECT_INSTRUCTIONS_MAX_LENGTH` Unicode code points (default 32,000), defaults to `''` |
| `fileNames` | no | a JSON-encoded array of strings, positionally paired with the repeated `files` parts, defaults to `'[]'` |
| `files` | no | the repeated binary parts. They are read by `ProjectContextUploadInterceptor`, not modelled on the DTO |

Unknown fields are rejected by the global `ValidationPipe` (`forbidNonWhitelisted`). `fileNames` is authoritative for each file's name. A part's own multipart `filename` is never used, because browsers and parsers can mangle non-ASCII and separator characters. This is the same reason `CreateSkillDto.filePaths` exists.

A success returns `201` with `CreateProjectResponseDto` (`id`, `name`, `bucket`, `path`, optional `etag`) and `Cache-Control: no-store`.

Example request (multipart parts shown as fields):

```text
name=Q4 launch
description=Bundles the Q4 support tickets and survey results.
instructions=## Approach\nExplain your reasoning step by step.
fileNames=["tickets.csv","survey.xlsx"]
files=<tickets.csv bytes>
files=<survey.xlsx bytes>
```

Example response:

```json
{
  "id": "projects/a1b2c3/Q4 launch",
  "name": "Q4 launch",
  "bucket": "a1b2c3",
  "path": "Q4 launch",
  "etag": "9f2c0e1d"
}
```

**Feature flag:** `projectsEnabled` (`PROJECTS_ENABLED`, roles via `PROJECTS_ENABLED_ROLES`). **Authorization:** any authenticated session user for whom the flag resolves `true`. No other role is required. The write uses the caller's own token, so Core's bucket permissions apply. **Cache:** none. The #9596 listing is uncached, so there is nothing to invalidate.

#### Scenario: Name-only create

- **WHEN** an authenticated user with the flag on posts `name=Handbook` and nothing else
- **THEN** the BFF calls `uploadProjectFolder(bucket, 'Handbook', …)` once with a single `PROJECT.md` part, and responds `201` with `{ id: 'projects/{bucket}/Handbook', name: 'Handbook', bucket, path: 'Handbook' }`

#### Scenario: Full create stores every field and file

- **WHEN** the user posts a name, a description, instructions, `fileNames=["tickets.csv"]` and one `files` part
- **THEN** the single upstream call carries `PROJECT.md` and `context/tickets.csv` with the exact received bytes, and a following `GET /api/v1/projects` lists the project as a personal project

#### Scenario: Flag off

- **WHEN** `projectsEnabled` resolves `false` for the caller
- **THEN** `FeatureGuard` responds `403` and DIAL Core is never called

#### Scenario: Unauthenticated

- **WHEN** the request has no valid session
- **THEN** the response is `401` and DIAL Core is never called

### Requirement: Project limits are environment-configured and validated at boot

`EnvironmentVariables` (`apps/chat-api/src/config/environment.config.ts`) SHALL declare the following environment variables:

- `PROJECT_INSTRUCTIONS_MAX_LENGTH` is an integer from 1 to 100000 with default 32000. The service SHALL publish it as `config.projectInstructionsMaxLength` and enforce it on create, edit and instructions refinement.
- `PROJECT_CONTEXT_MAX_FILES`: a positive integer, default `100`. The count is published as `config.projectContextMaxFiles`.
- `PROJECT_ARCHIVE_READ_MAX_BYTES`: a positive integer, default `67108864`. It must exceed the total context budget by at least 1 MiB.
- `PROJECT_CONTEXT_FILE_MAX_BYTES`: a positive integer, default `5242880` (5 MiB, DIAL Core's built-in per-file limit for projects).
- `PROJECT_CONTEXT_TOTAL_MAX_BYTES`: a positive integer, default `66060288` (63 MiB, 1 MiB below DIAL Core's built-in 64 MiB project limit, which leaves room for `PROJECT.md`). It must be at least `PROJECT_CONTEXT_FILE_MAX_BYTES`, or boot fails.
- `PROJECT_CONTEXT_ALLOWED_EXTENSIONS`: a comma-separated list, trimmed, lower-cased, with any leading `.` stripped and empty entries dropped. Each entry must match `^[a-z0-9]{1,16}$`, or boot fails. Unset or empty means `['csv', 'pdf', 'xlsx']`.

The settings are listed in `apps/chat-api/.env.template` and `apps/chat-api/README.md`. The README notes that operators must keep them at or below Core's `complexResource.types.projects` limits (built-in: 5 MiB per file and 64 MiB total).

#### Scenario: Defaults

- **WHEN** none of the project variables is set
- **THEN** the BFF accepts `.csv`, `.pdf` and `.xlsx` files up to 5 MiB each and 63 MiB in total

#### Scenario: Invalid extension list fails boot

- **WHEN** `PROJECT_CONTEXT_ALLOWED_EXTENSIONS=csv,../exe`
- **THEN** environment validation fails at startup and names the variable
