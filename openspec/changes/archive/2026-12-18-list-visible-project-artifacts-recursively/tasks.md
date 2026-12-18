## 1. Vertical slice: recursive visible-output BFF contract

Strategy: vertical slices. Complete the existing artifact endpoint through its generated client before extending consumer regression coverage. Follow `design.md` D1-D4. Slice 2 depends on slice 1; final review depends on both. Follow-up slices 4 and 5 supersede the original full-path-in-name contract in completed slices 1–3, adding basename display and opaque identity plumbing. No new UI surfaces, markup/styling changes, loading states, translation keys or feature flags are added.

- [x] 1.1 Add service regression cases in `apps/chat-api/src/projects/tests/projects-artifacts-list.service.spec.ts` for visible nested files, equal basenames in separate folders, root/nested dotfiles, `.dial_folder`, hidden ancestors at multiple depths, ordinary dots, encoded hidden segments, full `url`, plain `parentPath` plus basename, name-only scoped metadata, invalid/out-of-scope locators, and literal percent text. Keep assertions for optional fields, shared-reader error behavior, and global ordering. Add empty/hidden-only first pages with a continuation token followed by visible files, and assert `recursive: true` on every upstream page.

  **Verification:** run `npm run test:file -- apps/chat-api/src/projects/tests/projects-artifacts-list.service.spec.ts`; new behavior cases fail before implementation and pass after task 1.2. Fixtures remain local and no live upstream request is made.

- [x] 1.2 Update `apps/chat-api/src/projects/artifacts/projects-artifacts-list.service.ts` to retain locator/parent metadata and resolve a safe, plain artifact-relative identity according to D2. Filter every segment for a leading dot, preserve the relative identity as `name`, and request `recursive: true` on all pages. Reject supplied unusable locators without a basename fallback; do not let filtered counts control the cursor. Keep authentication, errors, optional fields, sorting, and count-only logs unchanged. Keep helpers private to this domain and relative TypeScript imports extensionless; do not import a browser/UI barrel or modify shared packages.

  **Verification:** run `npm run test:file -- apps/chat-api/src/projects/tests/projects-artifacts-list.service.spec.ts` and `npm exec -- nx run @epam/chat-api:lint`; all new cases and existing failure behavior pass.

- [x] 1.3 Extend the existing Supertest cases in `apps/chat-api/src/projects/tests/projects.controller.spec.ts` to return nested relative names unchanged with `private, no-store`, an empty hidden-only result, and existing caller credentials/shared-reader access. Keep existing invalid-id, unauthenticated, feature-gate, and nested-download cases. No new controller or endpoint is introduced, and the controller stays a thin delegator.

  **Verification:** run `npm run test:file -- apps/chat-api/src/projects/tests/projects.controller.spec.ts` and `npm run test:file -- apps/chat-api/src/projects/tests/projects-download.service.spec.ts`; nested names are serialized without flattening, and download behavior remains unchanged.

- [x] 1.4 Update artifact operation descriptions in `apps/chat-api/src/projects/projects.controller.ts` and response descriptions/examples in `apps/chat-api/src/projects/dto/project-artifact-list-response.dto.ts` to document recursive visible files, exclusion of all dot-prefixed path segments, and `name` as the full artifact-relative path. Keep operationId, DTO classes/fields, request params, and statuses unchanged.

  **Verification:** run `npm run test:file -- apps/chat-api/src/projects/tests/projects.controller.spec.ts`; the existing endpoint contract still passes. Inspect the generated descriptions during task 1.5 for the nested example and absence of the old direct-child-only promise.

- [x] 1.5 Regenerate OpenAPI and client artifacts through `npm run openapi`, then run `npm run openapi:check`, `npm exec -- nx run chat-api-client:build`, and `npm exec -- nx run chat-api-client:lint`. Review the generated `libs/chat-api-client/openapi.json` and generated client changes: only intended documentation changes are expected for this endpoint; do not hand-edit generated files.

  **Verification:** all four commands pass; `ProjectsApi.listProjectArtifacts({ id })` still returns the same strongly typed JSON shape with unchanged method/DTO names. Run `npm run test:file -- libs/chat-hooks/src/project/tests/projects-api-client.spec.ts` to prove the regenerated contract still matches the existing configured adapter.

