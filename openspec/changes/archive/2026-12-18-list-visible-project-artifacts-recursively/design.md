## Context

See `proposal.md` for motivation and `specs/project-detail-api/spec.md` / `specs/project-view-ui/spec.md` for the contracts. This design is needed because recursive metadata introduces path-identity and encoded-hidden-path risks, not just a query-flag change.

`ProjectArtifactsListService` already follows Core's continuation cursor, selects `ITEM` entries, maps optional author/time fields, and sorts the result. Its local metadata shape currently retains only `name`, `nodeType`, `author`, and `updatedAt`; it has no ancestry information. The installed SDK exposes `url` and `parentPath` on resource item metadata and supports `recursive` on `listProjectFileMetadata`, but no server-side hidden-path exclusion parameter.

The general files domain distinguishes plain `name`/`parentPath` from percent-encoded `url` (`apps/chat-api/src/files/dial-resource-path.util.ts` and `apps/chat-api/src/files/listing/files-listing.service.ts`). `libs/chat-shared/src/file-manager/path.ts` defines the desired hidden-segment semantics. The prompt/conversation marker filters are narrower and are not suitable models for arbitrary dot-folders.

The existing app mapping, output attachment builder, artifact download route, and preview-key helpers preserve nested names. Their behavior is exercised by `apps/chat/src/pages/ProjectViewPage/tests/ProjectViewPage.spec.tsx` and `apps/chat/src/utils/tests/dial-file.spec.ts`. Backend conventions remain those in `apps/chat-api/AGENTS.md`, particularly sections 3, 4, 5, 6, and 12.

## Goals / Non-Goals

**Goals:**

- Make the artifact-relative path the single identity used for filtering, ordering, and existing output previews, while displaying only its basename.
- Keep metadata interpretation and Core integration inside the projects BFF domain, with no dependency on browser/UI entry points.
- Make the cursor independent of visible-item counts and prove the new behavior without live upstream calls.

**Non-Goals:**

- Do not import the shared file-manager UI barrel into the server merely to obtain a three-line predicate, or change shared package exports as part of this task.
- Do not add folder nodes, a new UI sorting policy, a second browser-side filter, or a per-file metadata/download request during listing.
- Do not make hidden-path visibility into access control or change stored project contents.

## Decisions

### D1. One scoped recursive metadata request per page, filtered in the BFF

Keep `listProjectFileMetadata(project.bucket, encodeDialResourcePath(project.path), 'artifacts/', ...)` and set `recursive: true` on every page, retaining `limit: 1000`, credentials, and continuation tokens. Retain only visible file entries and sort after all pages settle. Continue on `nextToken` even when a page is empty or every item was filtered.

The alternative of recursively requesting each visible folder adds a round trip per folder and duplicates Core's recursion. UI-only filtering would return hidden metadata to other BFF consumers. Basename-only filtering misses hidden ancestors. None is needed because the current operation already supports scoped recursion.

### D2. Resolve a plain artifact-relative identity before filtering

Extend the service's private metadata shape, or use the SDK's item metadata type, to retain `url` and `parentPath`. Keep a small pure mapper within the artifacts service rather than widening unrelated services.

Source precedence:

1. When `url` is supplied, split the resource locator into segments and decode each segment exactly once. Validate the requested project's locator prefix and its `files/artifacts/` subtree, then remove that prefix to obtain the artifact-relative path. Use strict decoding here: the existing `safeDecodeURIComponent` intentionally preserves invalid escapes and must not silently turn an unusable encoded locator into an accepted output.
2. Otherwise, when `parentPath` is supplied, combine it with a plain, single-segment `name`. Core's parent is bucket-relative: strip exactly `${project.path}/files/artifacts/`, preserving every remaining segment. Do not decode these already-plain values or guess `projects/`, `files/`, or scoped `artifacts/` prefixes. Reject parents outside that exact subtree.
3. Only when neither locator field is supplied, retain a non-empty plain `name` as the scoped artifact-relative fallback, preserving current direct-file compatibility and any already-relative nested name. A supplied invalid locator must not fall back to the basename and erase a hidden ancestor.

Validate the resulting relative path using the same safe-path semantics as `ProjectArtifactParamDto.fileName` (`isSafeDialRelativePath` in `apps/chat-api/src/common/validators/dial-entity-name.validator.ts`). Reject unusable entries rather than fabricate a file identity. Validate prefix boundaries by segments; do not remove arbitrary prefixes or search for the last `artifacts/` occurrence, since a legitimate nested folder can itself be named `artifacts`.

Filtering then tests `relativePath.split('/').some(segment => segment.startsWith('.'))`. Apply it only below the artifact root: a dot-prefixed segment in the project's own path does not make every output hidden. This mirrors the existing shared predicate without introducing a server-to-UI dependency. Keep the predicate private and cover its semantics through service tests; a broader shared-utility extraction is out of scope.

Return the retained path in `path` and its final segment in `name`. Do not return the raw encoded locator or discard the path used for identity. Optional author/time fields remain unchanged; timestamp ties compare full paths.

