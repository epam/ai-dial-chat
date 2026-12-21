## Why

### Problem

Project agents can save outputs in nested artifact folders, but the BFF requests only immediate entries, so those files never reach the Outputs section. Recursive listing must not expose dotfiles or files inside dot-folders; the user confirmed that both are excluded at every depth.

Observed references: `apps/chat-api/src/projects/artifacts/projects-artifacts-list.service.ts:82` currently sends `recursive: false`; `libs/chat-shared/src/file-manager/path.ts:2` defines the existing segment-based hidden-path rule; `apps/chat/src/pages/ProjectViewPage/ProjectViewPage.tsx:189` already resolves output attachments by their supplied name/path.

## What Changes

### Solution

- Send `recursive: true` with `limit: 1000` on every `listProjectFileMetadata` page scoped to `artifacts/`, forwarding the existing caller credentials.
- Return a flat list of visible files at all depths. Exclude a file when any segment of its artifact-relative path starts with `.`, including `.env`, `.dial_folder`, `.cache/report.pdf`, and `run-1/.cache/report.pdf`.
- Resolve the full artifact-relative path from upstream metadata instead of assuming its basename contains its ancestry. Return the basename in `name` and the full location in additive `path`, so cards show `report.pdf` while identically named outputs in different folders retain distinct downloads and selection.
- Keep newest-first sorting, optional author/time fields, continuation handling, error mapping, shared-reader access, and `private, no-store` unchanged. A page containing only hidden entries must not end pagination.
- Update the existing API documentation and generated-client descriptions, and replace the direct-child-only API/UI requirements with recursive visible-output requirements.

### Non-goals

- No folder-tree UI, new endpoint, client-controlled recursion/visibility option, or hidden-files toggle.
- No change to downloads, project archives, save preservation, conversation storage, or upstream access control. Hidden output files remain stored and downloadable by an authorized caller who already knows their path.
- No global hidden-path refactor, new dependency, context, analytics event, or translation key. Reusable output cards gain only an optional opaque identity and selected-id prop; host integration stays outside the UI library.

### Acceptance criteria

- Visible nested outputs are returned with basename display names and complete relative paths and appear through the existing Outputs flow. The supplied task/work and task/outputs examples show only `test_presentation.json` / `test_presentation.pptx`.
- Path-qualified translated accessible labels distinguish equal display filenames; name-only cards retain their basename label. The complete Outputs accessibility requirement is included in the delta.
- Root and nested dotfiles, hidden ancestors at any depth, and folder markers never appear in the listing.
- Ordinary dots inside names remain visible; filtering is segment-based, not a substring match.
- Encoded upstream locators are decoded once per segment before filtering; existing plain metadata is not decoded again. Entries outside the requested artifact subtree or with an unusable locator are not accidentally exposed through a basename fallback.
- Pagination continues through empty/fully filtered pages, and sorting happens across all retained pages.
- Direct visible output names, authorization, cache headers, and failure behavior remain compatible. Nested names intentionally become basenames; coordinated consumers use additive `path` for identity, with a legacy name-only fallback.
- Service, HTTP contract, and existing nested-output preview regression tests cover the behavior; relevant docs and OpenAPI descriptions agree with it.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `project-detail-api`: list all visible files under `artifacts/` recursively, filter hidden segments, and separate basename `name` from artifact-relative `path` in `ProjectArtifactItemDto`.
- `project-view-ui`: show basename output cards and preserve their full relative identity through the existing attachment-canvas route and an optional opaque card id.

## Impact

- Core integration remains at the application edge: `apps/chat-api/src/projects/artifacts/projects-artifacts-list.service.ts`, `projects.controller.ts`, and `dto/project-artifact-list-response.dto.ts`, plus their existing tests.
- `ProjectsApi.listProjectArtifacts({ id })` remains the normal JSON method returning `{ items: [{ name, path?, updatedAt?, author? }] }`; this BFF always emits `path`, while its optional client typing supports older BFFs. Existing configured clients and server-api wrappers remain in place.
- Scope includes the generic identity/display contract in `libs/projects` and DTO/attachment adaptation in `libs/chat-hooks`. Presentation libs receive plain names, opaque ids, resolved attachment values, and callbacks only. No hand-authored UI lib gains endpoint knowledge or a server dependency.
- Update `apps/chat-api/README.md`, both library READMEs, `docs/projects-reuse.md`, and `docs/architecture.md`. No new UI or loading surface is introduced; existing loading, empty, error, accessibility, mobile, RTL, and preview behavior is preserved.
- Alternatives considered: filtering only basenames misses hidden ancestors; filtering in the UI leaks hidden entries through the public BFF and other consumers. Scoped recursive listing with BFF filtering addresses both while reusing the current contract.
- Compatibility/rollback: nested names intentionally change to basenames as requested; upgrade consumers to use `path` alongside the BFF. The new UI identity props are optional and preserve name-only hosts. Revert the listing/display changes and matching docs/spec delta together; no stored data migration is involved.