- [x] 1.6 Verify the existing generated singleton `projectsApi` in `apps/chat/src/server-api/api-client.ts` and the generated-backed wrapper in `apps/chat/src/server-api/projects.api.ts` continue to compose through `createProjectsApiClient`. Reuse them without adding duplicate client setup, raw `base.ts` calls, or an extra visibility policy. No source edit is needed when the unchanged signatures remain compatible.

  **Verification:** run `npm run test:file -- libs/chat-hooks/src/project/tests/projects-api-client.spec.ts` and `npm run test:file -- libs/chat-hooks/src/project/tests/use-project-artifacts.spec.ts`; inspect the consumer diff for no new endpoint/client knowledge in hand-authored presentation libs.

- [x] 1.7 Verify the complete first slice once all tasks above pass. Ensure the delta in `specs/project-detail-api/spec.md` covers the previous `recursive: false` requirement and the direct-child-only behavior it replaces.

  **Verification:** run `npm run verify:changed` once for this completed slice and `npm run validate:specs`; do not run full verification yet or move to slice 2 while slice 1 is red.

## 2. Vertical slice: existing Outputs consumer and documentation

Depends on section 1. Preserve the current rendering and host/library boundary; extend regression coverage rather than redesign the Outputs surface.

- [x] 2.1 Extend the Outputs cases in `apps/chat/src/pages/ProjectViewPage/tests/ProjectViewPage.spec.tsx` to render and activate `run-1/report.pdf`, preserve the full artifact locator and selected preview key, and distinguish `run-1/report.pdf` from `run-2/report.pdf`. Reuse the existing role/label/text queries and preview-resolver mocks. Preserve direct-file, context-versus-output selection, read-only, empty/error, retry, and live-update assertions.

  **Verification:** run `npm run test:file -- apps/chat/src/pages/ProjectViewPage/tests/ProjectViewPage.spec.tsx` and `npm run test:file -- apps/chat/src/utils/tests/dial-file.spec.ts`; nested paths reach the existing encoded artifact route and only the chosen card is selected. No UI markup, theme, i18n, or loading implementation changes are expected.

- [x] 2.2 Verify the unchanged name-preserving mapping and preview helpers with `libs/chat-hooks/src/project/tests/project-mapping.spec.ts`, `libs/chat-hooks/src/project/tests/project-file-preview.spec.ts`, and `libs/chat-hooks/src/project/tests/use-project-file-preview.spec.ts`. Keep production library behavior unchanged; add no generated-client imports to presentation libs and no project/Core path handling outside the app/BFF adapters already owning it.

  **Verification:** run `npm run test:file -- libs/chat-hooks/src/project/tests/project-mapping.spec.ts`, `npm run test:file -- libs/chat-hooks/src/project/tests/project-file-preview.spec.ts`, and `npm run test:file -- libs/chat-hooks/src/project/tests/use-project-file-preview.spec.ts`. Existing boundary checks stay green, and the implementation diff contains no new hand-authored library integration code.

- [x] 2.3 Update the Project view endpoint documentation in `apps/chat-api/README.md` and the Projects route/attachment descriptions in `docs/architecture.md` in the same implementation change. Explain recursive visible outputs, full relative names, both hidden-folder and hidden-file exclusion, and the unchanged explicit-download/archive/storage behavior. Keep the existing endpoint shape and any unrelated documentation unchanged; no new diagram is needed for the unchanged structure.

  **Verification:** run `npm run validate:docs` and `npm run validate:specs`; review docs against `specs/project-detail-api/spec.md` and `specs/project-view-ui/spec.md`. Run `npm run test:file -- apps/chat/src/pages/ProjectViewPage/tests/ProjectViewPage.spec.tsx` to confirm the documented nested preview path.

- [x] 2.4 Verify the complete second slice after the consumer regressions and docs pass; keep the modified `An output opens in the attachment canvas, as a context file does` requirement with the implementation so no direct-child-only main-spec promise is silently broken.

  **Verification:** run `npm run verify:changed` once for this completed slice. Re-run `npm run test:file -- apps/chat-api/src/projects/tests/projects-artifacts-list.service.spec.ts` and `npm run test:file -- apps/chat/src/pages/ProjectViewPage/tests/ProjectViewPage.spec.tsx` if any slice-2 edit overlaps the first slice.

