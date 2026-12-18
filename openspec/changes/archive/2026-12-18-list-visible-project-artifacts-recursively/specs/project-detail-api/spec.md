## MODIFIED Requirements

### Requirement: GET /api/v1/projects/:id/artifacts lists a project's outputs newest first

`ProjectsController` SHALL expose `listProjectArtifacts` at `GET /api/v1/projects/:id/artifacts`, with `Cache-Control: private, no-store`. The listing SHALL:

- request `GET {DIAL_CORE_URL}/v2/metadata/projects/{bucket}/{projectPath}/files/artifacts/?limit=1000&recursive=true` with the caller's credentials, following `nextToken` with `token` on subsequent pages until it is empty;
- return a flat list of files at every depth under the requested project's `artifacts/` subtree, keeping only entries with `nodeType === 'ITEM'` and a non-empty usable artifact-relative path; folder entries SHALL NOT be returned;
- exclude a file when any segment of its artifact-relative path starts with `.`, whether the segment names a folder or the file itself. This SHALL exclude dotfiles, `.dial_folder` markers, and files beneath hidden ancestors at any depth, but SHALL NOT exclude names merely containing a dot;
- return each retained file's basename in `name` and full artifact-relative identity in `path`, without the leading `artifacts/` or project locator, so a nested file has `name: 'report.pdf'` and `path: 'run-1/report.pdf'`;
- evaluate encoded upstream locators in their decoded path space, without decoding already-plain metadata again. Supplied locators outside the requested project's artifact subtree, malformed locators, and unsafe relative paths SHALL NOT expose a file through an unrelated basename fallback;
- resolve plain `parentPath` plus single-segment `name` against exactly `{projectPath}/files/artifacts/` in bucket-relative coordinates; preserve usable nested folders named `projects` or `artifacts` without guessing or removing scoped prefixes. Core-reserved segments such as `files` remain rejected by the existing safe-path validation, never retargeted;
- sort newest first by `updatedAt` (a missing one counts as `0`), then by the full relative `path`;
- return every retained item, without client pagination, because DIAL Core caps a project at 1,000 files. An empty page or a page whose entries are all excluded SHALL NOT terminate the listing while `nextToken` is present;
- answer an empty list when Core answers `404` (the project has no `artifacts/` folder yet), or when no visible files remain;
- retain existing upstream error mapping. A `403` in the caller's own bucket, which is Core masking a missing project, SHALL be reported as `404`.

Any caller who can read the project SHALL be able to call the endpoint. Core authorizes the listing with the caller's credentials, and no ownership check is added. The existing feature gate remains `features.projectsEnabled` (`PROJECTS_ENABLED` / `PROJECTS_ENABLED_ROLES`). Hidden-path exclusion is a listing rule, not a new access-control rule: it SHALL NOT delete stored artifacts or change authorized file downloads, project archive downloads, or save preservation.

No BFF cache SHALL be introduced, so a listing taken right after a write reflects it. Logs SHALL carry the count only, never file names or credentials; existing request metrics remain in place with no new analytics event. No new UI state, context, translation, or RTL behavior is introduced by this endpoint change.

The response contract SHALL remain `ProjectArtifactListResponseDto { items: ProjectArtifactItemDto[] }`, with `ProjectArtifactItemDto { name: string; path?: string; updatedAt?: number; author?: string }`. `name` SHALL be the basename and this BFF SHALL always emit `path` as the plain artifact-relative location. Optional `path` client typing supports older BFFs; coordinated consumers SHALL use `path ?? name` for identity. `updatedAt` remains in epoch milliseconds, and optional author/time fields SHALL be omitted when Core sends none. The declarations are in `apps/chat-api/src/projects/dto/project-artifact-list-response.dto.ts`.

Example request (no body or client query parameters):

```http
GET /api/v1/projects/projects%2Fa1b2c3%2Fq4-launch/artifacts HTTP/1.1
```

Example `200` response:

```json
{
  "items": [
    { "name": "summary.md", "path": "run-1/summary.md", "updatedAt": 1793606400000, "author": "Jane Doe" },
    { "name": "report.pdf", "path": "report.pdf", "updatedAt": 1793520000000, "author": "Jane Doe" }
  ]
}
```

Status codes SHALL remain:

| Status | When |
| --- | --- |
| `200` | Visible outputs, or an empty list when none are available. |
| `400` | Invalid `:id`. |
| `401` | No valid session. |
| `403` | The feature is off, or Core denied read access. |
| `404` | No such project. |
| `429` / `502` / `503` | Existing upstream failure mapping. |

**Generated-client impact:** the operationId and SDK method SHALL remain `listProjectArtifacts`; `ProjectsApi.listProjectArtifacts({ id })` SHALL remain the normal (non-`Raw`) JSON method. The request remains `ProjectIdParamDto`; the response remains `ProjectArtifactListResponseDto` / `ProjectArtifactItemDto`, with additive optional `path`. Generated descriptions SHALL document basename display and full identity. Existing configured clients and app server-api wrappers remain the entry points for consumers.

#### Scenario: Outputs are listed newest first

