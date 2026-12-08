# Tasks

Slicing strategy: risk-first, then vertical. Group 1 proves the highest-risk assumptions (public ids reach Core unchanged), groups 2 and 3 add the flag, the rights hook and the locked panel with its orchestration, then one type at a time end to end (prompts, skills, toolsets, applications). Read `apps/chat-api/AGENTS.md`, `.claude/rules/libs.md`, `a11y.md`, `rtl.md` and `bundle-performance.md` before touching those areas. Relative TypeScript imports have no extension. Accessibility and RTL requirements of the spec are met inside each task that adds UI, not at the end. Verification per task: `npm run test:file -- <path>`; run `npm run verify:changed` after each completed group and exactly one `npm run verify:full` at the end. Out of scope here (follow-ups): carrying `If-Match` for applications, toolsets and prompts; copying new private dependencies and a new icon; warning about the approval drop; embedded-editor applications; showing platform fields; conversations and projects.

## 1. Prove public ids reach Core unchanged

- [ ] 1.1 For `updatePrompt` (`apps/chat-api/src/prompts/prompt.controller.ts`, `prompts/personal/prompts-personal.service.ts`), `updateToolset` (`apps/chat-api/src/toolsets/`), `updateApplication` (`apps/chat-api/src/applications/applications-write.service.ts`) and `updateSkill` (`apps/chat-api/src/skills/skills.controller.ts`), add a spec in each existing `tests/` folder that an id in bucket `public` is accepted by the bucket pattern and the write reaches Core at that same URL, and, for prompt, toolset and application, that the write carries no `If-Match`. Verification: those spec files. Change an endpoint only if its spec fails, and record what was changed.
- [ ] 1.2 For skills, assert the multipart write to a public skill carries the required `If-Match` and the aggregate ETag and does not rewrite the bucket. Verification: the skills mutation spec.
- [ ] 1.3 Assert that updating one field of an application writes the stored `interceptors`, `forward_auth_token`, `app_identity`, `allow_user_external_services` and `analytics_secured` back unchanged (`mergeUpdatedApplicationBody`, `apps/chat-api/src/applications/utils/application-body-mapping.ts`), and the same for a toolset's two fields. Verification: the mapping spec next to it.

## 2. Flag and rights hook

- [ ] 2.1 Register `features.orgUnitEditPublishedEnabled` in `apps/chat-api/src/app-config/config-registry/config-registry.constants.ts` with its `envVar` (boolean, default false, client-visible, local-only reason `capability`, like `orgUnitsEnabled`), add it to `apps/chat-api/src/config/env/feature-flags.env.ts`, the snapshot in `apps/chat-api/src/config/tests/environment-composition.spec.ts`, a case in `apps/chat-api/src/config/tests/validation.spec.ts` modelled on `ORG_UNITS_ENABLED`, `apps/chat-api/.env.template` and `apps/chat-api/README.md`, and document it in `docs/managed-config-schema.md`. Verification: the config-registry, `environment-composition` and `validation` specs and `npm run validate:docs`.
- [ ] 2.2 Add `useCanEditUnitEntity` in `apps/chat/src/hooks/` (JSDoc explaining why) on top of `useOrgUnitsContext()`: new flag and `orgUnitsEnabled` on, entity in the public bucket inside a unit, `canSaveDirectlyAt(path, namespace)` or admin inside a unit, calls `ensureUnits()` on mount and exposes a refresh for editors. Verification: `apps/chat/src/hooks/tests/useCanEditUnitEntity.spec.ts` covering new flag off, `orgUnitsEnabled` off, rights not ready, role in another unit, viewer, editor, outside units (admin included), admin inside a unit.

## 3. Locked Save panel and its orchestration