## 3. Conformance review and final verification

Depends on sections 1 and 2. These tasks check the complete implementation, not the planning-only artifacts.

- [x] 3.1 Run the `code-review-and-quality` skill's five-axis review, beginning with `npm run spec:impact`. Confirm the existing-spec conformance gate: the API recursion change and nested Outputs behavior are covered by the two delta specs, while downloads, archive preservation, authorization, and unrelated UI contracts remain intact. Check no hidden metadata is logged or returned and no library boundary is widened. Resolve in-scope review findings and record unrelated findings as follow-ups, without drive-by changes.

  **Verification:** the review has no blocking findings; `npm run validate:specs` and `npm run validate:docs` pass, and the changed files are limited to the planned implementation, tests, generated artifacts, docs, and this change's planning artifacts.

- [x] 3.2 Run final full non-mutating verification exactly once after the completed slices and review. Do not add a build merely for documentation; run `npm run build:quiet` only if the actual implementation affects bundling beyond the already-required generated-client build.

  **Verification:** `npm run verify:full` passes. Inspect `git diff --check` and the final diff; all task checkboxes reflect verified implementation, with no unchecked work or unreviewed scope expansion before apply completion.

## 4. Follow-up slice: canonical paths and basename API contract

User approved the review fix and basename extraction. Supersedes the identity-in-`name` wording in completed sections 1–3.

- [x] 4.1 Add service regressions using Core's bucket-relative parent coordinates, reserved-looking nested folder names, the user's long task paths, basename `name` plus full `path`, and timestamp ties ordered by path. Fix the resolver to strip only the exact canonical root; retain URL decoding, safe-path and hidden filtering, pagination, errors and auth. Verify the service and existing download tests with `npm run test:file`.
- [x] 4.2 Update the response DTO, controller Swagger and HTTP fixtures for basename `name` and additive optional-typed `path` (always emitted here). Regenerate via `npm run openapi`; run `openapi:check`, generated-client Nx build/lint and controller tests. Preserve operationId, singleton, wrappers, routes and statuses.

## 5. Follow-up slice: output display and distinct identity

Depends on section 4. Presentation libs receive opaque ids only; Core DTO adaptation stays in the allowed headless adapter and locator construction in the host.

- [x] 5.1 Add optional `ProjectOutputItem.id`, `selectedOutputId` and the optional id argument of `openOutputLabel`; use identity for keys/callbacks/selection and name for display. Adapt the headless mapper, output attachment builder, page lookup and translated label hook without changing context-file behavior or the public preview-hook signature. Add duplicate-basename, legacy fallback and long-path tests in the Projects component, mapping, attachment and page suites; verify those exact suites and existing preview/dial-file tests.
- [x] 5.2 Update BFF/library READMEs, `docs/projects-reuse.md` and architecture for name/path separation. Run `validate:docs`, `validate:specs`, OpenSpec validation, relevant UI isolation/a11y/RTL/string guards, and `verify:changed` for the completed follow-up slices.
- [x] 5.3 Run the five-axis `code-review-and-quality` review starting with `spec:impact`, resolve in-scope blockers and check both delta specs cover changed existing requirements. Run final `verify:full` after all fixes; inspect `git diff --check` and final scope before closing apply.

## 6. Review follow-up: explicit accessible output identity

This follow-up supersedes the earlier conformance conclusion for the accessibility-label requirement. Runtime behavior remains unchanged: cards display basenames and the app's translated accessible labels include their full relative identity.

- [x] 6.1 Add the complete modified `Outputs strings, layout, RTL and accessibility` requirement to `specs/project-view-ui/spec.md`, preserving all existing scenarios and documenting path-qualified accessible labels with basename fallback. Add a duplicate-basename scenario and align the proposal/design acceptance criteria. Verify with strict OpenSpec validation.
- [x] 6.2 Add real-translation coverage in `apps/chat/src/hooks/projects/tests/useProjectOutputsLabels.composed.spec.tsx`, using an isolated i18next provider rather than replacing the shared framework mock. Cover distinct nested identities, name-only fallback and stable memoization; keep the existing key-based suite unchanged. Run both exact label suites and the Outputs component/page suites, documentation/spec validation, the existing-spec conformance gate, and final `verify:full`. Confirm this review finding is closed before marking this task complete.