- **WHEN** Core lists `report.pdf` (`updatedAt` 100), `run-1/summary.md` (`updatedAt` 300) and `deck.pptx` (`updatedAt` 200) under `artifacts/`
- **THEN** the response paths are `run-1/summary.md`, `deck.pptx`, `report.pdf`, in that order, and names are `summary.md`, `deck.pptx`, `report.pdf`
- **AND** equal timestamps are ordered by the full relative path, with a missing timestamp counting as zero

#### Scenario: Visible nested files are listed but folder entries are not

- **WHEN** Core lists the file `report.pdf`, the folder `run-1/`, and the file `run-1/data.csv`
- **THEN** the response includes paths `report.pdf` and `run-1/data.csv` with names `report.pdf` and `data.csv`, but no folder entry
- **AND** the upstream request sends `limit=1000&recursive=true`

#### Scenario: Nested folders are not listed

- **WHEN** Core lists the item `report.pdf` and the folder `run-1/` under `artifacts/`
- **THEN** the response lists only `report.pdf`

#### Scenario: Hidden files and hidden ancestors are excluded at every depth

- **WHEN** the artifact subtree contains `.env`, `.dial_folder`, `.cache/report.pdf`, `run-1/.env`, `run-1/.cache/report.pdf`, and `run-1/report.v2.pdf`
- **THEN** the response includes only path `run-1/report.v2.pdf` with name `report.v2.pdf`

#### Scenario: A hidden ancestor is not missed when the metadata name is only a basename

- **WHEN** upstream metadata describes a file named `report.pdf` located under `artifacts/run-1/.cache/`
- **THEN** the file is excluded despite its non-hidden basename

#### Scenario: Encoded locators cannot bypass hidden-path exclusion

- **WHEN** a file's upstream locator contains `artifacts/run-1/%2Ecache/report.pdf`
- **THEN** it is treated as `run-1/.cache/report.pdf` and excluded
- **AND** an ordinary encoded locator ending in `artifacts/run%201/report%20v2.pdf` returns path `run 1/report v2.pdf` and name `report v2.pdf`

#### Scenario: An unrelated locator is not treated as an artifact

- **WHEN** metadata supplies a locator outside the requested project's `artifacts/` subtree, an unusable encoded locator, or an unsafe relative path
- **THEN** that entry is omitted rather than exposed through its basename

#### Scenario: The hidden rule applies only below the artifact root

- **WHEN** an authorized caller lists a project whose project path contains a dot-prefixed folder, and its artifact-relative file path is `run-1/report.pdf`
- **THEN** that visible file remains listed

#### Scenario: Equal basenames in different folders remain distinct

- **WHEN** the artifact subtree contains `run-1/report.pdf` and `run-2/report.pdf`
- **THEN** both full relative paths are returned with name `report.pdf` and can address their respective downloads

#### Scenario: Canonical parents retain reserved-looking nested folder names

- **WHEN** Core supplies parent `{projectPath}/files/artifacts/artifacts/run-1` and name `report.pdf`
- **THEN** the response has path `artifacts/run-1/report.pdf` and name `report.pdf`
- **AND** nested `projects` folders likewise keep their full identity; a reserved `files` segment is omitted, never retargeted to another file

#### Scenario: Task output paths display real filenames

- **WHEN** scoped metadata names end in `3f9c2a7e5b1d4e8f9a6c0d2b7e4f1a85/task/8d2e6b1f4a9c47e3b5d0f8a2c6e91b47/work/test_presentation.json` and `3f9c2a7e5b1d4e8f9a6c0d2b7e4f1a85/task/8d2e6b1f4a9c47e3b5d0f8a2c6e91b47/outputs/r1/test_presentation.pptx`
- **THEN** names are `test_presentation.json` and `test_presentation.pptx`, while `path` retains each complete artifact-relative location

#### Scenario: A project without outputs

- **WHEN** Core answers the artifact listing with `404`
- **THEN** the response is `200` with `{ "items": [] }`

#### Scenario: A project containing only hidden outputs

- **WHEN** all artifact files are dotfiles or lie beneath dot-folders
- **THEN** the response is `200` with `{ "items": [] }`
- **AND** the stored files and their existing authorized download behavior are unchanged

#### Scenario: Listing follows Core's pages

- **WHEN** Core's first page carries `nextToken: 't1'` and the second carries none
- **THEN** two Core calls are made with `recursive=true`, the second with `token: 't1'`
- **AND** visible items from both pages are returned in global newest-first order

#### Scenario: A filtered page does not end pagination

- **WHEN** the first page is empty or contains only hidden entries and carries `nextToken: 't1'`, and the next page contains `run-1/report.pdf`
- **THEN** the next page is fetched and the response includes path `run-1/report.pdf` with name `report.pdf`

#### Scenario: A reader of a shared project can list outputs

- **WHEN** a user whose bucket is `z9y8x7` lists outputs of `projects/a1b2c3/q4-launch`, which is shared with them
- **THEN** the BFF requests Core with that user's credentials, without an ownership check, and answers `200` with the visible output list