- [ ] 3.1 In `libs/chat-hooks/src/catalog/resource-save.ts` add an in-place field to `ResourceSaveChoice` so `runResourceSave` ends after `saveInPlace` for it, calling neither `saveIntoOrgUnit` nor the publish step, and returns a result the host reports as edited; update the `libs/chat-hooks` README. Verification: the `resource-save` spec in `libs/chat-hooks/src/catalog/tests/` asserts for an Organization destination that neither `saveIntoOrgUnit` nor `publish` is called and that the existing rows are unchanged.
- [ ] 3.2 Add the locked in-place mode prop to `StandaloneSaveToFolderPanel` in `libs/publish-panel` (fixed shown destination, read-only version, no Personal tab, no Dependencies, icon notice or folder-reference note, an `appliesAtOnce` text from `*Labels` referenced from the confirm button by `aria-describedby`, logical classes only), and update the lib README. Architecture guard: no flag, URL, unit, context or client knowledge in the lib. Verification: the panel spec in `libs/publish-panel/src/components/`.
- [ ] 3.3 Wire the mode in `apps/chat/src/components/ResourceSavePanelContainer/ResourceSavePanelContainer.tsx`: pass the in-place choice, report `EntityOperation.Edited`, and skip the `checkPublishTarget` pre-check only when the destination equals the edited entity's own path. Verification: `apps/chat/src/components/ResourceSavePanelContainer/tests/ResourceSavePanelContainer.spec.tsx` with own path (Save enabled), another entity at another destination (Save disabled with `resourceSavePanel.targetTaken`), a non-admin application with a folder reference (no request, no note), and Core 403 keeping the panel open with the outcome announced.
- [ ] 3.4 Add `orgUnitEdit.appliesAtOnce` to `apps/chat/src/i18n/locales/en.json` and a new module under `apps/chat/src/constants/i18n-keys/` re-exported from `apps/chat/src/constants/translation-keys.ts` (not an enum appended inside it). Verification: the i18n key test run by `npm run verify:changed`.

## 4. Prompts end to end

- [ ] 4.1 Add an optional resolved edit answer to `libs/chat-hooks/src/catalog/map-prompt-to-catalog-item.ts` (default unchanged) and document it in the `libs/chat-hooks` README. Architecture guard: no flag, `/api`, context or client import. Verification: the mapper spec in `libs/chat-hooks/src/catalog/tests/`.
- [ ] 4.2 Pass the answer from `apps/chat/src/components/CatalogView/CatalogView.tsx` and gate `apps/chat/src/pages/PromptEditor/PromptEditor.tsx` itself with `useCanEditUnitEntity` (direct link, flag off, no right: no Save); open the locked panel for a writable unit prompt; make the name read-only; add a chat-api or editor test that the write carries no `If-Match` (last writer wins). Verification: `apps/chat/src/pages/PromptEditor/tests/PromptEditor.spec.tsx` covers overwrite with the same name, version and folder, read-only name, deep link with the flag off, and Core 403.

## 5. Skills

- [ ] 5.1 Same as 4.1 for `libs/chat-hooks/src/catalog/map-skill-to-catalog-item.ts`. Verification: its mapper spec.
- [ ] 5.2 In `apps/chat/src/pages/SkillEditor/SkillEditor.tsx` lift the public-bucket refusal in `skillResource` and let `isSavePanelFlow` include a writable unit skill under `useCanEditUnitEntity`; open the locked panel, keep the required `If-Match` and the stale-edit message; name read-only. Verification: `apps/chat/src/pages/SkillEditor/tests/SkillEditor.spec.tsx` covers the same cases plus a stale edit.

## 6. Toolsets

- [ ] 6.1 Same as 4.1 and 4.2 for toolsets (`libs/chat-hooks/src/catalog/map-deployment-to-catalog-item.ts` toolset branch, `apps/chat/src/pages/ApplicationEditor/toolset/ToolsetApplicationEditor.tsx`); name and version read-only. Verification: the mapper spec and the editor spec.

## 7. Applications (form editors only)

- [ ] 7.1 Same as 4.1 and 4.2 for applications (`map-deployment-to-catalog-item.ts` application branch, `apps/chat/src/pages/ApplicationEditor/ApplicationFormEditor.tsx`), keeping the existing editable-schema rule. The host computes "embedded editor" from the editor kind's `isSetupEmbedded` (`apps/chat/src/models/application-editor.ts`) and passes the resolved value to the mapper; `ApplicationFormEditor` applies the same check for a direct link. Verification: the mapper spec (resolved value in, no Edit out) and the form editor spec, including a Quick App opened by direct link.

## 8. Docs and final integration

- [ ] 8.1 Update `docs/architecture.md` (Save panel section, `OrgUnitsContext` row, flag, known limitations), `openspec/specs/org-units-client-state` if it names Edit, and the READMEs touched above, in the same commit as the code. Verification: `npm run validate:docs` and `npm run validate:specs`.
- [ ] 8.2 Run `npm run verify:full` once and `npm run build:quiet`; confirm flag-off behaviour is unchanged by running the catalog and editor specs with the flag off.
- [ ] 8.3 Put the known limitations in the PR description: last-writer-wins for applications, toolsets and prompts; new private dependencies and icon not copied; approval of declared `resource_dependencies` dropped by Core on a real change, with no warning; embedded-editor applications excluded; Chat does not show or change platform fields or interceptors; other unit members see changes after the BFF cache TTL.