The coordinate contract was verified against Core commit `f38432da307a6dbde6cd565a121809cd7216e651`: `ComplexResourceService.listFiles` synthesizes the project file descriptor; `displayFileDescriptor` splits the basename and parents; `ResourceItemMetadata` takes its name, parentPath and url from that descriptor; `ResourceDescriptor.getParentPath` joins parents without resource type or bucket. The old mixed-coordinate synthetic fixtures are superseded by bucket-relative parents. Usable nested folders named `projects` and `artifacts` remain intact. The existing download-safe validator rejects Core-reserved `files` segments; retain that rule and prove the resolver never retargets one to a different file.

### D3. Reuse the response and host preview contracts

`ProjectArtifactItemDto.name` is explicitly the basename. Add `path?: string`, the full artifact-relative identity (always emitted by this BFF; optional typing lets reusable clients consume older servers). Keep generated method signatures, routes and existing optional metadata unchanged. Update controller/DTO descriptions and examples, then regenerate through the repository's OpenAPI scripts; never hand-edit generated client files.

The app keeps its configured `projectsApi` and generated-backed wrapper unchanged. `useProjectArtifacts` still owns request state, and the page memoizes `mapProjectArtifactsToOutputs`. That headless adapter maps `path ?? name` to opaque `ProjectOutputItem.id`, and the final segment of `name` to display `name`, supporting old full-name responses. MIME type inference uses the full identity. The UI library uses `id ?? name` for keys, callbacks and attachment ids, with additive `selectedOutputId` taking precedence over legacy `selectedOutputName`. `openOutputLabel(name, id?)` lets the host keep full-path accessible context using its existing translated label. No path interpretation or endpoint construction moves into `libs/projects`.

The page looks up outputs by identity and aliases the existing preview hook's `selectedOutputName` as `selectedOutputId`, avoiding a public hook rename. `toProjectOutputAttachment` uses the identity for the host locator and attachment id, and display name for the canvas header and download filename. Context-file attachment behavior remains unchanged. Tests cover two equal basenames with different ids and the supplied long task paths.

The `Outputs strings, layout, RTL and accessibility` delta explicitly preserves the app's path-qualified accessible labels: `openOutputLabel(name, id)` interpolates `id ?? name` through the existing `projects.view.openFile` key. Thus equal visible filenames have distinct accessible names, and a name-only card retains `Preview {name}`. Real-translation tests use an isolated i18next provider with the app's interpolation settings; no new translation key or runtime behavior is introduced.

No new UI or loading surface is added, and no UI markup or styling is redesigned. Existing loading, empty/error, retry, live refresh, always-mounted announcements, keyboard, mobile, and RTL contracts remain unchanged. No translation keys, theme tokens, feature flags, or package dependencies are added. Presentation libs still receive names and callbacks; only the app owns artifact locators and downloads.

### D4. Preserve visibility versus authorization and storage

Every reader authorized by Core can list visible outputs, including shared readers. Keep existing feature gating, caller-bucket error translation, no-store headers, and count-only logs. Filtering applies only to this listing; project ZIPs, save snapshots, and explicit artifact downloads retain hidden files and their existing authorization. This avoids data loss and unrelated access-control changes.

## Risks / Trade-offs

- **A recursive entry's `name` can be a basename, not its full path.** Mitigation: retain locator/parent metadata, establish source precedence, and test a non-hidden basename under a hidden parent as well as duplicate basenames.
- **Encoded dots can bypass a raw-string filter; decoding plain metadata twice can corrupt literal percent escapes.** Mitigation: decode only `url`, once per segment, and filter the resulting plain relative identity. Include `%2Ecache`, spaces, Unicode, and literal percent text in fixtures.
- **No live recursive-project response was captured.** Mitigation: Core source confirms encoded full URLs and plain bucket-relative parents; cover those coordinates plus legacy name-only scoped metadata without inventing alternate parent formats.
- **The first page may contain no visible outputs.** Mitigation: continuation uses the upstream cursor, not the filtered item count; test hidden-only and empty pages followed by visible items.
- **Older consumers may use nested `name` as a locator.** Mitigation: upgrade coordinated consumers to use additive `path`; new headless adapters also accept legacy name-only paths. Nested names intentionally become basenames as requested. Optional generic ids preserve older UI hosts.
- **Recursive listing transfers hidden metadata before filtering.** Mitigation: keep it at the server boundary, never log file names, and return only visible outputs. This is not a storage or upstream authorization boundary.
- **A larger visible list can increase rendering work.** Mitigation: retain the existing project file cap and Outputs preview/See all behavior; add no request fan-out or heavy dependency.

## Migration Plan

1. Implement and verify the scoped recursive mapper and existing HTTP contract in a first vertical slice, including accurate Swagger metadata and regenerated client descriptions.
2. Add nested-output page regressions and update `apps/chat-api/README.md` plus `docs/architecture.md` to describe recursive visible outputs; keep the delta specs with the implementation.
3. Run per-slice verification, the existing-spec conformance review, and the final full verification before handing off implementation.

No stored data, configuration, dependency, or client method migration is required. Consumers migrate nested identity from `name` to `path`. Rollback reverts the listing/display changes and matching documentation/spec changes together; hidden and nested files remain stored throughout.
