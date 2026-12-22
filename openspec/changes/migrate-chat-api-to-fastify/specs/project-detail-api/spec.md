## MODIFIED Requirements

### Requirement: Per-project endpoints are flag-gated and address a project by its encoded DIAL id

`ProjectsController` (`apps/chat-api/src/projects/projects.controller.ts`) SHALL add seven handlers under its existing class-level `@UseGuards(FeatureGuard)` + `@RequireFeature(FeatureKey.ProjectsEnabled)`:

| Method and path | Handler / `operationId` |
| --- | --- |
| `GET /api/v1/projects/:id` | `getProject` |
| `GET /api/v1/projects/:id/files/:fileName` | `downloadProjectFile` |
| `GET /api/v1/projects/:id/artifacts` | `listProjectArtifacts` |
| `GET /api/v1/projects/:id/artifacts/:fileName` | `downloadProjectArtifact` |
| `GET /api/v1/projects/:id/archive` | `downloadProject` |
| `PUT /api/v1/projects/:id` | `updateProject` |
| `DELETE /api/v1/projects/:id` | `deleteProject` |

**The `:id` parameter.** `:id` is the full DIAL id `projects/{bucket}/{path…}`, URL-encoded into one path segment, as `publish.controller.ts` takes `:entityId`.

- `ProjectIdParamDto` SHALL validate it with `@Matches(/^projects\/[^/\s]+\/[^\r\n]+$/)` and a check that rejects:
  - an empty, `.` or `..` segment;
  - a control character;
  - a trailing `/`.
- The bucket and path are parsed from `:id`, never from the session. Core authorizes every call with the caller's token.

**The `:fileName` parameter of a context file.** `ProjectFileParamDto.fileName` SHALL be validated with `IsDialEntityName` (`apps/chat-api/src/common/validators/dial-entity-name.validator.ts`), the rule create applies to context file names. A context file is always one segment directly under `context/`.

**The `:fileName` parameter of an output.** `ProjectArtifactParamDto.fileName` (`apps/chat-api/src/projects/dto/project-id-param.dto.ts`) is a path relative to `artifacts/`, URL-encoded into one path segment as `:id` is. The HTTP adapter's router decodes it once, as Express did before the switch to Fastify (`chat-api-fastify-adapter`, "Query strings and path parameters decode as Express decodes them"), so `run-1%2Fdata.csv` arrives as `run-1/data.csv`. It SHALL be validated with `@IsString()` and `@IsSafeDialRelativePath()`, which:

- splits the value on `/` and requires every segment to pass `isSafeDialPathSegment`, the stored-path rule. A segment therefore SHALL NOT be empty, `.`, `..` or another reserved name, and SHALL NOT contain `\`, `%`, a control or a bidi character. An empty segment also covers a leading `/`, a trailing `/` and `//`;
- caps each segment at `DIAL_PATH_SEGMENT_MAX_BYTES` (1,024) UTF-8 bytes and the whole path at 4,096.

The stored-path rule replaces `IsDialEntityName` here because outputs are written by agents, not typed by users. It accepts every name the entity-name rule accepts.

Every Core call sends `getBearerAuthHeaders(accessToken)` and goes through `DialClientService.client`.

**Feature flag:** `features.projectsEnabled` (env `PROJECTS_ENABLED`, roles `PROJECTS_ENABLED_ROLES`). **RTL impact:** none, this is a backend surface. **i18n impact:** none.

#### Scenario: Flag off rejects every per-project route

- **WHEN** `PROJECTS_ENABLED` is unset and an authenticated user calls any of the seven routes
- **THEN** `FeatureGuard` answers `403` and no DIAL Core call is made

#### Scenario: Path traversal in the id is rejected

- **WHEN** `GET /api/v1/projects/projects%2Fa1b2c3%2F..%2Fother` is called
- **THEN** the response is `400`, and no DIAL Core call is made

#### Scenario: Path traversal in the file name is rejected

- **WHEN** `GET /api/v1/projects/projects%2Fa1b2c3%2Fq4/files/..%2F..%2Fsecret` is called
- **THEN** the response is `400`, and no DIAL Core call is made

#### Scenario: Path traversal in the artifact name is rejected

- **WHEN** `GET /api/v1/projects/projects%2Fa1b2c3%2Fq4/artifacts/..%2Fcontext%2Ftickets.csv` or `…/artifacts/run-1%2F..%2Fx` is called
- **THEN** the response is `400`, and no DIAL Core call is made

#### Scenario: Malformed artifact paths are rejected

- **WHEN** `:fileName` decodes to `/report.pdf`, `run-1/`, `run-1//data.csv`, `run-1\data.csv` or `report%20v2.md`
- **THEN** the response is `400`, and no DIAL Core call is made

#### Scenario: Foreign prefix is rejected

- **WHEN** `:id` decodes to `skills/a1b2c3/q4`
- **THEN** the response is `400`
